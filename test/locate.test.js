import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { locate } from '../js/locate.js';

// A stand-in for navigator.geolocation that answers the way it's told.
const geo = (fn) => ({ getCurrentPosition: (ok, fail, opts) => fn(ok, fail, opts) });

test('locate: a position', async () => {
  const r = await locate(10000, geo((ok) => ok({ coords: { latitude: 47.6, longitude: -52.7 } })));
  assert.deepEqual(r, { lat: 47.6, lon: -52.7 });
});

test('locate: denied', async () => {
  const r = await locate(10000, geo((ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 })));
  assert.deepEqual(r, { err: 'denied' });
});

test('locate: unavailable, and no geolocation at all', async () => {
  assert.deepEqual(await locate(10000, geo((ok, fail) => fail({ code: 2 }))), { err: 'unavailable' });
  assert.deepEqual(await locate(10000, null), { err: 'unavailable' });
});

test('locate: 10 s timeout even when the browser never answers', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let opts;
    const p = locate(undefined, geo((ok, fail, o) => { opts = o; }));    // never calls back
    assert.equal(opts.timeout, 10000);
    mock.timers.tick(9999);
    let done = false;
    p.then(() => { done = true; });
    await Promise.resolve();
    assert.equal(done, false);
    mock.timers.tick(1);
    assert.deepEqual(await p, { err: 'timeout' });
  } finally {
    mock.timers.reset();
  }
});
