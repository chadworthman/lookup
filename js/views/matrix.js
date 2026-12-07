// Matrix renderer: draws matrixLayout() on an LED panel (128x64 dots in every mode), one canvas per card,
// one pixel a dot, under a shared dot-grille image. It only draws; every word and choice comes from the layout.
//
// Drawing is incremental: each card keeps the dots it has drawn, and a frame
// repaints only dots that differ from what should be shown. The first-load
// type-in lights a few new dots per frame instead of repainting the grid.
// One animation loop and one phase timer serve every card; unmount stops both.
import { glyph, ADVANCE } from '../font.js';
import { logoDots } from '../logo.js';
import { matrixLayout, PANEL } from './matrix-dm.js';
import { scrollAt, onScreen } from './card.js';
import { DEFAULT_PREFS } from '../prefs.js';

const PER = 14;            // ms per letter in the type-in
const STAGGER = 120;       // ms between cards starting their type-in
const LOGO_STEPS = 10;     // the logo wipes in 3 columns a step, before the text
const LOGO_WAIT = 1000;    // a card's type-in waits this long for its logo at most
const SCROLL_MS = 300;     // the bottom row scrolls over this long
const ROWS = 9;            // the bottom row swaps in a window from its top - 1, 9 rows deep
const DOT_MS = 40;         // a line too long for its slot scrolls one dot column per 40 ms

const BG = '#0b0c0e', UNLIT_RGB = [19, 20, 23];   // a shade under the old unlit grey: its dots are now as big as lit ones
const RGB = { white: [225, 232, 255], amber: [255, 170, 60], cyan: [110, 210, 255], red: [255, 74, 61], warn: [255, 176, 46] };
// the panel's frame by the layout's alert (a 'maybe' diversion: a fainter amber)
const FRAME = { emergency: '#ff4a3d', diverting: '#ffb02e', maybe: '#ffb02e88' };
function setFrame(c) {
  if (c.frame === c.L.frame) return;
  c.frame = c.L.frame;
  c.cv.style.boxShadow = `0 0 0 6px ${FRAME[c.frame] || '#17191d'},0 8px 22px #0006`;
}
const RING = [150, 160, 175], BAR_DIM = [70, 60, 45], MARK = [255, 200, 120];

// The dot grille for a card shown w x h device pixels: the panel's background with a round hole a dot, each
// hole ringed by a faint fringe (22% through, as the glow was) so a lit dot glows its own colour. One PNG per
// size, as a data URL: the browser decodes it once and every card of that size shares it.
const grilles = new Map();
function grille(w, h, W, H) {
  const k = `${w}x${h}`;
  let u = grilles.get(k);
  if (u) return u;
  const g = document.createElement('canvas');
  g.width = w; g.height = h;
  const x = g.getContext('2d'), q = w / W, p = h / H, rad = Math.min(p, q) * 0.36;
  x.fillStyle = BG;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-out';
  for (const [r, a] of [[rad * 1.45, 0.22], [rad, 1]]) {
    x.fillStyle = `rgba(0,0,0,${a})`;
    x.beginPath();
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const cx = (i + 0.5) * q, cy = (j + 0.5) * p; x.moveTo(cx + r, cy); x.arc(cx, cy, r, 0, 7); }
    x.fill();
  }
  u = g.toDataURL();
  g.width = g.height = 0;
  if (grilles.size > 3) grilles.delete(grilles.keys().next().value);
  grilles.set(k, u);
  return u;
}

const mounts = new Set();
// Pending animation frames and timers across every mounted matrix (a perf
// probe asserts this is 0 after unmount: nothing runs in the background).
export function matrixActive() {
  let n = 0;
  for (const m of mounts) n += m.active();
  return n;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => (t >= 1 ? 1 : 1 - (1 - t) * (1 - t) * (1 - t));
const same = (a, b) => a === b || (a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);

// Lays a card's layout into a dot buffer. step[i] is the type-in step at which
// dot i lights. scroll = {from: run, o: 0..ROWS} draws the bottom row mid-swap.
// c.off[i] > 0: run i (too long for its slot) is drawn whole, that many dots
// to the left, clipped to its slot.
function compose(c, scroll) {
  const L = c.L, { W, H, N } = c;
  const buf = new Array(N).fill(null);
  const step = new Int32Array(N);
  const put = (x, y, rgb, s, top = 0, bot = H - 1, l = 0, r = W - 1) => {
    if (x < l || x > r || y < top || y > bot) return;
    buf[y * W + x] = rgb;
    step[y * W + x] = s;
  };
  let k = LOGO_STEPS;   // letters are numbered after the logo wipe
  const text = (s, x, y, rgb, top, bot, letters = true, l, r) => {
    for (const ch of s) {
      const sn = ch === ' ' ? k : letters ? k++ : 0;
      glyph(ch).forEach((col, i) => { for (let b = 0; b < 8; b++) if (col >> b & 1) put(x + i, y + b, rgb, sn, top, bot, l, r); });
      x += ADVANCE;
    }
  };
  const run = (u, i, top, bot) => {
    const o = c.off && c.off[i];
    if (o > 0) text(u.full, u.x - o, u.y, RGB[u.colour], top, bot, false, u.x, u.x + u.n * ADVANCE - 2);
    else text(u.text, u.x, u.y, RGB[u.colour], top, bot);
  };

  // Logo: 30x30 dots at (1,2). While it is loading the area stays dark;
  // if it failed, or the layout has none, the code sits in a dotted ring.
  const ringText = L.logo ? (c.logoPx === null ? L.logo : null) : L.ring;
  if (L.logo && c.logoPx) {
    c.logoPx.forEach((rgb, i) => rgb && put(1 + i % 30, 2 + (i / 30 | 0), rgb, (i % 30) / 3 | 0));
  } else if (ringText != null) {
    const cx = 16, cy = 17;
    for (let a = 0; a < 360; a += 6) {
      put(Math.round(cx + 13 * Math.cos(a * Math.PI / 180)), Math.round(cy + 13 * Math.sin(a * Math.PI / 180)), RING, a / 36 | 0);
    }
    const code = ringText.slice(0, 3);
    const save = k; k = 0;
    text(code, cx - code.length * 3 + 1, cy - 3, RGB.white);
    k = save;
  }

  const runs = L.runs;
  for (let i = 0; i < runs.length - 1; i++) run(runs[i], i);
  const last = runs[runs.length - 1];
  if (scroll) {
    // old row slides up out of the window while the new one rises into it
    const top = last.y - 1, bot = top + ROWS;
    text(scroll.from.text, scroll.from.x, scroll.from.y - scroll.o, RGB[scroll.from.colour], top, bot, false);
    text(last.text, last.x, last.y + ROWS - scroll.o, RGB[last.colour], top, bot, false);
  } else {
    run(last, runs.length - 1);
  }

  // Progress bar draws along after the text, 4 dots a step.
  if (L.bar) {
    const { x0, x1, y, p } = L.bar;
    const xe = x0 + Math.round((x1 - x0) * Math.min(1, Math.max(0, p)));
    for (let x = x0; x <= x1; x++) put(x, y, x <= xe ? RGB.amber : BAR_DIM, k + ((x - x0) >> 2));
    put(xe, y - 1, MARK, k + ((xe - x0) >> 2));
    put(xe, y + 1, MARK, k + ((xe - x0) >> 2));
  }
  return { buf, step };
}

// size: 'board' (the grid) or 'zoom' (one full-screen card on the bigger panel)
export function mountMatrix(container, { typeIn = true, profile = DEFAULT_PREFS.board, size = 'board' } = {}) {
  const cards = new Map();   // key -> card
  const [W, H] = PANEL[size] || PANEL.board, N = W * H;
  let raf = 0, timer = 0, ticker = 0, phase = 0, first = typeIn, t0 = 0, alive = true;
  const lay = (f) => matrixLayout(f, phase, profile, size);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
  // only cards on screen scroll their long lines
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => {
    for (const e of es) {
      const c = e.target._card;
      if (!c) continue;
      c.vis = e.isIntersecting;
      if (c.vis && c.stale) { c.stale = false; if (c.unpainted) { c.unpainted = false; fitCanvas(c); paintAll(c); } c.dirty = true; kick(); }
    }
    scrolls();
  }) : null;

  const me = { active: () => (raf ? 1 : 0) + (timer ? 1 : 0) + (ticker ? 1 : 0) };
  mounts.add(me);
  // the bottom row's rotation; 0 s: none (no timer)
  const rotate = (sec) => (sec > 0 ? setInterval(swapPhase, sec * 1000) : 0);
  timer = rotate(profile.rotateS);

  // ---- painting ----------------------------------------------------------
  // The card's canvas is the panel itself, one pixel a dot (128x64: 32 KB), scaled up without smoothing; a
  // dot grille laid over it (one image per display size, shared by every card) turns the pixels into round
  // dots. fitCanvas only picks the grille for the card's size on screen.
  function fitCanvas(c, r = c.cv.getBoundingClientRect()) {
    const dpr = globalThis.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr) || Math.round((w * H) / W);
    if (!w || `${w}x${h}` === c.gk) return false;
    c.gk = `${w}x${h}`;
    c.gr.style.backgroundImage = `url(${grille(w, h, W, H)})`;
    c.p = 1;
    return true;
  }
  function px(c, i) {
    const rgb = c.drawn[i] || UNLIT_RGB, d = c.img.data, o = i * 4;
    d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255;
  }
  function paintAll(c) {
    if (!c.p) return;
    for (let i = 0; i < N; i++) px(c, i);
    c.x.putImageData(c.img, 0, 0);
  }
  // Repaints the dots that changed (from c.drawn).
  function paintCells(c, changed) {
    if (!changed.length || !c.p) return;
    for (const i of changed) px(c, i);
    c.x.putImageData(c.img, 0, 0);
  }
  // Brings the canvas to `buf`, touching only dots that differ.
  function sync(c, buf) {
    const changed = [];
    for (let i = 0; i < N; i++) if (!same(c.drawn[i], buf[i])) { c.drawn[i] = buf[i]; changed.push(i); }
    paintCells(c, changed);
  }

  // ---- animation loop ------------------------------------------------------
  function kick() { if (!raf && alive) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    if (!t0) t0 = now;
    let more = false;
    for (const c of cards.values()) {
      // a card off screen (or sized off screen and not yet seen) doesn't animate: it's drawn as it stands when it comes into view
      if (c.vis === false || c.unpainted) {
        if (c.typing || c.scroll || c.dirty) { c.typing = null; c.scroll = null; c.dirty = false; c.stale = true; }
        continue;
      }
      if (c.typing) more = typeStep(c, now) || more;
      else if (c.scroll) more = scrollStep(c, now) || more;
      else if (c.dirty) { c.dirty = false; sync(c, compose(c).buf); }
    }
    if (more) kick();
  }
  // Lights the dots whose step has come since the last frame (no clearing:
  // they were dark). At the end, a sync settles anything that changed meanwhile.
  function typeStep(c, now) {
    const T = c.typing;
    if (!T.started) {
      const due = t0 + T.delay;
      if (now < due || (c.logoPx === undefined && now < due + LOGO_WAIT)) return true;
      T.started = now;
    }
    if (c.dirty || !T.order) {
      // (re)build what to light, in order; dots already lit are skipped
      c.dirty = false;
      const { buf, step } = compose(c);
      // the text changed mid type-in: put out lit dots that aren't in the new text, so old and new never overlap
      if (T.order) sync(c, c.drawn.map((d, i) => (same(d, buf[i]) ? d : null)));
      T.buf = buf;
      T.order = [];
      for (let i = 0; i < N; i++) if (buf[i]) T.order.push(i);
      T.order.sort((a, b) => step[a] - step[b]);
      T.step = step;
      T.at = 0;
      T.max = T.order.length ? step[T.order[T.order.length - 1]] : 0;
    }
    const n = (now - T.started) / PER | 0;
    const fresh = [];
    while (T.at < T.order.length && T.step[T.order[T.at]] <= n) {
      const i = T.order[T.at++];
      if (!same(c.drawn[i], T.buf[i])) { c.drawn[i] = T.buf[i]; fresh.push(i); }
    }
    paintCells(c, fresh);
    if (n < T.max) return true;
    c.typing = null;
    sync(c, compose(c).buf);
    return false;
  }
  function scrollStep(c, now) {
    const S = c.scroll;
    if (!S.t0) S.t0 = now;
    const o = Math.round(ROWS * ease((now - S.t0) / SCROLL_MS));
    if (o !== S.o) { S.o = o; sync(c, compose(c, S).buf); }
    if (o < ROWS) return true;
    c.scroll = null;
    sync(c, compose(c).buf);
    return false;
  }

  // ---- long lines -----------------------------------------------------------
  // Call after every new layout: a run whose text changed goes back to the
  // start of its scroll (its clock restarts); the others carry on.
  function restart(c, now = performance.now()) {
    // keep a run's scroll position only while it is the same text and still too long for its slot (a profile change can make it fit)
    const same = c.L.runs.map((u, i) => !!(c.prev && c.prev[i] === u.full && u.over && c.pw && c.pw[i] === u.width));
    c.st = c.L.runs.map((u, i) => (same[i] ? c.st[i] : now));
    c.off = c.L.runs.map((u, i) => (same[i] ? c.off[i] : 0));
    c.prev = c.L.runs.map((u) => u.full);
    c.pw = c.L.runs.map((u) => u.width);
  }
  const scrolling = (c) => c.vis && c.L.runs.some((u) => u.over);
  // One 40 ms ticker serves every card, running only while one on screen has a long line.
  function scrolls() {
    const want = alive && !reduced() && [...cards.values()].some(scrolling);
    if (want && !ticker) ticker = setInterval(scrollTick, DOT_MS);
    else if (!want && ticker) { clearInterval(ticker); ticker = 0; }
  }
  function scrollTick() {
    const now = performance.now();
    for (const c of cards.values()) {
      if (!scrolling(c) || c.typing || c.scroll) continue;
      const off = c.L.runs.map((u, i) => (u.over ? scrollAt(now - c.st[i], (u.full.length - u.n) * ADVANCE, DOT_MS) : 0));
      if (c.off && off.every((o, i) => o === c.off[i])) continue;
      c.off = off;
      sync(c, compose(c).buf);
    }
  }
  // Every rotateS seconds the bottom row moves to the next chosen kind (cards with one kind stay put).
  function swapPhase() {
    phase = (phase + 1) % 12;   // 12: a multiple of every kind count (1-4)
    const still = reduced();
    for (const c of cards.values()) {
      const from = c.L.runs[c.L.runs.length - 1];
      c.L = lay(c.f);
      restart(c);
      const to = c.L.runs[c.L.runs.length - 1];
      if (from.text === to.text && from.colour === to.colour) continue;
      if (c.typing || still) c.dirty = true;
      else c.scroll = { from, o: -1, t0: 0 };
    }
    kick();
    scrolls();
  }

  // Sizes and paints the cards on screen (every rect read before any canvas changes, so one layout for them
  // all). One off screen gets no canvas memory until the observer brings it into view: a busy airport's
  // 30-40 cards at an iPhone's 3x are ~100 MB of canvas, and only five or so are ever on screen.
  function size(cs) {
    const rs = cs.map((c) => c.cv.getBoundingClientRect());
    cs.forEach((c, i) => {
      if (c.vis === false || !onScreen(rs[i])) { c.unpainted = true; c.stale = true; return; }
      if (fitCanvas(c, rs[i]) || c.unpainted) { c.unpainted = false; paintAll(c); }
    });
  }
  function onResize(entries) { size(entries.map((e) => e.target._card).filter(Boolean)); }

  // ---- cards ---------------------------------------------------------------
  // A card leaving lets go of its canvas's memory now, not whenever the collector runs: iPhone Safari
  // caps canvas memory, and a view switch's ~100 MB of old cards piled up past it and froze the page.
  function drop(c) { c.el.remove(); c.cv.width = c.cv.height = 0; }
  function makeCard(f, idx) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.key = f.key;
    const cv = document.createElement('canvas'), gr = document.createElement('div');
    const ar = `aspect-ratio:${size === 'board' || !PANEL[size] ? 'var(--ar,2)' : size === 'zoom' ? `var(--zar,${W / H})` : `${W}/${H}`}`;
    cv.width = W; cv.height = H;
    cv.style.cssText = `display:block;width:100%;${ar};background:#0b0c0e;border-radius:6px;box-shadow:0 0 0 6px #17191d,0 8px 22px #0006;image-rendering:pixelated`;
    gr.style.cssText = `position:absolute;left:0;top:0;width:100%;${ar};border-radius:6px;pointer-events:none;background:0 0/100% 100% no-repeat`;
    el.append(cv, gr);
    const c = { W, H, N, f, L: lay(f), el, cv, gr, x: cv.getContext('2d'), img: new ImageData(W, H), p: 0, drawn: new Array(N).fill(null), logoPx: undefined, typing: null, scroll: null, dirty: false, vis: io ? undefined : true };
    cv._card = c;
    el._card = c;
    setFrame(c);
    restart(c);
    io?.observe(el);
    watchLogo(c);
    if (first && !reduced()) c.typing = { delay: idx * STAGGER, started: 0 };
    else c.dirty = true;
    return c;
  }
  function watchLogo(c) {
    const want = c.L.logo;
    c.logoFor = want;
    c.logoPx = want ? undefined : null;
    if (!want) return;
    logoDots(want).then((px) => {
      if (!alive || c.logoFor !== want || !cards.has(c.f.key)) return;
      c.logoPx = px;
      c.dirty = true;
      kick();
    });
  }

  return {
    update(flights) {
      if (!alive) return;
      const keep = new Set(), fresh = [];
      let prev = null;
      flights.forEach((f, idx) => {
        keep.add(f.key);
        let c = cards.get(f.key);
        if (!c) {
          c = makeCard(f, idx);
          cards.set(f.key, c);
        } else {
          c.f = f;
          const L = lay(f);
          if (JSON.stringify(L) !== JSON.stringify(c.L)) {
            const logoChanged = L.logo !== c.L.logo;
            c.L = L;
            restart(c);
            if (logoChanged) watchLogo(c);
            c.dirty = true;
          }
        }
        // keep DOM order = model order, moving only cards that are out of place
        if (prev ? c.el.previousElementSibling !== prev : container.firstElementChild !== c.el) {
          if (prev) prev.after(c.el); else container.prepend(c.el);
        }
        setFrame(c);
        if (!c.p) fresh.push(c);
        prev = c.el;
      });
      size(fresh);
      for (const c of fresh) ro?.observe(c.cv);
      for (const [key, c] of cards) {
        if (keep.has(key)) continue;
        ro?.unobserve(c.cv);
        io?.unobserve(c.el);
        drop(c);
        cards.delete(key);
      }
      if (flights.length) first = false;   // later updates never replay the type-in
      kick();
      scrolls();
    },
    // Settings changed: re-lay every card in place (no type-in), and re-time the rotation.
    setProfile(p) {
      if (!alive) return;
      if (p.rotateS !== profile.rotateS) { clearInterval(timer); timer = rotate(p.rotateS); }
      profile = p;
      for (const c of cards.values()) {
        const L = lay(c.f);
        const logoChanged = L.logo !== c.L.logo;
        c.L = L;
        restart(c);
        c.scroll = null;
        if (logoChanged) watchLogo(c);
        c.dirty = true;
      }
      kick();
      scrolls();
    },
    unmount() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      if (timer) clearInterval(timer);
      if (ticker) clearInterval(ticker);
      raf = 0; timer = 0; ticker = 0;
      ro?.disconnect();
      io?.disconnect();
      for (const c of cards.values()) drop(c);
      cards.clear();
      mounts.delete(me);
    },
  };
}
