import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, DEFAULT_PREFS, DELAYS, normalizePrefs, normalizeProfile, PREFS_KEY } from '../js/prefs.js';

const ALL4 = { dist: true, alt: true, heading: true, speed: true };
const BOARD3 = { dist: true, alt: true, heading: true, speed: false };

const B4 = ['position', 'distance', 'times', 'id'];
const V2_BOARD = {
  lines: { airline: true, route: true, type: true, message: true, flightNo: false, reg: false },
  bottom: ['position', 'distance'], positionFields: BOARD3, logo: true, bar: true, rotateS: 6,
};

const LOW = {
  lines: { airline: true, route: true, type: true, message: true, flightNo: true, reg: false },
  bottom: B4, positionFields: BOARD3, logo: true, bar: true,
};
const HIGH = {
  lines: { airline: true, route: true, type: true, message: true, flightNo: true, reg: true },
  bottom: [...B4, 'speed'], positionFields: ALL4, logo: true, bar: true,
};
const ZOOM = {
  lines: { airline: true, route: true, type: true, message: true, flightNo: true, reg: true },
  bottom: B4, positionFields: ALL4, logo: true, bar: true,
};

test('defaults: mi/ft/kt; detail low = layout v2 board, position (dist, alt, heading), rotating distance/times/id every 5 s; zoom = everything', () => {
  assert.equal(PREFS_KEY, 'lookup-prefs');
  assert.deepEqual(DEFAULT_PREFS, {
    v: 4,
    units: { dist: 'mi', alt: 'ft', speed: 'kt' },
    detail: 'low',
    board: { ...LOW, rotateS: 5 },
    zoom: { ...ZOOM, rotateS: 5 },
    single: { delayS: 10 },
    show: { vehicles: false, parked: false, arr: true, dep: true, enr: true },
    sky: { clouds: true, wind: false },
    ticker: { on: true, kinds: ['alerts', 'followed', 'airport', 'weather', 'counts', 'time'], speed: 'medium', size: 'medium' },
  });
  assert.deepEqual(BOARDS, { low: LOW, high: HIGH });
});

test('detail: low or high picks the board; zoom is everything either way; junk -> low', () => {
  const hi = normalizePrefs({ detail: 'high' });
  assert.equal(hi.detail, 'high');
  assert.deepEqual(hi.board, { ...HIGH, rotateS: 5 });
  assert.deepEqual(hi.zoom, DEFAULT_PREFS.zoom);
  assert.deepEqual(normalizePrefs({ detail: 'low' }).board, DEFAULT_PREFS.board);
  assert.equal(normalizePrefs({ detail: 'max' }).detail, 'low');
  // detail wins over a stored board; a stored zoom is ignored
  assert.deepEqual(normalizePrefs({ detail: 'low', board: HIGH, zoom: { logo: false } }).board.lines, LOW.lines);
  assert.equal(normalizePrefs({ zoom: { logo: false, bottom: ['times'] } }).zoom.logo, true);
});

test('delays: 0/5/10/20/30/60 kept for Single and the board (0: no rotation); the zoom card follows the board', () => {
  for (const s of [0, 5, 10, 20, 30, 60]) {
    const p = normalizePrefs({ single: { delayS: s }, board: { rotateS: s } });
    assert.equal(p.single.delayS, s);
    assert.equal(p.board.rotateS, s);
    assert.equal(p.zoom.rotateS, s);
  }
  assert.deepEqual(DELAYS, [0, 5, 10, 20, 30, 60]);
  for (const s of [15, '10', null, -5]) assert.equal(normalizePrefs({ single: { delayS: s } }).single.delayS, 10);
  for (const s of [4, 6]) assert.equal(normalizePrefs({ board: { rotateS: s } }).board.rotateS, 5);   // the old choices
  assert.equal(normalizePrefs({ board: { rotateS: 7 } }).board.rotateS, 5);
  assert.deepEqual(normalizePrefs({ single: 'x' }).single, { delayS: 10 });
  assert.notEqual(normalizePrefs({}).single, DEFAULT_PREFS.single);
});

test('older prefs (no detail): the stored board maps to its nearest level, anything custom is high', () => {
  const d = (x) => normalizePrefs(JSON.parse(JSON.stringify(x))).detail;
  assert.equal(d({ v: 3, board: { ...LOW, rotateS: 6 } }), 'low');
  assert.equal(d({ v: 3, board: { ...HIGH, rotateS: 10 } }), 'high');
  assert.equal(d({ v: 3, board: { ...LOW, logo: false } }), 'high');
  assert.equal(d({ v: 3, board: { ...LOW, positionFields: ALL4 } }), 'high');
  assert.equal(d({ v: 2, board: V2_BOARD }), 'low');                                 // an old default
  assert.equal(d({ board: { ...V2_BOARD, positionFields: ALL4 } }), 'low');          // before v2's default
  assert.equal(d({ v: 3, board: V2_BOARD }), 'high');                                // chosen in v3
  assert.equal(d({ units: { dist: 'km' } }), 'low');
  // the rotation chosen then is kept (old 4/6 s -> 5)
  const p = normalizePrefs({ v: 3, units: { dist: 'km' }, board: { ...LOW, rotateS: 10 }, single: { delayS: 20 } });
  assert.deepEqual([p.v, p.detail, p.board.rotateS, p.zoom.rotateS, p.single.delayS, p.units.dist], [4, 'low', 10, 10, 20, 'km']);
  // an early draft's flat profile was the board's
  assert.equal(d({ lines: { airline: false }, bottom: ['times'], rotateS: 10 }), 'high');
  assert.equal(normalizePrefs({ lines: { airline: false }, rotateS: 10 }).board.rotateS, 10);
});

test('ticker: on is a boolean; kinds known, canonical order, deduped (none is allowed); speed slow/medium/fast', () => {
  const t = (ticker) => normalizePrefs({ ticker }).ticker;
  assert.deepEqual(t({ on: false, kinds: ['time', 'alerts', 'time', 'warp'], speed: 'fast' }), { on: false, kinds: ['alerts', 'time'], speed: 'fast', size: 'medium' });
  assert.equal(t({ size: 'large' }).size, 'large');
  assert.equal(t({ size: 'huge' }).size, 'medium');
  assert.deepEqual(t({ kinds: [] }).kinds, []);
  assert.deepEqual(t({ on: 'yes', kinds: 'alerts', speed: 'warp' }), DEFAULT_PREFS.ticker);
  assert.deepEqual(t('x'), DEFAULT_PREFS.ticker);
  for (const speed of ['slow', 'medium', 'fast']) assert.equal(t({ speed }).speed, speed);
  assert.deepEqual(t({ kinds: ['counts', 'records', 'followed', 'airport'] }).kinds, ['followed', 'airport', 'records', 'counts']);
  const p = normalizePrefs({});
  assert.notEqual(p.ticker, DEFAULT_PREFS.ticker);
  assert.notEqual(p.ticker.kinds, DEFAULT_PREFS.ticker.kinds);
});

test('show: booleans kept, anything else its default (vehicles, parked off; arrivals, departures, overflights on)', () => {
  assert.deepEqual(normalizePrefs({ show: { vehicles: true, parked: 'yes', wings: true, dep: false } }).show, { vehicles: true, parked: false, arr: true, dep: false, enr: true });
  assert.deepEqual(normalizePrefs({ show: 'all' }).show, { vehicles: false, parked: false, arr: true, dep: true, enr: true });
});

test('nothing, junk or a non-object gives a fresh copy of the defaults', () => {
  for (const x of [undefined, null, 'mi', 42, [], { foo: 1 }]) {
    const p = normalizePrefs(x);
    assert.deepEqual(p, DEFAULT_PREFS);
    assert.notEqual(p, DEFAULT_PREFS);
    assert.notEqual(p.units, DEFAULT_PREFS.units);
    for (const k of ['board', 'zoom']) {
      assert.notEqual(p[k], DEFAULT_PREFS[k]);
      assert.notEqual(p[k].bottom, DEFAULT_PREFS[k].bottom);
      assert.notEqual(p[k].lines, DEFAULT_PREFS[k].lines);
    }
  }
});

test('units: known values kept, unknown fall back per field', () => {
  assert.deepEqual(normalizePrefs({ units: { dist: 'km', alt: 'yards', speed: 'km/h' } }).units, { dist: 'km', alt: 'ft', speed: 'km/h' });
  for (const dist of ['km', 'mi', 'nm']) assert.equal(normalizePrefs({ units: { dist } }).units.dist, dist);
  for (const speed of ['kt', 'mph', 'km/h']) assert.equal(normalizePrefs({ units: { speed } }).units.speed, speed);
  assert.equal(normalizePrefs({ units: { alt: 'm' } }).units.alt, 'm');
});

test('a display profile: bottom kinds known, canonical order, deduped; empty or junk -> its defaults', () => {
  const b = (bottom, D) => normalizeProfile({ bottom }, D).bottom;
  assert.deepEqual(b(['id', 'times', 'id', 'warp']), ['times', 'id']);
  assert.deepEqual(b(['speed', 'id', 'position'], DEFAULT_PREFS.zoom), ['position', 'id', 'speed']);
  for (const x of [[], ['warp'], 'times']) assert.deepEqual(b(x), B4);
});

test('a display profile: booleans kept, rest from its defaults; position fields all off -> defaults', () => {
  const p = normalizeProfile({ logo: false, bar: 'no', lines: { airline: false, reg: true, type: 'yes' }, positionFields: { heading: false, speed: 'no' } });
  assert.deepEqual(p.lines, { airline: false, route: true, type: true, message: true, flightNo: true, reg: true });
  assert.deepEqual(p.positionFields, { dist: true, alt: true, heading: false, speed: false });
  assert.deepEqual([p.logo, p.bar, p.rotateS], [false, true, 5]);
  assert.deepEqual(normalizeProfile({ positionFields: { dist: false, alt: false, heading: false, speed: false } }, DEFAULT_PREFS.zoom).positionFields, ALL4);
  assert.equal(normalizeProfile({ rotateS: 0 }).rotateS, 0);
});

test('normalize is idempotent and survives a JSON round trip (what localStorage and export store)', () => {
  for (const x of [{ units: { dist: 'nm', alt: 'm', speed: 'mph' }, board: { bottom: ['times'], rotateS: 4 }, single: { delayS: 0 }, ticker: { on: false, kinds: ['counts'], speed: 'slow' } },
    { detail: 'high', board: { rotateS: 0 } }, { v: 3, board: { ...LOW, rotateS: 30 } }]) {
    const p = normalizePrefs(x);
    assert.deepEqual(normalizePrefs(p), p);
    assert.deepEqual(normalizePrefs(JSON.parse(JSON.stringify(p))), p);
  }
});

test('a stored flap key (an earlier draft) is dropped', () => {
  assert.equal('flap' in normalizePrefs({ flap: { weight: 300, width: 0.5 } }), false);
});

test('ticker: the first default list (no counts or time) moves to the current default; a chosen list is kept', () => {
  const t = (kinds) => normalizePrefs({ ticker: { kinds } }).ticker.kinds;
  assert.deepEqual(t(['alerts', 'followed', 'airport', 'records']), DEFAULT_PREFS.ticker.kinds);
  assert.deepEqual(t(['alerts', 'records']), ['alerts', 'records']);
});
