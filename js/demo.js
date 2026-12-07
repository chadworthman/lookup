// ?demo=1: the mockup's sample flights, fed through the real model as cache
// answers and shown in the matrix view (&mode=flap: the flap view). Lets the
// views be checked by eye (and screenshotted, and timed by tools/perf.mjs)
// without the cache. Not the app: no controls here. &sound=1 turns the flap
// click on at the first tap (browsers only allow audio after a gesture).
// ?demo=divert: an emergency, a diversion into YYT, a maybe and a normal flight instead.
// &zoom=1 shows the first flight full screen (the zoomed card) instead.
import { createModel } from './model.js';
import { deadReckon } from './geo.js';
import { mountMatrix, matrixActive } from './views/matrix.js';
import { mountFlap, flapActive } from './views/flap.js';
import { sound } from './sound.js';
import { fitGrid } from './grid.js';
import { normalizePrefs } from './prefs.js';

const YYT = { lat: 47.6186, lon: -52.7519, label: "St. John's", apt: 'YYT' };
const APT = {
  YYT: ["St. John's International Airport", "St. John's", 47.6186, -52.7519],
  YYZ: ['Toronto/Lester B. Pearson International Airport', 'Toronto', 43.6772, -79.6306],
  YOW: ['Ottawa Macdonald-Cartier International Airport', 'Ottawa', 45.3225, -75.6692],
  YDF: ['Deer Lake Regional Airport', 'Deer Lake', 49.2108, -57.3914],
  LHR: ['London Heathrow Airport', 'London', 51.4706, -0.461941],
  JFK: ['John F Kennedy International Airport', 'New York', 40.6398, -73.7789],
  EWR: ['Newark Liberty International Airport', 'Newark', 40.6925, -74.1687],
  ATL: ['Hartsfield-Jackson Atlanta International Airport', 'Atlanta', 33.6367, -84.4281],
  CDG: ['Charles de Gaulle International Airport', 'Paris', 49.0128, 2.55],
};
const AL = {
  ACA: ['Air Canada', 'ACA', 'AC'], WJA: ['WestJet', 'WJA', 'WS'], POE: ['Porter Airlines', 'POE', 'PD'],
  PVL: ['PAL Airlines', 'PVL', 'PB'], BAW: ['British Airways', 'BAW', 'BA'], UAL: ['United Airlines', 'UAL', 'UA'],
  DAL: ['Delta Air Lines', 'DAL', 'DL'], AAL: ['American Airlines', 'AAL', 'AA'], VIR: ['Virgin Atlantic Airways', 'VIR', 'VS'],
};
// The mockup's sample: callsign, from, to, type, km and bearing from YYT, alt, ft/min, kt, track
const SAMPLE = [
  ['c05f3a', 'ACA694', 'YYZ', 'YYT', 'BCS3', 12, 262, 4200, -832, 210, 80],
  ['c0181b', 'WJA445', 'YYT', 'YYZ', 'B738', 18, 258, 9800, 2240, 280, 262],
  ['c06a11', 'POE712', 'YYT', 'YOW', 'E295', 27, 250, 14100, 1792, 320, 248],
  ['c01f4b', 'PVL1902', 'YDF', 'YYT', 'DH8D', 34, 290, 7100, -1024, 190, 118],
  ['400a1b', 'BAW117', 'LHR', 'JFK', 'B77W', 58, 185, 37000, 0, 488, 245],
  ['a8c3e1', 'UAL924', 'EWR', 'LHR', 'B78X', 71, 60, 39000, 0, 512, 62],
  ['a3b2f0', 'DAL40', 'ATL', 'CDG', 'A339', 96, 35, 36000, 0, 495, 58],
  ['c03f2e', 'CGKJW', null, null, 'C172', 9, 20, 2100, 0, 105, 40],
];
// More, for &n= up to 20 (sizing checks); two with names too long for a line (scrolling).
const MORE = [
  ['a4f1c2', 'AAL108', 'JFK', 'LHR', 'B772', 44, 75, 35000, 0, 480, 70],
  ['406b2d', 'VIR4', 'LHR', 'JFK', 'A35K', 52, 120, 37000, 0, 470, 250],
  ['c0a1d3', 'ACA856', 'YYZ', 'LHR', 'B789', 63, 70, 36000, 0, 500, 68],
  ['c0b2e4', 'WJA22', 'YYZ', 'CDG', 'B789', 68, 65, 38000, 0, 505, 66],
  ['a1c3f5', 'UAL14', 'EWR', 'CDG', 'B763', 74, 75, 34000, 0, 490, 71],
  ['a2d4a6', 'DAL44', 'ATL', 'CDG', 'A333', 41, 40, 39000, 0, 498, 60],
  ['4007b7', 'BAW114', 'JFK', 'LHR', 'B772', 57, 55, 37000, 0, 495, 64],
  ['c0c5c8', 'ACA870', 'YYZ', 'CDG', 'B77W', 66, 50, 36000, 0, 502, 62],
  ['c0d6d9', 'POE714', 'YYT', 'YOW', 'E295', 22, 255, 8000, 1500, 260, 250],
  ['c0e7ea', 'PVL1904', 'YYT', 'YDF', 'DH8D', 30, 280, 9000, 1200, 230, 285],
  ['c0f8fb', 'WJA446', 'YYT', 'YYZ', 'B737', 48, 250, 21000, 1800, 380, 252],
];
// ?demo=divert: alerts. One diverting into YYT, one maybe, one 7700, one normal.
// The same fields plus squawk, emergency, selected altitude. Fed as three
// reports 10 s apart: the model raises a diversion only on two in a row.
const DIVERT = [
  ['c0a7f1', 'ACA856', 'YYZ', 'LHR', 'B789', 40, 270, 31000, -2400, 470, 95, '7700', 'general', 10000],
  ['400c2d', 'BAW179', 'LHR', 'JFK', 'B772', 50, 95, 12000, -1800, 290, 275, '', '', 3000],
  ['a7d3e9', 'UAL940', 'EWR', 'LHR', 'B763', 70, 45, 24000, -1300, 440, 180, '', '', 18000],
  ['c0181b', 'WJA445', 'YYT', 'YYZ', 'B738', 18, 258, 9800, 2240, 280, 262, '', '', 33000],
];
const FOLLOWED = ['c0284d', 'ACA858', 'YYZ', 'LHR', 'B77W', 1240, 62, 38000, 0, 502, 72];

const where = (km, brg) => deadReckon({ lat: YYT.lat, lon: YYT.lon, alt: 0, gs: km / 1.852, vr: 0, trk: brg }, 3600);
const ac = ([hex, cs, , , type, km, brg, alt, vr, kt, trk]) => {
  const p = where(km, brg);
  // a private tail flies its registration as callsign (C-GKJW): give the demo's one its reg
  return [hex, cs, p.lat, p.lon, alt, kt, vr, trk, type, cs === 'CGKJW' ? 'C-GKJW' : '', 0, 1];
};
// sec seconds before now: back along its track
const acFull = (s, sec = 0) => {
  const a = [...ac(s), s[11], s[12], s[13], 'A5'];
  const p = deadReckon({ lat: a[2], lon: a[3], alt: a[4], gs: a[5], vr: -a[6], trk: (a[7] + 180) % 360 }, sec);
  return Object.assign(a, { 2: p.lat, 3: p.lon, 4: Math.round(p.alt), 11: 0 });
};
const route = ([, cs, o, d]) => (o ? { al: AL[cs.slice(0, 3)], o: [o, ...APT[o]], d: [d, ...APT[d]] } : 0);

async function main() {
  const get = async (n) => (await fetch(`data/${n}.json`)).json();
  const [types, airlines, places, colours] = await Promise.all(['types', 'airlines', 'places', 'colours'].map(get));
  const mem = new Map();
  const model = createModel({ types, airlines, places, colours }, {
    store: { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) },   // demo never touches real follows
  });
  const now = Date.now();
  model.setCentre(YYT);
  const q = new URLSearchParams(location.search);
  if (q.get('demo') === 'divert') {
    model.setAirports(await get('airports'));
    const r = Object.fromEntries(DIVERT.map((s) => [s[1], route(s)]));
    for (const sec of [20, 10, 0]) model.ingestNear({ v: 1, at: now - sec * 1000, age: 0, a: DIVERT.map((s) => acFull(s, sec)), r }, now - sec * 1000);
    // a fresh report every 10 s (looping every 2 min), so the alerts stay up
    setInterval(() => {
      const t = Date.now(), sec = -(((t - now) / 1000) % 120);
      model.ingestNear({ v: 1, at: t, age: 0, a: DIVERT.map((s) => acFull(s, sec)), r }, t);
    }, 10e3);
  } else {
    const n = Math.max(0, Math.min(20, q.has('n') ? +q.get('n') || 0 : 9));   // &n=: how many cards
    if (n) model.follow({ kind: 'cs', id: 'ACA858' });
    const all = [...SAMPLE, ...MORE].slice(0, Math.max(0, n - 1));
    model.ingestNear({ v: 1, at: now, age: 0, a: all.map(ac), r: Object.fromEntries(all.map((s) => [s[1], route(s)])) }, now);
    model.ingestFlights({ v: 1, f: { 'cs:ACA858': { at: now, age: 0, ac: ac(FOLLOWED), r: route(FOLLOWED) } } }, now);
  }

  document.head.insertAdjacentHTML('beforeend', `<style>
    html,body{margin:0;background:#353b45}
    main{padding:18px;display:grid;gap:16px;justify-content:center;grid-template-columns:repeat(auto-fill,minmax(340px,1fr))}
    main.flapmode{grid-template-columns:repeat(auto-fill,minmax(min(470px,100%),1fr))}
    @media (max-width:640px){main,main.flapmode{padding:12px;grid-template-columns:1fr}}
  </style>`);
  const grid = document.createElement('main');
  document.body.append(grid);
  // One view at a time: switching unmounts the old one completely first.
  let view = null, mode = 'matrix', fitTimer = 0, ticker = null;
  // the ticker along the bottom (default settings), loaded after first paint
  const tk = document.getElementById('ticker'), tkPrefs = normalizePrefs();
  const room = () => (tk ? tk.offsetHeight : 0);
  const fit = () => { document.body.style.paddingBottom = `${room()}px`; fitGrid(grid, model.flights().length, mode, null, room()); };
  addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 120); });
  const setMode = (m) => {
    view?.unmount();
    if (tk) tk.dataset.mode = m;
    ticker?.setMode(m);
    grid.classList.toggle('flapmode', m === 'flap');
    view = m === 'flap' ? mountFlap(grid) : mountMatrix(grid);
    mode = m;
    fit();
    view.update(model.flights());
    globalThis.__demo.view = view;
  };
  globalThis.__demo = { model, view, setMode, matrixActive, flapActive, sound };
  if (q.has('zoom')) {
    const { openZoom } = await import('./zoom.js');
    const { DEFAULT_PREFS } = await import('./prefs.js');
    const z = openZoom({ mount: q.get('mode') === 'flap' ? mountFlap : mountMatrix, profile: DEFAULT_PREFS.zoom, flight: model.flights()[0], onClose: () => location.reload() });
    setInterval(() => { model.tick(Date.now()); z.update(model.flights()[0]); }, 5000);
    return;
  }
  setMode(q.get('mode') === 'flap' ? 'flap' : 'matrix');
  const feed = () => {
    const items = model.tickerItems(tkPrefs);
    if (tk) { const was = tk.classList.contains('empty'); tk.classList.toggle('empty', !items.length); if (was !== !items.length) fit(); }
    ticker?.update(items);
  };
  feed();
  if (tk) {
    requestAnimationFrame(() => setTimeout(async () => {
      const { mountTicker } = await import('./views/ticker.js');
      ticker = globalThis.__demo.ticker = mountTicker(tk, { mode, speed: q.get('speed') || 'medium' });
      feed();
    }));
  }
  if (q.has('sound')) addEventListener('pointerdown', () => sound.setOn(true), { once: true });
  // Dead-reckon along so in-place updates (only changed dots/flaps) can be watched.
  setInterval(() => { model.tick(Date.now()); view.update(model.flights()); feed(); }, 5000);
}
main();
