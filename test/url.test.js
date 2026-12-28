import test from 'node:test';
import assert from 'node:assert/strict';
import { fromUrl, toUrl } from '../js/url.js';

test('fromUrl defaults: no airport, 150 km, matrix, not to/from only', () => {
  assert.deepEqual(fromUrl(''), { apt: null, r: 150, mode: 'matrix', only: false, layout: 'board', watch: null });
});

test('fromUrl reads every field, cleaning what it can', () => {
  assert.deepEqual(fromUrl('?apt=yyt&r=40&mode=flap&only=1'), { apt: 'YYT', r: 40, mode: 'flap', only: true, layout: 'board', watch: null });
  // junk falls back to the defaults; range is held to the slider's 5-250
  assert.deepEqual(fromUrl('?apt=<b>&r=9999&mode=tv&only=yes'), { apt: null, r: 250, mode: 'matrix', only: false, layout: 'board', watch: null });
  assert.equal(fromUrl('?r=1').r, 5);
  assert.equal(fromUrl('?r=abc').r, 150);
});

test('fromUrl takes a remembered mode when the URL has none', () => {
  assert.equal(fromUrl('', { mode: 'flap' }).mode, 'flap');
  assert.equal(fromUrl('?mode=matrix', { mode: 'flap' }).mode, 'matrix');
});

test('toUrl round-trips and never writes a comma', () => {
  const s = { apt: 'YYT', r: 80, mode: 'flap', only: true, layout: 'board', watch: null };
  assert.equal(toUrl(s), '?apt=YYT&r=80&mode=flap&only=1');
  assert.deepEqual(fromUrl(toUrl(s)), s);
  const plain = { apt: null, r: 25, mode: 'matrix', only: false, layout: 'board', watch: null };
  assert.equal(toUrl(plain), '?r=25&mode=matrix');
  assert.deepEqual(fromUrl(toUrl(plain)), plain);
  assert.ok(!toUrl(s).includes(','));
});

test('the Single layout is in the URL; the board is the default and left out', () => {
  const s = { apt: 'YYT', r: 80, mode: 'flap', only: true, layout: 'single', watch: null };
  assert.equal(toUrl(s), '?apt=YYT&r=80&mode=flap&only=1&layout=single');
  assert.deepEqual(fromUrl(toUrl(s)), s);
  assert.equal(fromUrl('?layout=wall').layout, 'board');
});

test('a shared flight (?f= / ?h=) is in the URL while it is open', () => {
  const s = { apt: null, r: 80, mode: 'flap', only: false, layout: 'board', watch: { kind: 'cs', id: 'ACA694' } };
  assert.equal(toUrl(s), '?r=80&mode=flap&f=ACA694');
  assert.deepEqual(fromUrl(toUrl(s)), s);
  assert.equal(toUrl({ ...s, watch: { kind: 'hex', id: 'c0ffee' } }), '?r=80&mode=flap&h=c0ffee');
});
