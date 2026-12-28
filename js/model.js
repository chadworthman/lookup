// The one data model: holds what the cache sent (aircraft, routes, follows),
// the centre and filters, and works out every flight's facts and words.
// Views only lay out what flights() returns ("views don't interpret").
import { km, cellOf, deadReckon, bearing } from './geo.js';
import { shortPlace, toFlightNo, typeName } from './names.js';
import * as R from './rules.js';
import { PLANE, HELI } from './logo.js';
import { normalizePrefs } from './prefs.js';

const MIN = 60e3;
const EASE_MS = 2000;          // fresh data eases in over this long
const DR_MAX_S = 300;          // dead-reckon at most 5 min past a report
const UNSEEN_MS = 20 * MIN;    // gone this long: landed (near destination) or lost
const LANDED_END_MS = 30 * MIN;
const LOST_END_MS = 3 * 60 * MIN;
const ROUTE_RETRY_MS = MIN;    // a failed route lookup is asked again after this
const UNKNOWN_RETRY_MS = 30 * MIN;   // "no route known" is asked again after this (the cache may learn it), so devices agree
const MAX_QUERY = 10;          // the cache answers 10 of each kind at most
const FOLLOWS_KEY = 'lookup-follows';
const PARKED_KT = 30;          // on the ground slower than this: parked (no heading either)
const NEAR_APT_KM = 1000;
const CELL_KM = 300;           // the cache's answer covers about this far around a cell
const compass = (b) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((b % 360) + 360) % 360) / 45) % 8];      // airports kept for the diversion check, around the centre
const ALERT_RANK = { emergency: -2, diverting: -1, maybe: 0.5 };   // followed flights are 0, the rest 1 and 2
const ALERT_HOLD_MS = 90e3;        // a raised alert outlasts its last confirming report by this
const ALERT_TEXT = { emergency: 'EMERGENCY', diverting: 'DIVERTING', maybe: 'DIVERTING?' };
const STATION_TYPES = new Set(['TWR', 'GND', 'SQB']);   // towers, ground stations, squitter beacons

const { CS_RE, HEX_RE, AIRLINE_CS } = R;   // the id rules (follows, links, imports)
// adsbdb sometimes answers with another airline's route, or routes a ground
// vehicle ("TR852") as a flight. A route counts only when its airline is the
// callsign's prefix (a charter's route has no airline: kept, as no airline can clash); anything else is kept as a known unknown (0).
const vet = (cs, rt) => {
  const m = AIRLINE_CS.exec(cs);
  return rt && m && (!rt.al || rt.al[1] === m[1]) ? rt : 0;
};
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, s) => a + (b - a) * s;
const lerpLon = (a, b, s) => a + ((((b - a) + 540) % 360) - 180) * s;

function defaultStore() {
  try {
    const ls = globalThis.localStorage;
    if (ls) return { get: (k) => ls.getItem(k), set: (k, v) => ls.setItem(k, v) };
  } catch { /* storage blocked */ }
  return { get: () => null, set: () => {} };
}

export function createModel({ types, airlines, places, colours, airlineNames = {}, notable = {} }, { store = defaultStore(), now = Date.now() } = {}) {
  // operators we know by callsign prefix: the airlines', plus the ones named in airline-names.json (AirSprint, PAL Aerospace, ...)
  const icaos = new Set([...Object.values(airlines), ...Object.keys(airlineNames)]);
  let clock = now;
  let units = normalizePrefs().units;   // what every distance, altitude and speed is worded in
  let show = normalizePrefs().show;     // ground vehicles / parked aircraft shown?
  let centre = null;                 // {lat, lon, label, apt}
  const filter = { r: 150, only: false };
  const reports = new Map();         // hex -> {cs, type, reg, gnd, cur, prev, easeAt, gone}
  const routes = new Map();          // callsign -> Route | 0 (adsbdb's, through the cache)
  const routeFiles = new Map();      // airline code -> {a, r} (data/routes: the standing data's stops by flight number) | 0 (none)
  const planes = new Map();          // hex -> aircraft details | 0 (unknown), asked only on hover / menu / zoom
  const planeRetry = new Map();      // hex -> when a null answer may be asked again
  const retryAt = new Map();         // callsign -> when a failed lookup may be asked again
  const csSeen = new Map();          // followed callsign -> hex of the plane flying it | null
  const landedAt = new Map();        // hex -> when it was found landed
  let nearSet = new Set();           // hexes in the last good near answer
  let inRange = new Set();           // of those, inside the range (decided at refresh/filter)
  let leaving = new Set();           // shown before the last refresh, gone since
  let follows = loadFollows();
  let watching = null, watchNone = false;   // a shared flight open full screen ({kind, id}); the cache says nobody sees it
  let answered = false;              // a /api/near answer has come in (before that, an empty sky means nothing)
  let wx = [];                       // /api/wx's airports (METARs) around the centre
  let icaoNames = {};               // airline-icao.json (ICAO -> name), loaded after first paint
  let airports = null;               // airports.json (IATA -> [lat, lon, town]), once the app loads it
  let nearApts = [];                 // of those, [iata, lat, lon] near the centre (worked out per centre)
  const subs = new Set();
  let memo = null;

  function loadFollows() {
    try {
      const v = JSON.parse(store.get(FOLLOWS_KEY) || '[]');
      return Array.isArray(v) ? v.filter(R.validFollow) : [];
    } catch { return []; }
  }
  function saveFollows() {
    try { store.set(FOLLOWS_KEY, JSON.stringify(follows)); } catch { /* full or blocked */ }
  }
  function changed() {
    memo = null;
    for (const fn of subs) fn();
  }

  // ---- positions -------------------------------------------------------
  function estimateAt(rep, t) {
    if (rep.gnd) return { lat: rep.lat, lon: rep.lon, alt: rep.alt };
    const dt = Math.min(DR_MAX_S, Math.max(0, (t - rep.t) / 1000));
    return deadReckon(rep, dt);
  }
  // Where a plane is shown at time t: its estimate, eased from the previous one.
  function shown(r, t) {
    const now = estimateAt({ ...r.cur, gnd: r.gnd }, t);
    const s = r.prev ? smooth((t - r.easeAt) / EASE_MS) : 1;
    if (s >= 1) return { ...now, gs: r.cur.gs };
    const was = estimateAt(r.prev, t);
    return {
      lat: lerp(was.lat, now.lat, s), lon: lerpLon(was.lon, now.lon, s),
      alt: lerp(was.alt, now.alt, s), gs: lerp(r.prev.gs, r.cur.gs, s),
    };
  }
  function ingestAc(ac, fetchedAt) {
    const [hex, cs, lat, lon, alt, gs, vr, trk, type, reg, gnd, seen] = ac;
    const cat = ac[15] == null ? '' : String(ac[15]);   // ADS-B emitter category; older answers have none
    // squawk, ADS-B emergency, selected altitude: older answers (12 fields) have none
    const sq = ac[12] == null ? '' : String(ac[12]), em = ac[13] == null ? '' : String(ac[13]);
    const navAlt = ac[14] == null || !Number.isFinite(+ac[14]) ? null : +ac[14];
    if (typeof hex !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const t = fetchedAt - (seen || 0) * 1000;
    const r = reports.get(hex);
    const cur = { lat, lon, alt: alt || 0, gs: gs || 0, vr: vr || 0, trk: trk || 0, t };
    const fields = { cs: String(cs || '').trim().toUpperCase(), type: type || '', reg: reg || '', gnd: !!gnd, cat, sq, em, navAlt, gone: false, hdg: Number.isFinite(trk) ? trk : null, raw: ac.slice(0, 16), rawAt: fetchedAt };
    if (!r) { const n = { ...fields, cur, prev: null, easeAt: 0 }; reports.set(hex, n); latch(n, null); return; }
    if (t <= r.cur.t) { if (r.gone) r.gone = false; return; }     // nothing newer
    // a report that leaves the callsign, type or registration blank (one source hadn't heard it yet) keeps the last known one
    if (!fields.cs) fields.cs = r.cs;
    if (!fields.type) fields.type = r.type;
    if (!fields.reg) fields.reg = r.reg;
    const p = shown(r, clock), last = { lat: r.cur.lat, lon: r.cur.lon };
    Object.assign(r, fields, {
      prev: { lat: p.lat, lon: p.lon, alt: p.alt, gs: p.gs, vr: r.cur.vr, trk: r.cur.trk, t: clock },
      easeAt: clock, cur,
    });
    latch(r, last);
  }
  // km from a point to a route end, or null when the cache sent no usable coordinates
  const kmTo = (lat, lon, p) => (p && Number.isFinite(p[3]) && Number.isFinite(p[4]) ? km(lat, lon, p[3], p[4]) : null);
  const kmOf = (pos) => (centre ? km(centre.lat, centre.lon, pos.lat, pos.lon) : null);

  // ---- follows ---------------------------------------------------------
  const csFollow = (cs) => follows.findIndex((f) => f.kind === 'cs' && f.id === cs);
  const hexFollow = (hex) => follows.findIndex((f) => f.kind === 'hex' && f.id === hex);
  function followIndex(hex, r) {
    const c = r.cs ? csFollow(r.cs) : -1;
    if (c >= 0) return { kind: 'cs', i: c };
    const h = hexFollow(hex);
    return h >= 0 ? { kind: 'hex', i: h } : null;
  }

  // a callsign's route, not yet checked against the plane: the standing data's day of stops (s) when its file has the flight
  // number, with adsbdb's answer as the second opinion (alt); else adsbdb's. R.fitRoute picks the leg and checks it
  function routeOf(cs) {
    const db = routes.get(cs);
    const m = /^([A-Z]{3})0*(\d[0-9A-Z]*)$/.exec(cs || ''), f = m && routeFiles.get(m[1]), codes = f && f.r[m[2]];   // AFR003 is filed as 3
    const st = codes ? codes.split('-').map((c) => f.a[c]) : null;
    if (!st || st.length < 2 || st.some((x) => !Array.isArray(x))) return db;
    return { al: (db && db.al) || null, s: st, o: st[0], d: st[st.length - 1], ...(db ? { alt: db } : {}) };
  }
  // the route that fits the plane where it is (pos: its last report unless given), null when none does
  function fitted(r, pos = { lat: r.cur.lat, lon: r.cur.lon, alt: r.cur.alt }) {
    const f = R.fitRoute(routeOf(r.cs) || null, pos, r.cur.vr, r.gnd);
    return f && !f.misfit ? f : null;
  }

  // landed / lost / null, from the last report (not the estimate).
  function status(hex, r) {
    const rt = fitted(r);
    const kmD = rt ? kmTo(r.cur.lat, r.cur.lon, rt.d) : null;
    if (kmD != null && r.gnd && kmD <= R.LANDED_KM) {
      if (!landedAt.has(hex)) landedAt.set(hex, r.cur.t);
      return { kind: 'landed', since: landedAt.get(hex) };
    }
    if (r.gone && clock - r.cur.t >= UNSEEN_MS) {
      if (kmD != null && kmD <= R.ARRIVE_KM) return { kind: 'landed', since: r.cur.t + UNSEEN_MS };
      return { kind: 'lost', since: r.cur.t };
    }
    landedAt.delete(hex);
    return null;
  }

  // Ends hex follows 30 min after landing / 3 h after being lost.
  function housekeep() {
    let dirty = false;
    for (const f of follows) {
      if (f.kind !== 'hex') continue;
      const r = reports.get(f.id);
      if (!r) {
        const ends = f.unseen ? f.unseen + LOST_END_MS : null;
        if (ends && ends !== f.ends) { f.ends = ends; dirty = true; }
        continue;
      }
      if (f.unseen) { delete f.unseen; dirty = true; }
      const st = status(f.id, r);
      const ends = st && st.since + (st.kind === 'landed' ? LANDED_END_MS : LOST_END_MS);
      if (ends !== (f.ends || null)) { if (ends) f.ends = ends; else delete f.ends; dirty = true; }
    }
    // a followed plane's last sighting (raw answer, when, its route) goes with the follow, so it
    // keeps a "Last seen" card through reloads and out of coverage
    for (const f of follows) {
      const hex = f.kind === 'hex' ? f.id : csSeen.get(f.id);
      const r = hex && reports.get(hex);
      if (!r || !r.raw || (f.last && f.last.at >= r.rawAt)) continue;
      f.last = { ac: r.raw, at: r.rawAt, ...(routes.get(r.cs) ? { r: routes.get(r.cs) } : {}) };
      dirty = true;
    }
    // an every-day callsign follow lets go of a plane lost for LOST_END_MS (it stays followed for the next one)
    for (const f of follows) {
      if (f.kind !== 'cs' || !f.last) continue;
      const hex = csSeen.get(f.id), r = hex && reports.get(hex), st = r && status(hex, r);
      if (st && st.kind === 'lost' && clock >= st.since + LOST_END_MS) { csSeen.delete(f.id); delete f.last; dirty = true; }
    }
    const kept = follows.filter((f) => !(f.ends && clock >= f.ends));
    if (kept.length !== follows.length) { follows = kept; dirty = true; }
    if (dirty) saveFollows();
  }

  // ---- what's shown ----------------------------------------------------
  // An airline callsign: a known airline's ICAO prefix, then a digit (not BUS825, TR440).
  const airlineCs = (cs) => { const m = AIRLINE_CS.exec(cs); return !!m && icaos.has(m[1]); };
  // Surface vehicles, obstacles and ground stations: emitter category C1-C7,
  // a station type, or no type on the ground under a non-airline callsign.
  const isVehicle = (r) => /^C[1-7]$/.test(r.cat) || STATION_TYPES.has(r.type) || (!r.type && r.gnd && !airlineCs(r.cs));
  // Parked: an aircraft on the ground slower than taxiing (taxiing / rolling still shown).
  // An emergency always shows.
  const passesShow = (r) => alertOf(r)?.alert === 'emergency' || (isVehicle(r) ? show.vehicles : show.parked || !(r.gnd && r.cur.gs < PARKED_KT));
  // Airports a diversion could head for: near enough the centre for any plane in range.
  function nearAirports() {
    nearApts = [];
    if (!airports || !centre) return;
    for (const code in airports) {
      const [lat, lon] = airports[code];
      if (km(centre.lat, centre.lon, lat, lon) <= NEAR_APT_KM) nearApts.push([code, lat, lon]);
    }
  }
  // Alerts are latched per plane, report by report, so they never flicker:
  // a diversion (or a squawk-only emergency) is raised only when two
  // consecutive reports agree; the ADS-B emergency field raises at once.
  // A raised alert holds ALERT_HOLD_MS after its last confirming report; a
  // held diversion outranks a newer maybe. last: the previous report's spot.
  const checkOf = (r, last) => ({ lat: r.cur.lat, lon: r.cur.lon, alt: r.cur.alt, vr: r.cur.vr, trk: r.hdg, navAlt: r.navAlt, gnd: r.gnd, prev: last });
  function latch(r, last) {
    const held = (r.held ||= {});
    // the route as the card uses it: one that doesn't fit where the plane is (a stale flight number) or is the return leg can't
    // tell a diversion, and was most of the false "Diverting" ones
    const fit = R.fitRoute(routeOf(r.cs) || null, { lat: r.cur.lat, lon: r.cur.lon, alt: r.cur.alt }, r.cur.vr, r.gnd);
    const rt = fit && !fit.misfit && !fit.flipped ? fit : null;
    const raw = rt ? R.divertCheck(checkOf(r, last), rt, nearApts) : null;
    if (raw && r.dvRaw) {
      if (raw.kind === 'diverting' && r.dvRaw.kind === 'diverting') {
        const a = airports && airports[raw.apt];
        held.diverting = { at: clock, line: `Diverting to ${shortPlace(raw.apt, '', a && a[2], places)}` };
      } else held.maybe = { at: clock, line: 'Diverting?' };
    }
    r.dvRaw = raw;
    const em = R.emergencyText(r.sq, r.em);
    if (em && (R.emergencyField(r.em) || r.sq === r.sqPrev)) held.emergency = { at: clock, line: em };
    r.sqPrev = r.sq;
  }
  // emergency / diverting / maybe / null, and the words for it, as latched
  function alertOf(r) {
    for (const alert of ['emergency', 'diverting', 'maybe']) {
      const h = r.held && r.held[alert];
      if (h && clock - h.at < ALERT_HOLD_MS) return { alert, line: h.line };
    }
    return null;
  }
  function passesOnly(r) {
    if (!filter.only || !centre || !centre.apt) return true;
    const rt = fitted(r, shown(r, clock));
    return !!rt && (rt.o[0] === centre.apt || rt.d[0] === centre.apt);
  }
  // Arrivals / departures / overflights (prefs show.arr/dep/enr), by the plane's own route as its card words it: near its destination
  // (or landed) an arrival, near its origin a departure, else an overflight; no known route counts as an overflight. An alert always shows.
  function passesKind(r) {
    if (show.arr && show.dep && show.enr) return true;
    if (alertOf(r)) return true;
    const pos = shown(r, clock);
    const rt = R.fitRoute(routeOf(r.cs) || null, pos, r.cur.vr, r.gnd);
    const kmO = rt ? kmTo(pos.lat, pos.lon, rt.o) : null, kmD = rt ? kmTo(pos.lat, pos.lon, rt.d) : null;
    const k = rt && (kmO != null || kmD != null) ? R.message({ kmO: kmO ?? Infinity, kmD: kmD ?? Infinity, gnd: r.gnd }) : 'enr';
    return k === 'arr' || k === 'landed' ? show.arr : k === 'dep' ? show.dep : show.enr;
  }
  // Hexes with a card (leavers aside): in range and passing "only", or followed.
  let kept = null;   // one being followed close in: shown whatever the filters say (landed, it would soon count as parked)
  function shownKeys() {
    const out = new Set();
    if (kept && reports.has(kept)) out.add(kept);
    for (const hex of inRange) { const r = reports.get(hex); if (r && passesShow(r) && passesOnly(r) && passesKind(r)) out.add(hex); }
    for (const f of follows) if (f.kind === 'hex' && reports.has(f.id)) out.add(f.id);
    for (const [cs, hex] of csSeen) if (hex && reports.has(hex) && csFollow(cs) >= 0) out.add(hex);
    for (const hex of nearSet) { const r = reports.get(hex); if (r && r.cs && csFollow(r.cs) >= 0) out.add(hex); }
    return out;
  }
  function decideRange() {
    inRange = new Set();
    for (const hex of nearSet) {
      const r = reports.get(hex);
      const d = r && kmOf(shown(r, clock));
      if (r && d != null && d <= filter.r) inRange.add(hex);
    }
  }

  // A callsign that is the aircraft's own registration ("N757AF" for N757AF, "CGKJW" for C-GKJW).
  const tailCs = (r) => !!r.reg && (!r.cs || r.cs === r.reg.replace(/-/g, ''));
  // Well-known aircraft (data/notable.json): by ICAO address, registration, or callsign prefix (display teams).
  const notablePrefixes = Object.keys(notable.byCallsignPrefix || {}).sort((a, b) => b.length - a.length);
  function notableOf(hex, r) {
    return (notable.byHex && notable.byHex[hex]) || (r.reg && notable.byReg && notable.byReg[r.reg])
      || (r.cs && notable.byCallsignPrefix && notable.byCallsignPrefix[notablePrefixes.find((p) => r.cs.startsWith(p))]) || null;
  }
  function place(p) { return shortPlace(p[0], p[1], p[2], places); }
  // an airport's city ("Toronto"), else its short name
  function cityOf(p) { return (p && typeof p[2] === 'string' && p[2].trim()) || place(p); }
  function buildFlight(hex, r) {
    const pos = shown(r, clock);
    const d = kmOf(pos);
    // the stored route, checked against where the plane is (stale: none; outbound leg of a return: flipped)
    const rt = R.fitRoute(routeOf(r.cs) || null, pos, r.cur.vr, r.gnd);
    // logo: the route's airline, else a known airline's callsign prefix
    const prefix = (r.cs.match(/^([A-Z]{3})\d/) || [])[1];
    const airlineLogo = (rt && rt.al && rt.al[1]) || (icaos.has(prefix) ? prefix : null);
    const nb = notableOf(hex, r);
    const priv = !airlineLogo && !airlineCs(r.cs) && tailCs(r);
    // no airline to show: our plane silhouette (private, notable, or an operator we don't know)
    // a helicopter always gets ours: operators' logos are rarely in the collection
    const heli = R.isHeli(r.cat, r.type);
    const logo = heli ? HELI : airlineLogo || PLANE;
    const routed = !!(rt && rt.o[0] && rt.d[0]);   // the route line is a real route
    const fol = followIndex(hex, r);
    const flightNo = toFlightNo(r.cs, airlines);
    const st = fol ? status(hex, r) : (rt && r.gnd ? status(hex, r) : null);
    let msgKind = 'unk', where = '', times = null, along = '';
    if (rt) {
      const kmO = kmTo(pos.lat, pos.lon, rt.o);
      const kmD = kmTo(pos.lat, pos.lon, rt.d);
      const known = kmO != null || kmD != null;
      msgKind = st ? st.kind : known ? R.message({ kmO: kmO ?? Infinity, kmD: kmD ?? Infinity, gnd: r.gnd }) : 'unk';
      where = msgKind === 'unk' ? '' : msgKind === 'arr' ? place(rt.o)
        : msgKind === 'lost' ? R.lostPlace(r.cur.t, kmD, rt.d[0], units.dist) : place(rt.d);
      along = R.distText(kmO, kmD, units.dist);
      if (!st && kmO != null && kmD != null) times = R.estimate({ kmO, kmD, gs: pos.gs, vr: r.cur.vr, gnd: r.gnd, type: r.type });
    } else if (st && st.kind === 'lost') {
      msgKind = 'lost';
      where = R.lostPlace(r.cur.t, null, null);
    }
    // no route: climbing out of, landing at or standing at a nearby airport says something anyway; one seen leaving an
    // airport keeps "From" it while it's in view
    let guessLine = '';
    if (!rt && msgKind === 'unk') {
      const g = R.guessEnd({ lat: pos.lat, lon: pos.lon, alt: pos.alt, vr: r.cur.vr, gnd: r.gnd }, nearApts);
      if (g && (g.kind === 'dep' || g.kind === 'at')) r.from = g.code;
      const code = g ? g.code : r.from, kind = g ? g.kind : r.from ? 'from' : null;
      if (kind) guessLine = `${R.GUESS[kind]} ${airports && airports[code] ? shortPlace(code, '', airports[code][2], places) : code}`;
    }
    const al = alertOf(r);
    return {
      key: hex, hex, cs: r.cs, flightNo,
      logo, colour: (logo && colours[logo]) || 'w',
      // our short name for the airline when adsbdb's is wrong or long (airline-names.json)
      airline: (nb && nb.label) || (rt && rt.al && (airlineNames[rt.al[1]] || rt.al[0]))
        // no route yet: name the airline from the callsign (UAL510 -> United Airlines)
        || (airlineLogo && (airlineNames[airlineLogo] || icaoNames[airlineLogo])) || (priv ? 'Private' : r.reg || ''),
      notable: nb ? nb.kind || 'notable' : null,
      route: routed ? `${rt.o[0]}-${rt.d[0]}` : r.cs || hex,
      // flight no. + route on one line ("AC694 YYZ-YYT"); either alone when the other is missing
      routeLine: [flightNo || r.cs, routed && `${rt.o[0]}-${rt.d[0]}`].filter(Boolean).join(' ') || hex,
      routed,
      // what a logo-less display shows in its ring: the airline's ICAO code
      // when known, never a guess from an unknown callsign
      ringText: airlineLogo || '',
      type: typeName(r.type, types),
      // for the Sky view: the raw type code (its silhouette), the altitude in feet, both ends' codes and cities when known
      icao: r.type, altFt: r.gnd ? 0 : pos.alt, ends: routed ? [{ code: rt.o[0], city: cityOf(rt.o) }, { code: rt.d[0], city: cityOf(rt.d) }] : null,
      msgKind, msg: R.MSG[msgKind], place: where, msgLine: al ? al.line : guessLine || (msgKind === 'unk' && heli ? 'Helicopter'
        // a route in progress names both ends, origin first ("Toronto → St. John's"); landed / last seen as before
        : routed && (msgKind === 'arr' || msgKind === 'dep' || msgKind === 'enr') ? `${cityOf(rt.o)} → ${cityOf(rt.d)}` : R.msgLine(msgKind, where)), heli,
      // 'emergency' | 'diverting' | 'maybe' | null: views colour by it; alertText is the badge
      alert: al ? al.alert : null, alertText: al ? ALERT_TEXT[al.alert] : '',
      km: d, trend: R.trend(r.gnd ? 0 : r.cur.vr),
      // where it is now (dead-reckoned) and its track, for the map
      // the route's ends [[lat, lon], [lat, lon]] (origin, destination) when both are known, for the map's route lines
      routeEnds: routed && Number.isFinite(rt.o[3]) && Number.isFinite(rt.d[3]) ? [[rt.o[3], rt.o[4]], [rt.d[3], rt.d[4]]] : null,
      lat: pos.lat, lon: pos.lon, trk: Number.isFinite(r.hdg) && pos.gs >= PARKED_KT ? r.hdg : null, gnd: !!r.gnd, vehicle: isVehicle(r),
      fix: { lat: r.cur.lat, lon: r.cur.lon, alt: r.cur.alt, trk: r.hdg, gs: r.cur.gs, t: r.cur.t },   // where it last said it was, for its trail
      // kmText: distance from the centre, in the chosen unit despite the name
      altText: R.altText(pos.alt, r.gnd, units.alt), speedText: R.speedText(pos.gs, units.speed), headingText: R.headingText(pos.gs < PARKED_KT ? null : r.hdg), kmText: R.kmText(d, units.dist),
      distText: along, reg: r.reg, idText: tailCs(r) ? '' : r.reg || '',
      times, timesText: R.timesText(times), progress: R.progress(times),
      ageText: R.ageText((clock - r.cur.t) / 1000),
      mapUrl: R.mapUrl(hex), planUrl: airlineCs(r.cs) ? R.planUrl(r.cs) : '',
      shareable: R.AIRLINE_CS.test(r.cs) || R.HEX_RE.test(hex),   // a link can open it (share.js)
      followed: fol ? fol.kind : null, leaving: false,
      aircraft: planes.has(hex) ? planes.get(hex) : null, aircraftNote: R.aircraftNote(planes.has(hex) ? planes.get(hex) : null),
      _order: al && al.alert !== 'maybe' ? [ALERT_RANK[al.alert], d ?? Infinity] : fol ? [0, fol.i]
        : al ? [ALERT_RANK.maybe, d ?? Infinity] : [rt ? 1 : 2, d ?? Infinity],
    };
  }

  function flights() {
    if (memo) return memo;
    const keys = shownKeys();
    const list = [];
    for (const hex of keys) list.push(buildFlight(hex, reports.get(hex)));
    for (const hex of leaving) {
      if (keys.has(hex) || !reports.has(hex)) continue;
      const f = buildFlight(hex, reports.get(hex));
      f.leaving = true;
      list.push(f);
    }
    list.sort((a, b) => a._order[0] - b._order[0] || a._order[1] - b._order[1]);
    for (const f of list) delete f._order;
    return (memo = list);
  }

  function chips() {
    const fl = flights();
    return follows.map((f) => {
      if (f.kind === 'cs') {
        const live = fl.find((x) => x.cs === f.id && !x.leaving);
        const lr = live && reports.get(live.hex), rt = lr ? fitted(lr) : null;
        const sub = !live ? 'not airborne' : rt ? `${rt.o[0]}-${rt.d[0]}` : 'airborne';
        return { icon: '★', kind: 'cs', id: f.id, text: toFlightNo(f.id, airlines), sub };
      }
      const r = reports.get(f.id);
      return { icon: '✈', kind: 'hex', id: f.id, text: r && r.cs ? toFlightNo(r.cs, airlines) : f.id, sub: 'today' };
    });
  }

  // The ticker's lines, from what's on screen: [{kind, text, alert}]. Alerts
  // first, then the chosen kinds in prefs order; a kind with nothing to say is
  // skipped. Words are drum-safe (no commas, no middle dots) so the flap row
  // shows them as the matrix does.
  // p: prefs as normalizePrefs gave them (anything else is normalized here)
  function tickerItems(p) {
    const tk = p && p.ticker && Array.isArray(p.ticker.kinds) ? p.ticker : normalizePrefs(p).ticker;
    if (!tk.on) return [];
    const want = new Set(tk.kinds), out = [];
    const fl = flights().filter((f) => !f.leaving);
    const say = (kind, parts, alert = null) => { const text = parts.filter(Boolean).join(' ').replace(/,/g, ''); if (text) out.push({ kind, text, alert }); };
    const name = (f) => f.flightNo || f.cs || f.hex;
    const rep = (f) => reports.get(f.hex);
    if (want.has('alerts')) for (const f of fl) if (f.alert) say('alerts', [name(f), f.msgLine], f.alert);
    if (want.has('followed')) {
      for (const f of fl) {
        if (!f.followed || (f.alert && want.has('alerts'))) continue;
        const still = f.msgKind === 'landed' || f.msgKind === 'lost';
        say('followed', [name(f), f.msgLine, !still && f.altText, !still && f.kmText]);
      }
      for (const c of chips()) if (c.sub === 'not airborne') say('followed', [c.text, 'not airborne']);
    }
    const apt = centre && centre.apt;
    if (want.has('airport') && apt) {
      let arr = null, dep = null;
      for (const f of fl) {
        const r = rep(f), rt = r && fitted(r, shown(r, clock));
        if (!rt || !f.routed) continue;
        if (rt.d[0] === apt && f.times && (!arr || f.times.left < arr.f.times.left)) arr = { f, rt };
        // the departure nearest the field: one on the ground first, else the latest away
        const k = [r.gnd ? 0 : 1, f.km ?? Infinity];
        if (rt.o[0] === apt && f.msgKind === 'dep' && (!dep || (k[0] - dep.k[0] || k[1] - dep.k[1]) < 0)) dep = { f, rt, k, gnd: r.gnd };
      }
      if (arr) say('airport', ['Next arrival', apt, name(arr.f), 'from', place(arr.rt.o), R.hm(arr.f.times.left)]);
      if (dep) say('airport', [dep.gnd ? 'Next departure' : 'Departed', apt, name(dep.f), 'to', place(dep.rt.d), !dep.gnd && dep.f.altText]);
    }
    if (want.has('weather') && centre) {
      const m = R.nearestWx(wx, centre);
      // named as its airport when the code is one we know (CYYZ -> Pearson), else by its ICAO code
      const iata = m && /^[CK]/.test(m.id) && airports && airports[m.id.slice(1)] ? m.id.slice(1) : null;
      const line = m && R.wxLine(m, iata ? shortPlace(iata, '', airports[iata][2], places) : m.id, units, clock);
      if (line) say('weather', [line]);
    }
    if (want.has('records')) {
      const up = fl.map((f) => ({ f, r: rep(f) })).filter(({ r }) => r && !r.gnd && !isVehicle(r)).map((x) => ({ ...x, p: shown(x.r, clock) }));
      const best = (key, sign) => up.reduce((a, b) => (sign * (key(b) - key(a)) > 0 ? b : a));
      if (up.length >= 2) {
        say('records', ['Highest', name(best((x) => x.p.alt, 1).f), best((x) => x.p.alt, 1).f.altText]);
        say('records', ['Fastest', name(best((x) => x.p.gs, 1).f), best((x) => x.p.gs, 1).f.speedText]);
      }
      if (up.length) {   // even one plane has a closest
        const near = best((x) => x.f.km ?? Infinity, -1).f;
        say('records', ['Closest', name(near), near.kmText]);
      }
      if (up.length >= 2) say('records', ['Lowest', name(best((x) => x.p.alt, -1).f), best((x) => x.p.alt, -1).f.altText]);
      // notable aircraft the cache sees around you (about 300 km), even beyond your range
      const onBoard = new Set(fl.map((f) => f.hex));
      for (const hex of nearSet) {
        const r = reports.get(hex), nb = r && !onBoard.has(hex) && notableOf(hex, r);
        if (!nb || !centre) continue;
        const p = shown(r, clock);
        say('records', [nb.label, R.kmText(kmOf(p), units.dist), compass(bearing(centre.lat, centre.lon, p.lat, p.lon))]);
      }
    }
    if (want.has('counts') && centre && answered) {
      // the cache answers for about 300 km around: say how many more are out there
      let more = 0;
      for (const hex of nearSet) { const r = reports.get(hex); if (r && !inRange.has(hex) && passesShow(r)) more++; }
      const beyond = more && `- ${more} more within ${R.rangeText(CELL_KM, units.dist)}`;
      const n = new Set(fl.map((f) => f.ringText).filter(Boolean)).size;
      if (fl.length) say('counts', [`${fl.length} aircraft`, n && `- ${n} airline${n === 1 ? '' : 's'}`, beyond]);
      else say('counts', ['Quiet sky - nothing within', R.rangeText(filter.r, units.dist), beyond]);
    }
    if (want.has('time') && fl.length) {
      const d = new Date(clock), latest = Math.max(...fl.map((f) => rep(f).cur.t));
      const sec = Math.max(0, Math.round((clock - latest) / 1000));
      say('time', [`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, 'data', sec < 120 ? `${sec}s` : `${Math.floor(sec / 60)} min`, 'old']);
    }
    return out;
  }

  // ---- a shared flight (?f= / ?h=) ----------------------------------------
  const watchHex = () => (!watching ? null : watching.kind === 'hex' ? watching.id : csSeen.get(watching.id) || null);
  // Its card when the cache has it; when the cache says no source sees it, a
  // "Not airborne" card from what the link says; null while still asking.
  function watched() {
    if (!watching) return null;
    const hex = watchHex();
    if (hex && reports.has(hex) && !(watchNone && watching.kind === 'cs')) return buildFlight(hex, reports.get(hex));
    if (!watchNone) return null;
    const cs = watching.kind === 'cs' ? watching.id : '';
    const prefix = (cs.match(/^([A-Z]{3})\d/) || [])[1];
    const logo = icaos.has(prefix) ? prefix : null;
    const name = (cs && toFlightNo(cs, airlines)) || cs || watching.id;
    return {
      key: `${watching.kind}:${watching.id}`, hex: watching.kind === 'hex' ? watching.id : '', cs, flightNo: cs ? toFlightNo(cs, airlines) : '',
      logo, colour: (logo && colours[logo]) || 'w', airline: (logo && (airlineNames[logo] || icaoNames[logo])) || '', notable: null,
      route: name, routeLine: name, routed: false, ringText: logo || '', type: '',
      msgKind: 'unk', msg: '', place: '', msgLine: 'Not airborne', alert: null, alertText: '',
      km: null, trend: null, altText: '', speedText: '', headingText: '', kmText: '', distText: '', reg: '', idText: '',
      times: null, timesText: '', progress: null, ageText: '',
      mapUrl: watching.kind === 'hex' ? R.mapUrl(watching.id) : '', planUrl: airlineCs(cs) ? R.planUrl(cs) : '',
      shareable: true, followed: null, leaving: false, gone: true,
    };
  }

  function input(fn) {
    return (...args) => { fn(...args); housekeep(); changed(); };
  }

  // Followed planes seen before (saved with the follow) come back as "last seen" until fresh data arrives.
  for (const f of follows) {
    const a = f.last && f.last.ac;
    if (!Array.isArray(a) || !Number.isFinite(f.last.at)) continue;
    ingestAc(a, f.last.at);
    const r = reports.get(a[0]);
    if (!r) continue;
    r.gone = true;
    if (f.last.r && f.last.r.o && f.last.r.d && r.cs) routes.set(r.cs, f.last.r);
    if (f.kind === 'cs') csSeen.set(f.id, a[0]);
  }
  return {
    ingestNear: input((answer, t = clock) => {
      clock = t;
      if (!answer || !Array.isArray(answer.a)) return;        // failed: keep what we have
      answered = true;
      const before = shownKeys();
      const fetchedAt = t - (answer.age || 0) * 1000;
      for (const [cs, rt] of Object.entries(answer.r || {})) {
        if (rt !== 0 && !(rt && rt.o && rt.d)) continue;
        const v = vet(cs, rt);
        routes.set(cs, v);
        if (v === 0 && !(retryAt.get(cs) > clock)) retryAt.set(cs, clock + UNKNOWN_RETRY_MS);
      }
      for (const ac of answer.a) ingestAc(ac, fetchedAt);
      nearSet = new Set(answer.a.map((ac) => ac[0]));
      decideRange();
      const after = shownKeys();
      leaving = new Set([...before].filter((h) => !after.has(h)));
      for (const hex of reports.keys()) {
        if (!nearSet.has(hex) && !after.has(hex) && !leaving.has(hex) && hex !== watchHex()) { reports.delete(hex); landedAt.delete(hex); }
      }
    }),
    ingestRoute: input((answer) => {
      if (!answer || typeof answer.cs !== 'string') return;
      if (answer.r === 0 || (answer.r && answer.r.o && answer.r.d)) {
        const v = vet(answer.cs, answer.r);
        routes.set(answer.cs, v);
        if (v === 0) retryAt.set(answer.cs, clock + UNKNOWN_RETRY_MS); else retryAt.delete(answer.cs);
      }
      else retryAt.set(answer.cs, clock + ROUTE_RETRY_MS);
    }),
    // /api/aircraft: details (worded here), 0 = unknown, null = not fetched (ask again in a minute)
    ingestAircraft: input((answer) => {
      if (!answer || typeof answer.hex !== 'string' || !HEX_RE.test(answer.hex) || answer.err) return;
      const a = answer.a;
      if (a === 0) planes.set(answer.hex, 0);
      else if (a && typeof a === 'object') planes.set(answer.hex, R.aircraftText(a, typeName(a.icaoType, types)));
      else planeRetry.set(answer.hex, clock + R.AIRCRAFT_RETRY_MS);
    }),
    ingestFlights: input((answer, t = clock) => {
      clock = t;
      if (!answer || !answer.f) return;
      for (const [key, e] of Object.entries(answer.f)) {
        if (!e) continue;
        const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
        const ac = Array.isArray(e.ac) ? e.ac : null;
        const cs = kind === 'cs' ? id : ac ? String(ac[1] || '').trim().toUpperCase() : reports.get(id)?.cs;
        if (cs && e.r && e.r.o && e.r.d) routes.set(cs, vet(cs, e.r));
        if (ac) ingestAc(ac, t - (e.age || 0) * 1000);
        if (watching && watching.kind === kind && watching.id === id && (ac || e.at != null)) watchNone = !ac;
        if (kind === 'cs') {
          if (ac) csSeen.set(id, ac[0]);
          else if (e.at != null && reports.has(csSeen.get(id))) reports.get(csSeen.get(id)).gone = true;
          else if (!csSeen.has(id)) csSeen.set(id, null);
        }
        else if (!ac && e.at != null) {                     // confirmed: no source sees it (at:null = not fetched yet)
          const f = follows.find((x) => x.kind === 'hex' && x.id === id);
          if (reports.has(id)) reports.get(id).gone = true;
          else if (f && !f.unseen) f.unseen = t - (e.age || 0) * 1000;
        }
      }
    }),
    setCentre: input(({ lat, lon, label = '', apt = null }) => {
      centre = { lat, lon, label, apt: apt ? String(apt).toUpperCase() : null };
      nearAirports();
      decideRange();
      leaving = new Set();
    }),
    setFilter: input(({ r, only } = {}) => {
      if (Number.isFinite(r)) filter.r = r;
      if (only !== undefined) filter.only = !!only;
      decideRange();
      leaving = new Set();
    }),
    follow: input(({ kind, id } = {}) => {
      const v = kind === 'cs' ? String(id || '').trim().toUpperCase() : String(id || '').trim().toLowerCase();
      if (!(kind === 'cs' ? CS_RE : kind === 'hex' ? HEX_RE : null)?.test(v)) return;
      if (follows.some((f) => f.kind === kind && f.id === v)) return;
      follows.push({ kind, id: v });
      saveFollows();
    }),
    unfollow: input((id) => {
      const kept = follows.filter((f) => f.id !== id);
      if (kept.length !== follows.length) { follows = kept; saveFollows(); }
    }),
    tick: input((t) => { clock = t; }),
    // airports.json, for the diversion check (the app loads it when wantsAirports())
    setIcaoNames: input((n) => { if (n && typeof n === 'object') icaoNames = n; }),
    // the cache's METARs for the cell (/api/wx m): the ticker's weather line is the airport nearest the centre
    // the map's frame: the centre, the range (km) and the airports near the centre [[iata, lat, lon]]
    mapFrame: () => (centre ? { lat: centre.lat, lon: centre.lon, apt: centre.apt, rangeKm: filter.r, airports: nearApts, units, wx: R.nearestWx(wx, centre) } : null),
    setWx: input((m) => { wx = Array.isArray(m) ? m : []; }),
    // data/routes files wanted: the airline codes of planes in range or shown whose file isn't loaded (or known missing)
    routeFilesWanted() {
      const want = new Set();
      for (const hex of new Set([...inRange, ...shownKeys()])) {
        const m = /^([A-Z]{3})\d/.exec((reports.get(hex) || {}).cs || '');
        if (m && !routeFiles.has(m[1])) want.add(m[1]);
      }
      return [...want];
    },
    // one data/routes file ({a, r}), or 0 when there's none for that airline
    setRouteFile: input((code, f) => { if (/^[A-Z]{3}$/.test(code)) routeFiles.set(code, f && f.a && f.r ? f : 0); }),
    setAirports: input((a) => { if (a && typeof a === 'object') { airports = a; nearAirports(); } }),
    setPrefs: input((p) => { ({ units, show } = normalizePrefs(p)); }),

    // worth asking the cache about this aircraft's details? (not "~" addresses, not known, not just failed)
    aircraftNote: (hex) => R.aircraftNote(planes.has(hex) ? planes.get(hex) : null),
    aircraftOf: (hex) => (planes.has(hex) ? planes.get(hex) : null),
    wantsAircraft: (hex) => HEX_RE.test(hex) && !planes.has(hex) && !(planeRetry.get(hex) > clock),
    flights,
    watched,
    keep: input((hex) => { kept = hex; }),
    // a shared flight to ask the cache about (not a follow: not saved, no card on the board), or null
    watch: input((w) => { watching = w && R.validFollow(w) ? { kind: w.kind, id: w.id } : null; watchNone = false; }),
    chips,
    tickerItems,
    // true when a shown plane could be diverting but the airports aren't loaded yet
    wantsAirports() {
      if (airports) return false;
      for (const hex of shownKeys()) {
        const r = reports.get(hex), rt = fitted(r);
        if (rt && R.mightDivert({ ...r.cur, navAlt: r.navAlt, gnd: r.gnd }, rt)) return true;
      }
      return false;
    },
    rangeText: (r) => R.rangeText(r, units.dist),
    cell: () => (centre ? cellOf(centre.lat, centre.lon) : null),
    routeQueue() {
      const want = new Map();
      for (const hex of new Set([...inRange, ...shownKeys()])) {
        const r = reports.get(hex);
        if (!r || !(passesShow(r) || followIndex(hex, r)) || !AIRLINE_CS.test(r.cs) || (routes.has(r.cs) && routes.get(r.cs) !== 0) || retryAt.get(r.cs) > clock) continue;   // others never get a route: don't ask
        if (!routes.has(r.cs) && fitted(r, shown(r, clock))) continue;   // the standing data's route fits: no need to ask adsbdb
        const d = kmOf(shown(r, clock)) ?? Infinity;
        if (!want.has(r.cs) || d < want.get(r.cs)) want.set(r.cs, d);
      }
      return [...want].sort((a, b) => a[1] - b[1]).map(([cs]) => cs);
    },
    followQuery() {
      const q = {
        cs: follows.filter((f) => f.kind === 'cs').map((f) => f.id).slice(0, MAX_QUERY),
        hex: follows.filter((f) => f.kind === 'hex').map((f) => f.id).slice(0, MAX_QUERY),
      };
      if (watching && !q[watching.kind].includes(watching.id)) q[watching.kind] = [watching.id, ...q[watching.kind]].slice(0, MAX_QUERY);
      return q;
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
