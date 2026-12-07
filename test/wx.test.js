import test from 'node:test';
import assert from 'node:assert/strict';
import { wxLine, wxWords, nearestWx } from '../js/rules.js';

const U = { dist: 'mi', alt: 'ft', speed: 'kt' };
const m = (o) => ({ id: 'CYYZ', lat: 43.68, lon: -79.63, t: 1000, temp: 5, dewp: 1, wdir: 300, wspd: 18, wgst: 24, vis: 15, clouds: [['FEW', 2500], ['SCT', 4000]], wx: '', cat: 'VFR', ...o });

test('wxWords: METAR weather codes in plain words', () => {
  assert.equal(wxWords('-SN BR'), 'light snow - mist');
  assert.equal(wxWords('+TSRA'), 'heavy thunderstorm rain');
  assert.equal(wxWords('SHRA'), 'rain showers');
  assert.equal(wxWords('FZDZ'), 'freezing drizzle');
  assert.equal(wxWords(''), '');
});

test('wxLine: place, temperature, wind, sky; units from the prefs', () => {
  assert.equal(wxLine(m(), 'Pearson', U, 2000), 'Pearson 5°C - wind NW 18 gust 24kt - few clouds 2500ft');
  assert.equal(wxLine(m({ clouds: [['BKN', 2200], ['OVC', 2900]], vis: 3, wx: '-RA' }), 'Pearson', U, 2000), 'Pearson 5°C - light rain - wind NW 18 gust 24kt - broken 2200ft - vis 3mi');
  assert.equal(wxLine(m({ wspd: 0, wgst: null, clouds: [['CLR', null]] }), 'Pearson', U, 2000), 'Pearson 5°C - calm - clear');
  assert.equal(wxLine(m({ wdir: 'VRB', wspd: 3, wgst: null }), 'X', { dist: 'km', alt: 'm', speed: 'km/h' }, 2000), 'X 5°C - wind variable 6km/h - few clouds 760m');
  assert.equal(wxLine(m(), 'X', { dist: 'mi', alt: 'ft', speed: 'mph' }, 2000).split(' - ')[0], 'X 41°F');   // imperial: Fahrenheit
  assert.equal(wxLine(m({ t: 0 }), 'X', U, 4 * 3600e3), '');   // over 3 hours old: nothing
  assert.equal(wxLine(null, 'X', U, 0), '');
});

test('nearestWx: the airport nearest the centre', () => {
  const list = [m({ id: 'CYKF', lat: 43.46, lon: -80.39 }), m({ id: 'CYTZ', lat: 43.63, lon: -79.4 }), m()];
  assert.equal(nearestWx(list, { lat: 43.68, lon: -79.6 }).id, 'CYYZ');
  assert.equal(nearestWx(list, { lat: 43.64, lon: -79.38 }).id, 'CYTZ');
  assert.equal(nearestWx([], { lat: 0, lon: 0 }), null);
});
