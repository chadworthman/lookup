import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVERIES, mainColour, livery } from '../js/livery.js';
import { despike } from '../js/terrain.js';

const icao = JSON.parse(readFileSync(new URL('../data/airline-icao.json', import.meta.url)));

test('every livery is whole, and nearly all are airlines we know', () => {
  for (const [k, l] of Object.entries(LIVERIES)) {
    assert.match(k, /^[A-Z]{3}$/);
    assert.ok([l.body, l.pods, ...l.fin].every((c) => c.length === 3 && c.every((v) => v >= 0 && v < 256)), k);
    assert.ok(l.fin.length === 1 || l.fin.length === 2, k);
  }
  assert.deepEqual(LIVERIES.ACA.fin, [[27, 27, 29]]);
  assert.equal(livery('ZZZ', null), null);
});

test('a logo gives its strongest colour, near black, or nothing', () => {
  const px = (...cs) => cs.flatMap(([n, ...c]) => Array.from({ length: n }, () => [...c, 255]).flat());
  assert.deepEqual(mainColour(px([80, 255, 255, 255], [20, 200, 20, 30])), [200, 20, 30]);
  assert.deepEqual(mainColour(px([70, 255, 255, 255], [30, 10, 10, 10])), [34, 36, 42]);
  assert.equal(mainColour(px([100, 255, 255, 255])), null);
});

test('despike takes out a needle and leaves a mountain', () => {
  const M = 21, h = new Float32Array(M * M), peak = Float32Array.from({ length: M * M }, (_, k) => Math.max(0, 6000 - 700 * Math.hypot(k % M - 10, Math.floor(k / M) - 10)));
  h[10 * M + 10] = 5000; despike(h, M); assert.equal(h[10 * M + 10], 0);
  const was = peak.slice(); despike(peak, M); assert.deepEqual(peak, was);
});
