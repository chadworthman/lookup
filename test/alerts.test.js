import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { divertCheck, emergencyText, DIVERT } from '../js/rules.js';
import { createModel } from '../js/model.js';
import { deadReckon, bearing } from '../js/geo.js';

const YYT = [47.6186, -52.7519];
const APTS = [['YYT', ...YYT], ['YQX', 48.9363, -54.5677]];
const rt = (o, d) => {
  const P = { YYT, LHR: [51.4707, -0.4599], JFK: [40.6394, -73.7793], YYZ: [43.6772, -79.6306], YVR: [49.1939, -123.1844], YHZ: [44.8808, -63.5086] };
  return { o: [o, '', '', ...P[o]], d: [d, '', '', ...P[d]] };
};
// a plane km out from YYT on a bearing, flying trk; prev: where it was at its last report
// (by default 2 km further out, so it is closing on YYT)
const pt = (kmOut, brg) => deadReckon({ lat: YYT[0], lon: YYT[1], alt: 0, gs: kmOut / 1.852, vr: 0, trk: brg }, 3600);
const at = (kmOut, brg, more) => {
  const p = pt(kmOut, brg), q = pt(kmOut + 2, brg);
  return { lat: p.lat, lon: p.lon, alt: 15000, vr: 0, trk: 0, navAlt: null, gnd: false, prev: { lat: q.lat, lon: q.lon }, ...more };
};
const GANDER = [48.9363, -54.5677];

test('bearing: north 0, east ~90', () => {
  assert.ok(Math.abs(bearing(0, 0, 1, 0)) < 1e-9);
  assert.ok(Math.abs(bearing(0, 0, 0, 1) - 90) < 1e-9);
});

test('divertCheck: below FL180, descending, pointed at and closing on a nearby airport, destination far -> diverting', () => {
  const ac = at(60, 90, { trk: 270, vr: -1500 });
  assert.deepEqual(divertCheck(ac, rt('JFK', 'YYZ'), APTS), { kind: 'diverting', apt: 'YYT' });
});

test('divertCheck: a selected altitude under 10,000 ft corroborates a gentle descent (vr < -300), never alone', () => {
  assert.deepEqual(divertCheck(at(60, 90, { trk: 270, vr: -400, navAlt: 8000 }), rt('JFK', 'YYZ'), APTS), { kind: 'diverting', apt: 'YYT' });
  assert.equal(divertCheck(at(60, 90, { trk: 270, vr: -400 }), rt('JFK', 'YYZ'), APTS), null);
  assert.equal(divertCheck(at(60, 90, { trk: 270, vr: 0, alt: 20000, navAlt: 8000 }), rt('JFK', 'YYZ'), APTS), null);
});

test('divertCheck: a low selected altitude at cruise with vr 0 is nothing', () => {
  assert.equal(divertCheck(at(60, 90, { trk: 270, vr: 0, alt: 35000, navAlt: 8000 }), rt('JFK', 'YYZ'), APTS), null);
});

test('divertCheck: a step descent at FL370 over YYT or Gander is nothing (no alert above FL250)', () => {
  assert.equal(divertCheck(at(10, 90, { trk: 250, vr: -1500, alt: 37000 }), rt('JFK', 'YYZ'), APTS), null);
  const g = deadReckon({ lat: GANDER[0], lon: GANDER[1], alt: 0, gs: 0, vr: 0, trk: 0 }, 0);
  assert.equal(divertCheck({ ...g, alt: 37000, vr: -1200, trk: 250, navAlt: 35000, gnd: false, prev: { lat: g.lat + 0.02, lon: g.lon + 0.1 } }, rt('JFK', 'YYZ'), APTS), null);
  assert.equal(divertCheck(at(60, 90, { trk: 270, vr: -1500, alt: 26000 }), rt('JFK', 'YYZ'), APTS), null);
});

test('divertCheck: diverting needs alt <= min(18,000, 8000 + 330 ft/km); higher (below FL250) -> maybe', () => {
  assert.deepEqual(divertCheck(at(60, 90, { trk: 270, vr: -1500, alt: 19000 }), rt('JFK', 'YYZ'), APTS), { kind: 'maybe', apt: 'YYT' });
  assert.deepEqual(divertCheck(at(20, 90, { trk: 270, vr: -1500, alt: 15000 }), rt('JFK', 'YYZ'), APTS), { kind: 'maybe', apt: 'YYT' });   // 14,600 at 20 km
  assert.deepEqual(divertCheck(at(20, 90, { trk: 270, vr: -1500, alt: 14000 }), rt('JFK', 'YYZ'), APTS), { kind: 'diverting', apt: 'YYT' });
});

test('divertCheck: departing (climbing, selected altitude above it) is not diverting', () => {
  const ac = at(20, 90, { trk: 80, vr: 2000, alt: 3000, navAlt: 5000 });
  assert.equal(divertCheck(ac, rt('YYT', 'LHR'), APTS), null);
});

test('divertCheck: arriving at its own destination (< 500 km) is not diverting', () => {
  assert.equal(divertCheck(at(60, 270, { trk: 90, vr: -1500 }), rt('YYZ', 'YYT'), APTS), null);
});

test('divertCheck: below FL250 descending but not pointed, or pointed but > 80 km out -> maybe', () => {
  assert.deepEqual(divertCheck(at(60, 90, { trk: 200, vr: -1500, alt: 22000 }), rt('JFK', 'YYZ'), APTS), { kind: 'maybe', apt: 'YYT' });
  assert.deepEqual(divertCheck(at(120, 120, { trk: 300, vr: -1500 }), rt('JFK', 'YYZ'), [APTS[0]]), { kind: 'maybe', apt: 'YYT' });
  assert.ok(DIVERT.CLOSE_KM === 80 && DIVERT.NEAR_KM === 150 && DIVERT.FAR_KM === 500 && DIVERT.MAX_FT === 25000);
});

test('divertCheck: a missing track is never pointed', () => {
  assert.deepEqual(divertCheck(at(60, 0, { trk: null, vr: -1500 }), rt('JFK', 'YYZ'), APTS), { kind: 'maybe', apt: 'YYT' });
});

test('divertCheck: must be closing on the airport (and needs a previous report)', () => {
  const ac = at(60, 90, { trk: 270, vr: -1500 });
  const q = pt(58, 90);
  assert.equal(divertCheck({ ...ac, prev: { lat: q.lat, lon: q.lon } }, rt('JFK', 'YYZ'), APTS), null);
  assert.equal(divertCheck({ ...ac, prev: null }, rt('JFK', 'YYZ'), APTS), null);
});

test('divertCheck: nothing to check -> null (no route, no coords, on the ground, no airport near)', () => {
  const ac = at(60, 90, { trk: 270, vr: -1500 });
  assert.equal(divertCheck(ac, null, APTS), null);
  assert.equal(divertCheck(ac, { o: ['LHR'], d: ['JFK'] }, APTS), null);
  assert.equal(divertCheck({ ...ac, gnd: true }, rt('JFK', 'YYZ'), APTS), null);
  assert.equal(divertCheck(ac, rt('JFK', 'YYZ'), []), null);
  assert.equal(divertCheck(ac, rt('JFK', 'YYZ'), null), null);
});

test('emergencyText: each squawk and emergency field; squawk first; none -> empty', () => {
  assert.equal(emergencyText('7700', ''), 'EMERGENCY - 7700');
  assert.equal(emergencyText('7600', ''), 'RADIO FAILURE - 7600');
  assert.equal(emergencyText('7500', 'general'), 'HIJACK - 7500');
  assert.equal(emergencyText('', 'general'), 'EMERGENCY');
  assert.equal(emergencyText('', 'lifeguard'), 'MEDICAL');
  assert.equal(emergencyText('', 'minfuel'), 'MIN FUEL');
  assert.equal(emergencyText('', 'nordo'), 'RADIO FAILURE');
  assert.equal(emergencyText('', 'unlawful'), 'HIJACK');
  assert.equal(emergencyText('', 'downed'), 'DOWNED');
  assert.equal(emergencyText('', 'reserved'), 'EMERGENCY');
  assert.equal(emergencyText('1200', 'none'), '');
  assert.equal(emergencyText('', ''), '');
  assert.equal(emergencyText(undefined, undefined), '');
  assert.equal(emergencyText('toString', 'constructor'), '');
});

// ---- through the model -------------------------------------------------
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = { types: load('../data/types.json'), airlines: load('../data/airlines.json'), places: load('../data/places.json'), colours: load('../data/colours.json') };
const NOW = 1796000010000;
const AL = { BAW: ['British Airways', 'BAW', 'BA'], ACA: ['Air Canada', 'ACA', 'AC'], WJA: ['WestJet', 'WJA', 'WS'] };
const route = (cs, o, d) => { const r = rt(o, d); return { al: AL[cs.slice(0, 3)], o: r.o, d: r.d }; };
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
// [hex, cs, lat, lon, alt, gs, vr, trk, type, reg, gnd, seen, sq, em, navAlt, cat]
const arr = (hex, cs, p, { gs = 300, gnd = 0, sq = '', em = '', navAlt = null } = {}) =>
  [hex, cs, p.lat, p.lon, p.alt, gs, p.vr, p.trk, 'B77W', '', gnd, 1, sq, em, navAlt, 'A5'];
const APTS_JSON = { YYT: [...YYT, "St. John's"], YQX: [...GANDER, 'Gander'], JFK: [40.6394, -73.7793, 'New York'] };

function board(acs, routes, { airports = true } = {}) {
  const m = createModel(data, { store: mem(), now: NOW });
  m.setCentre({ lat: YYT[0], lon: YYT[1], label: "St. John's", apt: 'YYT' });
  if (airports) m.setAirports(APTS_JSON);
  m.ingestNear({ v: 1, at: NOW, age: 0, a: acs, r: routes }, NOW);
  return m;
}
// another report every 10 s; acs as a function of the step
const again = (m, acs, routes, i) => m.ingestNear({ v: 1, at: NOW + i * 10e3, age: 0, a: acs, r: routes }, NOW + i * 10e3);
const by = (m, cs) => m.flights().find((f) => f.cs === cs);
// London to Vancouver passes well north of St. John's: a landing there fits the route and isn't on the way, so it's a diversion
const R_BAW = { BAW1: route('BAW1', 'LHR', 'YVR') };
// BAW1 inbound to YYT from the east at 15,000 ft, 2 km closer each report
const inbound = (i, more = {}) => [arr('400001', 'BAW1', at(64 - 2 * i, 90, { trk: 270, vr: -1500, ...more }))];

test('model: emergencies worded and red, sorted first, never hidden as parked; squawk needs two reports, em field is at once', () => {
  const acs = [
    arr('c00001', 'ACA1', at(10, 0, { trk: 0 })),
    arr('c00002', 'WJA2', at(30, 0, { trk: 0 }), { sq: '7700' }),
    arr('c00003', 'ACA3', at(1, 0, { alt: 0, trk: 0 }), { gnd: 1, gs: 0, em: 'lifeguard' }),
  ];
  const routes = { ACA1: route('ACA1', 'YYZ', 'YYT'), WJA2: route('WJA2', 'YYZ', 'YYT'), ACA3: route('ACA3', 'YYT', 'YYZ') };
  const m = board(acs, routes);
  assert.equal(by(m, 'ACA3').alert, 'emergency');
  assert.equal(by(m, 'ACA3').msgLine, 'MEDICAL');
  assert.equal(by(m, 'WJA2').alert, null);
  again(m, acs, routes, 1);
  const fl = m.flights();
  assert.deepEqual(fl.map((f) => f.cs), ['ACA3', 'WJA2', 'ACA1']);
  assert.equal(by(m, 'WJA2').alert, 'emergency');
  assert.equal(by(m, 'WJA2').msgLine, 'EMERGENCY - 7700');
  assert.equal(by(m, 'WJA2').alertText, 'EMERGENCY');
  assert.equal(by(m, 'ACA1').alert, null);
  assert.equal(by(m, 'ACA1').alertText, '');
});

test('model: 12-field answers (or nulls there) have no squawk, emergency or selected altitude', () => {
  const routes = { BAW1: route('BAW1', 'JFK', 'YYZ'), BAW2: route('BAW2', 'JFK', 'YYZ') };
  // squawk, emergency and selected altitude (which alone would make this gentle descent a diversion) are cut off
  const full = (hex, cs, i) => arr(hex, cs, at(64 - 2 * i, 90, { trk: 270, vr: -400 }), { sq: '7700', em: 'general', navAlt: 8000 });
  const acs = (i) => [full('400001', 'BAW1', i).slice(0, 12), full('400002', 'BAW2', i).slice(0, 12).concat([null, null, null])];
  const m = board(acs(0), routes);
  for (let i = 1; i < 4; i++) again(m, acs(i), routes, i);
  for (const f of m.flights()) { assert.equal(f.alert, null); assert.notEqual(f.msgLine, ''); }
});

test('model: diverting raises only after two consecutive reports, worded with the place', () => {
  const m = board(inbound(0), R_BAW);
  assert.equal(by(m, 'BAW1').alert, null);            // no previous report: can't tell closure
  again(m, inbound(1), R_BAW, 1);
  assert.equal(by(m, 'BAW1').alert, null);            // one report holds
  again(m, inbound(2), R_BAW, 2);
  assert.equal(by(m, 'BAW1').alert, 'diverting');     // two in a row
  assert.equal(by(m, 'BAW1').msgLine, "Diverting to St. John's");
  assert.equal(by(m, 'BAW1').alertText, 'DIVERTING');
});

test('model: a raised diversion holds ~90 s after it drops, never downgrading to maybe meanwhile', () => {
  const m = board(inbound(0), R_BAW);
  for (let i = 1; i <= 3; i++) again(m, inbound(i), R_BAW, i);
  again(m, inbound(4, { trk: 200 }), R_BAW, 4);          // not pointed: maybe evidence
  again(m, inbound(5, { trk: 200 }), R_BAW, 5);
  assert.equal(by(m, 'BAW1').alert, 'diverting');
  again(m, inbound(6, { vr: 0 }), R_BAW, 6);            // nothing at all
  assert.equal(by(m, 'BAW1').alert, 'diverting');
  m.tick(NOW + 3 * 10e3 + 89e3);
  assert.equal(by(m, 'BAW1').alert, 'diverting');
  m.tick(NOW + 5 * 10e3 + 91e3);                       // diverting's hold is over; maybe's (last at report 5) too
  assert.equal(by(m, 'BAW1').alert, null);
  assert.equal(/^Diverting/.test(by(m, 'BAW1').msgLine), false);   // back to its normal line
});

test('model: a single odd report never raises a diversion (flicker)', () => {
  const m = board(inbound(0, { vr: 0 }), R_BAW);
  again(m, inbound(1), R_BAW, 1);
  again(m, inbound(2, { vr: 0 }), R_BAW, 2);
  again(m, inbound(3), R_BAW, 3);
  assert.equal(by(m, 'BAW1').alert, null);
});

test('model: maybe sorts below followed flights; emergency and diverting above', () => {
  const routes = { BAW1: route('BAW1', 'LHR', 'YVR'), BAW2: route('BAW2', 'LHR', 'YVR'), ACA9: route('ACA9', 'YYZ', 'YYT') };
  const acs = (i) => [
    arr('400001', 'BAW1', at(64 - 2 * i, 90, { trk: 270, vr: -1500 })),
    arr('400002', 'BAW2', at(64 - 2 * i, 90, { trk: 200, vr: -1500, alt: 22000 })),
    arr('c00009', 'ACA9', at(5, 0, { trk: 0 })),
  ];
  const m = board(acs(0), routes);
  m.follow({ kind: 'cs', id: 'ACA9' });
  for (let i = 1; i <= 2; i++) again(m, acs(i), routes, i);
  assert.deepEqual(m.flights().map((f) => [f.cs, f.alert]), [['BAW1', 'diverting'], ['ACA9', null], ['BAW2', 'maybe']]);
  assert.equal(by(m, 'BAW2').msgLine, 'Diverting?');
});

test('model: asks for airports only when a check could fire (below FL250, descending, far from destination)', () => {
  const m = board(inbound(0), R_BAW, { airports: false });
  assert.equal(m.wantsAirports(), true);
  m.setAirports(APTS_JSON);
  assert.equal(m.wantsAirports(), false);
  const c = board([arr('400003', 'BAW3', at(60, 90, { trk: 250, vr: -1500, alt: 37000 }))], { BAW3: route('BAW3', 'JFK', 'YYZ') }, { airports: false });
  assert.equal(c.wantsAirports(), false);
});

test('card: an alert always shows its message line, even with the message line turned off', async () => {
  const { cardLines, zoomRows } = await import('../js/views/card.js');
  const { DEFAULT_PREFS } = await import('../js/prefs.js');
  const off = (p) => ({ ...p, lines: { ...p.lines, message: false } });
  const f = { airline: 'BA', routeLine: 'BA1 LHR-JFK', route: 'LHR-JFK', flightNo: 'BA1', type: '777', msgLine: 'Diverting?', kmText: '3km', altText: 'FL100', trend: 'down', alert: 'maybe' };
  assert.ok(cardLines(f, off(DEFAULT_PREFS.board)).some((l) => l.kind === 'message' && l.text === 'Diverting?'));
  assert.ok(zoomRows(f, 0, off(DEFAULT_PREFS.zoom)).some((l) => l.kind === 'message'));
  assert.ok(!cardLines({ ...f, alert: null }, off(DEFAULT_PREFS.board)).some((l) => l.kind === 'message'));
});

// ---- display models only colour by the model's alert ---------------------
import { matrixLayout } from '../js/views/matrix-dm.js';
import { flapLayout } from '../js/views/flap-dm.js';
test('display models: message line red / amber and the frame by alert; nothing when none', () => {
  const f = { key: 'k', airline: 'WestJet', routeLine: 'WS2 YYZ-YYT', route: 'YYZ-YYT', flightNo: 'WS2', routed: true, type: 'Boeing 737', msgLine: 'EMERGENCY - 7700', kmText: '3km', altText: 'FL100', trend: 'level', alert: 'emergency' };
  const m = matrixLayout(f);
  assert.equal(m.frame, 'emergency');
  assert.equal(m.runs.find((u) => u.full === 'EMERGENCY - 7700').colour, 'red');
  const d = matrixLayout({ ...f, alert: 'maybe', msgLine: 'Diverting?' });
  assert.equal(d.runs.find((u) => u.full === 'Diverting?').colour, 'warn');
  const fl = flapLayout(f);
  assert.equal(fl.frame, 'emergency');
  assert.equal(fl.tint[fl.rows.findIndex((r) => r.includes('EMERGENCY'))], 'red');
  assert.ok(flapLayout({ ...f, alert: 'diverting', msgLine: 'Diverting?' }).rows.some((r) => r.startsWith('DIVERTING?')));
  const none = flapLayout({ ...f, alert: null, msgLine: 'From Toronto' });
  assert.ok(none.tint.every((t) => t === null) && none.frame === null && matrixLayout({ ...f, alert: null }).frame === null);
});

test('divertCheck: an airport on the way (London-New York into St. John\'s, a likely fuel stop) is only maybe', () => {
  const ac = at(60, 90, { trk: 270, vr: -1500 });
  assert.deepEqual(divertCheck(ac, rt('LHR', 'JFK'), APTS), { kind: 'maybe', apt: 'YYT' });
  assert.equal(DIVERT.ON_WAY, 1.1);
});

test('model: a stale route (the plane is nowhere near it) never raises a diversion: RV2054, "Toronto to Halifax", landing at St. John\'s', () => {
  const R = { BAW1: route('BAW1', 'YYZ', 'YHZ') };
  const m = board(inbound(0), R);
  for (let i = 1; i <= 4; i++) again(m, inbound(i), R, i);
  assert.equal(by(m, 'BAW1').alert, null);
  assert.doesNotMatch(by(m, 'BAW1').msgLine, /Diverting/);
});
