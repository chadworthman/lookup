import test from 'node:test';
import assert from 'node:assert/strict';
import { cardLines, bottomRow, zoomRows, scrollAt } from '../js/views/card.js';
import { matrixLayout } from '../js/views/matrix-dm.js';
import { flapLayout } from '../js/views/flap-dm.js';
import { DEFAULT_PREFS, normalizeProfile } from '../js/prefs.js';

const f = { airline: 'Air Canada', route: 'YYZ-YYT', routeLine: 'AC694 YYZ-YYT', type: 'A220-300', msgLine: 'From Toronto Pearson', flightNo: 'AC694', reg: 'C-GJYE',
  kmText: '12mi', trend: 'down', altText: 'FL370', headingText: '076°', speedText: '210kt', distText: 'Flown 1240 Left 8mi', timesText: 'Up ~2h57  Left ~0h02', idText: 'AC694 C-GJYE' };
const P = (x) => normalizeProfile(x);
const texts = (ls) => ls.map((l) => l.text);

test('board v2: airline, flight no. + route, type beside the logo; message, position below', () => {
  assert.deepEqual(texts(cardLines(f)), ['Air Canada', 'AC694 YYZ-YYT', 'A220-300', 'From Toronto Pearson', '12mi ↓FL370 076°']);
  assert.deepEqual(cardLines(f).map((l) => l.kind), ['airline', 'route', 'type', 'message', 'position']);
});

test('board: empty lines close up within their group; position is always shown', () => {
  assert.deepEqual(texts(cardLines({ ...f, type: '' })), ['Air Canada', 'AC694 YYZ-YYT', '', 'From Toronto Pearson', '12mi ↓FL370 076°']);
  const none = P({ lines: { airline: false, route: false, type: false, message: false, flightNo: false } });
  assert.deepEqual(texts(cardLines(f, none)), ['', '', '', '12mi ↓FL370 076°', '']);
});

test('the route line follows the flight no. and route toggles', () => {
  const line2 = (lines) => cardLines(f, P({ lines })).find((l) => l.kind === 'route')?.text;
  assert.equal(line2({}), 'AC694 YYZ-YYT');
  assert.equal(line2({ flightNo: false }), 'YYZ-YYT');
  assert.equal(line2({ route: false }), 'AC694');
  assert.equal(line2({ route: false, flightNo: false }), undefined);
});

test('stale: the position line is distance + age', () => {
  assert.equal(cardLines({ ...f, ageText: '3 min ago' })[4].text, '12mi 3 min ago');
});

test('board rotating row: the other chosen kinds take turns, position never', () => {
  const p = P({ bottom: ['position', 'distance', 'times', 'id', 'speed'] });
  assert.deepEqual([0, 1, 2, 3, 4].map((ph) => bottomRow(f, ph, p).text), [f.distText, f.timesText, f.idText, '210kt', f.distText]);
  assert.deepEqual(bottomRow(f, 0, P({ bottom: ['position'] })), { kind: null, text: '' });
  assert.deepEqual(bottomRow({ ...f, distText: '', timesText: '' }, 1, DEFAULT_PREFS.board), { kind: 'id', text: f.idText });
});

test('zoom: every chosen line and bottom kind gets its own row; blanks at the end', () => {
  const z = DEFAULT_PREFS.zoom;
  assert.deepEqual(texts(zoomRows(f, 0, z, 9)), ['Air Canada', 'AC694 YYZ-YYT', 'A220-300', 'From Toronto Pearson',
    '12mi ↓FL370 076° 210kt', f.distText, f.timesText, f.idText, '']);
  assert.deepEqual(zoomRows(f, 0, z, 9).map((r) => r.kind).slice(4, 8), ['position', 'distance', 'times', 'id']);
  // the same at every phase: nothing rotates when it all fits
  assert.deepEqual(zoomRows(f, 3, z, 9), zoomRows(f, 0, z, 9));
  // empty lines close up
  assert.equal(zoomRows({ ...f, airline: '' }, 0, z, 9)[0].text, 'AC694 YYZ-YYT');
});

test('zoom: the reg line shows only when the id row (flight no. + reg) does not', () => {
  const z = normalizeProfile({ bottom: ['position', 'distance'] }, DEFAULT_PREFS.zoom);
  assert.ok(texts(zoomRows(f, 0, z, 9)).includes('C-GJYE'));
  assert.ok(!texts(zoomRows(f, 0, DEFAULT_PREFS.zoom, 9)).includes('C-GJYE'));
});

test('zoom: more rows than fit: the last row takes turns over the overflow only', () => {
  const z = normalizeProfile({ bottom: ['position', 'distance', 'times', 'id', 'speed'] }, DEFAULT_PREFS.zoom);
  const at = (ph) => texts(zoomRows(f, ph, z, 6));
  assert.deepEqual(at(0).slice(0, 5), ['Air Canada', 'AC694 YYZ-YYT', 'A220-300', 'From Toronto Pearson', '12mi ↓FL370 076° 210kt']);
  assert.deepEqual([0, 1, 2, 3, 4].map((ph) => at(ph)[5]), [f.distText, f.timesText, f.idText, '210kt', f.distText]);
  assert.deepEqual(at(1).slice(0, 5), at(0).slice(0, 5));
});

test('board position row defaults to dist, alt, heading: fits 21 columns', () => {
  const L = matrixLayout({ ...f, kmText: '45km', trend: 'level', altText: 'FL370' }, 0, DEFAULT_PREFS.board);
  assert.equal(L.runs[4].text, '45km →FL370 076°');
  assert.equal(L.runs[4].colour, 'cyan');
});

test('matrix layout flags a run that overflows its slot, with its width in chars', () => {
  const L = matrixLayout({ ...f, airline: 'American Airlines' }, 0, DEFAULT_PREFS.board);
  assert.deepEqual([L.runs[0].n, L.runs[0].over, L.runs[0].full], [15, true, 'American Airlines']);
  assert.deepEqual([L.runs[1].n, L.runs[1].over], [15, false]);
  assert.deepEqual([L.runs[3].n, L.runs[3].over], [21, false]);
  const nolog = matrixLayout({ ...f, airline: 'American Airlines' }, 0, { ...DEFAULT_PREFS.board, logo: false });
  assert.deepEqual([nolog.runs[0].n, nolog.runs[0].over], [21, false]);
});

test('flap layout flags overflowing rows and gives each row its width', () => {
  const L = flapLayout({ ...f, airline: 'Virgin Atlantic Airways' }, 0, DEFAULT_PREFS.board);
  assert.deepEqual(L.width, [17, 17, 17, 22, 22, 22]);
  assert.deepEqual(L.over, [true, false, false, false, false, false]);
  assert.equal(L.full[0], 'VIRGIN ATLANTIC AIRWAYS');
  assert.deepEqual(flapLayout(f, 0, { ...DEFAULT_PREFS.board, logo: false }).width, [22, 22, 22, 22, 22, 22]);
});

test('scrollAt: pause at the start, step along, pause at the end, step back, loop', () => {
  const s = (t) => scrollAt(t, 3, 100, 2000);   // 3 steps of 100 ms, 2 s pauses: period 4.6 s
  assert.deepEqual([0, 1999, 2000, 2099, 2100, 2200, 2299].map(s), [0, 0, 0, 0, 1, 2, 2]);
  assert.deepEqual([2300, 4299].map(s), [3, 3]);
  assert.deepEqual([4300, 4400, 4500, 4599].map(s), [3, 2, 1, 1]);   // mirror of the way out
  assert.equal(s(4600), 0);          // loop
  assert.equal(s(4600 + 2100), 1);
  assert.equal(scrollAt(5000, 0, 100), 0);   // nothing to scroll
  assert.equal(scrollAt(-50, 3, 100), 0);
});
