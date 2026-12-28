import test from 'node:test';
import assert from 'node:assert/strict';
import { windAt, windText, hue } from '../js/views/wind.js';

const L = [[2000, 90, 20], [10000, 180, 40], [30000, 270, 100]], near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
test('the wind at a height: where it blows, between levels, and as the nearest beyond them', () => {
  assert.ok(near(windAt(L, 2000), [-20, 0]));          // from the east, blows west
  assert.ok(near(windAt(L, 10000), [0, 40]));
  assert.ok(near(windAt(L, 6000), [-10, 20]));
  assert.ok(near(windAt(L, 45000), [100, 0]) && near(windAt(L, 0), [-20, 0]));
  assert.equal(windAt([], 5000), null);
});
test('what it does for a plane', () => {
  assert.equal(windText(L, 30000, 90, 'kt'), 'Wind W 100kt, 100kt tailwind');
  assert.equal(windText(L, 40000, 270, 'kt'), 'Wind W 100kt, 100kt headwind');
  assert.equal(windText(L, 30000, 0, 'kt'), 'Wind W 100kt, across');
  assert.equal(windText([[5000, 10, 1]], 5000, 0, 'kt'), 'Calm');
});
test('its colour runs from pale to pink and stops there', () => {
  assert.deepEqual(hue(0), [205, 226, 240]);
  assert.deepEqual(hue(45), [255, 224, 102]);
  assert.deepEqual(hue(300), hue(120));
});
