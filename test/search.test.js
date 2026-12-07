import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchAirports, fold } from '../js/search.js';

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const airports = load('../data/airports.json');
const places = load('../data/places.json');
const codes = (q) => searchAirports(q, airports, places).map((r) => r.code);

test('fold: accents, case and punctuation do not matter', () => {
  assert.equal(fold("St. John's"), 'st johns');
  assert.equal(fold('Montréal–Trudeau'), 'montreal trudeau');
});

test('an exact code comes first, labelled with our name or the city', () => {
  assert.equal(codes('yyt')[0], 'YYT');
  assert.deepEqual(searchAirports('YYT', airports, places)[0], { code: 'YYT', label: "YYT · St. John's" });
  assert.equal(searchAirports('LHR', airports, places)[0].label, 'LHR · London Heathrow');
});

test('city prefix, accent-insensitive: "st johns", "montreal", "toronto"', () => {
  assert.equal(codes('st johns')[0], 'YYT');
  assert.ok(codes('st john').includes('YYT'));
  assert.ok(codes('toronto').includes('YYZ'));
  assert.ok(codes('montreal').includes('YUL'));
});

test('name prefix and substring: "pearson", "heathrow"', () => {
  assert.equal(codes('pearson')[0], 'YYZ');
  assert.equal(codes('heathrow')[0], 'LHR');
  assert.ok(codes('trudeau').includes('YUL'));
});

test('ranking: exact code > city prefix > name prefix > substring', () => {
  const r = codes('ber');
  assert.equal(r[0], 'BER');                         // exact code
  assert.ok(r.slice(1).some((c) => airports[c][2].toLowerCase().startsWith('ber')));
  const lon = codes('london');
  assert.ok(lon.indexOf('LHR') < lon.indexOf('YXU') || !lon.includes('YXU'));   // named airports first among city matches
});

test('at most 8, nothing for nothing', () => {
  assert.ok(codes('a').length <= 8);
  assert.deepEqual(codes(''), []);
  assert.deepEqual(codes('  '), []);
  assert.deepEqual(codes('zzzzqq'), []);
  assert.deepEqual(searchAirports('yyt', null), []);
});
