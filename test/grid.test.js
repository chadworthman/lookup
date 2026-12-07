import test from 'node:test';
import assert from 'node:assert/strict';
import { createGrid } from '../js/grid.js';

// Flights as the model gives them: key, and leaving.
const fl = (...keys) => keys.map((k) => ({ key: k.replace('!', ''), leaving: k.endsWith('!') }));
const keys = (r) => r.list.map((f) => f.key);

test('first lay-out takes the model order', () => {
  const g = createGrid();
  assert.deepEqual(keys(g.lay(fl('a', 'b', 'c'), 0)), ['a', 'b', 'c']);
});

test('between re-sorts cards keep their places; newcomers join the end and stay put', () => {
  const g = createGrid();
  g.settle = false;
  g.lay(fl('a', 'b', 'c'), 0);
  assert.deepEqual(keys(g.lay(fl('c', 'd', 'a', 'b'), 1000)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keys(g.lay(fl('d', 'c', 'b', 'a'), 2000)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keys(g.lay(fl('d', 'c', 'b', 'a'), 30e3)), ['d', 'c', 'b', 'a']);   // 30 s: model order
});

test('force re-sorts at once; while settling the timed re-sort waits', () => {
  const g = createGrid();
  g.lay(fl('a', 'b'), 0);
  assert.deepEqual(keys(g.lay(fl('b', 'a'), 31e3)), ['a', 'b']);   // settling: no timed re-sort yet
  g.force = true;
  assert.deepEqual(keys(g.lay(fl('b', 'a'), 32e3)), ['b', 'a']);
});

test('a leaving card stays 1 s to fade, then goes; the count never includes it', () => {
  const g = createGrid();
  let r = g.lay(fl('a', 'b', 'c'), 0);
  assert.equal(r.count, 3);
  r = g.lay(fl('a', 'b!', 'c'), 1000);
  assert.deepEqual(keys(r), ['a', 'b', 'c']);
  assert.equal(r.count, 2);
  assert.equal(g.leaving('b'), true);
  assert.equal(g.leaving('a'), false);
  r = g.lay(fl('a', 'b!', 'c'), 2500);              // faded: gone from the grid, still sent by the model
  assert.deepEqual(keys(r), ['a', 'c']);
  assert.equal(r.count, 2);
  r = g.lay(fl('a', 'b!', 'c'), 40e3);              // still right for the rest of the minute
  assert.equal(r.count, 2);
});

test('every card leaving: count 0, never negative', () => {
  const g = createGrid();
  g.lay(fl('a', 'b'), 0);
  g.lay(fl('a!', 'b!'), 1000);
  const r = g.lay(fl('a!', 'b!'), 3000);
  assert.deepEqual(keys(r), []);
  assert.equal(r.count, 0);
});

import { columnsFor } from '../js/grid.js';

test('columnsFor: few cards fill the width (1 full, 2 halves, 3 thirds), 2:1, gap 16', () => {
  assert.deepEqual(columnsFor(1, 1404, 800, 'matrix'), { cols: 1, cardW: 1404 });
  assert.deepEqual(columnsFor(2, 1404, 800, 'matrix'), { cols: 2, cardW: 694 });
  assert.deepEqual(columnsFor(3, 1404, 800, 'matrix'), { cols: 3, cardW: 457 });
  assert.deepEqual(columnsFor(2, 1404, 800, 'flap'), { cols: 2, cardW: 694 });
});

test('columnsFor: min card 340 matrix / 470 flap caps the columns', () => {
  assert.equal(columnsFor(20, 1404, 2000, 'matrix').cols, 3);    // 4 x 340 + gaps > 1404
  assert.equal(columnsFor(20, 1420, 2000, 'matrix').cols, 4);
  assert.equal(columnsFor(20, 1404, 2000, 'flap').cols, 2);
  assert.equal(columnsFor(20, 1500, 2000, 'flap').cols, 3);
});

test('columnsFor: phones get one column', () => {
  assert.deepEqual(columnsFor(8, 366, 760, 'matrix'), { cols: 1, cardW: 366 });
  assert.deepEqual(columnsFor(8, 366, 760, 'flap'), { cols: 1, cardW: 366 });
});

test('columnsFor: few cards grow but stay on screen; more rows than fit take the full width and scroll', () => {
  assert.deepEqual(columnsFor(1, 1404, 500, 'matrix'), { cols: 1, cardW: 1000 });     // 1 card, short window: height-capped
  assert.deepEqual(columnsFor(20, 1404, 800, 'matrix'), { cols: 3, cardW: 457 });     // 7 rows > 4: full width, board scrolls
  assert.deepEqual(columnsFor(20, 1404, 800, 'flap'), { cols: 2, cardW: 694 });       // 10 rows > 3: full width
  assert.deepEqual(columnsFor(8, 1404, 800, 'matrix'), { cols: 3, cardW: 457 });      // 3 rows fit at full width
  assert.deepEqual(columnsFor(4, 1404, 500, 'flap'), { cols: 2, cardW: 694 });        // 2 rows: full width, scrolls
  assert.deepEqual(columnsFor(2, 1404, 300, 'flap'), { cols: 2, cardW: 600 });        // one row: kept on screen
});

test('columnsFor: no cards or no size still gives one sane column', () => {
  assert.deepEqual(columnsFor(0, 1404, 800, 'matrix'), { cols: 1, cardW: 1404 });
  assert.equal(columnsFor(3, 0, 0, 'flap').cols, 1);
});

test('a new alert re-sorts at once (alerts lead the model order); a kept alert does not', () => {
  const g = createGrid();
  g.lay(fl('a', 'b', 'c'), 0);
  const c = { key: 'c', leaving: false, alert: 'emergency' };
  assert.deepEqual(keys(g.lay([c, ...fl('a', 'b')], 1000)), ['c', 'a', 'b']);
  // same alert, model order changed: stays put until the timed re-sort
  assert.deepEqual(keys(g.lay([c, ...fl('b', 'a')], 2000)), ['c', 'a', 'b']);
});

test('an alert raised (maybe -> diverting) re-sorts at once; one easing off (diverting -> maybe) does not', () => {
  const g = createGrid();
  const a = (k, alert) => ({ key: k, leaving: false, alert });
  g.lay([a('a', null), a('b', 'maybe'), a('c', null)], 0);
  assert.deepEqual(keys(g.lay([a('b', 'diverting'), a('a', null), a('c', null)], 1000)), ['b', 'a', 'c']);
  assert.deepEqual(keys(g.lay([a('a', null), a('c', null), a('b', 'maybe')], 2000)), ['b', 'a', 'c']);
});

test('wallColumnsFor: every card on screen, as large as possible', async () => {
  const { wallColumnsFor } = await import('../js/grid.js');
  assert.deepEqual(wallColumnsFor(1, 1920, 1080), { cols: 1, cardW: 1920, ar: 1.778 });     // one card: the whole screen (down to 1.6:1)
  assert.deepEqual(wallColumnsFor(4, 1920, 1080), { cols: 2, cardW: 955, ar: 1.786 });      // 2 x 2 beats 4 x 1
  // six on a landscape iPad: 2 x 3, wider than 2:1 to take the spare width (not 469 wide with gutters)
  const ip = wallColumnsFor(6, 1122, 737);
  assert.equal(ip.cols, 2);
  assert.ok(ip.cardW > 540 && ip.ar > 2 && ip.ar <= 2.4, JSON.stringify(ip));
  assert.ok(3 * (ip.cardW / ip.ar) + 20 <= 737, 'rows fit');
  // seven: 3 x 3 at ~1.6:1 (taller tiles) fills the screen; 2 x 4 left gutters
  const s7 = wallColumnsFor(7, 1170, 773);
  assert.equal(s7.cols, 3);
  assert.ok(s7.ar >= 1.59 && 3 * (s7.cardW / s7.ar) + 20 <= 773.5, JSON.stringify(s7));
  const r = wallColumnsFor(20, 1920, 1080), rows = Math.ceil(20 / r.cols);
  assert.ok(rows * (r.cardW / r.ar) + (rows - 1) * 10 <= 1080, 'all rows fit');
});
