import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSettings, toLink, fromLink, parseSettings, mergeFollows, summary, MAX_BYTES, MAX_FOLLOWS, REASONS } from '../js/settings.js';
import { normalizePrefs } from '../js/prefs.js';

const prefs = normalizePrefs({ units: { dist: 'km' }, single: { delayS: 30 } });
const state = { apt: 'YYT', r: 80, mode: 'flap', only: true, layout: 'single', sound: true, lat: 47.6, lon: -52.7 };
const follows = [{ kind: 'cs', id: 'ACA694', last: { ac: ['c0ffee'], at: 1 } }, { kind: 'hex', id: 'c0ffee' }];

test('exportSettings: the page choices, follows as {kind, id}, never a location', () => {
  const o = exportSettings(state, follows, prefs);
  assert.deepEqual(o, {
    v: 1, follows: [{ kind: 'cs', id: 'ACA694' }, { kind: 'hex', id: 'c0ffee' }],
    mode: 'flap', layout: 'single', sound: true, r: 80, apt: 'YYT', only: true, prefs,
  });
  const text = JSON.stringify(o);
  assert.ok(!/lat|lon|47\.6|52\.7/.test(text));
  // centred on the visitor: no airport, and "to/from only" means nothing without one
  const mine = exportSettings({ ...state, apt: null }, [], prefs);
  assert.equal(mine.apt, null);
  assert.equal(mine.only, false);
});

test('toLink / fromLink round-trip, URL-safe and comma-free', () => {
  const o = exportSettings(state, follows, prefs);
  const link = toLink(o);
  assert.match(link, /^#s=[A-Za-z0-9_-]+$/);
  const back = fromLink(link);
  assert.equal(back.ok, true);
  assert.deepEqual(back.data, o);
  assert.deepEqual(fromLink(link.slice(1)).data, o);   // without the '#'
});

test('parseSettings round-trips a JSON export (the downloaded file)', () => {
  const o = exportSettings(state, follows, prefs);
  assert.deepEqual(parseSettings(JSON.stringify(o)), { ok: true, data: o });
});

test('parseSettings cleans values and leaves missing ones as null (unchanged)', () => {
  const r = parseSettings(JSON.stringify({ v: 1, follows: [], mode: 'tv', r: 9999, apt: 'yyt', prefs: { units: { dist: 'parsecs' } } }));
  assert.equal(r.ok, true);
  assert.equal(r.data.mode, null);
  assert.equal(r.data.r, 150);
  assert.equal(r.data.apt, 'YYT');
  assert.equal(r.data.layout, null);
  assert.equal(r.data.sound, null);
  assert.equal(r.data.only, null);
  assert.deepEqual(r.data.prefs, normalizePrefs({ units: { dist: 'parsecs' } }));
  assert.equal(parseSettings(JSON.stringify({ v: 1 })).data.prefs, null);
  // duplicate follows collapse
  assert.deepEqual(parseSettings(JSON.stringify({ v: 1, follows: [{ kind: 'cs', id: 'ACA694' }, { kind: 'cs', id: 'ACA694' }] })).data.follows, [{ kind: 'cs', id: 'ACA694' }]);
});

test('parseSettings refuses each bad input with its reason', () => {
  const bad = (x) => parseSettings(typeof x === 'string' ? x : JSON.stringify(x)).reason;
  assert.equal(bad('{nope'), 'json');
  assert.equal(bad([1, 2]), 'shape');
  assert.equal(bad({ hello: 1 }), 'shape');
  assert.equal(bad({ v: 1, follows: 'ACA694' }), 'shape');
  assert.equal(bad({ v: 2 }), 'version');
  assert.equal(bad({ v: 'one' }), 'version');
  assert.equal(bad({ v: 1, follows: [{ kind: 'hex', id: '~c0ffe' }] }), 'follows');
  assert.equal(bad({ v: 1, follows: [{ kind: 'cs', id: 'ac 694' }] }), 'follows');
  assert.equal(bad({ v: 1, follows: [{ kind: 'reg', id: 'CGKJW' }] }), 'follows');
  assert.equal(bad({ v: 1, pad: 'x'.repeat(MAX_BYTES) }), 'size');
  assert.equal(parseSettings('{nope').ok, false);
  assert.equal(fromLink('#s=!!!').reason, 'json');
  assert.equal(fromLink('#x=abc').reason, 'shape');
  assert.equal(fromLink(`#s=${'A'.repeat(MAX_BYTES * 2)}`).reason, 'size');
});

test('mergeFollows: merge adds what is new (dedupes), replace takes the import', () => {
  const cur = [{ kind: 'cs', id: 'ACA694', last: { at: 1 } }, { kind: 'hex', id: 'c0ffee' }];
  const inc = [{ kind: 'cs', id: 'ACA694' }, { kind: 'cs', id: 'WJA101' }];
  assert.deepEqual(mergeFollows(cur, inc, 'merge'), [cur[0], cur[1], { kind: 'cs', id: 'WJA101' }]);
  // a follow kept by replace keeps its last sighting
  assert.deepEqual(mergeFollows(cur, inc, 'replace'), [cur[0], { kind: 'cs', id: 'WJA101' }]);
  assert.deepEqual(mergeFollows(cur, [], 'replace'), []);
});

test('summary: one line of what an import changes', () => {
  const o = exportSettings(state, follows, prefs);
  const km = (r) => `${r} km`;
  assert.equal(summary(o, km), '2 follows, flap, single, 80 km, YYT, to/from only');
  assert.equal(summary({ ...o, follows: [{ kind: 'cs', id: 'X1' }], layout: 'board', only: false, apt: null }, km), '1 follow, flap, board, 80 km');
  assert.equal(summary(parseSettings('{"v":1}').data, km), 'nothing to change');
});

test('imports are capped at MAX_FOLLOWS follows; your own export never exceeds the cap', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ kind: 'cs', id: `ACA${100 + i}` }));
  const r = parseSettings(JSON.stringify({ v: 1, follows: many(MAX_FOLLOWS + 1) }));
  assert.deepEqual(r, { ok: false, reason: 'count' });
  assert.equal(REASONS.count, 'Too many follows');
  assert.equal(parseSettings(JSON.stringify({ v: 1, follows: many(MAX_FOLLOWS) })).ok, true);
  // an export of a longer list keeps the first MAX_FOLLOWS, and it imports again (under 8 KB)
  const o = exportSettings(state, many(80), prefs);
  assert.equal(o.follows.length, MAX_FOLLOWS);
  assert.ok(JSON.stringify(o).length <= MAX_BYTES);
  assert.equal(fromLink(toLink(o)).ok, true);
});
