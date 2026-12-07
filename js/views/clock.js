// The empty-sky clock: a big HH:MM with a blinking colon and a line under it ("SKIES CLEAR" / "BLOCKED" / "NO SIGNAL"),
// drawn as the current view draws: LED dots (amber digits, the 5x7 font under them) or split-flap tiles (the flap
// grid, flipping only the tiles that change). mountClock(box, mode) -> { setLabel(text), unmount() }.
import { glyph, ADVANCE } from '../font.js';
import { mountFlapGrid } from './flap.js';

// 5x7 digits, rows top to bottom
const DIG = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], 3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], 9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};
const hhmm = (d) => String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');

export function mountClock(box, mode) {
  let label = '', timer = 0;
  const wrap = document.createElement('div');
  wrap.className = 'clock';
  box.append(wrap);
  const view = mode === 'flap' ? flapClock(wrap) : ledClock(wrap);
  const tick = () => view.draw(new Date(), label);
  tick();
  timer = setInterval(tick, 250);   // the colon changes on the second; only what changed is redrawn / flipped
  return {
    setLabel(t) { if (t !== label) { label = t; tick(); } },
    unmount() { clearInterval(timer); view.unmount(); wrap.remove(); },
  };
}

// ---- LED: 72x36 dots (2:1, a card's shape); digits doubled (10x14), the label in the 5x7 font, the two centred -------------------------------
const W = 72, H = 36, OY = 5, BG = '#0b0c0e', UNLIT = '#17191c', AMBER = '255,170,60', DIM = '150,158,172';
function ledClock(wrap) {
  const cv = document.createElement('canvas');
  cv.style.cssText = `display:block;width:100%;aspect-ratio:${W}/${H};border-radius:8px;background:${BG}`;
  wrap.append(cv);
  const x = cv.getContext('2d');
  let key = '';
  function draw(d, label) {
    const r = cv.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1;
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    const k = `${hhmm(d)}${d.getSeconds() % 2}${label}${w}x${h}`;
    if (!w || k === key) return;
    key = k;
    cv.width = w; cv.height = h;
    const p = w / W, lit = new Map();
    const on = (cx, cy, rgb) => { const l = lit.get(rgb); if (l) l.push(cx, cy); else lit.set(rgb, [cx, cy]); };
    // digits at 10, 22, 40, 52 (2 dots apart, the colon in 34-35): 10 dots of margin each side
    [...hhmm(d)].forEach((n, i) => DIG[n].forEach((row, ry) => [...row].forEach((b, rx) => {
      if (b === '1') for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) on([10, 22, 40, 52][i] + rx * 2 + a, OY + 1 + ry * 2 + c, AMBER);
    })));
    if (d.getSeconds() % 2 === 0) for (const cy of [5, 6, 10, 11]) { on(34, OY + cy, AMBER); on(35, OY + cy, AMBER); }
    const chars = [...label.toUpperCase()].slice(0, 12), x0 = Math.floor((W - chars.length * ADVANCE + 1) / 2);
    chars.forEach((ch, i) => glyph(ch).forEach((col, gx) => { for (let b = 0; b < 8; b++) if (col >> b & 1) on(x0 + i * ADVANCE + gx, OY + 17 + b, DIM); }));
    x.fillStyle = BG; x.fillRect(0, 0, w, h);
    const rad = p * 0.36, dot = (fill, list) => {
      x.fillStyle = fill; x.beginPath();
      for (let j = 0; j < list.length; j += 2) { const px = (list[j] + 0.5) * p, py = (list[j + 1] + 0.5) * p; x.moveTo(px + rad, py); x.arc(px, py, rad, 0, 7); }
      x.fill();
    };
    const all = [];
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) all.push(cx, cy);
    dot(UNLIT, all);   // one fill for the unlit field, one per colour for the lit dots
    for (const [rgb, l] of lit) dot(`rgb(${rgb})`, l);
  }
  return { draw, unmount() { cv.remove(); } };
}

// ---- split-flap: 32x10 tiles; digits as white tiles in rows 1-7, the label in letters on row 9 -------------
function flapClock(wrap) {
  const COLS = 32, MONO = [' ', 'w'];
  const g = mountFlapGrid(wrap, { cols: COLS, rows: 10 });
  const px = (r, c, on, delay = 0, steps = 2) => g.set(r, c, on ? 'w' : ' ', delay, steps, MONO);
  function draw(d, label) {
    [...hhmm(d)].forEach((n, i) => DIG[n].forEach((row, r) => [...row].forEach((b, j) => px(r + 1, [3, 9, 18, 24][i] + j, b === '1', (r + j) * 30))));
    const on = d.getSeconds() % 2 === 0;
    for (const [r, c] of [[3, 15], [3, 16], [5, 15], [5, 16]]) px(r, c, on, 0, 1);
    const t = label.toUpperCase().slice(0, COLS).padStart(Math.floor((COLS + label.length) / 2)).padEnd(COLS);
    [...t].forEach((ch, c) => g.set(9, c, ch, c * 40, 5));
  }
  return { draw, unmount() { g.unmount(); } };
}
