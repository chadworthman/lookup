import test from 'node:test';
import assert from 'node:assert/strict';
import { headingText, lostPlace, mapUrl, planUrl } from '../js/rules.js';

test('headingText: the nearest of eight compass points with its arrow, any track wrapped, negatives too', () => {
  assert.equal(headingText(0), '⬆N');
  assert.equal(headingText(45), '⬈NE');
  assert.equal(headingText(85), '➡E');
  assert.equal(headingText(-5), '⬆N');
  assert.equal(headingText(200), '⬇S');
  assert.equal(headingText(-45), '⬉NW');
  assert.equal(headingText(725), '⬆N');
  assert.equal(headingText(359.6), '⬆N');
  assert.equal(headingText(null), '');
});

test('lostPlace has no thousands commas (the flap drum has none), like distText', () => {
  const t = new Date(2026, 10, 29, 9, 5).getTime();
  assert.equal(lostPlace(t, 2345.6, 'JFK', 'km'), '09:05 2346km to JFK');
  assert.equal(lostPlace(t, 1852 * 1.5, 'LHR', 'nm'), '09:05 1500nm to LHR');
  assert.equal(lostPlace(t, null, 'JFK'), '09:05');
});

test('links: Map by ICAO hex on the adsb.lol globe; Flight plan only for an airline callsign', () => {
  assert.equal(mapUrl('c05f3a'), 'https://globe.adsb.lol/?icao=c05f3a');
  assert.equal(mapUrl('~2a0f3c'), 'https://globe.adsb.lol/?icao=~2a0f3c');
  assert.equal(mapUrl(''), '');
  assert.equal(planUrl('ACA694'), 'https://www.flightaware.com/live/flight/ACA694');
  assert.equal(planUrl('VIR25B'), 'https://www.flightaware.com/live/flight/VIR25B');
  for (const cs of ['CGKJW', 'N123AB', '', 'AC694', 'aca694', 'ACA 694']) assert.equal(planUrl(cs), '', cs);
});

test('fitRoute: a route that does not fit the plane is dropped; the outbound leg of a return is flipped', async () => {
  const { fitRoute } = await import('../js/rules.js');
  const YYZ = ['YYZ', 'Toronto', 'Toronto', 43.68, -79.63], GCM = ['GCM', 'Owen Roberts', 'Georgetown', 19.29, -81.36], YYT = ['YYT', "St. John's", "St. John's", 47.62, -52.75];
  const rt = { al: ['Air Canada Rouge', 'ROU', 'RV'], o: YYZ, d: GCM };
  // RV1994 landing at St. John's under a stale YYZ-GCM route: no route
  const near = { lat: 47.65, lon: -52.85, alt: 1300 };
  assert.equal(fitRoute(rt, near, -800, false).o[0], '');
  // on the line between the two: kept
  const mid = { lat: 31.5, lon: -80.5, alt: 37000 };
  assert.equal(fitRoute(rt, mid, 0, false), rt);
  // low and descending near Toronto with a YYZ-GCM route: it's the GCM-YYZ return, arriving
  const home = { lat: 43.75, lon: -79.9, alt: 4000 };
  const f = fitRoute(rt, home, -900, false);
  assert.equal(f.o[0], 'GCM');
  assert.equal(f.d[0], 'YYZ');
  // climbing out of Toronto: the route as given
  assert.equal(fitRoute(rt, home, 2000, false), rt);
  assert.equal(fitRoute({ ...rt, d: YYT }, mid, 0, false).o[0], '');
});

import { estimate } from '../js/rules.js';
test('estimate: a climbing jet far from its destination is timed at cruise, not its climb speed', () => {
  // YYZ-LAX just after take-off: 3500 km to go at 250 kt would read ~7h50; at a jet's cruise it's about 4h40
  const t = estimate({ kmO: 10, kmD: 3500, gs: 250, vr: 2500, gnd: false, type: 'A321' });
  assert.ok(t.left < 330 && t.left > 240, `left ${t.left} min`);
  // close in, the real speed counts
  const near = estimate({ kmO: 900, kmD: 60, gs: 220, vr: -800, gnd: false, type: 'A321' });
  assert.equal(near.left, Math.round(60 / ((220 * 1.852) / 60) + 8));   // plus the approach (not yet within 40 km)
  // a fast tailwind is kept
  const fast = estimate({ kmO: 10, kmD: 3500, gs: 620, vr: 0, gnd: false, type: 'B77W' });
  assert.ok(fast.left < estimate({ kmO: 10, kmD: 3500, gs: 300, vr: 0, gnd: false, type: 'B77W' }).left);
});

import { guessEnd } from '../js/rules.js';
test('guessEnd: low near an airport, climbing departed, descending landing, on the ground at; else nothing', () => {
  const apts = [['YYZ', 43.6777, -79.6248], ['YTZ', 43.6275, -79.3962]];
  assert.deepEqual(guessEnd({ lat: 43.70, lon: -79.60, alt: 3000, vr: 1500, gnd: false }, apts), { kind: 'dep', code: 'YYZ' });
  assert.deepEqual(guessEnd({ lat: 43.63, lon: -79.42, alt: 1500, vr: -700, gnd: false }, apts), { kind: 'arr', code: 'YTZ' });
  assert.deepEqual(guessEnd({ lat: 43.678, lon: -79.62, alt: 0, vr: 0, gnd: true }, apts), { kind: 'at', code: 'YYZ' });
  assert.equal(guessEnd({ lat: 43.70, lon: -79.60, alt: 3000, vr: 0, gnd: false }, apts), null);        // level: could be anything
  assert.equal(guessEnd({ lat: 43.70, lon: -79.60, alt: 15000, vr: 1500, gnd: false }, apts), null);    // too high to say
  assert.equal(guessEnd({ lat: 44.50, lon: -79.60, alt: 3000, vr: 1500, gnd: false }, apts), null);     // no airport near
  assert.equal(guessEnd({ lat: 43.70, lon: -79.60, alt: 3000, vr: 1500, gnd: false }, []), null);
});

test('fitRoute: a multi-stop route (m) uses the leg the plane is on', async () => {
  const { fitRoute } = await import('../js/rules.js');
  const YYZ = ['YYZ', 'Pearson', 'Toronto', 43.68, -79.63], YHZ = ['YHZ', 'Stanfield', 'Halifax', 44.88, -63.51], YYT = ['YYT', 'St. Johns', "St. John's", 47.62, -52.75];
  const rt = { al: null, o: YYZ, m: YHZ, d: YYT };
  // between Toronto and Halifax: the first leg, Toronto to Halifax
  const a = fitRoute(rt, { lat: 44.3, lon: -71, alt: 35000 }, 0, false);
  assert.deepEqual([a.o[0], a.d[0], !!a.misfit], ['YYZ', 'YHZ', false]);
  // between Halifax and St. John's: the second leg (the whole route's line would call it a misfit from Toronto's side)
  const b = fitRoute(rt, { lat: 46.5, lon: -57, alt: 30000 }, 0, false);
  assert.deepEqual([b.o[0], b.d[0], !!b.misfit], ['YHZ', 'YYT', false]);
  // far from both legs: no route
  assert.equal(fitRoute(rt, { lat: 30, lon: -100, alt: 30000 }, 0, false).misfit, true);
});

test('fitRoute: a day of stops (s) is judged on the leg the plane is on; a second opinion (alt) is used when it does not fit', async () => {
  const { fitRoute } = await import('../js/rules.js');
  const DEN = ['DEN', 'Denver', 'Denver', 39.86, -104.67], DAL = ['DAL', 'Love Field', 'Dallas', 32.85, -96.85], SAT = ['SAT', 'San Antonio', 'San Antonio', 29.53, -98.47], LAS = ['LAS', 'Harry Reid', 'Las Vegas', 36.08, -115.15];
  const day = { al: null, s: [DEN, DAL, SAT, LAS], o: DEN, d: LAS };
  // between Dallas and San Antonio: that leg
  const a = fitRoute(day, { lat: 31.2, lon: -97.7, alt: 30000 }, 0, false);
  assert.deepEqual([a.o[0], a.d[0], !!a.misfit], ['DAL', 'SAT', false]);
  // between San Antonio and Las Vegas
  const b = fitRoute(day, { lat: 33, lon: -107, alt: 36000 }, 0, false);
  assert.deepEqual([b.o[0], b.d[0]], ['SAT', 'LAS']);
  // the stops don't fit (the plane is over Atlanta) but the second opinion does
  const ATL = ['ATL', 'Hartsfield', 'Atlanta', 33.64, -84.43], CLT = ['CLT', 'Douglas', 'Charlotte', 35.21, -80.94];
  const c = fitRoute({ ...day, alt: { al: ['American', 'AAL', 'AA'], o: ATL, d: CLT } }, { lat: 34.4, lon: -82.7, alt: 30000 }, 0, false);
  assert.deepEqual([c.o[0], c.d[0], !!c.misfit], ['ATL', 'CLT', false]);
  // neither fits: misfit
  assert.equal(fitRoute({ ...day, alt: { al: null, o: ATL, d: CLT } }, { lat: 45, lon: -70, alt: 30000 }, 0, false).misfit, true);
});
