import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';
import { normalizePrefs } from '../js/prefs.js';
import { DRUM } from '../js/views/flap-dm.js';

// The ticker's words come from the model: tickerItems(prefs) -> [{kind, text, alert}].
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = { types: load('../data/types.json'), airlines: load('../data/airlines.json'), places: load('../data/places.json'), colours: load('../data/colours.json') };
const NOW = 1796000010000;
const YYT = { lat: 47.6186, lon: -52.7519, label: "St. John's", apt: 'YYT' };
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
const prefs = (ticker = {}, units = {}) => normalizePrefs({ ticker, units });

function board({ apt = 'YYT', units = {}, edit = (a) => a } = {}) {
  const m = createModel(data, { store: mem(), now: NOW });
  m.setCentre({ ...YYT, apt });
  m.setPrefs(prefs({}, units));
  const ans = load('./fixtures/near-sample.json');
  ans.a = edit(ans.a);
  m.ingestNear(ans, NOW);
  return m;
}
const kinds = (items) => items.map((i) => i.kind);
const texts = (items, kind) => items.filter((i) => i.kind === kind).map((i) => i.text);
// ADS-B emergency field: raised at once ([.., sq, em, navAlt, cat])
const emergency = (cs) => (a) => a.map((x) => (x[1] === cs ? [...x, '', 'general', null, 'A3'] : x));

test('records: highest, fastest, closest, lowest (airborne), in the chosen units', () => {
  const m = board();
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['records'] })), 'records'), [
    'Highest BA117 FL370', 'Fastest BA117 488kt', 'Closest CGKJW 6mi', 'Lowest c07d11 1500ft',
  ]);
  m.setPrefs(prefs({}, { dist: 'km', alt: 'm', speed: 'km/h' }));
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['records'] })), 'records'), [
    'Highest BA117 11300m', 'Fastest BA117 904km/h', 'Closest CGKJW 10km', 'Lowest c07d11 450m',
  ]);
  m.setPrefs(prefs({}, { dist: 'nm', speed: 'mph' }));
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['records'] })), 'records').slice(1, 3), ['Fastest BA117 562mph', 'Closest CGKJW 5nm']);
});

test('alerts: always first, worded by the model, coloured by alert', () => {
  const m = board({ edit: emergency('WJA445') });
  const items = m.tickerItems(prefs({ kinds: ['records', 'alerts'] }));
  assert.deepEqual(items[0], { kind: 'alerts', text: 'WS445 EMERGENCY', alert: 'emergency' });
  assert.ok(items.slice(1).every((i) => i.kind === 'records' && i.alert === null));
});

test('airport: next arrival and the departure nearest the field, only with an airport centre', () => {
  const m = board();
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['airport'] })), 'airport'), [
    'Next arrival YYT AC694 from Toronto Pearson ~0h02', 'Departed YYT WS445 to Toronto Pearson 9900ft',
  ]);
  assert.deepEqual(board({ apt: null }).tickerItems(prefs({ kinds: ['airport'] })), []);
});

test('followed: status with altitude and distance; a callsign not airborne says so; no commas (the flap drum has none)', () => {
  const m = board();
  m.follow({ kind: 'cs', id: 'BAW117' });
  m.follow({ kind: 'cs', id: 'ACA858' });
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['followed'] })), 'followed'), [
    'BA117 London → New York FL370 38mi', 'AC858 not airborne',
  ]);
  m.setPrefs(prefs({}, { dist: 'km', alt: 'm' }));
  assert.equal(texts(m.tickerItems(prefs({ kinds: ['followed'] })), 'followed')[0], 'BA117 London → New York 11300m 60km');
});

test('a followed flight with an alert shows once, as the alert', () => {
  const m = board({ edit: emergency('BAW117') });
  m.follow({ kind: 'cs', id: 'BAW117' });
  const items = m.tickerItems(prefs({ kinds: ['alerts', 'followed'] }));
  assert.deepEqual(items, [{ kind: 'alerts', text: 'BA117 EMERGENCY', alert: 'emergency' }]);
});

test('counts and time', () => {
  const m = board();
  assert.deepEqual(texts(m.tickerItems(prefs({ kinds: ['counts'] })), 'counts'), ['9 aircraft - 6 airlines']);
  const [t] = texts(m.tickerItems(prefs({ kinds: ['time'] })), 'time');
  assert.match(t, /^\d\d:\d\d data \d+s old$/);
});

test('empty kinds are skipped; nothing on screen gives nothing; ticker off gives nothing', () => {
  const m = createModel(data, { store: mem(), now: NOW });
  m.setCentre(YYT);
  assert.deepEqual(m.tickerItems(prefs()), []);
  assert.deepEqual(board().tickerItems(prefs({ on: false })), []);
  // defaults: alerts, followed, airport, weather, counts, time (records off) — no alerts, follows or weather here
  assert.deepEqual([...new Set(kinds(board().tickerItems(prefs())))], ['airport', 'counts', 'time']);
});

test('every word is drum-safe (flap shows it; off-drum characters would blank)', () => {
  const m = board({ edit: emergency('WJA445') });
  m.follow({ kind: 'cs', id: 'BAW117' });
  const all = m.tickerItems(prefs({ kinds: ['alerts', 'followed', 'airport', 'records', 'counts', 'time'] }));
  for (const { text } of all) for (const c of text.toUpperCase().replace(/'/g, '')) assert.ok(DRUM.includes(c), `${text}: "${c}"`);
});

test('pages: a long item is cut into pages at spaces; a word longer than a page is split', async () => {
  const { pages } = await import('../js/views/ticker.js');
  assert.deepEqual(pages('Next arrival YYT AC694 from Toronto Pearson ~0h02', 32), ['Next arrival YYT AC694 from', 'Toronto Pearson ~0h02']);
  assert.deepEqual(pages('short', 32), ['short']);
  assert.deepEqual(pages('ABCDEFGHIJ KL', 4), ['ABCD', 'EFGH', 'IJ', 'KL']);
  assert.deepEqual(pages('', 32), []);
});

test('tickerItems takes the prefs as normalized (the app passes them every render); raw input is still normalized', () => {
  const m = board();
  assert.deepEqual(kinds(m.tickerItems({ ticker: { on: true, kinds: ['counts'], speed: 'slow' } })), ['counts']);
  assert.deepEqual(kinds(m.tickerItems({ ticker: { on: true, kinds: 'counts' } })), kinds(m.tickerItems(prefs())));
});

test('always something to say: one plane has a closest; an empty sky says so; more beyond the range are counted', () => {
  const one = board({ edit: (a) => a.filter((x) => x[1] === 'BAW117') });
  assert.deepEqual(texts(one.tickerItems(prefs({ kinds: ['records'] })), 'records'), ['Closest BA117 38mi']);
  const quiet = board({ edit: () => [] });
  assert.match(texts(quiet.tickerItems(prefs({ kinds: ['counts'] })), 'counts')[0], /^Quiet sky - nothing within \d+ mi$/);
  const m = board();
  m.setFilter({ r: 20 });
  assert.match(texts(m.tickerItems(prefs({ kinds: ['counts'] })), 'counts')[0], / - \d+ more within 124 mi$/);
});

test('notable aircraft the cache sees beyond your range are named, with distance and direction', () => {
  const notable = { byReg: { 'G-STBH': { label: 'Famous 777', kind: 'special' } }, byHex: {}, byCallsignPrefix: {} };
  const m = createModel({ ...data, notable }, { store: mem(), now: NOW });
  m.setCentre(YYT);
  m.setPrefs(prefs());
  m.ingestNear(load('./fixtures/near-sample.json'), NOW);
  m.setFilter({ r: 10 });
  const [t] = texts(m.tickerItems(prefs({ kinds: ['records'] })), 'records').filter((x) => x.startsWith('Famous'));
  assert.match(t, /^Famous 777 \d+mi (N|NE|E|SE|S|SW|W|NW)$/);
});

test('weather: the airport nearest the centre, named as its airport; off when not chosen', async () => {
  const { createModel } = await import('../js/model.js');
  const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
  const m = createModel({ types: load('types'), airlines: load('airlines'), places: load('places'), colours: load('colours') }, { store: { get: () => null, set: () => {} }, now: 5000 });
  m.setAirports({ YYT: [47.6186, -52.7519, "St. John's"] });
  m.setCentre({ lat: 47.62, lon: -52.75, label: "St. John's", apt: 'YYT' });
  m.setWx([{ id: 'CYYT', lat: 47.62, lon: -52.75, t: 1000, temp: -1, wdir: 310, wspd: 2, wgst: null, vis: 15, clouds: [['OVC', 2400]], wx: '', cat: 'MVFR' }, { id: 'CYQX', lat: 48.94, lon: -54.57, t: 1000, temp: 0, wspd: 5, wdir: 200, clouds: [], wx: '', cat: 'VFR' }]);
  const on = m.tickerItems({ ticker: { on: true, kinds: ['weather'], speed: 'medium' }, units: { dist: 'mi', alt: 'ft', speed: 'kt' } });
  assert.equal(on.length, 1);
  assert.match(on[0].text, /^St\. John's -1°C - wind NW 2kt - overcast 2400ft$/);
  assert.equal(m.tickerItems({ ticker: { on: true, kinds: ['time'], speed: 'medium' } }).some((x) => x.kind === 'weather'), false);
});
