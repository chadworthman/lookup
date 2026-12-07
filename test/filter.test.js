import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';

// Task 7F: ground vehicles, stations and parked aircraft are hidden by default.
// near-lhr.json / near-yyz.json are real answers saved from the cache
// (Heathrow / Gatwick cell 51.25_-0.25; Pearson cell 43.75_-79.75, 2026-11-29).
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = {
  types: load('../data/types.json'),
  airlines: load('../data/airlines.json'),
  places: load('../data/places.json'),
  colours: load('../data/colours.json'),
};
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
function model(fixture, centre, show) {
  const ans = load(fixture);
  const now = ans.at + (ans.age || 0) * 1000 + 1000;
  const m = createModel(data, { store: mem(), now });
  m.setCentre(centre);
  m.setFilter({ r: 400 });
  if (show) m.setPrefs({ show });
  m.ingestNear(ans, now);
  return m;
}
const LHR = { lat: 51.47, lon: -0.4543, apt: 'LHR' };
const YYZ = { lat: 43.6777, lon: -79.6248, apt: 'YYZ' };
const css = (m) => m.flights().map((f) => f.cs);
const hexes = (m) => m.flights().map((f) => f.hex);

test('LHR: towers, SQB/LEADER/RANGER vehicles and parked aircraft hidden by default', () => {
  const m = model('./fixtures/near-lhr.json', LHR);
  for (const cs of ['SQB09', 'SQUID26', 'SQUID32', 'LEADER 5', 'WORKS 9', 'RANGER', 'EFW8CQ', 'DHK96F', 'JAKE27']) assert.ok(!css(m).includes(cs), cs);
  for (const hex of ['42584c', '42584b', '40836b']) assert.ok(!hexes(m).includes(hex), hex);   // TWR stations, a parked A21N
  for (const f of m.flights()) assert.ok(!f.cs || !/^(SQ|LEADER|RANGER|WORKS)/.test(f.cs));
});

test('LHR: "Show ground vehicles" brings back the vehicles, "Include aircraft on the ground" the parked aircraft', () => {
  const all = model('./fixtures/near-lhr.json', LHR, { vehicles: true, parked: true });
  for (const cs of ['SQB09', 'LEADER 5', 'RANGER', 'EFW8CQ']) assert.ok(css(all).includes(cs), cs);
  const veh = model('./fixtures/near-lhr.json', LHR, { vehicles: true, parked: false });
  assert.ok(css(veh).includes('SQUID26'));   // a vehicle, moving or not
  assert.ok(!css(veh).includes('EFW8CQ'));  // parked aircraft still hidden
  const parked = model('./fixtures/near-lhr.json', LHR, { vehicles: false, parked: true });
  assert.ok(css(parked).includes('EFW8CQ'));
  assert.ok(hexes(parked).includes('40836b'));
  assert.ok(!css(parked).includes('RANGER'));
  assert.ok(!hexes(parked).includes('42584c'));   // TWR is a station, not an aircraft
});

test('the count excludes hidden cards: flights() is what is shown', () => {
  const hidden = model('./fixtures/near-lhr.json', LHR).flights().length;
  const all = model('./fixtures/near-lhr.json', LHR, { vehicles: true, parked: true }).flights().length;
  assert.ok(all > hidden, `${all} > ${hidden}`);
});

test('YYZ: vehicles with no type on the ground hidden, airline callsigns are not vehicles', () => {
  const m = model('./fixtures/near-yyz.json', YYZ);
  for (const cs of ['TR440', 'TR442', 'TR852', 'BUS825', 'MTC262', 'PU459', 'BLUE349', 'MTC60']) assert.ok(!css(m).includes(cs), cs);
  assert.ok(m.flights().length > 0);
  assert.ok(m.flights().some((f) => /^ACA\d/.test(f.cs)));
  // a typeless vehicle without a category is still caught by the no-type rule
  const ans = load('./fixtures/near-yyz.json');
  const now = ans.at + ans.age * 1000 + 1000;
  const m2 = createModel(data, { store: mem(), now });
  m2.setCentre(YYZ);
  ans.a = [['c0ffee', 'SERV/TOW637', 43.68, -79.62, 0, 10, 0, 90, '', '', 1, 0], ['c0ffef', 'ACA1511', 43.68, -79.62, 0, 35, 0, 90, '', '', 1, 0]];
  m2.ingestNear(ans, now);
  assert.deepEqual(css(m2), ['ACA1511']);   // taxiing at 35 kt: an aircraft, shown
});

test('routeLine uses the IATA flight number', () => {
  const m = model('./fixtures/near-yyz.json', YYZ, { parked: true });
  for (const f of m.flights().filter((x) => x.routed)) {
    assert.ok(f.routeLine.startsWith(`${f.flightNo} `), f.routeLine);
    if (/^ACA\d/.test(f.cs)) assert.match(f.routeLine, /^AC\d+ [A-Z]{3}-[A-Z]{3}$/);
  }
});

test('heading is blank when stationary or slow on the ground (< 30 kt) and when no track', () => {
  const ans = load('./fixtures/near-lhr.json');
  const now = ans.at + ans.age * 1000 + 1000;
  const m = createModel(data, { store: mem(), now });
  m.setCentre(LHR);
  m.setPrefs({ show: { vehicles: true, parked: true } });
  ans.a = [
    ['aaaaa1', 'BAW1', 51.47, -0.45, 0, 0, 0, 270, 'A320', 'G-AAAA', 1, 0],
    ['aaaaa2', 'BAW2', 51.47, -0.45, 0, 29, 0, 270, 'A320', 'G-AAAB', 1, 0],
    ['aaaaa3', 'BAW3', 51.47, -0.45, 3000, 180, 0, 270, 'A320', 'G-AAAC', 0, 0],
    ['aaaaa4', 'BAW4', 51.47, -0.45, 3000, 180, 0, null, 'A320', 'G-AAAD', 0, 0],
  ];
  m.ingestNear(ans, now);
  const h = Object.fromEntries(m.flights().map((f) => [f.cs, f.headingText]));
  assert.deepEqual(h, { BAW1: '', BAW2: '', BAW3: '⬅W', BAW4: '' });
});

test('older 12-field answers (no category) still load', () => {
  const ans = load('./fixtures/near-lhr.json');
  ans.a = ans.a.map((x) => x.slice(0, 12));
  const now = ans.at + ans.age * 1000 + 1000;
  const m = createModel(data, { store: mem(), now });
  m.setCentre(LHR);
  m.setFilter({ r: 400 });
  m.ingestNear(ans, now);
  assert.ok(!css(m).includes('RANGER'));   // no type, on the ground, not an airline
});

test('regional callsigns read as their IATA flight numbers ("ROU1889" -> RV1889, "ENY3575" -> MQ3575)', async () => {
  const { toFlightNo } = await import('../js/names.js');
  assert.equal(toFlightNo('ROU1889', data.airlines), 'RV1889');
  assert.equal(toFlightNo('ENY3575', data.airlines), 'MQ3575');
  assert.equal(toFlightNo('ACA694', data.airlines), 'AC694');
  assert.equal(toFlightNo('XYZ123', data.airlines), 'XYZ123');   // no mapping: the callsign
  const m = model('./fixtures/near-yyz.json', YYZ, { parked: true });
  const rou = m.flights().find((f) => f.cs === 'ROU2004');
  if (rou) assert.equal(rou.routeLine, 'RV2004 TPA-YHZ');
});

test('arrivals, departures, overflights: each alone shows only its kind; together they show everything', () => {
  const kinds = (show) => model('./fixtures/near-yyz.json', YYZ, show).flights().map((f) => f.msgKind);
  const all = kinds({ arr: true, dep: true, enr: true });
  const arr = kinds({ arr: true, dep: false, enr: false }), dep = kinds({ arr: false, dep: true, enr: false }), enr = kinds({ arr: false, dep: false, enr: true });
  assert.ok(arr.length && dep.length && enr.length, `YYZ has some of each: ${arr.length}/${dep.length}/${enr.length}`);
  assert.ok(arr.every((k) => k === 'arr' || k === 'landed'));
  assert.ok(dep.every((k) => k === 'dep'));
  assert.ok(enr.every((k) => k === 'enr' || k === 'unk'));
  assert.equal(arr.length + dep.length + enr.length, all.length);
  assert.equal(kinds({ arr: false, dep: false, enr: false }).length, 0);
});
