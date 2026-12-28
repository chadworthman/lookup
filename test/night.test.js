import test from 'node:test';
import assert from 'node:assert/strict';
import * as N from '../js/night.js';
import { sunAt } from '../js/sky.js';

const at = (t, lat = 47.6, lon = -52.7) => N.moonAt(Date.parse(t), lat, lon);

test('the moon is full and new when it was', () => {
  assert.equal(N.phaseText(at('2026-12-24T01:28Z')), 'Full moon');
  assert.equal(N.phaseText(at('2026-08-12T17:37Z')), 'New moon');
  assert.match(N.phaseText(at('2026-12-28T23:00Z')), /^Waning gibbous, \d\d%$/);
  assert.match(N.phaseText(at('2026-12-20T23:00Z')), /^Waxing gibbous/);
});

test('at an eclipse the moon is in front of the sun', () => {
  const t = Date.parse('2026-08-12T17:48Z'), m = N.moonAt(t, 64.15, -21.94), s = sunAt(t, 64.15, -21.94);   // Reykjavik
  assert.ok(Math.acos(m.to[0] * s.to[0] + m.to[1] * s.to[1] + m.to[2] * s.to[2]) * 180 / Math.PI < 0.6);
});

test('the lit side faces the sun, square to the moon', () => {
  const t = Date.parse('2026-12-28T23:00Z'), m = at('2026-12-28T23:00Z'), s = sunAt(t, 47.6, -52.7), v = N.litSide(m.to, s.to);
  assert.ok(Math.abs(v[0] * m.to[0] + v[1] * m.to[1] + v[2] * m.to[2]) < 1e-9);
  assert.ok(v[0] * s.to[0] + v[1] * s.to[1] + v[2] * s.to[2] > 0);
});

test('Polaris stands north, as high as the latitude; no star is below the ground', () => {
  const [e, n, u] = N.toward(2.53 * 15, 89.3, Date.now(), 47.6, -52.7);
  assert.ok(Math.abs(Math.asin(u) * 180 / Math.PI - 47.6) < 1 && n > 0 && Math.abs(e) < 0.02);
  const up = N.starsAt(Date.now(), 47.6, -52.7);
  assert.ok(up.length > 150 && up.every((s) => s.to[2] > 0));
  assert.ok(N.STARS.every((s) => s.slice(0, 3).every(Number.isFinite)));
  assert.equal(N.starlight(5), 0); assert.equal(N.starlight(-20), 1);
});
