// The Sky view's sums, no DOM (tested): where a plane sits, the sun, the scales, and which labels fit.
const RAD = Math.PI / 180, KM_PER_DEG = 111.32;
const PER_KM = { km: 1, mi: 1 / 1.609344, nm: 1 / 1.852 };
export const GROUND = 44;      // px: the strip along the bottom
const TOP_FT = 42000;          // the top of the sky, near enough
export const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const point = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

// km east and north of the centre
export function offset(f, c) {
  const dLon = ((f.lon - c.lon + 540) % 360) - 180;
  return { e: dLon * KM_PER_DEG * Math.cos(c.lat * RAD), n: (f.lat - c.lat) * KM_PER_DEG };
}
// the shortest way from a to b ([lat, lon]): the point t (0-1) of the way along
export function along(a, b, t) {
  const v = ([la, lo]) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)], p = v(a), q = v(b);
  const w = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (w < 1e-9) return [...a];
  const i = Math.sin((1 - t) * w) / Math.sin(w), j = Math.sin(t * w) / Math.sin(w), r = p.map((c, k) => c * i + q[k] * j);
  return [Math.atan2(r[2], Math.hypot(r[0], r[1])) / RAD, Math.atan2(r[1], r[0]) / RAD];
}
// a smooth way from a to b ([east, north, up]) that leaves a on heading ha and reaches b on hb (degrees; null: straight at it): n points after a
export function bend(a, ha, b, hb, n = 8, swing = 1) {   // swing: how wide it turns
  const c = Math.hypot(b[0] - a[0], b[1] - a[1]) * swing, to = (h) => (h == null ? [b[0] - a[0], b[1] - a[1]] : [Math.sin(h * RAD) * c, Math.cos(h * RAD) * c]), p = to(ha), q = to(hb);
  return Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n, t2 = t * t, t3 = t2 * t, k = 3 * t2 - 2 * t3, l = t3 - 2 * t2 + t, m = t3 - t2;
    return [0, 1].map((j) => a[j] * (1 - k) + b[j] * k + p[j] * l + q[j] * m).concat(a[2] + (b[2] - a[2]) * t);
  });
}
// Aircraft are drawn larger when there are few of them: 1.8 times up to 8, as set from 30
export const roomy = (n) => 1 + 0.8 * Math.min(1, Math.max(0, (30 - n) / 22));
export const bearingOf = ({ e, n }) => (Math.atan2(e, n) / RAD + 360) % 360;
// across: west left, east right, you in the middle; the edge of the range a little in from the side
export const xOf = (e, rangeKm, W) => W / 2 + (e / rangeKm) * (W / 2 - (W <= 640 ? 14 : 70));
// up: eased, so the busy air near the ground gets more room. H: height above the ground strip; pad: room at the top
export const yOf = (ft, H, pad = 26) => H - (H - pad) * Math.sqrt(Math.min(44000, Math.max(0, ft)) / TOP_FT) * 0.97;

// The altitude lines, in the chosen unit
export function altLines(unit, short = false) {
  if (unit === 'm') return [1500, 3000, 6000, 9000, 12000].map((m) => ({ ft: m / 0.3048, text: `${m.toLocaleString('en-US')} m` }));
  return [5, 10, 20, 30, 40].map((k) => ({ ft: k * 1000, text: short ? `${k}k ft` : `${k},000 ft` }));
}
// The distance scale: round steps out from you, at most `most` a side, none past the range.
export function distTicks(rangeKm, unit, most = 5) {
  const r = rangeKm * PER_KM[unit];
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => r / s < most + 1) || 200;
  const out = [];
  for (let d = step; d <= r + 1e-6; d += step) out.push({ km: d / PER_KM[unit], text: `${d} ${unit}` });
  return out;
}
export function altWords(ft, unit, trend) {
  const n = unit === 'm' ? `${(Math.round(ft * 0.3048 / 10) * 10).toLocaleString('en-US')}m` : `${(Math.round(ft / 100) * 100).toLocaleString('en-US')}ft`;
  return (trend === 'up' ? '↑' : trend === 'down' ? '↓' : '') + n;
}
export const distWords = (km, unit) => `${Math.round(km * PER_KM[unit])}${unit}`;

// ---- the sun: how high it is (degrees) and whether it's on the west side
export function sunAt(ms, lat, lon) {
  const t = ms / 864e5 - 10957.5, g = (357.529 + 0.98560028 * t) * RAD;
  const l = (280.459 + 0.98564736 * t + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, ec = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(ec) * Math.sin(l), Math.cos(l)), de = Math.asin(Math.sin(ec) * Math.sin(l));
  const turn = 2 * Math.PI, ha = ((((280.46062 + 360.98564737 * t + lon) * RAD - ra + Math.PI) % turn) + turn) % turn - Math.PI;
  // toward it, as east, north, up
  const e = -Math.cos(de) * Math.sin(ha), n = Math.cos(lat * RAD) * Math.sin(de) - Math.sin(lat * RAD) * Math.cos(de) * Math.cos(ha), u = Math.sin(lat * RAD) * Math.sin(de) + Math.cos(lat * RAD) * Math.cos(de) * Math.cos(ha);
  return { el: Math.asin(u) / RAD, west: ha > 0, az: (Math.atan2(e, n) / RAD + 360) % 360, to: [e, n, u] };
}
// ?hour=23 in the address shows the sky as at that hour there (by the sun, so 12 is about noon): the moment today it falls
export function hourOf(search) { const h = parseFloat(new URLSearchParams(search).get('hour')); return h >= 0 && h <= 24 ? h : null; }
export const atHour = (ms, lon, hour) => (hour == null ? ms : Math.floor(ms / 864e5) * 864e5 + (hour - lon / 15) * 36e5);
// sky colours by the sun's height: top, middle, horizon, ground
const SKY = [[-12, '1a2845 243758 304a6c 1f2e36'], [-4, '1f3058 41426f 78506e 2a3740'], [3, '28446c 55638a 8f5f66 35453f'], [14, '1f4468 2f6288 457b9c 2d4a43']]
  .map(([el, c]) => [el, c.split(' ').map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)))]);
export function skyColours({ el, west }) {
  const at = Math.max(-12, Math.min(14, el));
  let i = 0;
  while (i < SKY.length - 2 && at > SKY[i + 1][0]) i++;
  const k = (at - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]);
  const [top, mid, low, ground] = SKY[i][1].map((c, j) => `rgb(${c.map((v, z) => Math.round(v + (SKY[i + 1][1][j][z] - v) * k)).join(' ')})`);
  return { top, mid, low, ground, glow: `rgb(226 140 84 / ${(0.5 * Math.max(0, 1 - Math.abs(el) / 9)).toFixed(3)})`, side: west ? '0%' : '100%' };
}

// ---- labels
// They never overlap. planes: in order of importance, each {X, Y, w, up, dn, r (1 faces right), trail (px), must, kinds, size, slot, wait}
// where size[kind] = [w, h] and kinds is what to try, longest first. A plane keeps its slot {k, i: which spot, d: offset} until something gets in the
// way; otherwise the best free spot around it, then a shorter label, then none (must: over another plane if need be).
// Returns the slot for each, in order. avoid: boxes better left clear (the altitude labels), or with `hard` kept clear (the controls).
const hit = (a, b, p = 0) => a.l < b.r + p && a.r > b.l - p && a.t < b.b + p && a.b > b.t - p;
const body = (f) => ({ l: f.X - f.w / 2, r: f.X + f.w / 2, t: f.Y - f.w * f.up, b: f.Y + f.w * f.dn });
export const boxOf = (f, k, [dx, dy]) => ({ l: f.X + dx, r: f.X + dx + f.size[k][0], t: f.Y + dy, b: f.Y + dy + f.size[k][1] });
function spots(f, w, h) {
  const g = f.w / 2 + 6, below = f.w * f.dn + 4, above = -f.w * f.up - 3 - h, R = f.r > 0;
  const front = R ? g : -g - w, back = R ? -g - w : g;
  return [[front, -h / 2], [-w / 2, below], [-w / 2, above], [R ? 0 : -w, below], [R ? 0 : -w, above], [R ? -w : 0, below], [R ? -w : 0, above],
    [front, 2], [front, -h - 2], [back, -h / 2]];
}
export function placeLabels(planes, W, H, avoid = []) {
  const bodies = planes.map((f) => [f, body(f)]), done = [];
  const trails = planes.map((f) => (f.r > 0 ? { l: f.X - f.w / 2 - f.trail, r: f.X - f.w / 2, t: f.Y - 3, b: f.Y + 3 } : { l: f.X + f.w / 2, r: f.X + f.w / 2 + f.trail, t: f.Y - 3, b: f.Y + 3 }));
  return planes.map((f) => {
    const free = (b, p, over, any = over) => b.l >= 6 && b.r <= W - 6 && b.t >= 4 && b.b <= H - 2 && !done.some((o) => hit(b, o, p)) && (any || !avoid.some((o) => o.hard && hit(b, o))) && (over || !bodies.some(([g, o]) => g !== f && hit(b, o, p)));
    // the slot it has, moved out if its label has changed size (a logo arrived) or the plane has turned round
    const held = f.slot && f.kinds.includes(f.slot.k) ? spots(f, ...f.size[f.slot.k])[f.slot.i] : null;
    const slot = !held ? null : held[0] === f.slot.d[0] && held[1] === f.slot.d[1] ? f.slot : { ...f.slot, d: held };
    let pick = null;
    for (const k of f.kinds) {
      if (slot?.k === k && free(boxOf(f, k, slot.d), 1)) { pick = slot; break; }
      if (f.wait > 0 && slot && f.kinds.indexOf(k) < f.kinds.indexOf(slot.k)) continue;   // grown back too soon, it would flicker
      let best = Infinity;
      spots(f, ...f.size[k]).forEach((d, i) => {
        const b = boxOf(f, k, d);
        if (!free(b, 6)) return;
        const s = i + (trails.some((o) => hit(b, o)) ? 20 : 0) + (avoid.some((o) => hit(b, o)) ? 15 : 0);
        if (s < best) { best = s; pick = { k, i, d }; }
      });
      if (pick) break;
    }
    if (!pick && f.must) {
      const k = f.kinds[f.kinds.length - 1];
      const all = spots(f, ...f.size[k]);
      for (const any of [false, true]) {   // over another aircraft first; over what's kept clear only if there's nowhere else
        if (slot?.k === k && free(boxOf(f, k, slot.d), 1, true, any)) pick = slot;
        else { const i = all.findIndex((x) => free(boxOf(f, k, x), 4, true, any)); if (i >= 0) pick = { k, i, d: all[i] }; }
        if (pick) break;
      }
    }
    if (pick) done.push(boxOf(f, pick.k, pick.d));
    return pick;
  });
}

// ---- clouds, from the nearest airport's report (METAR): [[cover, base ft, type, eighths]], the last two
// only where the report names them. A reported cover counts everything below it too; share is what the layer covers itself. Tops aren't reported, only bases, and those are
// above the airport, not sea level. The ceiling is the lowest layer covering more than half the sky.
const COVER = { FEW: [0.19, 'Few'], SCT: [0.44, 'Scattered'], BKN: [0.75, 'Broken'], OVC: [1, 'Overcast'], VV: [1, 'Obscured'] };
const REPORT_MS = 3 * 3600e3;
// null: no report, or an old one; [] none reported
export function cloudLayers(m, now) {
  if (!m || !Array.isArray(m.clouds) || !Number.isFinite(m.t) || now - m.t > REPORT_MS) return null;
  const out = m.clouds.filter((c) => c && COVER[c[0]] && Number.isFinite(c[1]))
    .map(([k, ft, type = '', eighths = null]) => ({ ft, cover: COVER[k][0], word: COVER[k][1], ceiling: false, type, eighths })).sort((a, b) => a.ft - b.ft);
  let under = 0;
  for (const l of out) {
    l.share = l.cover === 1 && !l.eighths ? 1 : l.eighths ? l.eighths / 8 : Math.max(0.1, 1 - (1 - l.cover) / (1 - Math.min(0.95, under)));
    l.kind = cloudKind(l); under = Math.max(under, l.cover);
  }
  const c = out.find((l) => l.cover > 0.5);
  if (c) c.ceiling = true;
  return out;
}
// how it looks: 'high' wisps, 'mid' thin dappled patches, 'sheet' a flat low layer, 'heap' puffs, 'storm' tall ones. By its name, or else its height
const LOOKS = { CI: 'high', CC: 'high', CS: 'high', AC: 'mid', ACC: 'mid', AS: 'mid', NS: 'sheet', ST: 'sheet', SC: 'sheet', SF: 'heap', CF: 'heap', CU: 'heap', TCU: 'storm', CB: 'storm' };
function cloudKind({ type, ft, share }) { return LOOKS[type] || (ft >= 20000 ? 'high' : ft >= 6500 ? 'mid' : share > 0.5 ? 'sheet' : 'heap'); }
export function cloudText(l, unit) {
  const h = unit === 'm' ? `${(Math.round(l.ft * 0.3048 / 10) * 10).toLocaleString('en-US')} m` : `${l.ft.toLocaleString('en-US')} ft`;
  return l.ceiling ? `Ceiling ${h}, ${l.word.toLowerCase()}` : `${l.word} ${h}`;
}
// How fast they drift, px a second, east positive: the wind's push across the view, never quite still
export function drift(m) {
  const kt = Number.isFinite(m?.wspd) ? m.wspd : 0, across = Number.isFinite(m?.wdir) ? -Math.sin(m.wdir * RAD) : 1;
  const v = across * kt * 0.08;
  return Math.abs(v) < 0.3 ? (v < 0 ? -0.3 : 0.3) : v;
}
