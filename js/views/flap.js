// Flap renderer: draws flapLayout() as a split-flap board (22x6 tiles on the
// grid, 24x8 zoomed), one canvas per card, at 2x at most. It only draws; every word and choice comes from the layout.
//
// Ported from the canvas engine in docs/mockup.html. Canvas, not DOM tiles:
// with 8 boards the DOM version managed 30-45 frames in 2.5 s with stalls up
// to 300 ms; this one held ~60 fps. What keeps it cheap:
//  - one shared animation loop for every board, with performance.now() as
//    its only clock, so all flips step on the same beat;
//  - each frame redraws only the tiles that are mid-flip; settled and
//    waiting tiles are left alone;
//  - an update flips only tiles whose character changed.
// unmount() empties the loop's queue and cancels its frame, so nothing of
// this view runs once another view is on screen.
import { loadLogo } from '../logo.js';
import { sound } from '../sound.js';
import { flapLayout, DRUM, TILES, ASPECT } from './flap-dm.js';
import { scrollAt, onScreen } from './card.js';
import { DEFAULT_PREFS } from '../prefs.js';

// The letters' look (the owner's pick): font weight, and the widest a glyph
// may be as a share of its tile. Tall and condensed, like a real board. Below
// SMALL px of tile height a lighter weight draws as 500, so small boards
// don't go faint. mountFlap takes {look: {weight, width}} to override them.
export const WEIGHT = 500;
export const WIDTH = 0.7;
const SMALL = 18;

const CH = [...DRUM];             // drum order: a flap only moves forward through it
// what a tile shows on its way to the target: letters, digits and plain punctuation only
// (the arrows, ° and ~ appear only when a row asks for them)
const PASS = new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.:/?']);
const STEP = 100;                 // ms between one flap and the next on a tile
const HALF = 48;                  // ms for each half of the fold (a flip takes 2 * HALF)
const MIN_STEPS = 6, MAX_STEPS = 10;   // a change shows 6-10 flaps, not the whole drum
const START = 150;                // first flip-in waits this long after the board appears
const COL_GAP = 20;               // columns start ~20 ms apart, so a row ripples left to right
const JITTER = 50;                // plus a little randomness, so it doesn't look mechanical-perfect
const LOGO_GAP = 50;              // logo tiles flip in one after another
const SHIFT_MS = 400;             // a row too long for its tiles shifts one tile per 400 ms

const BG = '#121316';
const PLAIN_TOP = '#313237', PLAIN_BOT = '#28292d', SPACER = '#262729', HINGE = '#0b0b0d', INK = '#f1eee4';
// letters in a row's colour, as the LED display colours its lines (flap-dm ink: the shared card.js lineColour)
// a layout's colours (tints and inks) as one string, to see when a board needs repainting
const look2 = (L) => `${L.tint}|${L.ink || ''}`;
const INKS = { white: INK, amber: '#f3a43c', cyan: '#71cdf2', red: '#ff6f61', warn: '#f3b43c', green: '#36d46a', dkgreen: '#1f7a3c', mint: '#c8ffd8' };
const COLS = { r: '#d63c32', o: '#ec8a28', y: '#efc52a', g: '#33a25a', b: '#3373d8', v: '#7a4ccb', w: '#ece9df' };
const BEZEL = 'display:block;width:100%;aspect-ratio:2/1;border-radius:8px;background:linear-gradient(#18191c,#0f1012);'
  + 'box-shadow:0 0 0 1px #2c2e33,0 0 0 7px #0b0b0d,0 0 0 8px #26282c,0 10px 26px #0008';
// An alert: the bezel's outer ring in its colour; the message row's tiles tinted (dark ink on amber).
const FRAME = { emergency: '#ff4a3d', diverting: '#ffb02e', maybe: '#ffb02e88' };
const TINT = { red: ['#d63c32', '#c3352c', INK], amber: ['#f0a228', '#dc9322', '#17181b'] };
function setFrame(b) {
  if (b.frame === b.L.frame) return;
  b.frame = b.L.frame;
  const ring = FRAME[b.frame];
  b.cv.style.boxShadow = ring ? `0 0 0 1px #2c2e33,0 0 0 4px #0b0b0d,0 0 0 9px ${ring},0 10px 26px #0008` : '';
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- the shared loop -------------------------------------------------------
const ACTIVE = new Set();   // boards with tiles flipping or waiting to flip
const mounts = new Set();
let raf = 0;

// Tiles queued in the loop, plus its pending frame, plus phase timers. A perf
// probe asserts this is 0 after unmount: nothing runs in the background.
export function flapActive() {
  let n = raf ? 1 : 0;
  for (const b of ACTIVE) n += b.active.size;
  for (const m of mounts) n += m.timers();
  return n;
}

function queue(b, t, n, delay) {
  t.n = n;
  t.next = performance.now() + delay;
  b.active.add(t);
  ACTIVE.add(b);
  if (!raf) raf = requestAnimationFrame(loop);
}

// Sends a character tile to `tgt`. The drum only turns forward, so it lands
// a few flaps before the target and steps the rest of the way (quick: one
// flap straight to it, for a scrolling row's shift).
function spin(b, t, tgt, delay, quick = false) {
  t.tgt = tgt;
  if (t.c === tgt) { t.n = 0; return; }   // already there (a pending spin is dropped)
  if (reduced()) { t.c = tgt; t.n = 0; t.t0 = 0; drawTile(b, t, 0); return; }
  const L = CH.length, to = CH.indexOf(tgt);
  const dist = ((to - Math.max(0, CH.indexOf(t.c)) + L) % L) || L;
  // to blank: just 1-3 flaps (clearing a board shouldn't spin through the drum)
  const steps = quick ? 1 : tgt === ' ' ? Math.min(dist, 1 + (Math.random() * 3 | 0))
    : Math.min(dist, MIN_STEPS + (Math.random() * (MAX_STEPS - MIN_STEPS + 1) | 0));
  // the last `steps` drum characters before the target, skipping specials and blanks on the way
  const seq = [tgt];
  for (let k = to; seq.length < steps;) { k = (k - 1 + L) % L; if (PASS.has(CH[k])) seq.unshift(CH[k]); }
  t.seq = seq;
  t.i = to;
  queue(b, t, steps, delay);
}

function loop() {
  raf = 0;
  const now = performance.now();
  for (const b of ACTIVE) {
    // a board off screen (or sized off screen and not yet seen) doesn't animate: its tiles land at once, drawn when it comes into view
    if (b.vis === false || b.stale) {
      for (const t of b.active) { if (t.kind === 'logo') t.c = true; else if (t.kind === 'ch') t.c = t.tgt; t.seq = null; t.t0 = 0; t.n = 0; }
      b.active.clear();
      b.stale = true;
      ACTIVE.delete(b);
      continue;
    }
    for (const t of b.active) {
      if (t.t0 && now - t.t0 >= 2 * HALF) { t.t0 = 0; drawTile(b, t, now); }   // a flip lands
      if (!t.t0 && t.n <= 0) { b.active.delete(t); continue; }
      if (!t.t0 && now >= t.next) {   // the next flap falls
        t.from = t.c;
        t.c = t.kind === 'logo' ? true : t.seq && t.seq.length ? t.seq.shift() : CH[t.i = (t.i + 1) % CH.length];
        t.n--;
        t.next = now + STEP;
        t.t0 = now;
        sound.click();
      }
      if (t.t0) drawTile(b, t, now);
    }
    if (!b.active.size) ACTIVE.delete(b);
  }
  if (ACTIVE.size) raf = requestAnimationFrame(loop);
}

// ---- drawing ----------------------------------------------------------------
function geom(W, H, cols, rows) {
  const px = W * 0.02, py = H * 0.06, gx = W * 0.003, gy = H * 0.01;
  return { px, py, gx, gy, tw: (W - 2 * px - (cols - 1) * gx) / cols, th: (H - 2 * py - (rows - 1) * gy) / rows };
}
// a 'mix' tile (the pattern grid) shows a colour when its value is one of COLS' keys, else a character
const face = (t, v) => (t.kind === 'col' ? { paint: t.paint } : t.kind === 'logo' ? (v ? { logo: true } : {})
  : t.kind === 'mix' && COLS[v] ? { paint: v } : { ch: v });

// One half of a tile (upper or lower), squashed toward the hinge by s and
// shaded by sh (+ lighter, - darker): that squash is the fold.
function half(b, t, fc, lower, s, sh) {
  const { x, g } = b;
  const X = g.px + t.k * (g.tw + g.gx), Y = g.py + t.row * (g.th + g.gy), hy = Y + g.th / 2, H = g.th / 2;
  x.save();
  if (s !== 1) { x.translate(0, hy); x.scale(1, Math.max(s, 0.001)); x.translate(0, -hy); }
  x.beginPath();
  x.rect(X, lower ? hy : Y, g.tw, H);
  x.clip();
  const tn = t.kind === 'ch' && b.L.tint && TINT[b.L.tint[t.row]], ink = tn ? tn[2] : (t.ink && INKS[t.ink]) || (b.L.ink && INKS[b.L.ink[t.row]]) || INK;
  x.fillStyle = 'paint' in fc ? (fc.paint ? COLS[fc.paint] : SPACER) : tn ? tn[lower ? 1 : 0] : lower ? PLAIN_BOT : PLAIN_TOP;
  x.fillRect(X, lower ? hy : Y, g.tw, H);
  if (fc.logo && b.img) {
    // the logo spans the 4x3 block; each tile shows its own piece of it
    const rw = 4 * g.tw + 3 * g.gx, rh = 3 * g.th + 2 * g.gy, L = Math.min(rw, rh) * 0.86;
    x.drawImage(b.img, g.px + (rw - L) / 2, g.py + (rh - L) / 2, L, L);
  }
  if (fc.ch === '°') {
    // a small ring, as the matrix draws it (fonts vary too much): sized to the
    // letters, its top on their cap line, its stroke their weight
    const cap = b.capH, w = b.stem * 0.9;
    const r = Math.min(cap * 0.17, g.tw * b.look.width * 0.36);
    x.strokeStyle = ink;
    x.lineWidth = w;
    x.beginPath();
    x.arc(X + g.tw * 0.36, Y + (g.th - cap) / 2 + r + w / 2, r, 0, 7);
    x.stroke();
  } else if (ARROWS.includes(fc.ch)) {
    // drawn, not a font glyph (those run thin and small): the letters' stem
    // weight, 0.7 of their cap height, centred on the tile
    // heading arrows (any of eight directions) get a filled head, so they never read as the open ↑↓→ of climb, descent or level
    const hd = HEADING.indexOf(fc.ch), a = b.capH * 0.7, cx = X + g.tw / 2, cy = Y + g.th / 2;
    const flat = fc.ch === '→' || hd === 2 || hd === 6;
    const L = flat ? Math.min(a, g.tw * 0.86) : hd >= 0 && hd % 2 ? Math.min(a, g.tw * 0.86) * 1.15 : a, hw = Math.min(a * 0.3, g.tw * 0.36), t = L / 2;
    x.save();
    x.translate(cx, cy);
    x.rotate(hd >= 0 ? (hd * 45 - 90) * Math.PI / 180 : fc.ch === '→' ? 0 : fc.ch === '↑' ? -Math.PI / 2 : Math.PI / 2);
    x.strokeStyle = x.fillStyle = ink;
    x.lineWidth = b.stem;
    x.lineCap = 'butt';
    x.lineJoin = 'miter';
    x.beginPath();
    if (hd >= 0) {
      const hl = hw * 1.5;
      x.moveTo(-t, 0); x.lineTo(t - hl, 0);
      x.stroke();
      x.beginPath();
      x.moveTo(t, 0); x.lineTo(t - hl, -hw * 1.1); x.lineTo(t - hl, hw * 1.1); x.closePath();
      x.fill();
    } else {
      x.moveTo(-t, 0); x.lineTo(t - b.stem / 2, 0);
      x.moveTo(t - hw - b.stem / 2, -hw); x.lineTo(t - b.stem / 2, 0); x.lineTo(t - hw - b.stem / 2, hw);
      x.stroke();
    }
    x.restore();
  } else if (fc.ch && fc.ch !== ' ') {
    // Tall letters, as on a real split-flap: the glyph nearly fills the tile
    // height, squeezed sideways to fit, centred on its own ink so the hinge
    // crosses mid-letter.
    const m = glyphFit(b, fc.ch);
    x.save();
    x.fillStyle = ink;
    x.font = b.font;
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    x.translate(X + g.tw / 2, Y + g.th / 2 + m.dy);
    x.scale(m.sx, m.sy);
    x.fillText(fc.ch, 0, 0);
    x.restore();
  }
  if (sh) {
    x.fillStyle = sh > 0 ? `rgba(255,255,255,${sh})` : `rgba(0,0,0,${-sh})`;
    x.fillRect(X, lower ? hy : Y, g.tw, H);
  }
  x.restore();
}

// A tile at rest is its face; mid-flip, the old top folds down over the new
// top (darkening as it goes), then the new bottom unfolds over the old
// bottom (lightening in).
function drawTile(b, t, now) {
  const { x, g, dpr } = b;
  if (!g) return;   // not sized yet: the first paint draws it
  const X = g.px + t.k * (g.tw + g.gx), Y = g.py + t.row * (g.th + g.gy);
  x.fillStyle = BG;
  x.fillRect(X - 1, Y - 1, g.tw + 2, g.th + 2);
  const nf = face(t, t.c);
  if (!t.t0) {
    half(b, t, nf, false, 1, 0);
    half(b, t, nf, true, 1, 0);
  } else {
    // clamped: a redraw asked with an older clock (0) mid-flip must not stretch the flap past its tile
    const p = Math.max(0, Math.min(1, (now - t.t0) / (2 * HALF))), of = face(t, t.from);
    half(b, t, nf, false, 1, 0);
    half(b, t, of, true, 1, 0);
    if (p < 0.5) half(b, t, of, false, 1 - 2 * p, -0.5 * 2 * p);
    else half(b, t, nf, true, 2 * p - 1, 0.2 * (2 - 2 * p));
  }
  x.fillStyle = HINGE;
  x.fillRect(X, Y + g.th / 2 - 0.6 * dpr, g.tw, 1.2 * dpr);
}

// Each character's squeeze and vertical offset at this board's size, measured
// once: width at most look.width of the tile; ink box centred on the tile's middle.
// LETTER is the font size as a share of tile height: at 1.0 a capital's ink is ~0.72 of the tile.
const HEADING = [...'⬆⬈➡⬊⬇⬋⬅⬉'];
const LETTER = 1.0, ARROWS = ['↑', '↓', '→', ...HEADING];
function glyphFit(b, ch) {
  let m = b.fit.get(ch);
  if (m) return m;
  const { x, g } = b;
  x.save();
  x.font = b.font;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const t = x.measureText(ch);
  x.restore();
  const w = (t.actualBoundingBoxLeft + t.actualBoundingBoxRight) || t.width || 1;
  const asc = t.actualBoundingBoxAscent || g.th * 0.6, desc = t.actualBoundingBoxDescent || 0;
  // one squeeze for every character (b.sx, set by M and H) so every stroke is as thick; only a glyph that would still spill out
  // of its tile (W) is narrowed further
  const sx = Math.min(b.sx, (g.tw * 0.96) / w);
  m = { sx, sy: 1, dy: (asc - desc) / 2 };
  b.fit.set(ch, m);
  return m;
}

// The letters' font and measures for a board's size and look (b.look).
function setFont(b) {
  if (!b.g) return;
  const wt = b.g.th / b.dpr < SMALL ? Math.max(b.look.weight, 500) : b.look.weight;
  b.font = `${wt} ${b.g.th * LETTER}px "Helvetica Neue",Arial,sans-serif`;
  b.fit = new Map();
  b.x.font = b.font;
  b.capH = b.x.measureText('H').actualBoundingBoxAscent || b.g.th * 0.72;
  // the board's one horizontal squeeze: M and H (the widest common capitals) fit look.width of a tile
  const inkW = (ch) => { const t = b.x.measureText(ch), w = t.actualBoundingBoxLeft + t.actualBoundingBoxRight; return w > 0 ? w : t.width; };
  b.sx = Math.min(1, (b.g.tw * b.look.width) / Math.max(inkW('M'), inkW('H')));
  const I = b.x.measureText('I');   // a stem: the arrows' and ring's stroke, squeezed like the letters
  const ink = I.actualBoundingBoxLeft + I.actualBoundingBoxRight;
  // Safari gives no ink box (left 0, right = the advance): then the stem Chrome measures, 0.176 of the cap height
  b.stem = (ink && ink < I.width * 0.8 ? ink : b.capH * 0.176) * b.sx;
}

function paintAll(b) {
  if (!b.g) return;
  const now = performance.now();
  b.x.fillStyle = BG;
  b.x.fillRect(0, 0, b.cv.width, b.cv.height);
  for (const t of b.tiles) drawTile(b, t, now);
}

// ---- the view ---------------------------------------------------------------
// size: 'board' (the grid) or 'zoom' (one full-screen card on the bigger board)
export function mountFlap(container, { profile = DEFAULT_PREFS.board, look = { weight: WEIGHT, width: WIDTH }, size = 'board' } = {}) {
  const cards = new Map();   // key -> board
  const [NC, NR] = TILES[size] || TILES.board, AR = ASPECT[size] || 2;
  let timer = 0, ticker = 0, phase = 0, alive = true;
  const lay = (f) => flapLayout(f, phase, profile, size);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  const me = { timers: () => (timer ? 1 : 0) + (ticker ? 1 : 0) };
  // only boards on screen scroll their long rows
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => {
    for (const e of es) {
      const b = e.target._board;
      if (!b) continue;
      b.vis = e.isIntersecting;
      if (b.vis && b.stale) { b.stale = false; fitCanvas(b); paintAll(b); }
      // well off screen: give its pixels back (it repaints, from its tiles, on the way back in)
      else if (!b.vis && b.g) { b.cv.width = b.cv.height = 0; b.g = null; b.stale = true; }
    }
    scrolls();
  }, { rootMargin: '200px 0px' }) : null;   // boards within 200 px (card.js onScreen's margin) count as on screen, so they're painted before they scroll in
  mounts.add(me);
  // the bottom row's rotation; 0 s: none (no timer)
  const rotate = (sec) => (sec > 0 ? setInterval(swapPhase, sec * 1000) : 0);
  timer = rotate(profile.rotateS);

  function fitCanvas(b, r = b.cv.getBoundingClientRect()) {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);   // 2x: letters stay crisp; 3x is over twice the memory for no visible gain
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr) || Math.round(w / AR);   // a wall card may be wider than 2:1
    if (!w || (w === b.cv.width && h === b.cv.height)) return false;
    b.cv.width = w;
    b.cv.height = h;
    b.dpr = dpr;
    b.g = geom(b.cv.width, b.cv.height, NC, NR);
    setFont(b);
    return true;
  }
  // Sizes and paints the boards on screen (every rect read before any canvas changes, so one layout for them
  // all); one off screen gets no canvas memory until the observer brings it into view (see matrix.js size).
  function size(bs) {
    const rs = bs.map((b) => b.cv.getBoundingClientRect());
    bs.forEach((b, i) => {
      if (b.vis === false || !onScreen(rs[i])) { b.stale = true; return; }
      if (fitCanvas(b, rs[i]) || b.stale) { b.stale = false; paintAll(b); }
    });
  }
  function onResize(entries) { size(entries.map((e) => e.target._board).filter(Boolean)); }

  // The 4x3 block left of the text: the airline logo, or with no logo (or
  // while one fails to load) a patch of the model's colour.
  // Logo off (layout block false): those tiles are plain character tiles.
  const blockTiles = (b) => (b.L.block ? b.tiles.filter((t) => t.row < 3 && t.k < 4) : []);
  function colourBlock(b) {
    const c = b.L.colour;
    for (const t of blockTiles(b)) {
      b.active.delete(t);
      t.kind = 'col';
      t.t0 = 0; t.n = 0;
      // 3x3 of the colour with a white centre (all white for 'w'); column 4 is a dark spacer
      t.paint = t.k === 3 || c === 'none' ? null : c !== 'w' && !(t.row === 1 && t.k === 1) ? c : 'w';   // 'none': a blanked card
      drawTile(b, t, 0);
    }
  }
  function watchLogo(b) {
    const want = b.L.logo;
    b.logoFor = want;
    b.img = null;
    if (!want) { colourBlock(b); return; }
    // blank tiles while it loads, then they flip in one by one
    for (const t of blockTiles(b)) {
      b.active.delete(t);
      Object.assign(t, { kind: 'logo', c: false, t0: 0, n: 0 });
      drawTile(b, t, 0);
    }
    loadLogo(want).then((im) => {
      if (!alive || b.logoFor !== want || !cards.has(b.key)) return;
      if (!im) { colourBlock(b); return; }
      b.img = im;
      const still = reduced();
      for (const t of blockTiles(b)) {
        if (still) { t.c = true; drawTile(b, t, 0); }
        else queue(b, t, 1, START + (t.row * 4 + t.k) * LOGO_GAP);
      }
    });
  }
  // Row i as shown: the layout's row, or a long row's window at its scroll offset.
  function shown(b, i) {
    const o = b.off[i], w = b.L.width[i];
    if (!o) return b.L.rows[i];
    return (w < NC ? '     ' : '') + [...b.L.full[i]].slice(o, o + w).join('').padEnd(w, ' ');
  }
  // Spins every character tile whose target changed; the rest stay put.
  function setText(b, first, quick = false) {
    const rows = b.L.rows.map((r, i) => shown(b, i));
    for (const t of b.tiles) {
      if (t.kind !== 'ch') continue;
      const tgt = rows[t.row][t.k];
      if (tgt === t.tgt) continue;
      spin(b, t, tgt, quick ? 0 : first ? START + t.k * COL_GAP + Math.random() * JITTER : t.k * COL_GAP, quick);
    }
  }
  // Call after every new layout: a row whose text changed goes back to the
  // start of its scroll (its clock restarts); the others carry on.
  function restart(b, now = performance.now()) {
    // keep a row's scroll position only while it is the same text and still too long (a profile change can make it fit)
    const same = b.L.full.map((t, i) => !!(b.prev && b.prev[i] === t && b.L.over[i] && b.pover && b.pover[i]));
    b.st = b.L.full.map((t, i) => (same[i] ? b.st[i] : now));
    b.off = b.L.full.map((t, i) => (same[i] ? b.off[i] : 0));
    b.prev = [...b.L.full];
    b.pover = [...b.L.over];
  }
  const scrolling = (b) => b.vis && b.L.over.some(Boolean);
  function scrolls() {
    const want = alive && !reduced() && [...cards.values()].some(scrolling);
    if (want && !ticker) ticker = setInterval(scrollTick, 100);
    else if (!want && ticker) { clearInterval(ticker); ticker = 0; }
  }
  function scrollTick() {
    const now = performance.now();
    for (const b of cards.values()) {
      if (!scrolling(b)) continue;
      const off = b.L.full.map((t, i) => (b.L.over[i] ? scrollAt(now - b.st[i], [...t].length - b.L.width[i], SHIFT_MS) : 0));
      if (off.every((o, i) => o === b.off[i])) continue;
      b.off = off;
      setText(b, false, true);
    }
  }

  function makeBoard(f) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.key = f.key;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 0;   // no pixels until it's on screen (a new canvas is 300x150 otherwise)
    cv.className = 'flapc';
    cv.style.cssText = `${BEZEL};aspect-ratio:${size === 'board' || !TILES[size] ? 'var(--ar,2)' : size === 'zoom' ? `var(--zar,${AR})` : AR}`;
    el.append(cv);
    const b = { key: f.key, f, L: lay(f), vis: io ? undefined : true, el, cv, x: cv.getContext('2d'), g: null, dpr: 1, font: '', look, capH: 0, stem: 0, tiles: [], active: new Set(), img: null, logoFor: null };
    cv._board = b;
    el._board = b;
    setFrame(b);
    restart(b);
    // tiles start blank and flip to their characters
    for (let row = 0; row < NR; row++) {
      for (let k = 0; k < NC; k++) b.tiles.push({ row, k, kind: 'ch', c: ' ', tgt: ' ', from: ' ', t0: 0, n: 0, next: 0, i: 0, paint: null });
    }
    for (const t of blockTiles(b)) t.kind = 'logo';
    return b;
  }

  // Every rotateS seconds the bottom row flips to the next chosen kind, as in the matrix.
  function swapPhase() {
    phase = (phase + 1) % 12;
    for (const b of cards.values()) {
      const tint = look2(b.L);
      b.L = lay(b.f);
      if (look2(b.L) !== tint) paintAll(b);
      restart(b);
      setText(b, false);
    }
  }

  return {
    update(flights) {
      if (!alive) return;
      const keep = new Set(), fresh = [];
      let prev = null;
      for (const f of flights) {
        keep.add(f.key);
        let b = cards.get(f.key);
        const isNew = !b;
        if (isNew) {
          b = makeBoard(f);
          cards.set(f.key, b);
        }
        // keep DOM order = model order, moving only cards that are out of place
        if (prev ? b.el.previousElementSibling !== prev : container.firstElementChild !== b.el) {
          if (prev) prev.after(b.el); else container.prepend(b.el);
        }
        prev = b.el;
        if (isNew) fresh.push(b);
        else {
          b.f = f;
          const L = lay(f);
          const logoChanged = L.logo !== b.L.logo, colourChanged = L.colour !== b.L.colour, tintChanged = look2(L) !== look2(b.L);
          b.L = L;
          setFrame(b);
          if (tintChanged) paintAll(b);
          restart(b);
          if (logoChanged) watchLogo(b);
          else if (colourChanged && !b.img) colourBlock(b);
          setText(b, false);
        }
      }
      size(fresh);
      for (const b of fresh) {
        ro?.observe(b.cv);
        io?.observe(b.el);
        watchLogo(b);
        setText(b, true);
      }
      for (const [key, b] of cards) {
        if (keep.has(key)) continue;
        drop(b);
        cards.delete(key);
      }
      scrolls();
    },
    // Settings changed: re-lay every board in place; turning the logo block
    // on or off turns its 12 tiles into logo tiles or blank character tiles.
    setProfile(p) {
      if (!alive) return;
      if (p.rotateS !== profile.rotateS) { clearInterval(timer); timer = rotate(p.rotateS); }
      profile = p;
      for (const b of cards.values()) {
        const was = b.L.block, tint = look2(b.L);
        b.L = lay(b.f);
        setFrame(b);
        if (look2(b.L) !== tint) paintAll(b);
        restart(b);
        if (b.L.block !== was) {
          for (const t of b.tiles) {
            if (t.row >= 3 || t.k >= 4) continue;
            b.active.delete(t);
            Object.assign(t, b.L.block ? { kind: 'logo', c: false } : { kind: 'ch', c: ' ', tgt: ' ' }, { t0: 0, n: 0 });
            drawTile(b, t, 0);
          }
          watchLogo(b);
        } else if (b.L.logo !== b.logoFor) watchLogo(b);
        setText(b, false);
      }
      scrolls();
    },
    unmount() {
      alive = false;
      if (timer) clearInterval(timer);
      if (ticker) clearInterval(ticker);
      timer = 0; ticker = 0;
      ro?.disconnect();
      io?.disconnect();
      for (const b of cards.values()) drop(b);
      cards.clear();
      mounts.delete(me);
      if (!ACTIVE.size && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
  };

  function drop(b) {
    ro?.unobserve(b.cv);
    io?.unobserve(b.el);
    b.active.clear();
    ACTIVE.delete(b);
    b.el.remove();
    b.cv.width = b.cv.height = 0;   // let go of its memory now (iPhone Safari caps canvas memory; see matrix.js drop)
  }
}

// One row of character tiles (the ticker): the same tiles, drum and shared
// loop as the boards. show(text, tint) flips each tile whose character
// changed; text is already drum-safe and cut to `cols` (ticker.js).
export function mountFlapRow(container, { cols = 32 } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'flapc';
  cv.style.cssText = `display:block;width:100%;aspect-ratio:${cols * 0.66};border-radius:6px;background:linear-gradient(#18191c,#0f1012);box-shadow:0 0 0 1px #2c2e33,0 0 0 4px #0b0b0d`;
  container.append(cv);
  const b = { key: 'ticker', L: { tint: [null] }, cv, x: cv.getContext('2d'), g: null, dpr: 1, font: '', look: { weight: WEIGHT, width: WIDTH }, fit: new Map(), capH: 0, stem: 0, tiles: [], active: new Set(), img: null };
  for (let k = 0; k < cols; k++) b.tiles.push({ row: 0, k, kind: 'ch', c: ' ', tgt: ' ', from: ' ', t0: 0, n: 0, next: 0, i: 0, paint: null });
  function fitCanvas() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h || (w === cv.width && h === cv.height)) return;
    cv.width = w; cv.height = h; b.dpr = dpr;
    b.g = geom(w, h, cols, 1);
    b.g.px = Math.max(b.g.px, h * 0.12);   // a thin row: keep the side margin near the top/bottom one
    b.g.tw = (w - 2 * b.g.px - (cols - 1) * b.g.gx) / cols;
    setFont(b);
    paintAll(b);
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fitCanvas) : null;
  ro?.observe(cv);
  fitCanvas();
  let first = true;
  return {
    show(text, tint = null) {
      if (tint !== b.L.tint[0]) { b.L.tint = [tint]; paintAll(b); }
      const row = [...String(text || '')].slice(0, cols);
      while (row.length < cols) row.push(' ');
      for (const t of b.tiles) {
        const tgt = DRUM.includes(row[t.k]) ? row[t.k] : ' ';
        if (tgt !== t.tgt) spin(b, t, tgt, (first ? START : 0) + t.k * COL_GAP + Math.random() * JITTER);
      }
      first = false;
    },
    unmount() {
      ro?.disconnect();
      b.active.clear();
      ACTIVE.delete(b);
      if (!ACTIVE.size && raf) { cancelAnimationFrame(raf); raf = 0; }
      cv.remove();
    },
  };
}

// A free grid of split-flap tiles for patterns (the show-off mockup): set(row, col, v, delay) sends a tile to a character or to a
// colour (COLS' keys: r o y g b v w), flipping there through a few random faces of its kind, with the boards' timing and sound.
export const PATTERN_COLOURS = Object.keys(COLS);
export function mountFlapGrid(container, { cols = 32, rows = 10 } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'flapc';
  cv.style.cssText = `${BEZEL};aspect-ratio:${(cols * 0.66) / (rows * 1.1)}`;
  container.append(cv);
  const b = { key: 'grid', L: { tint: [] }, cv, x: cv.getContext('2d'), g: null, dpr: 1, font: '', look: { weight: WEIGHT, width: WIDTH }, fit: new Map(), capH: 0, stem: 0, tiles: [], active: new Set(), img: null };
  for (let row = 0; row < rows; row++) for (let k = 0; k < cols; k++) b.tiles.push({ row, k, kind: 'mix', c: ' ', tgt: ' ', from: ' ', t0: 0, n: 0, next: 0, i: 0, paint: null });
  function fitCanvas() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h || (w === cv.width && h === cv.height)) return;
    cv.width = w; cv.height = h; b.dpr = dpr;
    b.g = geom(w, h, cols, rows);
    setFont(b);
    paintAll(b);
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fitCanvas) : null;
  ro?.observe(cv);
  fitCanvas();
  const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'];
  return {
    cols, rows,
    // v: a character, a colour key, or ' '; steps: flaps on the way (a few random faces of the same kind first)
    // pool: the faces flipped through on the way (default: letters, or colours for a colour)
    // ink: the letters' colour on this tile (INKS' keys), kept until changed
    set(row, k, v, delay = 0, steps = 3 + (Math.random() * 3 | 0), pool = null, ink) {
      const t = b.tiles[row * cols + k];
      if (!t) return;
      if (ink !== undefined && ink !== t.ink) { t.ink = ink; if (t.tgt === v) { drawTile(b, t, 0); return; } }
      if (t.tgt === v) return;
      t.tgt = v;
      if (reduced()) { t.c = v; t.n = 0; t.t0 = 0; drawTile(b, t, 0); return; }
      pool ||= COLS[v] ? PATTERN_COLOURS : LETTERS;
      const seq = [];
      for (let i = 1; i < steps; i++) seq.push(pool[Math.random() * pool.length | 0]);
      seq.push(v);
      t.seq = seq;
      queue(b, t, seq.length, delay);
    },
    // a tile's letter colour only (no flip)
    ink(row, k, ink) { const t = b.tiles[row * cols + k]; if (t && t.ink !== ink) { t.ink = ink; if (b.g) drawTile(b, t, performance.now()); } },
    resetInk() { for (const t of b.tiles) t.ink = undefined; if (b.g) paintAll(b); },
    unmount() { ro?.disconnect(); b.active.clear(); ACTIVE.delete(b); cv.remove(); },
  };
}
