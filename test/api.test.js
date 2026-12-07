import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, pollMs, baseFor, skyLabel } from '../js/api.js';

// A fetch stand-in that records URLs and answers with `reply`.
function stub(reply) {
  const urls = [];
  const fn = async (url) => { urls.push(url); return reply(url); };
  fn.urls = urls;
  return fn;
}
const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('base URL: the cache on Spacefast, else the local one', () => {
  assert.equal(baseFor('lookup.space.fast'), 'https://lookup-cache.space.fast');
  assert.equal(baseFor('localhost'), 'http://localhost:8786');
});

test('api builds lists with ~ and never a comma', async () => {
  const f = stub(() => json({ v: 1, f: {}, stale: [] }));
  const api = createApi('http://x', f);
  await api.flights({ cs: ['ACA858', 'WJA445'], hex: [] });
  await api.flights({ cs: ['ACA858'], hex: ['c05f3a', 'c0181b'] });
  assert.equal(f.urls[0], 'http://x/api/flight?cs=ACA858~WJA445');
  assert.equal(f.urls[1], 'http://x/api/flight?cs=ACA858&hex=c05f3a~c0181b');
  await api.near('47.75_-52.75');
  await api.near('47.75_-52.75', true);
  await api.route('ACA858');
  assert.deepEqual(f.urls.slice(2), [
    'http://x/api/near?cell=47.75_-52.75',
    'http://x/api/near?cell=47.75_-52.75&fs=1',
    'http://x/api/routes?cs=ACA858',
  ]);
  assert.ok(f.urls.every((u) => !u.includes(',') && !u.includes('%2C')));
});

test('a good answer comes back as it is', async () => {
  const body = { v: 1, at: 1, age: 0, a: [], r: {}, miss: [] };
  assert.deepEqual(await createApi('http://x', stub(() => json(body))).near('47.75_-52.75'), body);
});

test('a failed fetch resolves {err}: network, 500, not JSON', async () => {
  const down = createApi('http://x', async () => { throw new TypeError('Failed to fetch'); });
  assert.ok((await down.near('47.75_-52.75')).err);
  const five = createApi('http://x', stub(() => json({ error: 'boom' }, 500)));
  const r = await five.near('47.75_-52.75');
  assert.ok(r.err);
  assert.equal(r.a, undefined);                 // nothing the model could take for an empty sky
  const junk = createApi('http://x', stub(() => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } })));
  assert.ok((await junk.route('ACA858')).err);
});

test('pollMs: 30 s full-screen, 120 s after 10 min idle, else 60 s', () => {
  assert.equal(pollMs({ fullscreen: true, idleMs: 0 }), 30e3);
  assert.equal(pollMs({ fullscreen: false, idleMs: 10 * 60e3 }), 120e3);
  assert.equal(pollMs({ fullscreen: false, idleMs: 9 * 60e3 }), 60e3);
  assert.equal(pollMs({ fullscreen: true, idleMs: 60 * 60e3 }), 30e3);   // a wall display: idle but watched
});

test('aircraft: one hex, no comma', async () => {
  const f = stub(() => json({ v: 1, hex: 'c05f3a', a: 0 }));
  const api = createApi('http://x', f);
  assert.deepEqual(await api.aircraft('c05f3a'), { v: 1, hex: 'c05f3a', a: 0 });
  assert.equal(f.urls[0], 'http://x/api/aircraft?hex=c05f3a');
});

test('empty-sky label: SKIES CLEAR once answered, BLOCKED on a 403 (edge challenge or firewall), else NO SIGNAL', () => {
  assert.equal(skyLabel(true, ''), 'SKIES CLEAR');
  assert.equal(skyLabel(false, 'http 403'), 'BLOCKED');
  assert.equal(skyLabel(false, 'network'), 'NO SIGNAL');
  assert.equal(skyLabel(false, 'http 502'), 'NO SIGNAL');
  assert.equal(skyLabel(false, 'not json'), 'NO SIGNAL');
});
