import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toCallsign, toFlightNo } from '../js/names.js';

const airlines = JSON.parse(readFileSync(new URL('../data/airlines.json', import.meta.url)));

test('pinned carriers round-trip between flight number and callsign', () => {
  for (const [iata, icao] of [['AC', 'ACA'], ['WS', 'WJA'], ['PB', 'PVL'], ['BA', 'BAW'], ['UA', 'UAL'], ['DL', 'DAL'],
    ['RV', 'ROU'], ['MQ', 'ENY'], ['YX', 'RPA'], ['PT', 'PDT'], ['OH', 'JIA'], ['9E', 'EDV']]) {
    assert.equal(toCallsign(iata + '123', airlines), icao + '123', iata);
    assert.equal(toFlightNo(icao + '123', airlines), iata + '123', icao);
  }
});
