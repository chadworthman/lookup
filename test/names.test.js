import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shortPlace, toCallsign, toFlightNo, typeName } from '../js/names.js';

// Load the committed data files, same as the page does.
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const places = load('places.json');
const airlines = load('airlines.json');
const types = load('types.json');

test('shortPlace', () => {
  assert.equal(shortPlace('YYZ', 'Lester B. Pearson International Airport', 'Toronto', places), 'Toronto Pearson');
  assert.equal(shortPlace('YDF', 'Deer Lake Regional Airport', 'Deer Lake', {}), 'Deer Lake');
  assert.equal(shortPlace('YOW', 'Ottawa Macdonald-Cartier International Airport', 'Ottawa', {}), 'Ottawa Intl');
  assert.ok(shortPlace('XXX', 'A'.repeat(40), 'B'.repeat(30), {}).length <= 21);
});

test('shortPlace edge cases', () => {
  // " Intl" is only added when it fits.
  assert.equal(shortPlace('XXX', 'Foo International Airport', 'B'.repeat(18), {}), 'B'.repeat(18));
  // No municipality: fall back to the airport name.
  assert.equal(shortPlace('XXX', 'Some Field', '', {}), 'Some Field');
});

test('flight numbers', () => {
  assert.equal(toCallsign('ac 858', airlines), 'ACA858');
  assert.equal(toCallsign('ACA858', airlines), 'ACA858');
  assert.equal(toCallsign('PB1902', airlines), 'PVL1902');
  assert.equal(toCallsign('??', airlines), null);
  assert.equal(toFlightNo('WJA445', airlines), 'WS445');
  assert.equal(toFlightNo('CGKJW', airlines), 'CGKJW');
});

test('typeName', () => {
  assert.equal(typeName('BCS3', types), 'A220-300');
  assert.equal(typeName('ZZZZ', types), 'ZZZZ');
});

test('data files', () => {
  for (const [k, v] of Object.entries(types)) assert.ok(v.length <= 12, `${k} name too long`);
  assert.equal(load('colours.json').PVL, 'g');
  for (const c of Object.values(load('colours.json'))) assert.match(c, /^[roygbvw]$/);
  for (const iata of ['YYZ', 'LHR', 'JFK', 'CDG', 'YVR', 'YYT', 'YUL']) assert.ok(places[iata], iata);
  for (const v of Object.values(places)) assert.match(v, /^[A-Za-z0-9 .'-]{1,21}$/);
  const ap = load('airports.json');
  assert.equal(ap.YYT[2].length > 0, true);
  assert.ok(Math.abs(ap.YYT[0] - 47.6186) < 0.01);
});

test('airports.json names are printable ASCII', () => {
  for (const [k, v] of Object.entries(load('airports.json'))) assert.match(v[2], /^[\x20-\x7e]+$/, k);
});
test('common types and pinned airlines', () => {
  for (const c of ['E75L', 'E75S', 'E175', 'DH8D', 'B38M', 'A20N', 'BCS1']) assert.ok(types[c], c);
  assert.equal(airlines.F8, 'FLE');
});

test('shortPlace drops accents the boards cannot draw', async () => {
  const { shortPlace } = await import('../js/names.js');
  assert.equal(shortPlace('YUX', 'Some Airport', 'Montréal', {}), 'Montreal');
});
