import test from 'node:test';
import assert from 'node:assert/strict';
import { shareUrl } from '../js/share.js';
import { fromUrl } from '../js/url.js';

const base = 'https://lookup.space.fast/';
const at = { apt: 'YYT', r: 80, mode: 'flap', only: true, layout: 'board' };

test('view link: the page URL with airport, range, mode and to/from only', () => {
  assert.equal(shareUrl(at, { base }), 'https://lookup.space.fast/?apt=YYT&r=80&mode=flap&only=1');
  assert.equal(shareUrl({ ...at, layout: 'single' }, { base }), 'https://lookup.space.fast/?apt=YYT&r=80&mode=flap&only=1&layout=single');
});

test('a 3D view link carries its angle, zoom and ground, and reads back', () => {
  const url = shareUrl({ ...at, layout: 'model' }, { base, cam: { yaw: 143.4, tilt: 31.6, zoom: 1.254, ground: 'photo' } });
  assert.ok(url.endsWith('&layout=model&v=143_32_125&g=photo') && !url.includes(','));
  assert.deepEqual(fromUrl(new URL(url).search).cam, { yaw: 143, tilt: 32, zoom: 1.25, ground: 'photo' });
  assert.equal(shareUrl(at, { base, cam: { yaw: 359.8, tilt: 30, zoom: 1, ground: 'model' } }).endsWith('&v=0_30_100'), true);
  for (const bad of ['?v=', '?v=1,2,3', '?v=a_b_c']) assert.ok(!('cam' in fromUrl(bad)));
  assert.deepEqual(fromUrl('?v=999_99_999').cam, { yaw: 279, tilt: 90, zoom: 4, ground: 'model' });
});

test('view link never carries the visitor’s location', () => {
  // centred on the visitor: no airport, so no centre at all (and "only" means nothing)
  const url = shareUrl({ apt: null, r: 40, mode: 'matrix', only: true, layout: 'board', lat: 47.61, lon: -52.75, centre: { lat: 47.61, lon: -52.75 } }, { base });
  assert.equal(url, 'https://lookup.space.fast/?r=40&mode=matrix');
  assert.ok(!/47|52|lat|lon/.test(url));
  assert.ok(!url.includes(','));
});

test('flight link: ?f= for an airline callsign, else ?h= for its ICAO address', () => {
  assert.equal(shareUrl(at, { base, flight: { cs: 'ACA694', hex: 'c0ffee' } }), 'https://lookup.space.fast/?f=ACA694&mode=flap');
  assert.equal(shareUrl(at, { base, flight: { cs: 'CGKJW', hex: 'c0ffee' } }), 'https://lookup.space.fast/?h=c0ffee&mode=flap');
  assert.equal(shareUrl(at, { base, flight: { cs: '', hex: 'abc123' } }), 'https://lookup.space.fast/?h=abc123&mode=flap');
  // a "~" address can't be linked; with no airline callsign either, there's no link
  assert.equal(shareUrl(at, { base, flight: { cs: 'CGKJW', hex: '~c0ffe' } }), null);
  assert.equal(shareUrl(at, { base, flight: { cs: 'ACA694', hex: '~c0ffe' } }), 'https://lookup.space.fast/?f=ACA694&mode=flap');
});

test('flight links never carry a location, and the page reads them back', () => {
  const url = shareUrl({ ...at, apt: null, lat: 47.61, lon: -52.75 }, { base, flight: { cs: 'ACA694', hex: 'c0ffee', km: 12, lat: 47.6 } });
  assert.ok(!/47|52|apt|r=/.test(url));
  assert.deepEqual(fromUrl(new URL(url).search).watch, { kind: 'cs', id: 'ACA694' });
  assert.deepEqual(fromUrl('?h=C0FFEE').watch, { kind: 'hex', id: 'c0ffee' });
  assert.equal(fromUrl('?h=~c0ffe').watch, null);
  assert.equal(fromUrl('?f=AC 694').watch, null);
  assert.equal(fromUrl('').watch, null);
});
