import test from 'node:test';
import assert from 'node:assert/strict';
import { nextIndex, mapSeconds } from '../js/single.js';

const order = ['a', 'b', 'c', 'd'];

test('nextIndex starts at the top of the grid order', () => {
  assert.equal(nextIndex(order, null, 1), 0);
  assert.equal(nextIndex([], null, 1), -1);
  assert.equal(nextIndex([], { key: 'a', i: 0 }, 1), -1);
});

test('nextIndex steps through the grid order and wraps both ways', () => {
  assert.equal(nextIndex(order, { key: 'a', i: 0 }, 1), 1);
  assert.equal(nextIndex(order, { key: 'd', i: 3 }, 1), 0);
  assert.equal(nextIndex(order, { key: 'a', i: 0 }, -1), 3);
  assert.equal(nextIndex(order, { key: 'c', i: 2 }, -1), 1);
  assert.equal(nextIndex(order, { key: 'b', i: 1 }, 0), 1);
});

test('nextIndex follows the order as it is now, not where the card was', () => {
  // "c" moved to the top (say it was followed): the next one is what now follows it
  assert.equal(nextIndex(['c', 'a', 'b', 'd'], { key: 'c', i: 2 }, 1), 1);
});

test('nextIndex survives the current flight leaving', () => {
  // "b" (at 1) left: the one that slid into its place is next, the one before it is previous
  assert.equal(nextIndex(['a', 'c', 'd'], { key: 'b', i: 1 }, 1), 1);
  assert.equal(nextIndex(['a', 'c', 'd'], { key: 'b', i: 1 }, 0), 1);
  assert.equal(nextIndex(['a', 'c', 'd'], { key: 'b', i: 1 }, -1), 0);
  // it was last: wrap to the top; going back lands on the new last
  assert.equal(nextIndex(['a', 'b', 'c'], { key: 'd', i: 3 }, 1), 0);
  assert.equal(nextIndex(['a', 'b', 'c'], { key: 'd', i: 3 }, -1), 2);
  // the only one left
  assert.equal(nextIndex(['z'], { key: 'b', i: 1 }, 1), 0);
});

test('one flight stays', () => {
  assert.equal(nextIndex(['a'], { key: 'a', i: 0 }, 1), 0);
  assert.equal(nextIndex(['a'], { key: 'a', i: 0 }, -1), 0);
});

test('mapSeconds: the map turn lasts the delay, at most 10 s', () => {
  assert.equal(mapSeconds(5), 5);
  assert.equal(mapSeconds(10), 10);
  assert.equal(mapSeconds(60), 10);
});
