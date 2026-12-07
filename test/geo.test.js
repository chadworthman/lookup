import test from 'node:test';
import assert from 'node:assert/strict';
import { km, cellOf, deadReckon } from '../js/geo.js';

test('km', () => {
  assert.ok(Math.abs(km(47.62, -52.75, 43.68, -79.63) - 2120) < 15);   // YYT-YYZ
  assert.ok(Math.abs(km(0, 179.9, 0, -179.9) - 22.2) < 0.5);          // antimeridian
});
test('cellOf', () => {
  assert.equal(cellOf(47.62, -52.75), '47.75_-52.75');
  assert.equal(cellOf(47.5, -53.0), '47.75_-52.75');
  assert.equal(cellOf(-33.9, 151.2), '-33.75_151.25');
});
test('deadReckon', () => {
  const p = deadReckon({ lat: 0, lon: 179.99, alt: 1000, gs: 360, vr: -1200, trk: 90 }, 60);
  assert.ok(p.lon < -179.8);
  assert.equal(p.alt, 0);
  assert.ok(Math.abs(km(0, 179.99, p.lat, p.lon) - 11.1) < 0.2);
});
