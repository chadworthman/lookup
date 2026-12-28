import test from 'node:test';
import assert from 'node:assert/strict';
import { camera, axes, solid } from '../js/solid.js';
import { PLANES } from '../js/planes.js';
import { SPANS } from '../js/spans.js';
import { fromUrl } from '../js/url.js';

const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));

test('camera: looking north, east is right, up is up and south is nearer', () => {
  const c = camera(0, 30);
  near(c.at(1, 0, 0), [1, 0, 0]);
  assert.ok(c.at(0, 0, 1)[1] < 0);
  assert.ok(c.at(0, -1, 0)[2] > c.at(0, 1, 0)[2]);
  near(camera(180, 30).at(1, 0, 0), [-1, 0, 0]);   // turned right round, east is left
  assert.ok(Math.abs(camera(0, 90).at(0, 1, 0)[1] + 1) < 1e-9);   // from straight above, north is up
});

test('axes: heading east, forward is east and its right is south', () => {
  const a = axes(90);
  near(a.f, [1, 0, 0]); near(a.s, [0, -1, 0]); near(a.u, [0, 0, 1]);
  assert.ok(axes(0, 10).f[2] > 0);
});

test('every type makes a sound solid, its wings as wide as the FAA says', () => {
  for (const k of Object.keys(PLANES)) {
    const s = solid(k), nums = JSON.stringify(s);
    assert.ok(s.body.length > 1 && !/null|NaN/.test(nums), k);
  }
  const a = solid('A320'), wing = Math.max(...a.parts.filter((p) => p.k === 'flat' && p.tone === 0).flatMap((p) => p.pts.map((q) => q[1])));
  assert.ok(Math.abs(wing * 2 * a.L - SPANS.A320) < 0.01);
  assert.equal(solid('nope', { heli: true }), solid('B407'));
});

test('an address can open the model', () => assert.equal(fromUrl('?layout=model').layout, 'model'));

test('terrain: tile sums and heights', async () => {
  const { cover, mercX, mercY, feet } = await import('../js/terrain.js');
  assert.ok(Math.abs(mercX(0) - 0.5) < 1e-9 && Math.abs(mercY(0) - 0.5) < 1e-9 && mercY(60) < mercY(10));
  assert.ok(Math.abs(feet(128, 100, 0) - 328.084) < 0.01);
  for (const [lat, lon, km] of [[47.6, -52.7, 150], [-33.9, 151.2, 40], [64, -22, 240]]) {
    const c = cover(lat, lon, km, 560, 12), many = (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1);
    assert.ok(many <= 36, `${many} tiles`);
    assert.ok(c.x0 / c.n <= mercX(lon) && (c.x1 + 1) / c.n >= mercX(lon) && c.y0 / c.n <= mercY(lat) && (c.y1 + 1) / c.n >= mercY(lat));
  }
});

test('ground tiles are asked for the right way round', async () => {
  const { RELIEF, PHOTO } = await import('../js/terrain.js');
  assert.match(RELIEF(8, 90, 89), /^https:\/\/s3\.amazonaws\.com\/.*\/8\/90\/89\.png$/);
  assert.match(PHOTO(8, 90, 89), /^https:\/\/tiles\.maps\.eox\.at\/.*\/8\/89\/90\.jpg$/);   // row, then column
});

test('the middle of a relief keeps its heights', async () => {
  const { middle } = await import('../js/terrain.js'), slope = (e, n) => 100 + 50 * e - 20 * n;
  const rel = { base: 30, h: 1, deep: 2, at: (e, n, h) => (h === 2 ? -1 : 1) * slope(e, n) }, m = middle(rel, 0.25, 5);
  assert.equal(m.base, 30);
  assert.equal(m.h[24], slope(0.25, 0.25)); assert.equal(m.h[0], slope(-0.25, -0.25)); assert.equal(m.deep[12], -100);
  assert.equal(m.at(1, 0), slope(0.25, 0));
});
