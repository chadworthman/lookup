import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';
import { matrixLayout } from '../js/views/matrix-dm.js';
import { flapLayout, DRUM } from '../js/views/flap-dm.js';
import { ADVANCE } from '../js/font.js';

// near.json and flight.json are real answers saved from the running cache
// (cell 47.75_-52.75, St. John's, 2026-11-30 01:30 UTC). The other tests use
// the hand-written *-sample.json scenarios (landed, lost, route 0, empty
// callsign...) that one real minute of sky can't cover. These tests make sure
// the samples keep the real shapes, and that the model and both layouts
// handle a real answer end to end.
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = {
  types: load('../data/types.json'),
  airlines: load('../data/airlines.json'),
  places: load('../data/places.json'),
  colours: load('../data/colours.json'),
};
const near = load('./fixtures/near.json');
const flight = load('./fixtures/flight.json');
const NOW = near.at + near.age * 1000 + 2000;
const YYT = { lat: 47.6186, lon: -52.7519, label: "St. John's", apt: 'YYT' };
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
function model() {
  const m = createModel(data, { store: mem(), now: NOW });
  m.setCentre(YYT);
  m.ingestNear(near, NOW);
  return m;
}
const keys = (o) => Object.keys(o).sort();

test('the hand-written samples have the real answers\' shapes', () => {
  const sNear = load('./fixtures/near-sample.json');
  assert.deepEqual(keys(sNear), keys(near));
  for (const a of [...near.a, ...sNear.a]) assert.equal(a.length, 12);
  const route = Object.values(near.r).find(Boolean);
  const sRoute = Object.values(sNear.r).find(Boolean);
  assert.deepEqual(keys(sRoute), keys(route));
  assert.equal(sRoute.o.length, route.o.length);
  const sFlight = load('./fixtures/flight-sample.json');
  assert.deepEqual(keys(sFlight), keys(flight));
  const entry = Object.values(flight.f)[0];
  assert.deepEqual(keys(Object.values(sFlight.f)[0]), keys(entry));
});

test('a real near answer: every card worded, routes known or queued', () => {
  const m = model();
  m.setPrefs({ units: { dist: 'km' } });
  assert.equal(m.cell(), '47.75_-52.75');
  const fl = m.flights();
  assert.equal(fl.length, near.a.length);
  for (const f of fl) {
    assert.ok(f.msg.length > 0);
    assert.match(f.kmText, /^\d+km$/);
    assert.match(f.altText, /^(FL\d+|\d+ft|GND)$/);
    if (near.r[f.cs]) { assert.equal(f.routed, true); assert.ok(f.place.length > 0, f.cs); }
  }
  // the routes the cache didn't have are exactly what the page asks for, one each
  assert.deepEqual([...m.routeQueue()].sort(), [...near.miss].sort());
});

test('a real flight answer: followed planes first, chips with routes', () => {
  const m = model();
  m.follow({ kind: 'cs', id: 'UAL40' });
  m.follow({ kind: 'cs', id: 'PVL922' });
  m.ingestFlights(flight, NOW);
  const fl = m.flights();
  assert.deepEqual(fl.slice(0, 2).map((f) => f.cs), ['UAL40', 'PVL922']);
  assert.ok(fl.slice(0, 2).every((f) => f.followed === 'cs'));
  assert.deepEqual(m.chips().map((c) => c.sub), ['EWR-FCO', 'YYR-YYT']);
});

test('both layouts fit every real card', () => {
  for (const f of model().flights()) {
    for (const phase of [0, 1]) {
      for (const r of matrixLayout(f, phase).runs) assert.ok(r.x + r.text.length * ADVANCE <= 129, `${f.cs}: ${r.text}`);
      const rows = flapLayout(f, phase).rows;
      assert.equal(rows.length, 6);
      for (const row of rows) {
        assert.equal([...row].length, 22);
        assert.ok([...row].every((ch) => DRUM.includes(ch)), row);
      }
    }
  }
});
