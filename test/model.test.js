import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel } from '../js/model.js';
import { deadReckon } from '../js/geo.js';

// Tests drive only the model's inputs and read only its outputs.
const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = {
  types: load('../data/types.json'),
  airlines: load('../data/airlines.json'),
  places: load('../data/places.json'),
  colours: load('../data/colours.json'),
};
const near = () => load('./fixtures/near-sample.json');
const flight = () => load('./fixtures/flight-sample.json');

const NOW = 1796000010000;
const MIN = 60e3;
const YYT = { lat: 47.6186, lon: -52.7519, label: "St. John's" };

function memStore() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v) };
}
function model(store = memStore()) {
  const m = createModel(data, { store, now: NOW });
  m.setCentre(YYT);
  return m;
}
function loaded(store) {
  const m = model(store);
  m.ingestNear(near(), NOW);
  return m;
}
const byCs = (m, cs) => m.flights().find((f) => f.cs === cs);
const byHex = (m, hex) => m.flights().find((f) => f.hex === hex);
const YYZ_YYT = load('./fixtures/near-sample.json').r.ACA694;

test('cell is the centre\'s 0.5 degree key', () => {
  assert.equal(model().cell(), '47.75_-52.75');
});

test('ingest near.json with centre YYT: ordered, every card worded', () => {
  const m = loaded();
  m.setPrefs({ units: { dist: 'km' } });
  const fl = m.flights();
  assert.equal(fl.length, 9);
  // routed nearest first, then unrouted nearest first
  assert.deepEqual(fl.map((f) => f.route), [
    'YYZ-YYT', 'YYT-YYZ', 'YYT-YOW', 'YDF-YYT', 'LHR-JFK',
    'CGKJW', 'c07d11', 'WJA1702', 'SWG438',
  ]);
  for (const f of fl) {
    assert.equal(typeof f.msg, 'string');
    assert.ok(f.msg.length > 0);
    assert.equal(typeof f.place, 'string');
    assert.match(f.kmText, /^\d+km$/);
    assert.equal(f.leaving, false);
  }
  const a = byCs(m, 'ACA694');
  assert.equal(a.kmText, '12km');
  assert.equal(a.key, 'c05f3a');
  assert.equal(a.flightNo, 'AC694');
  assert.equal(a.airline, 'Air Canada');
  assert.equal(a.logo, 'ACA');
  assert.equal(a.type, 'A220-300');
  assert.match(a.altText, /^4[12]00ft$/);    // dead-reckoned a few seconds down
  assert.equal(a.speedText, '210kt');
  assert.equal(a.trend, 'down');
  assert.equal(a.ageText, '');
  assert.equal(a.followed, null);
  assert.equal(byCs(m, 'BAW117').altText, 'FL370');
  assert.equal(byCs(m, 'WJA445').trend, 'up');
  assert.equal(byCs(m, 'BAW117').trend, 'level');
  assert.equal(byCs(m, 'PVL1902').colour, 'g');
  assert.equal(a.colour, 'w');           // not in colours.json
});

test('message kinds with real coordinates', () => {
  const m = loaded();
  const a = byCs(m, 'ACA694');
  assert.equal(a.msgKind, 'arr');
  assert.equal(a.msg, 'Arriving from');
  assert.equal(a.place, 'Toronto Pearson');
  const w = byCs(m, 'WJA445');
  assert.equal(w.msgKind, 'dep');
  assert.equal(w.msg, 'Departing to');
  assert.equal(w.place, 'Toronto Pearson');
  assert.equal(byCs(m, 'POE712').place, 'Ottawa Intl');
  assert.equal(byCs(m, 'PVL1902').place, 'Deer Lake');
  const b = byCs(m, 'BAW117');
  assert.equal(b.msgKind, 'enr');
  assert.equal(b.msg, 'En route to');
  assert.equal(b.place, 'New York JFK');
});

test('layout v2 lines: routeLine is flight no. + route; a route in progress names both cities, origin first', () => {
  const m = loaded();
  const a = byCs(m, 'ACA694');
  assert.equal(a.routeLine, 'AC694 YYZ-YYT');
  assert.equal(a.msgLine, "Toronto → St. John's");
  assert.equal(byCs(m, 'WJA445').msgLine, "St. John's → Toronto");
  assert.equal(byCs(m, 'POE712').msgLine, "St. John's → Ottawa");
  assert.equal(byCs(m, 'BAW117').msgLine, 'London → New York');
  const priv = byCs(m, 'CGKJW');            // route 0: the callsign alone
  assert.equal(priv.routeLine, 'CGKJW');
  assert.equal(priv.msgLine, 'Route unknown');
  assert.equal(byCs(m, 'WJA1702').routeLine, 'WS1702');   // no route yet: the flight no. alone
  assert.equal(byHex(m, 'c07d11').routeLine, 'c07d11');   // nothing at all: the hex
  for (const f of m.flights()) assert.ok(f.routeLine && f.msgLine, f.key);
});

test('estimates', () => {
  const m = loaded();
  const a = byCs(m, 'ACA694');
  assert.ok(a.times.left <= 3, `left ${a.times.left}`);
  assert.ok(a.times.up > 60);
  const b = byCs(m, 'BAW117');
  assert.ok(b.times.up > 60 && b.times.left > 60, JSON.stringify(b.times));
  assert.match(b.timesText, /^Up ~\d+h\d\d {2}Left ~\d+h\d\d$/);
  assert.ok(b.progress > 0 && b.progress < 1);
  assert.equal(b.progress, b.times.up / (b.times.up + b.times.left));
  const unk = byCs(m, 'CGKJW');
  assert.equal(unk.times, null);
  assert.equal(unk.timesText, '');
  assert.equal(unk.progress, null);
});

test('routed and ringText: facts the views read, not reconstruct', () => {
  const m = loaded();
  const a = byCs(m, 'ACA694');
  assert.equal(a.routed, true);
  assert.equal(a.ringText, 'ACA');          // the airline's ICAO code
  const priv = byCs(m, 'CGKJW');            // route 0, no known airline
  assert.equal(priv.routed, false);
  assert.equal(priv.ringText, '');          // never guessed from the callsign
  const anon = byHex(m, 'c07d11');
  assert.equal(anon.routed, false);
  assert.equal(anon.ringText, '');
  // an operator named only in airline-names.json is known by its prefix too (AirSprint, PAL Aerospace)
  const n2 = near();
  n2.a.push(['c0aaaa', 'ASP531', 47.6, -52.7, 3000, 150, 0, 319, 'C25B', 'C-GIAS', false, 0]);
  const m2 = createModel({ ...data, airlineNames: load('../data/airline-names.json') }, { store: memStore(), now: NOW });
  m2.setCentre(YYT);
  m2.ingestNear(n2, NOW);
  const asp = byCs(m2, 'ASP531');
  assert.equal(asp.logo, 'ASP');
  assert.equal(asp.ringText, 'ASP');
  assert.equal(asp.airline, 'AirSprint');
  const wja = byCs(m, 'WJA1702');           // no route yet, airline known from the callsign prefix
  assert.equal(wja.routed, false);
  assert.equal(wja.ringText, 'WJA');
});

test('flight fallbacks', () => {
  const m = loaded();
  const anon = byHex(m, 'c07d11');
  assert.equal(anon.type, 'ZZ9Z');          // unknown type stays its code
  assert.equal(anon.logo, '_plane');        // no airline: the plane silhouette, never an empty ring
  assert.equal(anon.route, 'c07d11');       // empty callsign: the hex
  assert.equal(anon.msgKind, 'unk');
  assert.equal(anon.msg, 'Route unknown');
  assert.equal(anon.place, '');
  const priv = byCs(m, 'CGKJW');            // route 0
  assert.equal(priv.msgKind, 'unk');
  assert.equal(priv.msg, 'Route unknown');
  assert.equal(priv.route, 'CGKJW');
  assert.equal(priv.logo, '_plane');        // a private tail: our plane silhouette, "Private", its reg said once
  assert.equal(priv.airline, 'Private');
  assert.equal(priv.idText, '');
  assert.equal(priv.colour, 'w');
  assert.equal(priv.type, 'Cessna 172');
});

test('ingest keeps flights when the answer failed', () => {
  const m = loaded();
  const keys = () => m.flights().map((f) => f.key).sort();
  const before = keys();
  m.ingestNear({ err: 'x' }, NOW + MIN);
  assert.deepEqual(keys(), before);
  assert.ok(m.flights().every((f) => !f.leaving));
  m.tick(NOW + 150e3);
  assert.equal(byCs(m, 'ACA694').ageText, '2 min ago');
});

test('leavers kept one refresh with leaving:true', () => {
  const m = loaded();
  const next = near();
  next.a = next.a.filter((a) => a[1] !== 'BAW117');
  m.ingestNear(next, NOW + MIN);
  assert.equal(byCs(m, 'BAW117').leaving, true);
  assert.equal(byCs(m, 'ACA694').leaving, false);
  m.ingestNear(next, NOW + 2 * MIN);
  assert.equal(byCs(m, 'BAW117'), undefined);
});

test('filter: range without refetching, and to/from only', () => {
  const m = loaded();
  m.setFilter({ r: 20 });
  assert.ok(m.flights().length > 0);
  assert.ok(m.flights().every((f) => f.km <= 20));
  assert.equal(byCs(m, 'PVL1902'), undefined);     // ~33 km
  m.ingestNear(near(), NOW + MIN);                    // a refresh while narrowed
  m.setFilter({ r: 150 });
  assert.ok(byCs(m, 'PVL1902'));                      // back without refetching
  m.setCentre({ ...YYT, apt: 'YYT' });
  m.setFilter({ only: true });
  const cs = m.flights().map((f) => f.cs).sort();
  assert.deepEqual(cs, ['ACA694', 'POE712', 'PVL1902', 'WJA445']);
  m.setFilter({ only: false });
  assert.equal(m.flights().length, 9);
});

test('follows: far plane first, chips, duplicates, kinds', () => {
  const m = loaded();
  m.follow({ kind: 'cs', id: 'ACA858' });
  m.follow({ kind: 'cs', id: 'aca858' });            // duplicate ignored
  m.follow({ kind: 'cs', id: 'WJA1' });
  m.follow({ kind: 'hex', id: 'c05f3a' });
  m.follow({ kind: 'hex', id: '~2f4a11' });           // non-ICAO: never offered
  assert.deepEqual(m.followQuery(), { cs: ['ACA858', 'WJA1'], hex: ['c05f3a'] });
  m.ingestFlights(flight(), NOW);
  const first = m.flights()[0];
  assert.equal(first.cs, 'ACA858');
  assert.equal(first.followed, 'cs');
  assert.ok(first.km > 1000);
  assert.equal(first.msgKind, 'enr');
  assert.equal(first.place, 'London Heathrow');
  assert.equal(m.flights()[1].cs, 'ACA694');          // followed by hex
  assert.equal(m.flights()[1].followed, 'hex');
  const chips = m.chips();
  assert.equal(chips.length, 3);
  assert.deepEqual(chips.map(({ icon, text, sub }) => ({ icon, text, sub })), [
    { icon: '★', text: 'AC858', sub: 'YYZ-LHR' },
    { icon: '★', text: 'WS1', sub: 'not airborne' },
    { icon: '✈', text: 'AC694', sub: 'today' },
  ]);
  assert.equal(byCs(m, 'WJA1'), undefined);           // no card between flights
  m.unfollow('ACA858');
  assert.equal(byCs(m, 'ACA858'), undefined);         // far plane goes with its follow
  assert.equal(m.flights()[0].cs, 'ACA694');
});

test('a plane followed by both kinds is one flight marked cs', () => {
  const m = loaded();
  m.follow({ kind: 'hex', id: 'c05f3a' });
  m.follow({ kind: 'cs', id: 'ACA694' });
  m.ingestFlights(flight(), NOW);
  const mine = m.flights().filter((f) => f.hex === 'c05f3a');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].followed, 'cs');
});

test('hex follow ends 30 min after landed; follows persist', () => {
  const store = memStore();
  const m = loaded(store);
  m.follow({ kind: 'hex', id: 'c05f3a' });
  m.follow({ kind: 'cs', id: 'ACA858' });
  const t = NOW + 10 * MIN;
  m.ingestFlights({ v: 1, stale: [], f: { 'hex:c05f3a': { at: t, age: 1, r: YYZ_YYT,
    ac: ['c05f3a', 'ACA694', 47.6186, -52.7519, 0, 12, 0, 270, 'BCS3', 'C-GJYE', 1, 0.5] } } }, t);
  const f = byHex(m, 'c05f3a');
  assert.equal(f.msgKind, 'landed');
  assert.equal(f.msg, 'Landed');
  assert.equal(f.place, "St. John's");
  assert.equal(f.msgLine, "Landed St. John's");
  assert.ok(m.chips().some((c) => c.icon === '✈'));
  // persisted: a fresh model on the same store has both follows
  const again = createModel(data, { store, now: NOW });
  assert.deepEqual(again.followQuery(), { cs: ['ACA858'], hex: ['c05f3a'] });
  m.tick(t + 29 * MIN);
  assert.ok(m.chips().some((c) => c.icon === '✈'));
  m.tick(t + 31 * MIN);
  assert.ok(!m.chips().some((c) => c.icon === '✈'));
  assert.deepEqual(m.followQuery().hex, []);
  assert.ok(m.chips().some((c) => c.icon === '★'));   // cs follows never end
  m.unfollow('ACA858');
  assert.deepEqual(m.chips(), []);
  assert.deepEqual(createModel(data, { store, now: NOW }).followQuery(), { cs: [], hex: [] });
});

test('hex follow unseen 20+ min near its destination lands, elsewhere is lost', () => {
  const m = loaded();
  m.follow({ kind: 'hex', id: 'c05f3a' });
  m.follow({ kind: 'hex', id: '400a1b' });
  const t = NOW + 25 * MIN;
  m.ingestFlights({ v: 1, stale: [], f: {
    'hex:c05f3a': { at: t, age: 1, ac: null, r: null },
    'hex:400a1b': { at: t, age: 1, ac: null, r: null },
  } }, t);
  assert.equal(byHex(m, 'c05f3a').msgKind, 'landed');
  const lost = byHex(m, '400a1b');
  assert.equal(lost.msgKind, 'lost');
  assert.equal(lost.msg, 'Last seen');
  m.tick(t + 3 * 60 * MIN);
  assert.deepEqual(m.followQuery().hex, []);
});

test('routeQueue nearest first; routes fill in', () => {
  const m = loaded();
  assert.deepEqual(m.routeQueue(), ['WJA1702', 'SWG438']);
  m.ingestRoute({ v: 1, cs: 'WJA1702', r: { al: ['WestJet', 'WJA', 'WS'],
    o: ['YYT', "St. John's International Airport", "St. John's", 47.6186, -52.7519],
    d: ['YYC', 'Calgary International Airport', 'Calgary', 51.1139, -114.02] } });
  assert.deepEqual(m.routeQueue(), ['SWG438']);
  assert.equal(byCs(m, 'WJA1702').route, 'YYT-YYC');
  assert.equal(byCs(m, 'WJA1702').place, 'Calgary Intl');
  m.ingestRoute({ v: 1, cs: 'SWG438', r: null });     // failed: try again later
  assert.deepEqual(m.routeQueue(), []);
  m.tick(NOW + 2 * MIN);
  assert.deepEqual(m.routeQueue(), ['SWG438']);
  m.ingestRoute({ v: 1, cs: 'SWG438', r: 0 });        // known unknown
  assert.deepEqual(m.routeQueue(), []);
});

test('tick: km changes smoothly for a 500 kt plane, through a refresh', () => {
  const m = model();
  const ac = ['c0ffee', 'TST500', 47.3, -53.3, 35000, 500, 0, 30, 'B738', '', 0, 0];
  const answer = (a, age = 0) => ({ v: 1, at: 0, age, capped: false, err: null, a: [a], r: {}, miss: [] });
  m.ingestNear(answer(ac), NOW);
  let last = m.flights()[0].km;
  let worst = 0;
  for (let s = 1; s <= 120; s++) {
    const t = NOW + s * 1000;
    if (s === 60) {
      // fresh report: where it really is (it turned a little), straight after the estimate
      const p = deadReckon({ lat: 47.3, lon: -53.3, alt: 35000, gs: 500, vr: 0, trk: 34 }, 60);
      m.ingestNear(answer(['c0ffee', 'TST500', p.lat, p.lon, 35000, 500, 0, 34, 'B738', '', 0, 0]), t);
    } else m.tick(t);
    const km = m.flights()[0].km;
    worst = Math.max(worst, Math.abs(km - last));
    last = km;
  }
  assert.ok(worst < 1, `worst step ${worst} km`);
  assert.ok(worst > 0.1);                              // it does move
});

test('subscribe is called after each input', () => {
  const m = model();
  let n = 0;
  const off = m.subscribe(() => n++);
  m.ingestNear(near(), NOW);
  m.tick(NOW + 1000);
  m.setFilter({ r: 50 });
  m.follow({ kind: 'cs', id: 'ACA858' });
  assert.equal(n, 4);
  off();
  m.tick(NOW + 2000);
  assert.equal(n, 4);
});

test('a not-fetched-yet flight entry (at:null) does not freeze a followed plane', () => {
  const m = loaded();
  m.follow({ kind: 'hex', id: 'c0a7f2' });             // SWG438, 455 kt
  m.tick(NOW + MIN);
  const before = byHex(m, 'c0a7f2').km;
  m.ingestFlights({ v: 1, stale: ['hex:c0a7f2'], f: { 'hex:c0a7f2': { at: null, age: null, ac: null, r: null } } }, NOW + MIN);
  assert.ok(Math.abs(byHex(m, 'c0a7f2').km - before) < 1);
  // a confirmed "no source sees it" keeps dead-reckoning too (no jump back)
  m.ingestFlights({ v: 1, stale: [], f: { 'hex:c0a7f2': { at: NOW + MIN, age: 0, ac: null, r: null } } }, NOW + MIN);
  assert.ok(Math.abs(byHex(m, 'c0a7f2').km - before) < 1);
});

test('a hex follow with no report (reloaded while gone) ends 3 h after the first confirmed absence', () => {
  const store = memStore();
  store.set('lookup-follows', JSON.stringify([{ kind: 'hex', id: 'abcdef' }]));
  const m = createModel(data, { store, now: NOW });
  const gone = { v: 1, stale: [], f: { 'hex:abcdef': { at: NOW, age: 0, ac: null, r: null } } };
  m.ingestFlights({ v: 1, stale: [], f: { 'hex:abcdef': { at: null, age: null, ac: null, r: null } } }, NOW);
  m.tick(NOW + 4 * 60 * MIN);
  assert.deepEqual(m.followQuery().hex, ['abcdef']);   // never confirmed: kept
  m.ingestFlights(gone, NOW + 4 * 60 * MIN);
  m.tick(NOW + 6 * 60 * MIN);
  assert.deepEqual(m.followQuery().hex, ['abcdef']);
  m.tick(NOW + 7 * 60 * MIN + 1);
  assert.deepEqual(m.followQuery().hex, []);
  assert.deepEqual(m.chips(), []);
});

test('a route without coordinates: no estimates, message from the side that exists', () => {
  const n = near();
  n.r.ACA694.o[3] = null; n.r.ACA694.o[4] = null;      // origin coords missing
  delete n.r.BAW117.o[3]; delete n.r.BAW117.d[4];      // both sides broken
  const m = model();
  m.ingestNear(n, NOW);
  const a = byCs(m, 'ACA694');
  assert.equal(a.msgKind, 'arr');
  assert.equal(a.place, 'Toronto Pearson');
  assert.equal(a.times, null);
  assert.equal(a.timesText, '');
  assert.equal(a.progress, null);
  const b = byCs(m, 'BAW117');
  assert.equal(b.msgKind, 'unk');
  assert.equal(b.times, null);
  assert.equal(b.route, 'LHR-JFK');
});

// Ruling 9: adsbdb sometimes answers with another airline's route. A route
// counts only when its airline ICAO is the callsign's prefix; callsigns that
// aren't airline+number (ground vehicles, registrations) get no route at all.
test('a route from another airline, or for a non-airline callsign, is route unknown', () => {
  const m = model();
  const plane = (hex, cs) => [hex, cs, 47.7, -52.9, 9000, 250, 0, 90, 'DH8D', '', 0, 0];
  const rt = (al) => ({ al, o: ['YYR', 'Goose Bay Airport', 'Goose Bay', 53.3192, -60.4258], d: ['YYT', "St. John's International Airport", "St. John's", 47.6186, -52.7519] });
  m.ingestNear({ v: 1, at: NOW, age: 0, capped: false, err: null, miss: [],
    a: [plane('c029c8', 'PVL922'), plane('c0aaaa', 'TR852'), plane('c05f3a', 'ACA694'), plane('c03f2e', 'CGKJW')],
    r: { PVL922: rt(['Professione VOlare', 'PVO', null]), TR852: rt(['Tiger Airways', 'TGW', 'TR']),
      ACA694: rt(['Air Canada', 'ACA', 'AC']), CGKJW: rt(['Air Canada', 'ACA', 'AC']) } }, NOW);
  for (const cs of ['PVL922', 'TR852', 'CGKJW']) {
    const f = byCs(m, cs);
    assert.equal(f.msgKind, 'unk', cs);
    assert.equal(f.msg, 'Route unknown');
    assert.equal(f.routed, false);
    assert.equal(f.times, null);
    assert.notEqual(f.airline, 'Professione VOlare');
  }
  const a = byCs(m, 'ACA694');
  assert.equal(a.routed, true);
  assert.equal(a.route, 'YYR-YYT');
  assert.deepEqual(m.routeQueue(), []);                  // rejected = known unknown: not asked again
  m.ingestNear({ v: 1, at: NOW, age: 0, capped: false, err: null, miss: [], r: {},
    a: [plane('c0aaab', 'TR853'), plane('c0aaac', 'N505JF'), plane('c0aaad', 'WJA12')] }, NOW);
  assert.deepEqual(m.routeQueue(), ['WJA12']);           // non-airline callsigns are never asked about
  // the same rule for /api/routes and /api/flight answers
  m.ingestRoute({ v: 1, cs: 'TR852', r: rt(['Tiger Airways', 'TGW', 'TR']) });
  assert.equal(byCs(m, 'TR852').routed, false);
  m.follow({ kind: 'cs', id: 'PVL922' });
  m.ingestFlights({ v: 1, stale: [], f: { 'cs:PVL922': { at: NOW, age: 0, ac: plane('c029c8', 'PVL922'), r: rt(['X', 'PVO', null]) } } }, NOW);
  assert.equal(byCs(m, 'PVL922').routed, false);
});

// ---- settings: units, distText, idText (Task 7a) ----------------------------
const at = (m, cs) => byCs(m, cs);
const withUnits = (units) => { const m = loaded(); m.setPrefs({ units }); return m; };
const KM_MI = 1.609344, KM_NM = 1.852;

test('default units are mi / ft / kt', () => {
  const m = loaded();
  const a = at(m, 'ACA694');
  assert.equal(a.kmText, `${Math.round(a.km / KM_MI)}mi`);
  assert.match(a.altText, /^4[12]00ft$/);
  assert.equal(a.speedText, '210kt');
  assert.equal(at(m, 'BAW117').altText, 'FL370');
});

test('distance in km, mi and nm', () => {
  for (const [u, k] of [['km', 1], ['mi', KM_MI], ['nm', KM_NM]]) {
    const a = at(withUnits({ dist: u }), 'ACA694');
    assert.equal(a.kmText, `${Math.round(a.km / k)}${u}`);
  }
  assert.equal(at(withUnits({ dist: 'km' }), 'ACA694').kmText, '12km');
});

test('altitude: ft keeps FL above 10,000; metres to 100 m up there, 10 m below', () => {
  const m = withUnits({ alt: 'm' });
  assert.equal(at(m, 'BAW117').altText, `${Math.round(37000 * 0.3048 / 100) * 100}m`);   // 11300m
  assert.equal(at(m, 'BAW117').altText, '11300m');
  assert.match(at(m, 'ACA694').altText, /^12[5-8]0m$/);                                  // ~4,150 ft
  assert.equal(at(withUnits({ alt: 'ft' }), 'BAW117').altText, 'FL370');
});

test('ground stays GND in either altitude unit', () => {
  const n = near();
  n.a[0][10] = 1;   // ACA694 on the ground
  for (const alt of ['ft', 'm']) {
    const m = model();
    m.setPrefs({ units: { alt } });
    m.ingestNear(n, NOW);
    assert.equal(at(m, 'ACA694').altText, 'GND');
  }
});

test('speed in kt, mph and km/h', () => {
  assert.equal(at(withUnits({ speed: 'kt' }), 'ACA694').speedText, '210kt');
  assert.equal(at(withUnits({ speed: 'mph' }), 'ACA694').speedText, `${Math.round(210 * 1.150779)}mph`);   // 242mph
  assert.equal(at(withUnits({ speed: 'km/h' }), 'ACA694').speedText, `${Math.round(210 * 1.852)}km/h`);   // 389km/h
});

test('setPrefs re-words live and notifies subscribers; junk units fall back to defaults', () => {
  const m = loaded();
  let calls = 0;
  m.subscribe(() => calls++);
  m.setPrefs({ units: { dist: 'km', speed: 'warp' } });
  assert.equal(calls, 1);
  const a = at(m, 'ACA694');
  assert.equal(a.kmText, '12km');
  assert.equal(a.speedText, '210kt');
});

test('distText: flown and left along the route, compact (no commas, unit once at the end)', () => {
  const km = (a, b) => {   // same haversine as geo.js, to check the words not the maths
    const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
  };
  const f = at(withUnits({ dist: 'km' }), 'ACA694');
  assert.equal(f.distText, `Flown 2112 Left ${f.kmText}`);   // ~at YYT, so left = distance from the centre
  const flown = +f.distText.match(/Flown (\d+) /)[1];
  assert.ok(Math.abs(flown - km([47.62, -52.912], [43.6772, -79.6306])) < 25, `flown ${flown}`);
  const mi = at(withUnits({ dist: 'mi' }), 'ACA694').distText;
  assert.equal(mi, `Flown ${Math.round(2112 / KM_MI)} Left 7mi`);
  assert.ok(mi.length <= 21);
  assert.match(at(withUnits({ dist: 'nm' }), 'ACA694').distText, /^Flown 114\d Left [67]nm$/);
});

test('distText is empty with no route, or a route without coordinates', () => {
  const m = loaded();
  assert.equal(at(m, 'CGKJW').distText, '');
  const n = near();
  n.r.ACA694 = { ...n.r.ACA694, o: ['YYZ', '', '', null, null] };
  const m2 = model();
  m2.ingestNear(n, NOW);
  assert.equal(at(m2, 'ACA694').distText, '');
});

test('idText: the registration (the flight number is on the route line already)', () => {
  const m = loaded();
  assert.equal(at(m, 'ACA694').idText, 'C-GJYE');
  assert.equal(at(m, 'ACA694').reg, 'C-GJYE');
  // a private tail flies its registration as callsign: it's already on the route line, so the id row is empty
  assert.equal(at(m, 'CGKJW').idText, '');
  // no callsign, no registration: nothing
  assert.equal(byHex(m, 'c07d11').idText, '');
});

test('lost place words its distance in the chosen unit', () => {
  const m = loaded();
  m.setPrefs({ units: { dist: 'nm' } });
  m.follow({ kind: 'hex', id: '400a1b' });
  const t = NOW + 25 * MIN;
  m.ingestFlights({ v: 1, stale: [], f: { 'hex:400a1b': { at: t, age: 1, ac: null, r: null } } }, t);
  const lost = byHex(m, '400a1b');
  assert.equal(lost.msgKind, 'lost');
  assert.match(lost.place, /^\d\d:\d\d \d+nm to JFK$/);
});

test('rangeText words the range in the distance unit (range stays km inside)', () => {
  const m = loaded();
  assert.equal(m.rangeText(80), '50 mi');
  m.setPrefs({ units: { dist: 'km' } });
  assert.equal(m.rangeText(80), '80 km');
  m.setPrefs({ units: { dist: 'nm' } });
  assert.equal(m.rangeText(150), '81 nm');
});

// ---- airline display names (controller Ruling 12) ---------------------------
test('airline-names.json overrides adsbdb\'s name by ICAO code', () => {
  const names = load('../data/airline-names.json');
  assert.equal(names.PVL, 'PAL Airlines');
  for (const [k, v] of Object.entries(names)) {
    assert.match(k, /^[A-Z]{3}$/);
    assert.ok(typeof v === 'string' && v.length > 0 && v.length <= 17, `${k}: "${v}" fits a flap side line`);
  }
  const n = near();
  n.r.PVL1902 = { ...n.r.PVL1902, al: ['Professione VOlare', 'PVL', null] };
  const plain = model();
  plain.ingestNear(n, NOW);
  assert.equal(at(plain, 'PVL1902').airline, 'Professione VOlare');   // no table: adsbdb's word
  const m = createModel({ ...data, airlineNames: names }, { store: memStore(), now: NOW });
  m.setCentre(YYT);
  m.ingestNear(n, NOW);
  assert.equal(at(m, 'PVL1902').airline, 'PAL Airlines');
  assert.equal(at(m, 'ACA694').airline, 'Air Canada');                // not in the table: unchanged
});

test('headingText: the track as a compass point and arrow; empty when unknown', () => {
  const n = near();
  n.a[0][7] = 85;       // ACA694
  n.a[1][7] = 359.6;    // WJA445 rounds to N
  n.a[2][7] = 4.2;      // POE712
  n.a[3][7] = null;     // PVL1902: no track sent
  const m = model();
  m.ingestNear(n, NOW);
  assert.equal(at(m, 'ACA694').headingText, '➡E');
  assert.equal(at(m, 'WJA445').headingText, '⬆N');
  assert.equal(at(m, 'POE712').headingText, '⬆N');
  assert.equal(at(m, 'PVL1902').headingText, '');
  assert.equal(at(loaded(), 'BAW117').headingText, '⬋SW');
});

test('links: each flight carries its Map link; Flight plan only for a known airline callsign', () => {
  const m = loaded();
  assert.equal(byCs(m, 'ACA694').mapUrl, 'https://globe.adsb.lol/?icao=c05f3a');
  assert.equal(byCs(m, 'ACA694').planUrl, 'https://www.flightaware.com/live/flight/ACA694');
  const tail = byCs(m, 'CGKJW');
  if (tail) { assert.equal(tail.planUrl, ''); assert.equal(tail.mapUrl, 'https://globe.adsb.lol/?icao=c03f2e'); }
});

test('notable aircraft: labelled by registration, ICAO address or callsign prefix; plane silhouette without an airline', () => {
  const notable = { byReg: { 'C-GKJW': { label: 'Famous Cessna', kind: 'celebrity' } }, byHex: {}, byCallsignPrefix: {} };
  const m = createModel({ ...data, notable }, { store: memStore(), now: NOW });
  m.setCentre(YYT);
  m.ingestNear(near(), NOW);
  const f = byCs(m, 'CGKJW');
  assert.equal(f.airline, 'Famous Cessna');
  assert.equal(f.notable, 'celebrity');
  assert.equal(f.logo, '_plane');
  const a = byCs(m, 'ACA694');               // an airline flight keeps its airline and logo
  assert.equal(a.logo, 'ACA');
  assert.equal(a.notable, null);
});

test('a followed plane keeps a "last seen" card after a reload, out of coverage', () => {
  const store = memStore();
  const a = model(store);
  a.ingestNear(near(), NOW);
  a.follow({ kind: 'hex', id: '400a1b' });
  const later = NOW + 30 * 60e3;
  // reload: a fresh model on the same storage, the plane in nobody's coverage
  const b = createModel(data, { store, now: later });
  b.setCentre(YYT);
  b.ingestNear({ ...near(), a: [] }, later);
  b.ingestFlights({ f: { 'hex:400a1b': { at: later, age: 0, ac: null, r: null } } }, later);
  const f = b.flights().find((x) => x.hex === '400a1b');
  assert.ok(f, 'the followed plane still has a card');
  assert.equal(f.followed, 'hex');
  assert.equal(f.msgKind, 'lost');
});

test('a followed callsign nobody sees keeps its last plane instead of dropping the card', () => {
  const m = loaded();
  m.follow({ kind: 'cs', id: 'BAW117' });
  const hex = m.flights().find((x) => x.cs === 'BAW117').hex;
  m.ingestFlights({ f: { 'cs:BAW117': { at: NOW, age: 0, ac: near().a.find((x) => x[1] === 'BAW117'), r: null } } }, NOW);
  const t = NOW + 25 * 60e3;
  m.ingestNear({ ...near(), a: [] }, t);
  m.ingestFlights({ f: { 'cs:BAW117': { at: t, age: 0, ac: null, r: null } } }, t);
  const f = m.flights().find((x) => x.hex === hex);
  assert.ok(f, 'card kept');
  assert.equal(f.msgKind, 'lost');
});

test('no route yet: the airline is named from its callsign, once the names have loaded', () => {
  const m = loaded();
  const f = () => m.flights().find((x) => x.cs === 'WJA1702');   // no route, WestJet from the callsign
  assert.equal(f().routed, false);
  m.setIcaoNames({ WJA: 'WestJet' });
  assert.equal(f().airline, 'WestJet');
});

test('a shared flight (watch): asked for, not saved, its card from the cache or "Not airborne"', () => {
  const store = memStore();
  const m = loaded(store);
  m.watch({ kind: 'cs', id: 'ACA858' });
  assert.deepEqual(m.followQuery(), { cs: ['ACA858'], hex: [] });
  assert.equal(m.watched(), null);   // still asking
  m.ingestFlights(flight(), NOW);
  const f = m.watched();
  assert.equal(f.cs, 'ACA858');
  assert.equal(f.flightNo, 'AC858');
  assert.equal(f.shareable, true);
  assert.equal(byCs(m, 'ACA858'), undefined);   // not on the board: it's far away and not followed
  assert.equal(store.get('lookup-follows'), null);   // never saved
  // a near refresh doesn't drop it
  m.ingestNear(near(), NOW + MIN);
  assert.equal(m.watched().cs, 'ACA858');

  m.watch({ kind: 'cs', id: 'WJA1' });
  m.ingestFlights(flight(), NOW);
  const none = m.watched();
  assert.equal(none.msgLine, 'Not airborne');
  assert.equal(none.flightNo, 'WS1');
  assert.equal(none.key, 'cs:WJA1');

  m.watch({ kind: 'hex', id: '~c0ffe' });   // can't be linked
  assert.equal(m.watched(), null);
  assert.deepEqual(m.followQuery(), { cs: [], hex: [] });
  m.watch(null);
  assert.equal(m.watched(), null);
});

// ---- aircraft photo pop-over --------------------------------------------
const AC = { reg: 'C-GJYE', type: 'Airbus A220-300', icaoType: 'BCS3', maker: 'Airbus Canada', owner: 'Air Canada',
  photo: 'https://image.airport-data.com/aircraft/001.jpg', thumb: 'https://image.airport-data.com/aircraft/001_thumb.jpg' };
const acOf = (m, hex = 'c05f3a') => m.flights().find((f) => f.hex === hex).aircraft;

test('aircraft: nothing fetched is null; the model words what the cache sent', () => {
  const m = model();
  m.ingestNear(near(), NOW);
  assert.equal(acOf(m), null);
  assert.equal(m.wantsAircraft('c05f3a'), true);
  m.ingestAircraft({ v: 1, hex: 'c05f3a', a: AC });
  assert.deepEqual(acOf(m), { reg: 'C-GJYE', typeText: 'Airbus A220-300', maker: 'Airbus Canada', owner: 'Owner: Air Canada',
    photo: AC.photo, thumb: AC.thumb, altText: 'Airbus Canada Airbus A220-300 C-GJYE' });
  assert.equal(m.wantsAircraft('c05f3a'), false);   // remembered: never asked twice
});

test('aircraft: unknown is 0 and stays asked; no owner or photo leaves them empty; foreign photo hosts dropped', () => {
  const m = model();
  m.ingestNear(near(), NOW);
  m.ingestAircraft({ v: 1, hex: 'c05f3a', a: 0 });
  assert.equal(acOf(m), 0);
  assert.equal(m.wantsAircraft('c05f3a'), false);
  m.ingestAircraft({ v: 1, hex: 'c0181b', a: { ...AC, owner: null, photo: 'http://image.airport-data.com/x.jpg', thumb: 'https://evil.example/x.jpg' } });
  const a = acOf(m, 'c0181b');
  assert.equal(a.owner, '');
  assert.equal(a.photo, null);
  assert.equal(a.thumb, null);
});

test('aircraft: a failed or null answer is retried after a minute, not before; ~ hexes never asked', () => {
  const m = model();
  m.ingestNear(near(), NOW);
  m.ingestAircraft({ v: 1, hex: 'c05f3a', a: null });
  assert.equal(acOf(m), null);
  assert.equal(m.wantsAircraft('c05f3a'), false);
  m.tick(NOW + 61e3);
  assert.equal(m.wantsAircraft('c05f3a'), true);
  assert.equal(m.wantsAircraft('~1a2b3c'), false);
  assert.equal(m.wantsAircraft('zzz'), false);
  m.ingestAircraft({ err: 'network' });   // garbage is ignored
  m.ingestAircraft(null);
});

test('aircraft: the model words the empty and unavailable notes', () => {
  const m = model();
  m.ingestNear(near(), NOW);
  const note = (hex = 'c05f3a') => m.flights().find((f) => f.hex === hex).aircraftNote;
  assert.equal(note(), 'Aircraft details unavailable');
  m.ingestAircraft({ v: 1, hex: 'c05f3a', a: 0 });
  assert.equal(note(), 'No aircraft details');
  m.ingestAircraft({ v: 1, hex: 'c0181b', a: AC });
  assert.equal(note('c0181b'), '');
});

test('"no route known" is asked again after 30 minutes, so a device that heard it early catches up', () => {
  const m = model();
  const plane = ['c0cj01', 'CJT1896', 47.7, -52.9, 9000, 250, -900, 270, 'B763', '', 0, 0];
  m.ingestNear({ v: 1, at: NOW, age: 0, capped: false, err: null, miss: [], a: [plane], r: { CJT1896: 0 } }, NOW);
  assert.deepEqual(m.routeQueue(), []);
  const later = NOW + 31 * 60e3;
  m.ingestNear({ v: 1, at: later, age: 0, capped: false, err: null, miss: [], a: [plane], r: {} }, later);
  assert.deepEqual(m.routeQueue(), ['CJT1896']);
});

test('a report without a callsign keeps the last known one (and its route)', () => {
  const m = model();
  const ac = (cs, t) => ['a8b5fc', cs, 47.7, -52.9, 36000, 480, 0, 250, 'B763', 'N653UA', 0, 0];
  m.ingestNear({ v: 1, at: NOW, age: 0, capped: false, err: null, miss: [], a: [ac('UAL991')],
    r: { UAL991: { al: ['United Airlines', 'UAL', 'UA'], o: ['BCN', 'Barcelona', 'Barcelona', 41.297, 2.078], d: ['IAD', 'Dulles', 'Washington', 38.944, -77.456] } } }, NOW);
  m.ingestNear({ v: 1, at: NOW + 10e3, age: 0, capped: false, err: null, miss: [], a: [['a8b5fc', '', 47.7, -53.0, 36000, 480, 0, 250, '', '', 0, 0]], r: {} }, NOW + 10e3);
  const f = m.flights().find((x) => x.hex === 'a8b5fc');
  assert.equal(f.cs, 'UAL991');
  assert.equal(f.route, 'BCN-IAD');
});

test('a helicopter (rotorcraft category, or a helicopter type) gets the helicopter silhouette and says Helicopter, not Route unknown', () => {
  const m = model();
  const ac = (hex, cs, type, cat) => [hex, cs, 47.9, -52.2, 4800, 130, 0, 80, type, '', 0, 0, '', '', null, cat];
  m.ingestNear({ v: 1, at: NOW, age: 0, capped: false, err: null, miss: [], r: {},
    a: [ac('c06074', 'CHI181', 'S92', ''), ac('c0aaa1', 'CGXYZ', 'ZZZZ', 'A7'), ac('c0aaa2', 'SPR814', 'B350', 'A2')] }, NOW);
  const by = (cs) => m.flights().find((f) => f.cs === cs);
  for (const cs of ['CHI181', 'CGXYZ']) { assert.equal(by(cs).logo, '_heli', cs); assert.equal(by(cs).msgLine, 'Helicopter'); assert.equal(by(cs).heli, true); }
  assert.notEqual(by('SPR814').logo, '_heli');
  assert.equal(by('SPR814').msgLine, 'Route unknown');
});

test('route files: the standing data\'s stops beat a stale adsbdb route, and a fitting one means adsbdb isn\'t asked', () => {
  const YYZ = ['YYZ', 'Pearson', 'Toronto', 43.6772, -79.6306], YHZ = ['YHZ', 'Stanfield', 'Halifax', 44.8808, -63.5086], YYTa = ['YYT', "St. John's Intl", "St. John's", 47.6186, -52.7519];
  // RV2054 inbound to St. John's; adsbdb still has it as Toronto to Halifax
  const ans = { v: 1, at: NOW, age: 0, a: [['c0ffee', 'ROU2054', 47.72, -53.26, 10400, 260, -1200, 95, 'A321', 'C-FJQD', 0, 1]], r: { ROU2054: { al: ['Air Canada Rouge', 'ROU', 'RV'], o: YYZ, d: YHZ } } };
  const m = model();
  m.ingestNear(ans, NOW);
  assert.notEqual(byCs(m, 'ROU2054').route, 'YYZ-YYT');
  assert.deepEqual(m.routeFilesWanted(), ['ROU']);
  m.setRouteFile('ROU', { a: { YYZ, YHZ, YYT: YYTa }, r: { 2054: 'YYZ-YYT', 2056: 'YYZ-YHZ' } });
  assert.deepEqual(m.routeFilesWanted(), []);
  assert.equal(byCs(m, 'ROU2054').route, 'YYZ-YYT');
  // a flight adsbdb hasn't been asked about, whose file route fits: not queued for adsbdb
  const m2 = model();
  m2.ingestNear({ ...ans, r: {} }, NOW);
  assert.ok(m2.routeQueue().includes('ROU2054'));
  m2.setRouteFile('ROU', { a: { YYZ, YYT: YYTa }, r: { 2054: 'YYZ-YYT' } });
  assert.ok(!m2.routeQueue().includes('ROU2054'));
  // an airline with no file: 0, never wanted again
  m2.setRouteFile('ROU', 0);
  assert.deepEqual(m2.routeFilesWanted(), []);
});

test('route files: a broadcast flight number\'s leading zeros are dropped (AFR003 is flight 3)', () => {
  const JFK = ['JFK', 'Kennedy', 'New York', 40.6398, -73.7789], CDG = ['CDG', 'Charles de Gaulle', 'Paris', 49.0128, 2.55];
  const m = model();
  m.ingestNear({ v: 1, at: NOW, age: 0, a: [['39bd27', 'AFR003', 47.8, -52.2, 36000, 480, 0, 75, 'B77W', 'F-GSQA', 0, 1]], r: {} }, NOW);
  m.setRouteFile('AFR', { a: { JFK, CDG }, r: { 3: 'JFK-CDG' } });
  assert.equal(byCs(m, 'AFR003').route, 'JFK-CDG');
});
