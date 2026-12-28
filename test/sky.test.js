import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../js/sky.js';
import { PLANES, plane } from '../js/planes.js';
import { fromUrl, toUrl } from '../js/url.js';

const types = JSON.parse(readFileSync(new URL('../data/types.json', import.meta.url)));

test('every type the app can name has its own silhouette', () => {
  assert.deepEqual(Object.keys(types).filter((t) => !PLANES[t]), []);
  for (const t in PLANES) {
    const p = plane(t);
    assert.ok(p.L > 4 && p.L < 90, `${t} length ${p.L}`);
    assert.ok(p.up > 0 && p.dn > 0 && !/NaN|undefined/.test(p.svg), t);
  }
});

test('an unknown type borrows the nearest thing', () => {
  assert.equal(plane('ZZZZ'), plane('C172'));
  assert.equal(plane('', { airline: true }), plane('A320'));
  assert.equal(plane('ZZZZ', { heli: true }), plane('B407'));
});

test('offset and bearing: east is right of you, and the date line is no wall', () => {
  const c = { lat: 47.62, lon: -52.75 }, o = S.offset({ lat: 47.62, lon: -52.25 }, c);
  assert.ok(o.e > 36 && o.e < 39 && Math.abs(o.n) < 0.01);
  assert.equal(S.point(S.bearingOf(o)), 'E');
  assert.ok(S.xOf(o.e, 80, 1000) > 500 && S.xOf(0, 80, 1000) === 500);
  assert.ok(S.offset({ lat: 0, lon: -179.9 }, { lat: 0, lon: 179.9 }).e > 0);
});

test('higher is further up, and nothing leaves the top', () => {
  assert.equal(S.yOf(0, 700), 700);
  assert.ok(S.yOf(10000, 700) > S.yOf(30000, 700));
  assert.ok(S.yOf(60000, 700) >= 0);
});

test('the distance scale: round steps, in the unit chosen, inside the range', () => {
  assert.deepEqual(S.distTicks(80.4672, 'mi').map((t) => t.text), ['10 mi', '20 mi', '30 mi', '40 mi', '50 mi']);
  assert.deepEqual(S.distTicks(80, 'km', 2).map((t) => t.text), ['50 km']);
  for (const unit of ['km', 'mi', 'nm']) {
    for (let r = 5; r <= 150; r++) {
      for (const most of [2, 5]) {
        const t = S.distTicks(r, unit, most);
        assert.ok(t.length >= 1 && t.length <= most && t.every((x) => x.km <= r + 1e-6), `${r} ${unit} ${t.length}`);
      }
    }
  }
});

test('altitude words follow the unit and the trend', () => {
  assert.equal(S.altWords(11640, 'ft', 'down'), '↓11,600ft');
  assert.equal(S.altWords(37000, 'm', 'level'), '11,280m');
});

test('the sun: noon, midnight, sunrise in the east, sunset in the west', () => {
  const at = (t) => S.sunAt(Date.parse(t), 43.68, -79.63);
  assert.ok(Math.abs(at('2026-06-21T17:20:00Z').el - 69.8) < 1);    // Toronto's midsummer noon
  assert.ok(at('2026-06-21T05:20:00Z').el < -15);
  const rise = at('2026-03-20T11:22:00Z'), set = at('2026-03-20T23:30:00Z');
  assert.ok(Math.abs(rise.el) < 2 && !rise.west);
  assert.ok(Math.abs(set.el) < 2 && set.west);
  assert.ok(S.sunAt(Date.parse('2026-12-21T02:00:00Z'), -33.9, 151.2).el > 60);   // Sydney's summer
  for (let el = -90; el <= 90; el += 5) assert.ok(!/NaN|undefined/.test(JSON.stringify(S.skyColours({ el, west: true }))));
});

// a busy sky from a fixed seed
function busy(n) {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => ({ X: 40 + rnd() * 1200, Y: 60 + rnd() * 560, w: 30 + rnd() * 40, up: 0.2, dn: 0.1, r: rnd() < 0.5 ? 1 : -1, trail: 50, must: i < 4,
    kinds: ['full', 'mid', 'code'], size: { full: [200, 40], mid: [170, 40], code: [110, 24] }, slot: null, wait: 0 }));
}
const clash = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const boxes = (list, slots) => slots.map((x, i) => x && S.boxOf(list[i], x.k, x.d)).filter(Boolean);

test('labels never overlap or leave the sky, even at 80 planes', () => {
  for (const n of [5, 30, 80]) {
    const list = busy(n), b = boxes(list, S.placeLabels(list, 1280, 660));
    b.forEach((p, i) => {
      assert.ok(p.l >= 0 && p.r <= 1280 && p.t >= 0 && p.b <= 660);
      for (const q of b.slice(i + 1)) assert.ok(!clash(p, q));
    });
  }
});

test('a label keeps its spot while it can, and moves off its plane when it grows', () => {
  const f = { ...busy(1)[0], X: 600, Y: 300, r: -1 };
  [f.slot] = S.placeLabels([f], 1280, 660);
  f.X += 3;
  assert.equal(S.placeLabels([f], 1280, 660)[0], f.slot);
  f.size.full = [260, 40];   // its logo arrived
  const [moved] = S.placeLabels([f], 1280, 660);
  assert.ok(S.boxOf(f, moved.k, moved.d).r <= f.X - f.w / 2);
});

test('Sky and its Single survive the URL', () => {
  for (const layout of ['sky', 'sky-single']) assert.equal(fromUrl(toUrl({ apt: 'YYT', r: 80, mode: 'matrix', layout })).layout, layout);
});

test('clouds: layers low to high, the ceiling the lowest that covers more than half', () => {
  const now = 1e12, m = { t: now - 6e5, clouds: [['BKN', 26000], ['FEW', 3000], ['OVC', 8000], ['CLR', null]] };
  const l = S.cloudLayers(m, now);
  assert.deepEqual(l.map((x) => [x.ft, x.ceiling]), [[3000, false], [8000, true], [26000, false]]);
  assert.equal(S.cloudText(l[1], 'ft'), 'Ceiling 8,000 ft, overcast');
  assert.equal(S.cloudText(l[0], 'm'), 'Few 910 m');
  assert.deepEqual(S.cloudLayers({ ...m, clouds: [['CLR', null]] }, now), []);
  assert.equal(S.cloudLayers({ ...m, t: now - 4 * 3600e3 }, now), null);   // too old to draw
  assert.equal(S.cloudLayers(null, now), null);
});

test('clouds drift with the wind: a westerly pushes them east, and they never stop', () => {
  assert.ok(S.drift({ wdir: 270, wspd: 20 }) > 1);
  assert.ok(S.drift({ wdir: 90, wspd: 20 }) < -1);
  for (const w of [{}, null, { wdir: 'VRB', wspd: 3 }, { wdir: 0, wspd: 30 }]) assert.ok(Math.abs(S.drift(w)) >= 0.3);
});

test('the sun is east in the morning, south at noon (from the north), west in the evening', () => {
  const at = (h) => S.sunAt(Date.UTC(2026, 2, 20, h), 45, 0);
  assert.ok(Math.abs(at(7).az - 97) < 8 && Math.abs(at(12).az - 180) < 5 && Math.abs(at(17).az - 263) < 8);
  assert.ok(Math.abs(Math.hypot(...at(9).to) - 1) < 1e-9);
});

test('?hour= forces the time of day there', () => {
  const now = Date.UTC(2026, 11, 28, 16);
  for (const lon of [-52.75, 0, 151]) { assert.ok(S.sunAt(S.atHour(now, lon, 23), 47, lon).el < -30); assert.ok(S.sunAt(S.atHour(now, lon, 12), 47, lon).el > 15); }
  assert.equal(S.atHour(now, 10, null), now);
  assert.equal(S.hourOf('?hour=23'), 23); assert.equal(S.hourOf('?hour=99'), null); assert.equal(S.hourOf(''), null);
});

test('the shortest way runs from one end to the other, over the north from Newark to Tokyo', () => {
  const a = [40.7, -74.2], b = [35.8, 140.4], near = (p, q) => p.every((v, i) => Math.abs(v - q[i]) < 1e-6);
  assert.ok(near(S.along(a, b, 0), a) && near(S.along(a, b, 1), b));
  assert.ok(S.along(a, b, 0.5)[0] > 65);
  assert.deepEqual(S.along(a, a, 0.5), a);
});

test('labels: never over what is kept clear while there is anywhere else, even one that must show', () => {
  const f = { X: 300, Y: 300, w: 40, up: 0.26, dn: 0.26, r: 1, trail: 40, must: true, kinds: ['mid'], size: { mid: [100, 20] } };
  const wall = { l: 326, r: 340, t: 200, b: 400, hard: true }, other = { ...f, X: 300, Y: 325, must: false, kinds: [] };
  const [slot] = S.placeLabels([f, other], 1280, 660, [wall]), b = S.boxOf(f, slot.k, slot.d);
  assert.ok(b.r <= wall.l || b.l >= wall.r || b.b <= wall.t || b.t >= wall.b);
});

test('clouds: a layer covers its own share, not what is under it, and looks like what it is', () => {
  const now = Date.now(), at = (...clouds) => S.cloudLayers({ t: now, clouds }, now).map((l) => [l.kind, +l.share.toFixed(2)]);
  assert.deepEqual(at(['SCT', 17000, 'AC', 3], ['BKN', 22000, 'CI', 4]), [['mid', 0.38], ['high', 0.5]]);
  assert.deepEqual(at(['SCT', 17000], ['BKN', 22000]), [['mid', 0.44], ['high', 0.55]]);
  assert.deepEqual(at(['FEW', 2000], ['OVC', 4000]), [['heap', 0.19], ['sheet', 1]]);
  assert.deepEqual(at(['SCT', 3000, 'CB', null]), [['storm', 0.44]]);
});

test('bend leaves and arrives on the headings given, and ends where it should', () => {
  const p = S.bend([0, 0, 0], 0, [10, 10, 4], 90, 20), first = p[0], last = p[p.length - 1], before = p[p.length - 2];
  assert.deepEqual(last.map((v) => +v.toFixed(6)), [10, 10, 4]);
  assert.ok(Math.abs(Math.atan2(first[0], first[1])) < 0.12, 'sets off north');
  assert.ok(Math.abs(Math.atan2(last[0] - before[0], last[1] - before[1]) - Math.PI / 2) < 0.12, 'arrives eastbound');
  for (let i = 1; i < p.length - 1; i++) { const d = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]); assert.ok(Math.abs(d(p[i - 1], p[i]) - d(p[i], p[i + 1])) < 0.25, 'no sharp corner'); }
});

test('few aircraft are drawn larger', () => {
  assert.equal(S.roomy(1), 1.8); assert.equal(S.roomy(8), 1.8); assert.equal(S.roomy(30), 1); assert.equal(S.roomy(200), 1);
  assert.ok(S.roomy(12) > S.roomy(20));
});
