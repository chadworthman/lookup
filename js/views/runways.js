// An airport's runways, painted on the ground for Follow: asphalt, the usual markings, and lights along the edges after dark.
import * as S from '../sky.js';

const files = new Map();
// data/<kind>/<first letter>.json, once each (tools/runways.mjs); null when the airport isn't in it
function lookIn(kind, code) {
  const k = `${kind}/${code[0]}`;
  if (!files.has(k)) files.set(k, fetch(new URL(`../../data/${k}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => { files.delete(k); return {}; }));
  return files.get(k).then((f) => f[code] || null);
}
export const runwaysOf = (code) => lookIn('runways', code);
export const icaoOf = (code) => lookIn('icao', code);   // YYT -> CYYT
export function drawRunways(x, runs, { P, hAt, K, frame, night, a }) {
  const px = K / frame.rangeKm;   // to a km
  const all = runs.map((r) => {
    const [p, q] = [[r[0], r[1]], [r[2], r[3]]].map(([lat, lon]) => { const o = S.offset({ lat, lon }, frame); return [o.e, o.n]; }), long = Math.hypot(q[0] - p[0], q[1] - p[1]), u = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
    const wide = Math.max(r[4] * 0.0003048 * 1.5, 3 / px), at = (s) => hAt((p[0] + u[0] * s) / frame.rangeKm, (p[1] + u[1] * s) / frame.rangeKm), h0 = at(0), h1 = at(long);
    // s km along from the first end, w km to the right
    const put = (s, w) => P((p[0] + u[0] * s + u[1] * w) / frame.rangeKm, (p[1] + u[1] * s - u[0] * w) / frame.rangeKm, h0 + (h1 - h0) * s / long);
    return { r, long, wide, put };
  }).filter(({ long }) => long > 0.2);
  const quad = (put, s0, s1, w0, w1) => { [[s0, w0], [s1, w0], [s1, w1], [s0, w1]].forEach(([s, w], i) => { const q = put(s, w); x[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); x.closePath(); };
  x.save(); x.globalAlpha = a;
  for (const [out, c] of [[1.35, `rgb(${night > 0.5 ? '58 70 76' : '150 148 134'} / .55)`], [1, night > 0.5 ? '#2b323b' : '#4b5159']]) { x.fillStyle = c; x.beginPath(); for (const { long, wide, put } of all) quad(put, -0.05 * (out - 1) * 3, long + 0.05 * (out - 1) * 3, -wide * out / 2, wide * out / 2); x.fill(); }
  if (px > 60) {
    x.fillStyle = night > 0.5 ? '#aab4bd' : '#eef1ee'; x.beginPath();
    for (const { long, wide, put } of all) {
      for (let s = 0.32; s < long - 0.32; s += 0.12) quad(put, s, s + 0.065, -wide * 0.018, wide * 0.018);
      for (const w of [-1, 1]) quad(put, 0, long, w * wide * 0.47 - wide * 0.012, w * wide * 0.47 + wide * 0.012);
      if (px > 140) for (const end of [0, 1]) {
        const s = (v) => (end ? long - v : v);
        for (let i = 0; i < 8; i++) { const w = (i - 3.5 + (i > 3 ? 0.35 : -0.35)) * wide * 0.105; quad(put, s(0.012), s(0.06), w - wide * 0.03, w + wide * 0.03); }
        if (long > 1.5) for (const w of [-1, 1]) quad(put, s(0.3), s(0.36), w * wide * 0.2 - wide * 0.055, w * wide * 0.2 + wide * 0.055);   // where the wheels should touch
      }
    }
    x.fill();
    if (px > 200) for (const { r, long, wide, put } of all) for (const end of [0, 1]) {   // its number, to be read on the way in
      const s = end ? long - 0.1 : 0.1, d = end ? -1 : 1, o = put(s, 0), e = put(s, d * 0.01), n = put(s + d * 0.01, 0), z = wide * 0.42;
      x.save(); x.transform((e[0] - o[0]) / 0.01 * z / 100, (e[1] - o[1]) / 0.01 * z / 100, -(n[0] - o[0]) / 0.01 * z / 100, -(n[1] - o[1]) / 0.01 * z / 100, o[0], o[1]);
      x.font = '700 100px Hanken, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(r[5 + end], 0, 0); x.restore();
    }
  }
  if (night > 0.3) for (const { long, wide, put } of all) {
    const step = Math.max(0.06, 9 / px), z = Math.max(0.9, Math.min(2.2, px * 0.005));
    for (const [c, at] of [['#ffe9b8', (dot) => { for (let s = 0; s <= long; s += step) for (const w of [-1, 1]) dot(s, w * wide * 0.56); }], ['#7dffb0', (dot) => { for (let i = -3; i <= 3; i++) for (const s of [0, long]) dot(s, i * wide * 0.16); }]]) {
      x.fillStyle = c; x.beginPath(); at((s, w) => { const q = put(s, w); x.moveTo(q[0] + z, q[1]); x.arc(q[0], q[1], z, 0, 7); }); x.fill();
    }
  }
  x.restore();
}
