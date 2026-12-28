// Ticker renderer: the one-line strip along the bottom. It only draws the
// model's tickerItems() ({kind, text, alert}); every word comes from there.
// Matrix mode: an LED strip scrolling right to left a dot column at a time
// (one canvas, the 5x7 font, alert colours). Flap mode: a 32-tile row that
// flips to the next item every few seconds (the flap engine's tiles and loop).
// Only the active mode's strip exists; hover pauses it; reduced motion steps
// item by item instead of scrolling. Loaded after first paint.
import { glyph, ADVANCE } from '../font.js';

const DOTS_S = { slow: 18, medium: 28, fast: 42 };   // matrix scroll, dot columns a second
const STEP_S = { slow: 8, medium: 5, fast: 3 };      // flap (and reduced motion): seconds an item shows
// sizes: the LED strip's height scale, and how many flap tiles fit across (fewer: bigger tiles)
export const TICKER_SCALE = { small: 0.8, medium: 1, large: 1.3 };
const FLAP_COLS_BY = { small: 40, medium: 32, large: 24 };
let FLAP_COLS = 32;
const R = 10;                                        // dot rows: a margin, 8 for the glyph (descender too), a margin
const GAP = 5;                                       // characters between items, a dim dot in the middle
const BG = '#0b0c0e', UNLIT = '#17191c';
const RGB = { white: [225, 232, 255], amber: [255, 170, 60], red: [255, 74, 61], warn: [255, 176, 46], dim: [90, 96, 110] };
const colourOf = (it) => (it.alert === 'emergency' ? 'red' : it.alert ? 'warn' : it.kind === 'followed' ? 'amber' : 'white');
const TINT = { emergency: 'red', diverting: 'amber', maybe: 'amber' };
// Slava Ukraini (as on wxtop): the flag's blue and gold, the flag 9 dots wide
const UA = ['94,168,242', '255,215,0'], UA_FLAG_W = 9;

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Pure: a text cut into pages of at most n characters, at spaces where it can.
export function pages(text, n) {
  const out = [];
  let line = '';
  for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
    for (let word = w; word;) {
      const room = line ? n - line.length - 1 : n;
      if (word.length <= room) { line = line ? `${line} ${word}` : word; word = ''; }
      else if (!line) { out.push(word.slice(0, n)); word = word.slice(n); }
      else { out.push(line); line = ''; }
    }
  }
  if (line) out.push(line);
  return out;
}
// Flap tiles show upper case, without apostrophes (as the boards do).
const drumText = (s) => String(s).toUpperCase().replace(/['’]/g, '');

export function mountTicker(el, { mode = 'matrix', speed = 'medium', size = 'medium' } = {}) {
  let items = [], strip = null, held = false, alive = true, hover = false, my = 0, cur = null;
  el.onpointerenter = (e) => { if (e.pointerType === 'mouse') { hover = true; strip?.sync(); } };
  el.onpointerleave = () => { if (hover) { hover = false; strip?.sync(); } };
  // nothing runs while a card is full screen, the tab is hidden, or a mouse rests on it
  const stopped = () => held || hover || (typeof document !== 'undefined' && document.hidden);
  const onVis = () => strip?.sync();
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const onMotion = () => strip?.motion();
  document.addEventListener('visibilitychange', onVis);
  mq?.addEventListener?.('change', onMotion);
  // the strip's size: CSS reads --tks (LED height) and --tkar (the flap row's width / height)
  function sized(s) {
    size = TICKER_SCALE[s] ? s : 'medium';
    FLAP_COLS = FLAP_COLS_BY[size];
    el.style.setProperty('--tks', TICKER_SCALE[size]);
    el.style.setProperty('--tkar', (FLAP_COLS * 0.66).toFixed(2));
  }
  sized(size);

  async function mount(m) {
    const n = ++my;
    strip?.unmount();
    strip = null;
    el.replaceChildren();
    cur = m;
    el.dataset.mode = m;
    const s = m === 'sky' ? plainStrip(el) : m === 'flap' ? flapStrip(el, await import('./flap.js')) : matrixStrip(el);
    if (n !== my || !alive) { s.unmount(); return; }
    strip = s;
    strip.update();
  }

  // ---- matrix: an LED strip -------------------------------------------------
  function matrixStrip(box) {
    const cv = document.createElement('canvas');
    cv.style.cssText = 'display:block;width:100%;height:100%';
    box.append(cv);
    const x = cv.getContext('2d');
    let p = 0, W = 0, bg = null, raf = 0, timer = 0, pos = 0, last = 0, drawnAt = NaN;
    let segs = [], next = 0, step = -1, alertKey = '';   // segs: [{x0, w, img}] in dot columns along the stream
    // A text's dots on a canvas of their own. uk: the Ukrainian flag in dots before it, and its letters alternating the
    // flag's blue and gold (as wxtop's ticker); otherwise every dot rgb.
    const sprite = (text, rgb, uk = false) => {
      const lead = uk ? UA_FLAG_W + 2 : 0;
      const cols = lead + [...text].length * ADVANCE;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(cols * p));
      c.height = Math.ceil(R * p);
      const g = c.getContext('2d'), rad = p * 0.36, groups = new Map();
      const add = (key, dx, b) => { const l = groups.get(key); if (l) l.push(dx, b); else groups.set(key, [dx, b]); };
      if (uk) for (let i = 0; i < UA_FLAG_W; i++) for (let b = 0; b < 8; b++) add(UA[b < 4 ? 0 : 1], i, b);
      let cx = lead;
      [...text].forEach((ch, k) => {
        const key = uk ? UA[k % 2] : rgb;
        glyph(ch).forEach((col, i) => { for (let b = 0; b < 8; b++) if (col >> b & 1) add(key, cx + i, b); });
        cx += ADVANCE;
      });
      for (const pass of [0, 1]) {
        for (const [key, l] of groups) {
          g.fillStyle = pass ? `rgb(${key})` : `rgba(${key},.22)`;
          g.beginPath();
          const r = pass ? rad : rad * 1.55;
          for (let j = 0; j < l.length; j += 2) { const px = (l[j] + 0.5) * p, py = (1 + l[j + 1] + 0.5) * p; g.moveTo(px + r, py); g.arc(px, py, r, 0, 7); }
          g.fill();
        }
      }
      return { img: c, w: cols };
    };
    function fit() {
      const r = cv.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1;
      const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (!w || !h || (w === cv.width && h === cv.height)) return false;
      cv.width = w; cv.height = h;
      p = h / R;
      W = Math.ceil(w / p);
      bg = document.createElement('canvas');
      bg.width = w; bg.height = h;
      const g = bg.getContext('2d');
      g.fillStyle = BG;
      g.fillRect(0, 0, w, h);
      g.fillStyle = UNLIT;
      g.beginPath();
      for (let j = 0; j < R; j++) for (let i = 0; i < W; i++) { const cx = (i + 0.5) * p, cy = (j + 0.5) * p; g.moveTo(cx + p * 0.29, cy); g.arc(cx, cy, p * 0.29, 0, 7); }
      g.fill();
      for (const s of segs) Object.assign(s, sprite(s.text, s.rgb, s.uk));   // the dots' size changed
      drawnAt = NaN;
      return true;
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (fit()) draw(); }) : null;
    ro?.observe(cv);
    fit();
    function draw() {
      if (!bg) return;
      x.drawImage(bg, 0, 0);
      for (const s of segs) {
        const sx = (s.x0 - Math.floor(pos)) * p;
        if (sx < cv.width && sx + s.img.width > 0) x.drawImage(s.img, Math.round(sx), 0);
      }
      drawnAt = Math.floor(pos);
    }
    // the next item onto the end of the stream (alerts lead every round)
    // Slava Ukraini once a round (after the last item), as on wxtop's ticker
    const UKRAINE = { kind: 'ukraine', text: 'Slava Ukraini', alert: null };
    function append() {
      if (!items.length) return false;
      let it;
      if (next === items.length) { next = 0; it = UKRAINE; }
      else { if (next > items.length) next = 0; it = items[next++]; }
      const end = segs.length ? segs[segs.length - 1].end : Math.floor(pos) + W;
      const s = { text: it.text, rgb: RGB[colourOf(it)].join(','), x0: end, uk: it.kind === 'ukraine' };
      Object.assign(s, sprite(s.text, s.rgb, s.uk));
      const dot = sprite('·', RGB.dim.join(','));
      s.end = s.x0 + s.w + GAP * ADVANCE;
      segs.push(s, { text: '·', rgb: RGB.dim.join(','), x0: s.x0 + s.w + 2 * ADVANCE, end: s.end, ...dot });
      return true;
    }
    function frame(now) {
      raf = 0;
      if (!alive || reduced()) return;
      const dt = last ? Math.min(100, now - last) : 0;
      last = now;
      pos += (dt / 1000) * DOTS_S[speed];
      const at = Math.floor(pos);
      segs = segs.filter((s) => s.x0 + s.w > at);
      while ((segs.length ? segs[segs.length - 1].end : at) < at + W && append());
      if (at !== drawnAt) draw();
      if (segs.length) raf = requestAnimationFrame(frame);
      else { last = 0; draw(); }
    }
    // reduced motion: one page at a time, still
    function stepShow(advance = true) {
      const list = items.flatMap((it) => pages(it.text, Math.max(1, Math.floor((W - 2) / ADVANCE))).map((t) => ({ ...it, text: t })));
      if (!list.length) { segs = []; draw(); return; }
      if (advance || step < 0) step = (step + 1) % list.length;
      const it = list[step % list.length];
      segs = [{ x0: Math.floor(pos) + 1, text: it.text, rgb: RGB[colourOf(it)].join(','), uk: it.kind === 'ukraine', ...sprite(it.text, RGB[colourOf(it)].join(','), it.kind === 'ukraine') }];
      draw();
    }
    function halt() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (timer) { clearInterval(timer); timer = 0; }
    }
    function run() {
      if (!alive || stopped()) { halt(); return; }
      if (reduced()) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        if (!timer) { stepShow(false); timer = setInterval(stepShow, STEP_S[speed] * 1000); }
      } else {
        if (timer) { clearInterval(timer); timer = 0; segs = []; }
        if (!raf && items.length) { last = 0; raf = requestAnimationFrame(frame); }
      }
    }
    return {
      update() {
        // a new or changed alert goes out next
        const k = items.filter((i) => i.alert).map((i) => i.text).join('|');
        if (k !== alertKey) { alertKey = k; if (k) next = 0; }
        run();
      },
      sync: run,
      speed() { halt(); run(); },
      motion() { halt(); segs = []; step = -1; run(); },
      active: () => (raf ? 1 : 0) + (timer ? 1 : 0),
      unmount() {
        if (raf) cancelAnimationFrame(raf);
        if (timer) clearInterval(timer);
        raf = 0; timer = 0;
        ro?.disconnect();
        cv.remove();
      },
    };
  }

  // ---- sky: plain words, one item at a time, fading from one to the next -----
  function plainStrip(box) {
    const line = Object.assign(document.createElement('div'), { className: 'line' });
    box.append(line);
    let timer = 0, fade = 0, i = -1, alertKey = '';
    function advance() {
      const n = Math.max(12, Math.floor((box.clientWidth - 36) / (8.4 * TICKER_SCALE[size])));   // what fits across: a long line takes turns
      const list = items.flatMap((x) => pages(x.text, n).map((text) => ({ text, alert: x.alert })));
      if (!list.length) { line.textContent = ''; return; }
      i = (i + 1) % list.length;
      const it = list[i];
      line.classList.add('off');
      clearTimeout(fade);
      fade = setTimeout(() => { line.textContent = it.text; line.dataset.alert = it.alert || ''; line.classList.remove('off'); }, line.textContent ? 400 : 0);
    }
    function run() { clearInterval(timer); timer = stopped() ? 0 : setInterval(advance, STEP_S[speed] * 1000); }
    run();
    return {
      update() {
        const k = items.filter((it) => it.alert).map((it) => it.text).join('|');
        if (k !== alertKey) { alertKey = k; if (k) { i = -1; advance(); return; } }
        if (!line.textContent) advance();
      },
      sync: run, speed: run, motion() {},
      active: () => (timer ? 1 : 0),
      unmount() { clearInterval(timer); clearTimeout(fade); timer = 0; line.remove(); },
    };
  }

  // ---- flap: a row of tiles -------------------------------------------------
  function flapStrip(box, { mountFlapRow }) {
    const row = mountFlapRow(box, { cols: FLAP_COLS });
    let timer = 0, i = -1, shown = '', alertKey = '';
    const list = () => items.filter((it) => it.kind !== 'ukraine').flatMap((it) => pages(drumText(it.text), FLAP_COLS).map((t) => ({ t, tint: TINT[it.alert] || null })));
    function advance() {
      const L = list();
      if (!L.length) { if (shown) row.show(''); shown = ''; return; }
      i = (i + 1) % L.length;
      shown = L[i].t;
      row.show(L[i].t, L[i].tint);
    }
    function run() {
      if (timer) clearInterval(timer);
      timer = stopped() ? 0 : setInterval(advance, STEP_S[speed] * 1000);
    }
    run();
    return {
      update() {
        const k = items.filter((it) => it.alert).map((it) => it.text).join('|');
        if (k !== alertKey) { alertKey = k; if (k) { i = -1; advance(); return; } }
        if (!shown) advance();
      },
      sync: run,
      speed: run,
      motion() {},
      active: () => (timer ? 1 : 0),
      unmount() { if (timer) clearInterval(timer); timer = 0; row.unmount(); },
    };
  }

  mount(mode);
  return {
    update(next) {
      if (!alive) return;
      const key = (l) => l.map((i) => `${i.alert || ''}${i.kind}:${i.text}`).join('\n');
      if (key(next) === key(items)) return;
      items = next;
      strip?.update();
    },
    setMode(m) { if (alive && m !== cur) mount(m); },
    setSpeed(s) { if (s !== speed) { speed = s; strip?.speed(); } },
    // a new size: the LED strip refits by itself (it watches its size); the flap row is rebuilt with its new tile count
    setSize(s) { if (s === size) return; sized(s); if (alive && cur === 'flap') mount('flap'); },
    // full screen card open: nothing runs
    hold(on) { held = !!on; strip?.sync(); },
    active: () => (strip ? strip.active() : 0),
    unmount() {
      alive = false; my++;
      document.removeEventListener('visibilitychange', onVis);
      mq?.removeEventListener?.('change', onMotion);
      strip?.unmount(); strip = null; el.replaceChildren();
    },
  };
}
