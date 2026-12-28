// Winds aloft over the model: ribbons blowing at each height behind a folded dart, longer and quicker in stronger wind, coloured by speed.
// levels: /api/winds' l, lowest first: [feet above the sea, from (degrees true), knots]
import { speedText } from '../rules.js';
const RAD = Math.PI / 180, POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const CALM = 3;   // knots; under this it has no direction worth naming
const HUES = [[0, [205, 226, 240]], [20, [110, 226, 214]], [45, [255, 224, 102]], [75, [255, 138, 76]], [120, [255, 84, 150]]];
export function hue(kt) {
  kt = Math.min(kt, 120);
  const i = Math.max(1, HUES.findIndex((h) => h[0] >= kt)), [a, p] = HUES[i - 1], [b, q] = HUES[i], t = (kt - a) / (b - a);
  return p.map((v, j) => Math.round(v + (q[j] - v) * t));
}
const ink = (kt, a = 1) => `rgb(${hue(kt).join(' ')} / ${a})`;
// where it blows, in knots east and north
const to = ([, from, kt]) => [-Math.sin(from * RAD) * kt, -Math.cos(from * RAD) * kt];
// at any height, between the levels either side; beyond them, as at the nearest
export function windAt(levels, ft) {
  if (!levels.length) return null;
  const j = levels.findIndex((l) => l[0] >= ft);
  if (j < 1) return to(levels[j < 0 ? levels.length - 1 : 0]);
  const a = levels[j - 1], b = levels[j], t = (ft - a[0]) / (b[0] - a[0]), p = to(a), q = to(b);
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}
const named = (from, kt, unit) => (kt < CALM ? 'Calm' : `${POINTS[Math.round(from / 22.5) % 16]} ${speedText(kt, unit)}`);
// what it does for a plane at that height, heading that way: "Wind S 77kt, 31kt tailwind"
export function windText(levels, ft, heading, unit) {
  const w = windAt(levels, ft);
  if (!w) return '';
  const kt = Math.hypot(...w), push = w[0] * Math.sin(heading * RAD) + w[1] * Math.cos(heading * RAD), name = named((Math.atan2(-w[0], -w[1]) / RAD + 360) % 360, kt, unit);
  return kt < CALM ? name : `Wind ${name}, ${Math.abs(push) < CALM ? 'across' : `${speedText(Math.abs(push), unit)} ${push > 0 ? 'tailwind' : 'headwind'}`}`;
}
const seeds = Array.from({ length: 24 }, (_, i) => [(i * 0.618034) % 1, (i * 0.7548777) % 1]).map(([a, b]) => [a, (b * 2 - 1) * 0.94, b * 40]);
const PARTS = 7;
const lit = (rgb, k) => rgb.map((v) => Math.round(k > 1 ? v + (255 - v) * (k - 1) : v * k)).join(' ');

// One level's: fade 0-1 as it's switched on and off; focusT 0-1 with a plane selected: then the wind near its height stays and the rest goes faint
export function drawLevel(l, { x, P, zOf, cam, K, W, phone, now, still, fade, focusT, plane }) {
  const near1 = Math.max(1, K / (W * 0.36));   // zoomed in, they keep their size on screen
  const v = l[2], see = fade * (1 - focusT * (plane ? Math.min(0.88, Math.abs(l[0] - plane.ft) / 5000) : 0.88));
  if (v < 1 || see < 0.02) return;
  const [e, n] = to(l), de = e / v, dn = n / v, u = zOf(l[0]), rgb = hue(v), long = (0.03 + v * 0.0022) / near1, wide = (phone ? 0.0052 : 0.0036) / near1, t = still ? 0 : now / 1000;
  // along the wind s, across it c, up h -> the screen
  const at = (s, c, h) => P(de * s - dn * c, dn * s + de * c, u + h);
  const all = seeds.map(([a, c, k]) => { const end = Math.sqrt(0.95 - c * c), s = ((a * 2 + t * v * 0.0022) % 2 - 1) * end; return { s, c, k, end, z: at(s, c, 0)[2] }; }).sort((a, b) => a.z - b.z);   // the far ones first
  for (const { s, c, k, end, z } of all) {
    const edge = Math.min(1, (end - Math.abs(s)) / 0.18), near = Math.max(0.62, Math.min(1.45, 1 + 0.42 * z)), w = wide * near, a = see * edge * Math.min(1, 0.45 + 0.4 * near);
    if (edge <= 0) continue;
    // the ribbon: it turns about its length as it goes, so it shows its face, its edge and its underside in turn, and rides up and down a little
    let was = null;
    for (let i = 0; i <= PARTS; i++) {
      const f = i / PARTS, q = s - long * (1 - f), roll = 0.9 * Math.sin(k + q * 9 - t * 0.9), lift = 0.008 * Math.sin(k * 1.7 + q * 11), r = w * (0.25 + 0.75 * f), y = Math.cos(roll) * r, h = Math.sin(roll) * r;
      const p = at(q, c - y, lift - h), o = at(q, c + y, lift + h);
      if (was && q > -end) {
        x.globalAlpha = 0.8 * a * f; x.fillStyle = x.strokeStyle = `rgb(${lit(rgb, 0.8 + 0.42 * Math.sin(roll + 0.6))})`; x.lineWidth = 0.4;
        x.beginPath(); x.moveTo(was[0][0], was[0][1]); x.lineTo(was[1][0], was[1][1]); x.lineTo(o[0], o[1]); x.lineTo(p[0], p[1]); x.closePath(); x.fill(); x.stroke();
      }
      was = [p, o];
    }
    // its head: a dart folded down the middle, one side catching the light
    const lift = 0.008 * Math.sin(k * 1.7 + s * 11), tip = at(s + w * 4.6, c, lift), ridge = at(s - w * 0.4, c, lift + w * 1.5), keel = at(s - w * 0.4, c, lift - w * 0.7), left = at(s - w * 1.1, c - w * 2.3, lift - w * 0.3), right = at(s - w * 1.1, c + w * 2.3, lift - w * 0.3);
    const faces = [[tip, left, keel, 0.55], [tip, right, keel, 0.62], [tip, left, ridge, 0.86], [tip, right, ridge, 1.35]].sort((p, q) => p[1][2] + p[2][2] - q[1][2] - q[2][2]);
    x.globalAlpha = a;
    for (const [p, q, r, k1] of faces) { x.fillStyle = `rgb(${lit(rgb, k1)})`; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.lineTo(r[0], r[1]); x.fill(); }
  }
  x.globalAlpha = 1;
}
// Their names beside the height scale (on a phone, by the other edge; from above, a list in the corner), or what it does for the plane selected
// (plane {ft, heading, X, Y, px}). say and tags: the view's words to write, and the room they take; width measures them
export function nameWinds(levels, { P, K, RIM, zOf, cam, W, H, phone, say, tags, width, fade, focusT, plane, units }) {
  if (focusT > 0.3) {
    const w = plane && windAt(levels, plane.ft);
    if (w) say.push([windText(levels, plane.ft, plane.heading, units.speed), plane.X, plane.Y + plane.px * 0.42 + 14, `650 ${phone ? 13 : 16}`, 'center', ink(Math.hypot(...w)), fade * focusT]);
    return;
  }
  const font = `600 ${phone ? 11 : 13}`, o = P(0, 0, 0), size = phone ? 14 : 16, flat = cam.cp < 0.3;
  let last = 1e9;
  levels.forEach((l, i) => {
    let t = named(l[1], l[2], units.speed), X, Y;
    if (flat) { t = `${units.alt === 'm' ? `${(Math.round(l[0] * 0.3048 / 100) * 100).toLocaleString('en-US')} m` : `${(Math.round(l[0] / 1000) * 1000).toLocaleString('en-US')} ft`}  ${t}`; Y = H - (phone ? 14 : 22) - i * (size + 3); }
    else { Y = P(0, 0, zOf(l[0]))[1]; if (last - Y < size) return; last = Y; }
    const w = width(t, font); X = flat ? (phone ? 12 : 18) : phone ? W - 6 - w : o[0] - K * RIM - 14 - w > 4 ? o[0] - K * RIM - 10 - w : Math.max(14, o[0] - K * RIM) + 84;   // zoomed in, inside the altitude scale
    say.push([t, X, Y, font, 'left', ink(l[2]), fade * (1 - focusT)]); tags.push({ l: X - 3, r: X + w + 3, t: Y - 9, b: Y + 9, hard: true });   // no aircraft's label over it
  });
}
