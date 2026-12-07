// The split-flap Christmas greeting: MERRY CHRISTMAS / AND A HAPPY <next year> on the board's plain flaps, between two strings
// of lights that circle the board (the top string left to right, then the bottom one right to left, each lap carrying the
// colours one bulb further round). Blanks are set straight to blank, so no letters flash on the way.
// mountXmasFlap(box) -> { unmount() }. The wall's seasonal interlude in flap mode.
import { mountFlapGrid } from './flap.js';

const COLS = 32, ROWS = 10, BULB = ['r', 'g', 'y', 'b'], STEP = 70, LOOP = COLS * 2;

export function mountXmasFlap(box, { now = new Date() } = {}) {
  const g = mountFlapGrid(box, { cols: COLS, rows: ROWS });
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const every = (ms, fn) => { fn(); timers.push(setInterval(fn, ms)); };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) g.set(r, c, ' ', 0, 1);
  // the lights: position round the loop is along the top, then back along the bottom
  const pos = (r, c) => (r === 0 ? c : COLS + (COLS - 1 - c));
  let ph = 0;
  every(LOOP * STEP + 400, () => {
    ph++;
    for (const r of [0, ROWS - 1]) for (let c = 0; c < COLS; c++) {
      const p = pos(r, c);
      g.set(r, c, p % 2 ? ' ' : BULB[(((p >> 1) - ph) % 4 + 4) % 4], p * STEP, 1);
    }
  });
  const line = (r, s, ink, d) => [...s].forEach((ch, i) => g.set(r, Math.floor((COLS - s.length) / 2) + i, ch, d + i * 70, 6, null, ink(i)));
  // after Christmas Day it's the year about to start; before, next year
  const year = now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1;
  later(() => line(4, 'MERRY CHRISTMAS', (i) => (i % 2 ? 'green' : 'red'), 0), 600);
  later(() => line(6, `AND A HAPPY ${year}`, () => 'white', 0), 1800);
  return { unmount() { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); g.unmount(); } };
}
