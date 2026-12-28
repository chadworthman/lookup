// Settings-screen choices: a plain object, so it can be stored, exported and
// imported as JSON. Pure. normalizePrefs is the one gate every stored or
// imported value passes through: it fills defaults and drops unknown values.
//
// Shape: {v, units, detail, board, zoom, single, show, sky, ticker}. Units word everything (model input).
// detail ('low' | 'high') picks the board's display profile; board (the grid's cards) and
// zoom (the one large card: always everything) are derived from it, so display models
// read profiles as before. board.rotateS (the bottom rows; zoom's too) and single.delayS
// (Single: seconds per flight) come from DELAYS; 0 stops that rotation.
// v: the shape's version (2: board position row lost speed by default;
// 3: card layout v2; 4: detail level instead of per-line choices).

export const PREFS_KEY = 'lookup-prefs';
export const UNITS = { dist: ['km', 'mi', 'nm'], alt: ['ft', 'm'], speed: ['kt', 'mph', 'km/h'] };
export const LINES = ['airline', 'route', 'type', 'message', 'flightNo', 'reg'];
export const BOTTOM = ['position', 'distance', 'times', 'id', 'speed'];
export const POSITION = ['dist', 'alt', 'heading', 'speed'];   // what the position row shows
export const DELAYS = [0, 5, 10, 20, 30, 60];   // rotation delays, s (0: no rotation)
export const DETAIL = ['low', 'high'];
// The ticker along the bottom: what it says (in this order; alerts always first) and how fast it goes.
export const TICKER_KINDS = ['alerts', 'followed', 'airport', 'weather', 'records', 'counts', 'time'];
export const TICKER_SPEED = ['slow', 'medium', 'fast'];
export const TICKER_SIZE = ['small', 'medium', 'large'];

const allOn = (keys) => Object.fromEntries(keys.map((k) => [k, true]));
// The board at each detail level (rotateS apart). Low: line 2 is "AC694 YYZ-YYT", reg lives
// in the rotating row ("id"), position "45km →FL370 076°" fits 21. High: everything, speed too.
export const BOARDS = {
  low: {
    lines: { airline: true, route: true, type: true, message: true, flightNo: true, reg: false },
    bottom: ['position', 'distance', 'times', 'id'],   // position: its own line; the rest rotate under it
    positionFields: { dist: true, alt: true, heading: true, speed: false },
    logo: true, bar: true,
  },
  high: { lines: allOn(LINES), bottom: [...BOTTOM], positionFields: allOn(POSITION), logo: true, bar: true },
};
const ZOOM = { lines: allOn(LINES), bottom: ['position', 'distance', 'times', 'id'], positionFields: allOn(POSITION), logo: true, bar: true };
const ROTATE_S = 5;
export const DEFAULT_PREFS = {
  v: 4,
  units: { dist: 'mi', alt: 'ft', speed: 'kt' },
  detail: 'low',
  board: { ...BOARDS.low, rotateS: ROTATE_S },
  zoom: { ...ZOOM, rotateS: ROTATE_S },
  single: { delayS: 10 },
  // ground vehicles; aircraft parked on the ground; arrivals, departures and overflights (by each plane's own route: rules.js message)
  show: { vehicles: false, parked: false, arr: true, dep: true, enr: true },
  sky: { clouds: true, wind: false },   // the Sky view: the nearest airport's reported cloud layers; the winds' ribbons (their speeds are always on the scale)
  ticker: { on: true, kinds: ['alerts', 'followed', 'airport', 'weather', 'counts', 'time'], speed: 'medium', size: 'medium' },
};

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
// a known delay; the old board rotations (4, 6 s) move to 5
const delay = (v, d) => (DELAYS.includes(v) ? v : v === 4 || v === 6 ? 5 : d);

// Any display profile, filled from D: display models take these (tests build custom ones).
export function normalizeProfile(x, D = DEFAULT_PREFS.board) {
  const o = obj(x), l = obj(o.lines), p = obj(o.positionFields);
  const lines = {}, pf = {};
  for (const k of LINES) lines[k] = bool(l[k], D.lines[k]);
  for (const k of POSITION) pf[k] = bool(p[k], D.positionFields[k]);
  const bottom = Array.isArray(o.bottom) ? BOTTOM.filter((k) => o.bottom.includes(k)) : [];
  return {
    lines,
    bottom: bottom.length ? bottom : [...D.bottom],
    positionFields: POSITION.some((k) => pf[k]) ? pf : { ...D.positionFields },   // one must stay on
    logo: bool(o.logo, D.logo), bar: bool(o.bar, D.bar),
    rotateS: delay(o.rotateS, D.rotateS),
  };
}

// Earlier versions' default boards (rotateS apart): stored untouched, they are low.
const V2_DEFAULT = {
  lines: { airline: true, route: true, type: true, message: true, flightNo: false, reg: false },
  bottom: ['position', 'distance'], positionFields: { dist: true, alt: true, heading: true, speed: false },
  logo: true, bar: true,
};
const OLD_BOARDS = [V2_DEFAULT, { ...V2_DEFAULT, positionFields: allOn(POSITION) }].map((b) => JSON.stringify(b));

const OLD_KINDS = ['alerts,followed,airport,records', 'alerts,followed,airport,records,counts,time', 'alerts,followed,airport,weather,records,counts,time'];
function normalizeTicker(x) {
  const t = obj(x), D = DEFAULT_PREFS.ticker;
  return {
    on: bool(t.on, D.on),
    // none chosen is allowed
    // an old default (before counts and time, before weather, or with records) moves to the current one
    kinds: Array.isArray(t.kinds) && !OLD_KINDS.includes(t.kinds.join()) ? TICKER_KINDS.filter((k) => t.kinds.includes(k)) : [...D.kinds],
    speed: TICKER_SPEED.includes(t.speed) ? t.speed : D.speed,
    size: TICKER_SIZE.includes(t.size) ? t.size : D.size,
  };
}

// The stored board's level: none stored (before v4) maps the board chosen then to the
// nearest level (the default, or an old default, is low; anything else high).
function detailOf(o) {
  if (DETAIL.includes(o.detail)) return o.detail;
  // an early draft stored one flat profile ({units, lines, bottom, ...}): it was the board's
  const flat = !('board' in o) && ['lines', 'bottom', 'positionFields', 'logo', 'bar', 'rotateS'].some((k) => k in o);
  if (!flat && !('board' in o)) return DEFAULT_PREFS.detail;
  const { rotateS, ...b } = normalizeProfile(flat ? o : o.board), was = JSON.stringify(b);
  const old = o.v === 2 ? OLD_BOARDS.slice(0, 1) : o.v === 3 ? [] : OLD_BOARDS;
  return was === JSON.stringify(BOARDS.low) || old.includes(was) ? 'low' : 'high';
}

export function normalizePrefs(x) {
  const o = obj(x), u = obj(o.units), units = {};
  for (const k in UNITS) units[k] = UNITS[k].includes(u[k]) ? u[k] : DEFAULT_PREFS.units[k];
  const detail = detailOf(o);
  const flat = !('board' in o) && 'rotateS' in o;
  const rotateS = delay(flat ? o.rotateS : obj(o.board).rotateS, ROTATE_S);
  return {
    v: 4,
    units,
    detail,
    board: normalizeProfile({ ...BOARDS[detail], rotateS }),
    zoom: normalizeProfile({ ...ZOOM, rotateS }),
    single: { delayS: delay(obj(o.single).delayS, DEFAULT_PREFS.single.delayS) },
    show: { vehicles: bool(obj(o.show).vehicles, false), parked: bool(obj(o.show).parked, false), arr: bool(obj(o.show).arr, true), dep: bool(obj(o.show).dep, true), enr: bool(obj(o.show).enr, true) },
    sky: { clouds: bool(obj(o.sky).clouds, DEFAULT_PREFS.sky.clouds), wind: bool(obj(o.sky).wind, DEFAULT_PREFS.sky.wind) },
    ticker: normalizeTicker(o.ticker),
  };
}
