// The model's rules and wording (split out of model.js to keep it focused).
// Pure functions: numbers in, facts and words out. Only model.js uses them.

import { km, bearing } from './geo.js';

export const ARRIVE_KM = 150;     // "Arriving from" / "Departing to" radius
export const LANDED_KM = 20;      // on the ground this close to the destination = landed
export const APPROACH_MIN = 8;    // added to time left, unless descending close in
export const CLOSE_IN_KM = 40;
export const TAXI_CLIMB_MIN = 15; // added to time up
const CLASS_KM_MIN = { jet: 13, turboprop: 8, piston: 3 };

// Rough class of an ICAO type code, for the "time up" average speed.
// Helicopters count as piston (similar average speed). Anything else: jet.
const TURBOPROP = /^(AT[4-8]|ATP|B190|B350|BE20|BE30|BE9|C208|C212|C27J|C30J|C130|D228|D328|DH8|DHC[3-7]|E110|E120|F27|F50|JS[34]|L410|PC12|PC6|PAY|SF34|SH3|SW[234]|AN2[4-6]|AN3|AN12|P180|TBM|M600|KODI|Y12|MA60|P3)/;
const PISTON = /^(C1[5-9]\d|C2[01]\d|C3[14]0|C40[12]|C41|C42|PA\d|P28|P32|P46|SR2|BE3[356]|BE5[58]|BE76|BE95|DA[24]|M20|AA5|DHC2|DR40|TB\d|J3|RV|GLID|EC\d|AS3|AS5|AS6|B06|B407|B412|B429|R22|R44|R66|S76|S92|A109|A139|A169|AW|H60|EH10)/;
export function classOf(type) {
  const t = String(type || '').toUpperCase();
  return TURBOPROP.test(t) ? 'turboprop' : PISTON.test(t) ? 'piston' : 'jet';
}

// What the card says. kmO/kmD: km from the plane to its origin/destination.
export function message({ kmO, kmD, gnd }) {
  if (gnd && kmD <= LANDED_KM) return 'landed';
  if (gnd && kmO <= LANDED_KM) return 'dep';
  if (kmD <= ARRIVE_KM) return 'arr';
  if (kmO <= ARRIVE_KM) return 'dep';
  return 'enr';
}
// A helicopter: the ADS-B emitter category says rotorcraft (A7), or the type is a helicopter's
const HELI_TYPES = new Set(['S92', 'S76', 'S61', 'S64', 'A109', 'A119', 'A139', 'A169', 'A189', 'AS32', 'AS3B', 'AS50', 'AS55', 'AS65', 'EC20', 'EC25',
  'EC30', 'EC35', 'EC45', 'EC55', 'EC75', 'H160', 'H175', 'B06', 'B06T', 'B212', 'B222', 'B230', 'B407', 'B412', 'B427', 'B429', 'B430', 'B505', 'R22',
  'R44', 'R66', 'MD52', 'MD60', 'MD90', 'H500', 'H269', 'S300', 'EH10', 'NH90', 'UH1', 'UH1Y', 'H60', 'H47', 'H53', 'K126', 'KMAX', 'BK17', 'B105', 'G2CA', 'EN28', 'EN48']);
export const isHeli = (cat, type) => cat === 'A7' || HELI_TYPES.has(String(type || '').toUpperCase());
export const MSG = {
  arr: 'Arriving from', dep: 'Departing to', enr: 'En route to',
  unk: 'Route unknown', landed: 'Landed', lost: 'Last seen',
};
// The one-line message + place ("From Toronto Pearson", "En route to Amsterdam").
const LINE = { arr: 'From', dep: 'To', enr: '→', landed: 'Landed', lost: 'Last seen', unk: 'Route unknown' };
export const msgLine = (kind, place) => (kind === 'unk' ? LINE.unk : [LINE[kind], place].filter(Boolean).join(' '));

// Minutes up and left (estimates), or null when they'd be meaningless.
export function estimate({ kmO, kmD, gs, vr, gnd, type }) {
  if (gnd || !(gs >= 50)) return null;
  const cruise = CLASS_KM_MIN[classOf(type)];
  // still far out: it won't stay as slow as it is while climbing (or held low), so at least its type's cruise speed
  const kmMin = kmD > ARRIVE_KM ? Math.max((gs * 1.852) / 60, cruise) : (gs * 1.852) / 60;
  const closeIn = vr < 0 && kmD < CLOSE_IN_KM;
  const left = Math.round(kmD / kmMin + (closeIn ? 0 : APPROACH_MIN));
  const up = Math.round(kmO / cruise + TAXI_CLIMB_MIN);
  return { up, left };
}

export const hm = (min) => `~${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
export const timesText = (t) => (t ? `Up ${hm(t.up)}  Left ${hm(t.left)}` : '');
export const progress = (t) => (t && t.up + t.left > 0 ? t.up / (t.up + t.left) : null);

export function trend(vr) {
  if (vr >= 300) return 'up';
  if (vr <= -300) return 'down';
  return 'level';
}
// Units (Settings screen, normalized by prefs.js): distances arrive in km, altitudes in ft, speeds in kt.
const PER_KM = { km: 1, mi: 1 / 1.609344, nm: 1 / 1.852 };
const PER_KT = { kt: 1, mph: 1.150779, 'km/h': 1.852 };
const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const dist = (km, u) => commas(Math.round(km * PER_KM[u]));

// Above 10,000 ft a flight level in feet; in metres, to 100 m up there, 10 m below.
export function altText(alt, gnd, u = 'ft') {
  if (gnd) return 'GND';
  const step = alt >= 10000 ? 100 : 10;
  if (u === 'm') return `${Math.round((alt * 0.3048) / step) * step}m`;
  return alt >= 10000 ? `FL${Math.round(alt / 100)}` : `${Math.round(alt / 100) * 100}ft`;
}
// Track as a compass point with its arrow: "⬈NE" (eight points; heavy arrows, so they never read as the thin ↑↓→ of a climb, descent
// or level flight); '' when the source sent none.
export const HEADING_ARROWS = '⬆⬈➡⬊⬇⬋⬅⬉';
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const headingText = (trk) => {
  if (!Number.isFinite(trk)) return '';
  const i = Math.round((((trk % 360) + 360) % 360) / 45) % 8;
  return `${[...HEADING_ARROWS][i]}${POINTS[i]}`;
};
export const speedText = (gs, u = 'kt') => `${Math.round(gs * PER_KT[u])}${u}`;
export const kmText = (km, u = 'km') => (km == null ? '' : `${dist(km, u)}${u}`);
export const rangeText = (km, u = 'km') => `${dist(km, u)} ${u}`;
// Along the route: from the origin so far, to the destination still to go.
// Compact so it fits a 21-column row: no commas, the unit once ("Flown 1404 Left 23mi").
export const distText = (kmO, kmD, u) => (kmO == null || kmD == null ? ''
  : `Flown ${Math.round(kmO * PER_KM[u])} Left ${Math.round(kmD * PER_KM[u])}${u}`);

// How old the data behind a card is; nothing under 2 minutes.
export function ageText(sec) {
  if (!(sec >= 120)) return '';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  const m = Math.floor(sec / 60);
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')} ago`;
}

// "Last seen" place: local clock time, and how far short of the destination
// (no commas, as distText: the flap drum has none).
export function lostPlace(t, kmD, destIata, u = 'km') {
  const d = new Date(t);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return kmD == null || !destIata ? clock : `${clock} ${Math.round(kmD * PER_KM[u])}${u} to ${destIata}`;
}

// Ids: a callsign to follow, an ICAO address (not a "~" one: those can't be
// followed or linked), and an airline callsign (ICAO prefix, then a digit:
// ACA694, VIR25B; not CGKJW).
export const CS_RE = /^[A-Z0-9]{2,8}$/;
export const HEX_RE = /^[0-9a-f]{6}$/;
export const AIRLINE_CS = /^([A-Z]{3})\d[A-Z0-9]*$/;
// A follow entry {kind, id} as stored, exported or imported: true when its id passes the rules.
export const validFollow = (f) => !!f && typeof f.id === 'string' && (f.kind === 'cs' ? CS_RE.test(f.id) : f.kind === 'hex' && HEX_RE.test(f.id));

// Links out (a card's menu, the zoomed card): the live map by ICAO address,
// and the flight plan by callsign, only for an airline callsign (ICAO prefix,
// then a digit), which is what FlightAware files plans under.
const LINK_CS = /^[A-Z]{3}\d[A-Z0-9]*$/;
export const mapUrl = (hex) => (hex ? `https://globe.adsb.lol/?icao=${encodeURIComponent(hex)}` : '');
export const planUrl = (cs) => (LINK_CS.test(cs || '') ? `https://www.flightaware.com/live/flight/${cs}` : '');

// ---- aircraft details (the cache's /api/aircraft answer) -----------------
export const AIRCRAFT_RETRY_MS = 60e3;   // a null answer (not fetched / failed) is asked again after this
// photos come from airport-data.com over https only
const photoUrl = (u) => (typeof u === 'string' && /^https:\/\/([a-z0-9-]+\.)*airport-data\.com\//.test(u) ? u : null);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
// what to say when there is no details object: 0 = the cache doesn't know it, null = not fetched or failed
export const aircraftNote = (a) => (a === 0 ? 'No aircraft details' : a === null ? 'Aircraft details unavailable' : '');
export function aircraftText(a, typeFallback = '') {
  const owner = str(a.owner);
  return {
    reg: str(a.reg), typeText: str(a.type) || typeFallback, maker: str(a.maker),
    owner: owner ? `Owner: ${owner}` : '', photo: photoUrl(a.photo), thumb: photoUrl(a.thumb),
    altText: [str(a.maker), str(a.type) || typeFallback, str(a.reg)].filter(Boolean).join(' ') || 'Aircraft',
  };
}

// ---- emergencies and diversions ------------------------------------------
// The emergency squawks first, then the ADS-B emergency field; '' when none.
// Words: '-' not '·', so both boards show them (the flap drum has no middle dot).
export const SQUAWKS = new Map([['7700', 'EMERGENCY - 7700'], ['7600', 'RADIO FAILURE - 7600'], ['7500', 'HIJACK - 7500']]);
const EMERG = new Map([['general', 'EMERGENCY'], ['lifeguard', 'MEDICAL'], ['minfuel', 'MIN FUEL'], ['nordo', 'RADIO FAILURE'],
  ['unlawful', 'HIJACK'], ['downed', 'DOWNED'], ['reserved', 'EMERGENCY']]);
export const emergencyText = (sq, em) => SQUAWKS.get(sq) || EMERG.get(em) || '';
export const emergencyField = (em) => EMERG.get(em) || '';

// Diverting: the destination is far (FAR_KM) but the plane, at or below
// MAX_FT, is descending (vr < -500 fpm; or < -300 with a selected altitude
// under 10,000 ft and below it: the selected altitude only corroborates) and
// closing on a scheduled airport not on its route, within NEAR_KM. Pointed at
// it (a known track within 30° of the bearing), within CLOSE_KM and low enough
// (alt <= min(18,000, 8000 + 330 ft per km out)): diverting there; any weaker
// evidence: maybe. ac {lat, lon, alt, vr, trk (null: unknown), navAlt, gnd,
// prev: {lat, lon} at the previous report, or null}; route {o, d} as stored
// ([iata, name, town, lat, lon]); airports [[iata, lat, lon], ...].
export const DIVERT = { FAR_KM: 500, NEAR_KM: 150, CLOSE_KM: 80, POINT_DEG: 30, MAX_FT: 25000, LOW_FT: 18000, BASE_FT: 8000, FT_PER_KM: 330,
  DESC_FPM: -500, SOFT_FPM: -300, NAV_FT: 10000, ON_WAY: 1.1 };
const hasCoords = (p) => p && Number.isFinite(p[3]) && Number.isFinite(p[4]);
export const descending = (ac) => ac.vr < DIVERT.DESC_FPM
  || (ac.vr < DIVERT.SOFT_FPM && ac.navAlt != null && ac.navAlt < DIVERT.NAV_FT && ac.navAlt < ac.alt - 1000);
export const farFromDest = (ac, route) => !!(route && hasCoords(route.d) && km(ac.lat, ac.lon, route.d[3], route.d[4]) > DIVERT.FAR_KM);
// could a check fire for this plane (airports aside)?
export const mightDivert = (ac, route) => !!ac && !ac.gnd && ac.alt <= DIVERT.MAX_FT && farFromDest(ac, route) && descending(ac);
export function divertCheck(ac, route, airports) {
  if (!airports || !mightDivert(ac, route) || !ac.prev) return null;
  let best = null;
  for (const [code, lat, lon] of airports) {
    if (code === route.o[0] || code === route.d[0]) continue;
    const d = km(ac.lat, ac.lon, lat, lon);
    if (d > DIVERT.NEAR_KM || !(d < km(ac.prev.lat, ac.prev.lon, lat, lon))) continue;   // near and closing
    const pointed = Number.isFinite(ac.trk)
      && Math.abs(((bearing(ac.lat, ac.lon, lat, lon) - ac.trk) % 360 + 540) % 360 - 180) <= DIVERT.POINT_DEG;
    // pointed beats not; then nearer
    if (!best || (pointed && !best.pointed) || (pointed === best.pointed && d < best.d)) best = { code, d, pointed };
  }
  if (!best) return null;
  const low = ac.alt <= Math.min(DIVERT.LOW_FT, DIVERT.BASE_FT + DIVERT.FT_PER_KM * best.d);
  // an airport on the way (going there adds under ON_WAY of the trip): likely a planned fuel stop, so only maybe
  const [, lat, lon] = airports.find((a) => a[0] === best.code);
  const len = hasCoords(route.o) ? km(route.o[3], route.o[4], route.d[3], route.d[4]) : 0;
  const onWay = len > 0 && km(route.o[3], route.o[4], lat, lon) + km(lat, lon, route.d[3], route.d[4]) <= DIVERT.ON_WAY * len;
  return { kind: best.pointed && best.d <= DIVERT.CLOSE_KM && low && !onWay ? 'diverting' : 'maybe', apt: best.code };
}

// Does a route fit where the plane is? Route databases go stale (a flight number moves to another
// route) or give the outbound leg for the return. Too far off the line from origin to destination:
// no route ("Route unknown"). Low and descending near the origin: the reverse leg, arriving.
export const FIT = { SLACK: 1.3, KM: 150, LOW_FT: 10000, DESC_FPM: -300 };
const hasPt = (p) => !!p && Number.isFinite(p[3]) && Number.isFinite(p[4]);
export function fitRoute(rt, pos, vr, gnd) {
  // a second opinion (alt: adsbdb's route under the standing data's): used when the first doesn't fit
  if (rt && rt.alt && pos) {
    const { alt, ...first } = rt, f = fitRoute(first, pos, vr, gnd);
    if (f && !f.misfit) return f;
    const g = fitRoute(alt, pos, vr, gnd);
    return g && !g.misfit ? g : f;
  }
  // a multi-stop flight number (s: the standing data's day of stops; m: adsbdb's midpoint): the leg whose line the plane is
  // nearest, then judged as any route
  const stops = rt && pos ? (Array.isArray(rt.s) ? rt.s : hasPt(rt.m) ? [rt.o, rt.m, rt.d] : null) : null;
  if (stops && stops.length > 2 && stops.every(hasPt)) {
    const extra = (o, d) => km(pos.lat, pos.lon, o[3], o[4]) + km(pos.lat, pos.lon, d[3], d[4]) - km(o[3], o[4], d[3], d[4]);
    let i = 0;
    for (let k = 1; k < stops.length - 1; k++) if (extra(stops[k], stops[k + 1]) < extra(stops[i], stops[i + 1])) i = k;
    const { m, s, ...rest } = rt;
    return fitRoute({ ...rest, o: stops[i], d: stops[i + 1] }, pos, vr, gnd);
  }
  if (!rt || !hasPt(rt.o) || !hasPt(rt.d) || !pos) return rt;
  const kO = km(pos.lat, pos.lon, rt.o[3], rt.o[4]), kD = km(pos.lat, pos.lon, rt.d[3], rt.d[4]);
  const len = km(rt.o[3], rt.o[4], rt.d[3], rt.d[4]);
  if (kO + kD > FIT.SLACK * len + FIT.KM) return { ...rt, o: [''], d: [''], misfit: true };
  if (!gnd && vr < FIT.DESC_FPM && pos.alt < FIT.LOW_FT && kO <= ARRIVE_KM && kD > ARRIVE_KM) return { ...rt, o: rt.d, d: rt.o, flipped: true };
  return rt;
}

// ---- weather (a METAR as the cache trims it: lookup-cache parse.js trimMetars) ----
const WX_INT = { '-': 'light', '+': 'heavy', VC: 'nearby' };
const WX_DESC = { TS: 'thunderstorm', FZ: 'freezing', BL: 'blowing', DR: 'drifting', MI: 'shallow', BC: 'patches of', PR: 'partial' };
const WX_PH = { RA: 'rain', SN: 'snow', DZ: 'drizzle', GR: 'hail', GS: 'small hail', PL: 'ice pellets', SG: 'snow grains', IC: 'ice crystals', UP: 'precipitation', FG: 'fog', BR: 'mist', HZ: 'haze', FU: 'smoke', DU: 'dust', SA: 'sand', VA: 'ash', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'duststorm', PO: 'dust whirls' };
// "-SN BR" -> "light snow - mist"; codes it doesn't know are left out
export function wxWords(s) {
  return String(s || '').split(/\s+/).filter(Boolean).map((tok) => {
    const m = /^(-|\+|VC)?(TS|FZ|BL|DR|MI|BC|PR|SH)?((?:[A-Z]{2})*)$/.exec(tok);
    if (!m) return '';
    const ph = (m[3].match(/../g) || []).map((c) => WX_PH[c]).filter(Boolean).join(' ');
    const sh = m[2] === 'SH';
    const words = [WX_INT[m[1]], !sh && WX_DESC[m[2]], ph || (sh ? '' : ''), sh && (ph ? 'showers' : 'showers')].filter(Boolean).join(' ');
    return words === 'nearby' ? '' : words;
  }).filter(Boolean).join(' - ');
}
const COVER = { FEW: 'few clouds', SCT: 'scattered clouds', BKN: 'broken', OVC: 'overcast', OVX: 'sky obscured', VV: 'sky obscured' };
const COMPASS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
// The ticker's weather line: "Pearson 5°C - wind NW 18 gust 24kt - broken 2200ft"; the ceiling (lowest broken or overcast) if any, else the
// lowest layer; visibility only when it matters (under 6 mi); '' with no report or one over 3 hours old. Units from the prefs; °F only
// for the imperial set (mph).
export function wxLine(m, name, u, now) {
  if (!m || !Number.isFinite(m.t) || now - m.t > 3 * 3600e3) return '';
  const parts = [];
  if (Number.isFinite(m.temp)) parts.push(`${name} ${u.speed === 'mph' ? `${Math.round(m.temp * 9 / 5 + 32)}°F` : `${Math.round(m.temp)}°C`}`);
  else parts.push(name);
  const w = wxWords(m.wx);
  if (w) parts.push(w);
  const kt = (v) => Math.round(v * PER_KT[u.speed]);
  if (m.wspd === 0) parts.push('calm');
  else if (Number.isFinite(m.wspd)) {
    const dir = m.wdir === 'VRB' ? 'variable' : Number.isFinite(m.wdir) ? COMPASS8[Math.round(m.wdir / 45) % 8] : '';
    parts.push(`wind ${dir} ${kt(m.wspd)}${Number.isFinite(m.wgst) ? ` gust ${kt(m.wgst)}` : ''}${u.speed}`.replace(/\s+/g, ' '));
  }
  const cl = (m.clouds || []).filter((c) => c && c[0]);
  const ceil = cl.find((c) => c[0] === 'BKN' || c[0] === 'OVC' || c[0] === 'OVX' || c[0] === 'VV') || cl.find((c) => COVER[c[0]]);
  const alt = (ft) => (u.alt === 'm' ? `${Math.round(ft * 0.3048 / 10) * 10}m` : `${ft}ft`);
  if (ceil) parts.push(Number.isFinite(ceil[1]) && ceil[0] !== 'OVX' ? `${COVER[ceil[0]]} ${alt(ceil[1])}` : COVER[ceil[0]]);
  else if (cl.some((c) => c[0] === 'CLR' || c[0] === 'SKC' || c[0] === 'CAVOK' || c[0] === 'NCD' || c[0] === 'NSC')) parts.push('clear');
  if (Number.isFinite(m.vis) && m.vis < 6) parts.push(`vis ${dist(m.vis * 1.609344, u.dist)}${u.dist}`);
  return parts.join(' - ');
}
// the report nearest a centre {lat, lon}, or null
export function nearestWx(list, c) {
  if (!Array.isArray(list) || !list.length || !c) return null;
  const d2 = (x) => (x.lat - c.lat) ** 2 + ((x.lon - c.lon) * Math.cos(c.lat * Math.PI / 180)) ** 2;
  return list.reduce((a, b) => (d2(b) < d2(a) ? b : a));
}

// ---- no route: what we can still tell from where it is --------------------------------------------
// Low (under 8000 ft) within 15 km of an airport: climbing out, it departed there; coming down, it's landing there; on the
// ground, it's at it. Level, or nowhere near one: nothing. apts: [[iata, lat, lon]] near the centre.
export const NEAR_FIELD_KM = 15, LOW_FT = 8000;
export function guessEnd({ lat, lon, alt, vr, gnd }, apts) {
  if (!apts || !apts.length || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (!gnd && !(alt < LOW_FT)) return null;
  let best = null, bd = NEAR_FIELD_KM;
  for (const [code, la, lo] of apts) { const d = km(lat, lon, la, lo); if (d <= bd) { bd = d; best = code; } }
  if (!best) return null;
  const kind = gnd ? 'at' : vr >= 300 ? 'dep' : vr <= -300 ? 'arr' : null;
  return kind ? { kind, code: best } : null;
}
// the line for a guess (from: it departed there earlier, seen climbing out)
export const GUESS = { dep: 'Departed', arr: 'Landing at', at: 'At', from: 'From' };
