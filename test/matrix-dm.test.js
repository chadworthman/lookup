import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';
import { normalizeProfile, DEFAULT_PREFS } from '../js/prefs.js';
import { matrixLayout } from '../js/views/matrix-dm.js';

// The matrix display model is tested on real model flights (Task 3 fixtures),
// so the layout is checked against what the model actually produces.
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = {
  types: load('../data/types.json'),
  airlines: load('../data/airlines.json'),
  places: load('../data/places.json'),
  colours: load('../data/colours.json'),
};
const NOW = 1796000010000;
const YYT = { lat: 47.6186, lon: -52.7519, label: "St. John's" };
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };

// flights(later): the same answer, seen `later` ms after it arrived (no newer data)
function flights(later = 0) {
  const m = createModel(data, { store: mem(), now: NOW });
  m.setCentre(YYT);
  m.setPrefs({ units: { dist: 'km' } });
  m.ingestNear(load('./fixtures/near-sample.json'), NOW);
  if (later) m.tick(NOW + later);
  return m.flights();
}
const byCs = (cs) => flights().find((f) => f.cs === cs);
const ARROW = { up: '↑', down: '↓', level: '→' };
const OLD = normalizeProfile({ bottom: ['position', 'times'], positionFields: { heading: false, speed: true } });   // the pre-settings swap (a board profile)

const posOf = (f) => (f.ageText ? [f.kmText, f.ageText] : [f.kmText, `${ARROW[f.trend]}${f.altText}`, f.speedText]).filter(Boolean).join(' ');

test('routed flight: runs sit at the mockup positions and colours (layout v2)', () => {
  const f = byCs('ACA694');
  const L = matrixLayout(f, 0, OLD);
  assert.equal(L.logo, 'ACA');
  assert.equal(L.ring, null);
  assert.equal(f.routeLine, 'AC694 YYZ-YYT');
  assert.equal(f.msgLine, "Toronto → St. John's");
  assert.deepEqual(L.runs, [
    { text: f.airline, x: 35, y: 2, colour: 'white' },
    { text: f.routeLine, x: 35, y: 12, colour: 'amber' },
    { text: f.type, x: 35, y: 22, colour: 'white' },
    { text: f.msgLine, x: 1, y: 34, colour: 'white' },
    { text: posOf(f), x: 1, y: 44, colour: 'cyan' },
    { text: f.timesText, x: 1, y: 55, colour: 'amber' },
  ].map((r, i) => ({ ...r, full: r.text, n: i < 3 ? 15 : 21, over: false })));
});

test('a 30-char airline is cut to 15; the message line to 21', () => {
  const f = { ...byCs('ACA694'), airline: 'A'.repeat(30), msgLine: 'M'.repeat(30) };
  const runs = matrixLayout(f, 0, OLD).runs;
  assert.equal(runs[0].text, 'A'.repeat(15));
  assert.equal(runs[3].text, 'M'.repeat(21));
});

test('no times: the rotating row is blank, the position line stays', () => {
  const f = byCs('CGKJW');
  assert.equal(f.timesText, '');
  assert.deepEqual(matrixLayout(f, 1, OLD), matrixLayout(f, 0, OLD));
  assert.equal(matrixLayout(f, 0, OLD).runs[5].text, '');
  assert.equal(matrixLayout(f, 0, OLD).runs[4].text, posOf(f));
});

test('no logo: the ring is the model\'s ringText, route line white, no bar', () => {
  const f = { ...byCs('CGKJW'), logo: null };
  const L = matrixLayout(f, 0, OLD);
  assert.equal(L.logo, null);
  assert.equal(L.ring, f.ringText);
  assert.equal(L.ring, '');
  assert.equal(L.runs[1].text, 'CGKJW');
  assert.equal(L.runs[1].colour, 'white');
  assert.equal(L.bar, null);
});

test('route colour follows flight.routed, not the strings', () => {
  const f = { ...byCs('ACA694'), routed: false };
  assert.equal(matrixLayout(f, 0, OLD).runs[1].colour, 'white');
  const g = { ...byCs('CGKJW'), logo: null, routed: true, ringText: 'XYZ' };
  assert.equal(matrixLayout(g, 0, OLD).runs[1].colour, 'amber');
  assert.equal(matrixLayout(g, 0, OLD).ring, 'XYZ');
});

test('empty callsign: the plane silhouette, no invented ring; the hex closes up to the top', () => {
  const f = flights().find((x) => x.hex === 'c07d11');
  const L = matrixLayout(f, 0, OLD);
  assert.equal(L.logo, '_plane');
  assert.equal(L.ring, null);
  assert.equal(L.runs[0].text, 'c07d11');
  assert.equal(L.runs[3].text, 'Route unknown');
});

test('bar p equals flight.progress', () => {
  const f = byCs('ACA694');
  assert.equal(typeof f.progress, 'number');
  assert.deepEqual(matrixLayout(f, 0, OLD).bar, { x0: 35, x1: 126, y: 31, p: f.progress });
});

test('views do not interpret: runs are Flight fields, only truncated', () => {
  const isCut = (text, v, n) => typeof v === 'string' && text === v.slice(0, n);
  const all = [...flights(), ...flights(3 * 60e3)];   // fresh, and stale (data 3 min old)
  assert.ok(all.some((f) => f.ageText));
  for (const f of all) {
    for (const phase of [0, 1]) {
      const L = matrixLayout(f, phase, OLD);
      assert.equal(L.ring, f.logo ? null : f.ringText);
      const fields = [f.airline, f.routeLine, f.type, f.msgLine, ''];
      for (const r of L.runs.slice(0, 4)) assert.ok(fields.some((v) => isCut(r.text, v, 21)), `run "${r.text}" is not a Flight field`);
      // position line: whole Flight fields joined by spaces (stale: km and age)
      const p = L.runs.find((r) => r.colour === 'cyan');
      assert.equal(p.text, posOf(f).slice(0, 21));
      assert.ok(isCut(L.runs[5].text, f.timesText, 21));
      assert.equal(L.runs[1].colour, f.routed ? 'amber' : 'white');
    }
  }
});

test('stale flight: the position line is km and age, in cyan; the times row unchanged', () => {
  const f = { ...byCs('ACA694'), kmText: '12km', ageText: '2 min ago' };
  assert.deepEqual(matrixLayout(f, 0, OLD).runs[4], { text: '12km 2 min ago', full: '12km 2 min ago', n: 21, over: false, x: 1, y: 44, colour: 'cyan' });
  assert.deepEqual(matrixLayout(f, 0, OLD).runs[5], { text: f.timesText, full: f.timesText, n: 21, over: false, x: 1, y: 55, colour: 'amber' });
});

test('no km yet: the position line drops the empty piece', () => {
  const f = { ...byCs('ACA694'), kmText: '' };
  assert.equal(matrixLayout(f, 0, OLD).runs[4].text, `${ARROW[f.trend]}${f.altText} ${f.speedText}`);
});

// ---- settings (Task 7a, layout v2): lines, rotating row kinds, logo, bar -----
const P = (x) => normalizeProfile(x);
const texts = (L) => L.runs.slice(0, 5).map((r) => r.text);
const full = { ...byCs('ACA694'), flightNo: 'AC694', reg: 'C-GJYE', distText: 'Flown 1240 Left 8mi', idText: 'AC694 C-GJYE' };
const pos3 = (f) => `${f.kmText} ${ARROW[f.trend]}${f.altText} ${f.headingText}`;   // board default: no speed

test('default prefs: v2 lines in the five slots, bar on, logo on', () => {
  const f = full;
  const L = matrixLayout(f, 0);
  assert.deepEqual(L, matrixLayout(f, 0, DEFAULT_PREFS.board));
  assert.deepEqual(texts(L), [f.airline, f.routeLine, f.type, f.msgLine, pos3(f)]);
  assert.deepEqual(L.runs.map((r) => [r.x, r.y]), [[35, 2], [35, 12], [35, 22], [1, 34], [1, 44], [1, 55]]);
  assert.equal(L.runs[5].text, f.distText);
  assert.equal(L.logo, 'ACA');
  assert.ok(L.bar);
});

test('hidden lines close up within the logo group; the message and position lines stay full width', () => {
  const L = matrixLayout(full, 0, P({ lines: { airline: false, type: false } }));
  assert.deepEqual(texts(L), [full.routeLine, '', '', full.msgLine, pos3(full)]);
  assert.equal(L.runs[0].colour, 'amber');   // the route keeps its colour wherever it lands
  const nomsg = matrixLayout(full, 0, P({ lines: { message: false } }));
  assert.deepEqual(texts(nomsg).slice(3), [pos3(full), '']);
  assert.equal(nomsg.runs[3].colour, 'cyan');
});

test('reg is not a board line (it is in the rotating row)', () => {
  const L = matrixLayout(full, 0, P({ lines: { reg: true } }));
  assert.ok(!texts(L).includes('C-GJYE'));
});

test('a line repeating one above it is dropped (airline falls back to the reg)', () => {
  const f = { ...byCs('CGKJW'), reg: 'C-GKJW', airline: 'C-GKJW' };
  assert.equal(f.routeLine, 'CGKJW');
  assert.deepEqual(texts(matrixLayout(f, 0, P({}))).slice(0, 4), ['C-GKJW', 'CGKJW', f.type, f.msgLine]);
  assert.deepEqual(texts(matrixLayout({ ...f, routeLine: 'C-GKJW' }, 0, P({}))).slice(0, 3), ['C-GKJW', f.type, '']);
});

test('logo off: no logo, no ring, every slot full width from x=1; bar spans the panel', () => {
  const L = matrixLayout(full, 0, P({ logo: false }));
  assert.equal(L.logo, null);
  assert.equal(L.ring, null);
  assert.deepEqual(L.runs.slice(0, 5).map((r) => r.x), [1, 1, 1, 1, 1]);
  const long = matrixLayout({ ...full, airline: 'A'.repeat(30) }, 0, P({ logo: false }));
  assert.equal(long.runs[0].text, 'A'.repeat(21));
  assert.deepEqual(L.bar, { x0: 1, x1: 126, y: 31, p: full.progress });
  const ringless = matrixLayout({ ...byCs('CGKJW'), ringText: 'XYZ' }, 0, P({ logo: false }));
  assert.equal(ringless.ring, null);
});

test('bar off: no progress bar', () => {
  assert.equal(matrixLayout(full, 0, P({ bar: false })).bar, null);
});

test('rotating row cycles the chosen kinds in order, one per phase (position has its own line)', () => {
  const p = P({ bottom: ['position', 'distance', 'times', 'id', 'speed'] });
  const seen = [0, 1, 2, 3, 4].map((ph) => matrixLayout(full, ph, p).runs[5]);
  assert.deepEqual(seen.map((r) => r.full), [full.distText, full.timesText, full.idText, full.speedText, full.distText]);
  assert.ok(seen.every((r) => r.text === r.full.slice(0, 21)));
  assert.deepEqual(seen.map((r) => r.colour), ['cyan', 'amber', 'white', 'cyan', 'cyan']);
  assert.ok(seen.every((r) => r.x === 1 && r.y === 55));
  assert.ok([0, 1, 2].every((ph) => matrixLayout(full, ph, p).runs[4].text === pos3(full)));
});

test('rotating row skips kinds with no text', () => {
  const f = { ...full, distText: '', timesText: '' };
  const p = P({ bottom: ['distance', 'times', 'id'] });
  assert.deepEqual([0, 1].map((ph) => matrixLayout(f, ph, p).runs[5].text), [f.idText, f.idText]);
  const none = { ...f, idText: '' };
  assert.equal(matrixLayout(none, 0, p).runs[5].text, '');
});

test('a single kind never changes', () => {
  const p = P({ bottom: ['times'] });
  assert.deepEqual(matrixLayout(full, 0, p), matrixLayout(full, 1, p));
});

test('position line: distance, trend+altitude, heading by default; the chosen subset otherwise', () => {
  const f = { ...full, kmText: '8mi', trend: 'down', altText: 'FL380', headingText: '274°', speedText: '508kt' };
  const row = (pf) => matrixLayout(f, 0, P({ positionFields: pf })).runs[4].text;
  assert.equal(row(undefined), '8mi ↓FL380 274°');
  assert.equal(row({ alt: false, speed: true }), '8mi 274° 508kt');
  assert.equal(row({ dist: false, speed: false }), '↓FL380 274°');
  assert.equal(row({ heading: false, speed: true }), '8mi ↓FL380 508kt');
  // stale: distance + age, whatever the subset
  assert.equal(matrixLayout({ ...f, ageText: '3 min ago' }, 0, P({ positionFields: { dist: false } })).runs[4].text, '8mi 3 min ago');
});

test('a run longer than its slot is cut, but keeps its whole text in `full` (for scrolling)', () => {
  const f = { ...full, kmText: '1,240mi', trend: 'down', altText: 'FL380', headingText: '274°', speedText: '1,020km/h', airline: 'Virgin Atlantic Airways' };
  const L = matrixLayout(f, 0, P({ positionFields: { speed: true } }));
  assert.equal(L.runs[4].full, '1,240mi ↓FL380 274° 1,020km/h');
  assert.equal(L.runs[4].text, L.runs[4].full.slice(0, 21));
  assert.equal(L.runs[4].over, true);
  assert.equal(L.runs[0].full, 'Virgin Atlantic Airways');
  assert.equal(L.runs[0].text, 'Virgin Atlantic');
});

test('one 128x64 panel everywhere: the zoomed and portrait cards are the board card, from their own profile', async () => {
  const { PANEL } = await import('../js/views/matrix-dm.js');
  const z = DEFAULT_PREFS.zoom;
  for (const size of ['zoom', 'tall']) {
    assert.deepEqual(PANEL[size], [128, 64]);
    const L = matrixLayout(full, 0, z, size), B = matrixLayout(full, 0, z, 'board');
    assert.equal(L.runs.length, 6);
    assert.deepEqual(L.runs.map((r) => [r.full, r.x, r.y]), B.runs.map((r) => [r.full, r.x, r.y]));
    assert.ok(L.runs.every((r) => r.y + 7 <= 64 && r.x + r.n * 6 <= 129));
  }
});

test('the matrix font has a degree sign: a small 3x3 ring at the top', async () => {
  const { GLYPHS } = await import('../js/font.js');
  assert.deepEqual(GLYPHS['°'], [0x07, 0x05, 0x07, 0x00, 0x00]);   // hugs the digit before it
});

test('the matrix font shows an accented letter as its plain one (Montréal, Reykjavík), not ?', async () => {
  const { glyph } = await import('../js/font.js');
  assert.deepEqual(glyph('é'), glyph('e'));
  assert.deepEqual(glyph('í'), glyph('i'));
  assert.deepEqual(glyph('Ö'), glyph('O'));
  assert.notDeepEqual(glyph('é'), glyph('?'));
});
