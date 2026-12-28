import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as F from '../js/follow.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const YYT = read('runways/Y.json').YYT, airports = read('airports.json');
const at = (km, over = {}) => { const [la, lo, lb, lob] = YYT[0], c = Math.cos(la * Math.PI / 180), d = [(lob - lo) * c, lb - la], l = Math.hypot(...d); return { lat: la - d[1] / l * km / 111.32, lon: lo - d[0] / l * km / 111.32 / c, trk: 86, trend: 'down', ...over }; };

test('every runway is a sane one at a known airport', () => {
  let n = 0;
  for (const f of readdirSync(new URL('../data/runways/', import.meta.url))) for (const [code, list] of Object.entries(read(`runways/${f}`))) {
    assert.ok(airports[code], code);
    for (const r of list) { n++; assert.equal(r.length, 9); assert.match(r[5], /^\d/); assert.ok(r[4] > 20 && r[4] <= 400, `${code} ${r[4]}`); }
  }
  assert.ok(n > 4000);
});
test('lined up with a runway: which one, and how far to go', () => {
  const f = F.onFinal(at(5), YYT);
  assert.ok(Math.abs(f.km - 5) < 0.05 && Math.abs(f.way - 86) < 2 && Math.abs(f.long - 2.59) < 0.1);
  assert.ok(F.onFinal(at(-1), YYT).km < 0, 'over the runway');
  assert.equal(F.onFinal(at(5, { trk: 266 }), YYT), null, 'going the other way');
  assert.equal(F.onFinal(at(5, { trend: 'up' }), YYT), null, 'going round, or just off');
  assert.equal(F.onFinal(at(30), YYT), null, 'too far out');
  assert.equal(F.onFinal(at(5), null), null);
});
test('it comes down to the ground on the runway, however far out the reported height is', () => {
  for (const wrong of [-250, 0, 250]) {
    let last = Infinity;
    for (let km = 10; km > -1; km -= 0.05) { const h = F.settle(F.slope(km) + wrong, { km }); assert.ok(h >= 0 && h <= last + 1e-6, `${wrong} ${km}`); last = h; }
    assert.equal(last, 0);
  }
  assert.equal(F.settle(9000, { km: 3 }), 9000, 'just flying over');
  assert.equal(F.settle(1200, null), 1200);
});
test('the airport it is making for, else the nearest', () => {
  const list = [['AAA', 47.62, -52.75], ['BBB', 47.9, -52.75]], f = { lat: 47.65, lon: -52.75 };
  assert.equal(F.fieldFor(f, list)[0], 'AAA');
  assert.equal(F.fieldFor({ ...f, ends: [{ code: 'ZZZ' }, { code: 'BBB' }] }, list)[0], 'BBB');
  assert.equal(F.fieldFor({ lat: 45, lon: -52.75 }, list), null);
});
test('closer in and truer to life the lower it is', () => {
  assert.ok(F.closeness(0) > F.closeness(3000) && F.closeness(3000) > F.closeness(35000));
  assert.equal(F.taller(0), 1); assert.ok(F.taller(35000) > 2);
});
const tower = { apt: 'YYT', at: [YYT[0][0], YYT[0][1]], elevation: 400 }, plane = (key, km, over = {}) => ({ key, ...at(km), altFt: 400 + km * 172, fix: { gs: 140 }, ends: [{ code: 'YYZ' }, { code: 'YYT' }], ...over });
test('tower: a landing from two minutes out, through its roll, then let go', () => {
  const w = F.watchTower(); let first = null, last = null;
  for (let s = 0; s < 260; s++) {
    const km = 13 - s * 0.072, down = km < -0.3, r = w.step([plane('a', Math.max(-2, km), down ? { gnd: true, trend: 'level', altFt: 0 } : {})], YYT, tower, s * 1000);
    if (r.now) { first ??= km / 0.072; last = s; }
  }
  assert.ok(first > 112 && first <= 121, `${first}`);
  assert.ok(Math.abs(last - (13.3 / 0.072 + 15)) < 3, `${last}`);
});
test('tower: a takeoff for two minutes, from the roll', () => {
  const w = F.watchTower(); let n = 0;
  for (let s = 0; s < 200; s++) if (w.step([plane('b', 0, s < 20 ? { gnd: true, trend: 'level', altFt: 0 } : { trend: 'up', altFt: 400 + s * 30 })], YYT, tower, s * 1000).now?.what === 'off') n++;
  assert.equal(n, 120);
});
test('tower: a touchdown comes before a takeoff already seen, and a new takeoff is fitted in before a landing that has time', () => {
  const up = (key) => plane(key, 0, { trend: 'up', altFt: 1000 }), w = F.watchTower();
  assert.equal(w.step([up('b')], YYT, tower, 0).now.key, 'b');
  assert.equal(w.step([up('b'), plane('a', 2)], YYT, tower, 10e3).now.key, 'b');
  assert.equal(w.step([up('b'), plane('a', 1)], YYT, tower, 41e3).now.key, 'a');
  const v = F.watchTower();
  assert.equal(v.step([plane('a', 8)], YYT, tower, 0).now.key, 'a');
  assert.equal(v.step([plane('a', 7.5), up('b')], YYT, tower, 7e3).now.key, 'b');
});
test('tower: nothing on, and what comes next; parked, passing over and vehicles left alone', () => {
  const r = F.watchTower().step([plane('a', 40, { times: { left: 11 }, trend: 'level', altFt: 20000 }), plane('p', 0, { gnd: true, fix: { gs: 3 } }), plane('v', 0, { gnd: true, vehicle: true, fix: { gs: 60 } }), plane('o', 1, { altFt: 36000, trend: 'level', ends: null })], YYT, tower, 0);
  assert.equal(r.now, null); assert.deepEqual(r.next, { key: 'a', eta: 660 });
});
test("airports' ICAO codes, for LiveATC", () => {
  let n = 0;
  for (const f of readdirSync(new URL('../data/icao/', import.meta.url))) for (const [code, id] of Object.entries(read(`icao/${f}`))) { n++; assert.ok(airports[code] && code[0] === f[0], code); assert.match(id, /^[A-Z]{4}$/); }
  assert.ok(n > 3500, `${n}`);
  assert.deepEqual([['Y', 'YYT'], ['Y', 'YYZ'], ['L', 'LHR'], ['J', 'JFK']].map(([k, c]) => read(`icao/${k}.json`)[c]), ['CYYT', 'CYYZ', 'EGLL', 'KJFK']);
});
test('tower: the arrivals and departures', () => {
  const log = new Map(), f = (key, from, to, over) => ({ key, flightNo: key.toUpperCase(), ends: [{ code: from, city: from }, { code: to, city: to }], ...over }), at = (min, list) => F.timetable(list, 'YYT', min * 60e3, log);
  let t = at(0, [f('a', 'YYZ', 'YYT', { times: { left: 9 } }), f('b', 'YHZ', 'YYT', { times: { left: 3 } }), f('c', 'YYT', 'YUL', { gnd: true }), f('d', 'YYT', 'LHR', { times: { up: 20 } }), f('o', 'JFK', 'LHR', {}), f('x', 'YYT', 'YYT', {}), { key: 'n' }]);
  assert.deepEqual(t.in.map((r) => [r.key, r.min, r.state]), [['b', 3, 'due'], ['a', 9, 'due']]);
  assert.deepEqual(t.out.map((r) => [r.key, r.min, r.state]), [['c', null, 'ground'], ['d', 6, 'off']]);
  t = at(3, [f('a', 'YYZ', 'YYT', { times: { left: 6 } }), f('b', 'YHZ', 'YYT', { gnd: true }), f('c', 'YYT', 'YUL', { times: { up: 14 } })]);
  assert.deepEqual(t.in.map((r) => [r.key, r.min, r.state]), [['b', 0, 'down'], ['a', 6, 'due']]);
  assert.deepEqual(t.out.map((r) => [r.key, r.min, r.state]), [['c', 0, 'off']], 'seen to leave, so timed from then; the other is out of range');
  t = at(10, [f('a', 'YYZ', 'YYT', { gnd: true })]);
  assert.deepEqual(t.in.map((r) => [r.key, r.min]), [['a', 0], ['b', 7]], 'gone quiet, still up'); assert.deepEqual(t.out, []);
  assert.deepEqual(at(40, []), { in: [], out: [] });
});
