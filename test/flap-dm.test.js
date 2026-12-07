import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';
import { normalizeProfile, DEFAULT_PREFS } from '../js/prefs.js';
import { flapLayout, DRUM } from '../js/views/flap-dm.js';
import { matrixLayout } from '../js/views/matrix-dm.js';

// Like the matrix tests, the flap layout is checked on real model flights
// (Task 3 fixtures), so it is tested against what the model actually produces.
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
// What the flap board can show of a string: upper case, apostrophes dropped,
// other off-drum chars as spaces.
const drum = (s) => [...String(s || '').toUpperCase().replace(/['’]/g, '')].map((c) => (DRUM.includes(c) ? c : ' ')).join('');
const pad = (s, n) => drum(s).slice(0, n).padEnd(n, ' ');

test('the drum is the mockup set plus ~, ° and the eight heading arrows', () => {
  assert.equal(DRUM, ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.°:↑↓→/~?⬆⬈➡⬊⬇⬋⬅⬉');
});

test('every row is 22 drum characters, upper case, for every flight and phase', () => {
  for (const f of [...flights(), ...flights(3 * 60e3)]) {
    for (const phase of [0, 1]) {
      const { rows } = flapLayout(f, phase, OLD);
      assert.equal(rows.length, 6);
      for (const r of rows) {
        assert.equal([...r].length, 22, `"${r}" is not 22 chars`);
        assert.equal(r, r.toUpperCase());
        for (const c of r) assert.ok(DRUM.includes(c), `"${c}" is not on the drum`);
      }
    }
  }
});

const posOf = (f) => (f.ageText ? [f.kmText, f.ageText] : [f.kmText, `${ARROW[f.trend]}${f.altText}`, f.speedText]).filter(Boolean).join(' ');

test('routed flight: rows at the mockup positions (layout v2)', () => {
  const f = byCs('ACA694');
  const { rows } = flapLayout(f, 0, OLD);
  assert.deepEqual(rows, [
    '     AIR CANADA       ',
    '     AC694 YYZ-YYT    ',
    '     A220-300         ',
    'TORONTO → ST. JOHNS   ',
    pad(posOf(f), 22),
    pad(f.timesText, 22),
  ]);
  assert.equal(rows[4], '12KM ↓4100FT 210KT    ');
  assert.equal(rows[5], 'UP ~2H57  LEFT ~0H02  ');
});

test('rows 0-2 keep the 4 logo columns and a gap blank; text gets 17 columns', () => {
  const f = { ...byCs('ACA694'), airline: 'X'.repeat(30), routeLine: 'Y'.repeat(30), type: 'Z'.repeat(30) };
  const { rows } = flapLayout(f, 0, OLD);
  assert.equal(rows[0], '     ' + 'X'.repeat(17));
  assert.equal(rows[1], '     ' + 'Y'.repeat(17));
  assert.equal(rows[2], '     ' + 'Z'.repeat(17));
});

test('the message line gets the full 22 columns', () => {
  const f = { ...byCs('ACA694'), msgLine: 'M'.repeat(30) };
  assert.equal(flapLayout(f, 0, OLD).rows[3], 'M'.repeat(22));
});

test('"Lester B. Pearson" style punctuation becomes drum-safe; the → of "Over →" is on the drum', () => {
  const f = { ...byCs('ACA694'), msgLine: "From Lester B. Pearson, St. John's (YYT)" };
  assert.equal(flapLayout(f, 0, OLD).rows[3], 'FROM LESTER B. PEARSON');
  assert.equal(flapLayout({ ...f, msgLine: 'Over → Amsterdam!' }, 0, OLD).rows[3], pad('OVER → AMSTERDAM', 22));
});

test('no times: the rotating row stays blank', () => {
  const f = byCs('CGKJW');
  assert.equal(f.timesText, '');
  assert.deepEqual(flapLayout(f, 1, OLD), flapLayout(f, 0, OLD));
  assert.equal(flapLayout(f, 0, OLD).rows[5], ' '.repeat(22));
});

test('stale flight: the position row is km and age, as in the matrix', () => {
  const f = { ...byCs('ACA694'), kmText: '12km', ageText: '2 min ago' };
  assert.equal(flapLayout(f, 0, OLD).rows[4], pad('12km 2 min ago', 22));
  assert.equal(flapLayout(f, 1, OLD).rows[5], pad(f.timesText, 22));
});

test('logo: the layout carries the model\'s logo and colour', () => {
  const f = byCs('PVL1902');
  const L = flapLayout(f, 0, OLD);
  assert.equal(L.logo, 'PVL');
  assert.equal(L.colour, f.colour);
});

test('no logo: logo is null and colour is copied from flight.colour, never computed', () => {
  const f = { ...byCs('CGKJW'), logo: null };
  for (const colour of ['r', 'o', 'y', 'g', 'b', 'v', 'w']) {
    const L = flapLayout({ ...f, colour }, 0, OLD);
    assert.equal(L.logo, null);
    assert.equal(L.colour, colour);
  }
});

test('views do not interpret: rows are Flight fields, only cut, padded and re-cased', () => {
  for (const f of [...flights(), ...flights(3 * 60e3)]) {
    for (const phase of [0, 1]) {
      const { rows } = flapLayout(f, phase, OLD);
      const side = [f.airline, f.routeLine, f.type].filter(Boolean);   // empty lines close up
      assert.equal(rows[0], '     ' + pad(side[0], 17));
      assert.equal(rows[1], '     ' + pad(side[1], 17));
      assert.equal(rows[2], '     ' + pad(side[2], 17));
      assert.equal(rows[3], pad(f.msgLine, 22));
      assert.equal(rows[4], pad(posOf(f), 22));
      assert.equal(rows[5], pad(f.timesText, 22));
    }
  }
});

test('apostrophes are dropped, not blanked: "St. John\'s" reads ST. JOHNS', () => {
  assert.equal(flapLayout({ ...byCs('ACA694'), msgLine: "To St. John's" }, 0, OLD).rows[3], 'TO ST. JOHNS'.padEnd(22, ' '));
  assert.equal(flapLayout({ ...byCs('ACA694'), msgLine: 'To St. John’s' }, 0, OLD).rows[3], 'TO ST. JOHNS'.padEnd(22, ' '));
});

// ---- settings (Task 7a, layout v2): lines, rotating row kinds, logo -----------
const P = (x) => normalizeProfile(x);
const full = { ...byCs('ACA694'), flightNo: 'AC694', reg: 'C-GJYE', distText: 'Flown 1240 Left 8mi', idText: 'AC694 C-GJYE' };
const pos3 = `${full.kmText} ${ARROW[full.trend]}${full.altText} ${full.headingText}`;   // board default: no speed

test('default prefs: the v2 lines, logo block on', () => {
  const L = flapLayout(full, 0);
  assert.deepEqual(L, flapLayout(full, 0, DEFAULT_PREFS.board));
  assert.equal(L.block, true);
  assert.deepEqual(L.rows, ['     ' + pad(full.airline, 17), '     ' + pad(full.routeLine, 17), '     ' + pad(full.type, 17), pad(full.msgLine, 22), pad(pos3, 22), pad(full.distText, 22)]);
});

test('hidden lines close up within their group: rows 0-2 beside the logo, 3-4 full width', () => {
  const L = flapLayout(full, 0, P({ lines: { airline: false, type: false, flightNo: false } }));
  assert.deepEqual(L.rows.slice(0, 5), ['     ' + pad(full.route, 17), ' '.repeat(22), ' '.repeat(22), pad(full.msgLine, 22), pad(pos3, 22)]);
});

test('fewer lines: blank rows, the position row always shown', () => {
  const L = flapLayout(full, 0, P({ lines: { airline: false, route: false, type: false, message: false, flightNo: false, reg: true } }));
  assert.deepEqual(L.rows.slice(0, 5), [' '.repeat(22), ' '.repeat(22), ' '.repeat(22), pad(pos3, 22), ' '.repeat(22)]);
});

test('logo off: no logo, no block, rows 0-2 use all 22 columns', () => {
  const L = flapLayout({ ...full, airline: 'X'.repeat(30) }, 0, P({ logo: false }));
  assert.equal(L.logo, null);
  assert.equal(L.block, false);
  assert.equal(L.rows[0], 'X'.repeat(22));
  assert.equal(L.rows[1], pad(full.routeLine, 22));
  for (const r of L.rows) assert.equal([...r].length, 22);
});

test('rotating row cycles the chosen kinds, skipping empty ones', () => {
  const p = P({ bottom: ['position', 'distance', 'times', 'id', 'speed'] });
  assert.deepEqual([0, 1, 2, 3, 4].map((ph) => flapLayout(full, ph, p).rows[5]),
    [pad(full.distText, 22), pad(full.timesText, 22), pad(full.idText, 22), pad(full.speedText, 22), pad(full.distText, 22)]);
  const f = { ...full, distText: '', timesText: '' };
  assert.deepEqual([0, 1].map((ph) => flapLayout(f, ph, p).rows[5]), [pad(f.idText, 22), pad(f.speedText, 22)]);
});

test('zoom: the 24x8 board stacks every chosen line and bottom kind (a flight fills it; 32x10 left a third blank)', () => {
  const L = flapLayout(full, 0, DEFAULT_PREFS.zoom, 'zoom');
  assert.equal(L.cols, 24);
  assert.equal(L.rows.length, 8);
  for (const r of L.rows) assert.equal([...r].length, 24);
  assert.deepEqual(L.width, [19, 19, 19, 24, 24, 24, 24, 24]);
  assert.deepEqual(L.rows.slice(3, 8), [pad(full.msgLine, 24), pad(`${pos3} ${full.speedText}`, 24).slice(0, 24), pad(full.distText, 24), pad(full.timesText, 24), pad(full.idText, 24)]);
  assert.equal(L.rows[0], `     ${pad(full.airline, 19)}`);
});

test('both views put the same words on each line for any prefs', () => {
  const variants = [{}, { logo: false }, { lines: { airline: false, reg: true } }, { lines: { message: false, flightNo: false } }];
  for (const v of variants) {
    for (const ph of [0, 1, 2]) {
      const p = P({ ...v, bottom: ['position', 'distance', 'times', 'id'] });
      for (const size of ['board']) {
        const M = matrixLayout(full, ph, p, size), F = flapLayout(full, ph, p, size);
        M.runs.forEach((r, i) => i < F.rows.length - (M.runs.length > F.rows.length ? 1 : 0) && assert.ok(F.rows[i].trim().startsWith(drum(r.text).trim().slice(0, 15)), `${JSON.stringify(v)} row ${i}: "${r.text}" vs "${F.rows[i]}"`));
      }
    }
  }
});

test('the drum carries a degree sign, so the heading shows on the flap', () => {
  assert.ok(DRUM.includes('°'));
  const f = { ...full, kmText: '8mi', trend: 'down', altText: 'FL380', headingText: '274°', speedText: '508kt' };
  const L = flapLayout(f, 0, P({}));
  assert.equal(L.rows[4], pad('8MI ↓FL380 274°', 22));
  assert.equal(L.full[4], '8MI ↓FL380 274°');
  assert.equal(L.full[0], drum(full.airline));
});

test('tall (Single on a portrait phone): 22 columns like the board, more rows than zoom', async () => {
  const { TILES, ASPECT } = await import('../js/views/flap-dm.js');
  const f = flights().find((x) => x.cs === 'ACA694');
  const L = flapLayout(f, 0, DEFAULT_PREFS.zoom, 'tall');
  assert.equal(L.cols, TILES.tall[0]);
  assert.equal(TILES.tall[0], TILES.board[0]);
  assert.equal(L.rows.length, TILES.tall[1]);
  assert.ok(TILES.tall[1] >= TILES.zoom[1]);
  for (const r of L.rows) assert.equal([...r].length, L.cols);
  // tiles keep the board's shape: the canvas aspect follows the grid
  const tile = (s) => (TILES[s][0] / ASPECT[s]) / TILES[s][1];   // tile height / width
  assert.ok(Math.abs(tile('tall') - tile('board')) < 0.01);
});

test('the flap folds accents to plain letters (Montréal is MONTREAL, not MONTR AL)', () => {
  const { rows } = flapLayout({ ...byCs('ACA694'), msgLine: 'Newark → Montréal' }, 0, OLD);
  assert.equal(rows[3].trim(), 'NEWARK → MONTREAL');
});
