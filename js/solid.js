// Aircraft as small solids for the model view, no DOM (tested): the camera, and each type's parts from its real proportions
// (planes.js, spans.js). An aircraft's own axes: f forward, s to its right, u up, in lengths of itself, centred on 0.
import { PLANES } from './planes.js';
import { SPANS } from './spans.js';

const RAD = Math.PI / 180;
// Orthographic camera. yaw: the compass bearing it looks along (0 north, so east is right); pitch: how far down it looks.
export function camera(yaw, pitch) {
  const sy = Math.sin(yaw * RAD), cy = Math.cos(yaw * RAD), sp = Math.sin(pitch * RAD), cp = Math.cos(pitch * RAD);
  return {
    // world [east, north, up] -> [right, down, toward the viewer]
    at: (e, n, u) => { const d = e * sy + n * cy; return [e * cy - n * sy, -(d * sp + u * cp), u * sp - d * cp]; },
    sp, cp, sy, cy,
  };
}
// Its axes in the world: heading (degrees) and climb (nose up, degrees) -> forward, right, up as [e, n, u]
export function axes(heading, climb = 0) {
  const s = Math.sin(heading * RAD), c = Math.cos(heading * RAD), sc = Math.sin(climb * RAD), cc = Math.cos(climb * RAD);
  return { f: [s * cc, c * cc, sc], s: [c, -s, 0], u: [-s * sc, -c * sc, cc] };
}

// typical span / length where the FAA has no figure, by family (the middle of those it has)
const RATIO = { w2: 0.93, w4: 0.9, w3: 0.91, r2: 0.94, r3: 1.02, hj: 0.97, h4: 0.98, h2: 0.99, h6: 1.05, ph: 1.08, pl: 1.16, tw: 1.21, tt: 1.4, hi: 1.3, td: 1.48, cv: 1.38, pp: 1.27, lo: 1.41, lt: 1.44, st: 1.2, ca: 0.97, bi: 1.2, gl: 2.2, ul: 1.6 };
const DEEP = { tw: 0.13, tt: 0.13, hi: 0.15, td: 0.15, cv: 0.15, pp: 0.16, lo: 0.15, lt: 0.14, st: 0.13, ca: 0.11, bi: 0.17, gl: 0.09, ul: 0.1 };   // fuselage height / length, the small ones
const cache = {};
// {L, body: [[f, u, r]...] tube sections tail to nose, parts: [{k: 'flat'|'pod'|'disc', ...}]}
export function solid(type, { heli = false, airline = false } = {}) {
  const code = PLANES[type] ? type : heli ? 'B407' : airline ? 'A320' : 'C172';
  if (cache[code]) return cache[code];
  const p = PLANES[code], { k, L } = p, parts = [];
  const flat = (tone, ...pts) => parts.push({ k: 'flat', tone, pts });
  const both = (tone, ...pts) => { flat(tone, ...pts); flat(tone, ...pts.map(([f, s, u]) => [f, -s, u])); };
  const pod = (f, s, u, r, len) => { for (const q of s ? [s, -s] : [0]) parts.push({ k: 'pod', a: [f - len, q, u], b: [f, q, u], r }); };
  const disc = (c, r, axis) => parts.push({ k: 'disc', c, r, axis });
  const done = (body) => (cache[code] = { L, body, parts });
  if (k[0] === 'h' && 'smfbt'.includes(k[1])) {
    const r = k === 'hb' ? 0.09 : 0.11;
    if (k === 'ht') { disc([0.3, 0, 0.17], 0.3, 'u'); disc([-0.3, 0, 0.21], 0.3, 'u'); flat(1, [-0.36, 0, 0.05], [-0.24, 0, 0.05], [-0.26, 0, 0.21], [-0.36, 0, 0.21]); return done([[-0.42, 0.03, 0.06], [-0.3, 0, 0.08], [0.34, 0, 0.08], [0.44, -0.01, 0.05]]); }
    disc([0.12, 0, r * 1.75], k === 'hb' ? 0.42 : 0.46, 'u');
    disc([-0.47, 0.03, 0.08], 0.085, 's');
    flat(1, [-0.5, 0, 0.14], [-0.44, 0, 0.14], [-0.38, 0, 0.02], [-0.46, 0, 0]);
    flat(1, [0.07, 0, r * 0.6], [0.17, 0, r * 0.6], [0.14, 0, r * 1.75], [0.1, 0, r * 1.75]);
    both(1, [-0.05, r * 0.8, -r * 1.35], [0.32, r * 0.8, -r * 1.35], [0.32, r * 0.95, -r * 1.35], [-0.05, r * 0.95, -r * 1.35]);
    return done([[-0.48, 0.03, 0.012], [-0.12, 0.02, 0.03], [0, 0, r * 0.9], [0.18, 0, r], [0.31, -0.01, r * 0.8], [0.38, -0.02, r * 0.35]]);
  }
  if (k === 'ba') return done([[-0.02, -0.52, 0.06], [-0.01, -0.42, 0.06], [0, 0.05, 0.42], [0.01, 0.12, 0.44]]);
  if (k === 'gy') { disc([0.05, 0, 0.3], 0.5, 'u'); flat(1, [-0.5, 0, 0.12], [-0.38, 0, 0.12], [-0.34, 0, -0.08], [-0.46, 0, -0.08]); flat(1, [0.02, 0, 0.05], [0.07, 0, 0.05], [0.06, 0, 0.3], [0.04, 0, 0.3]); return done([[-0.4, -0.05, 0.015], [0, -0.03, 0.09], [0.25, -0.03, 0.09], [0.36, -0.05, 0.03]]); }

  const jet = !(k in DEEP), r = (jet ? p.D / L : DEEP[k]) / 2, half = (SPANS[code] || L * (RATIO[k] || 1)) / L / 2;
  const high = /^(h[246]|ph|hi|td|cv|pp|ul|gl)$/.test(k), rear = /^r|^hj/.test(k), prop = /^p[hl]$/.test(k) || k in DEEP;
  const wu = high ? r * 0.92 : -r * 0.55, sweep = !jet || prop ? 0.02 : p.D > 5 || k === 'w2' ? 0.62 * half : 0.5 * half;
  const root = jet ? (prop ? 0.13 : Math.min(0.24, 0.16 + 0.1 * half)) : 0.2, tip = root * (prop ? 0.62 : 0.3), lead = jet ? (rear ? 0.06 : prop ? 0.09 : 0.16) : k === 'ca' ? -0.16 : 0.2, dih = high ? 0 : half * 0.09;
  // the wing, a side at a time; a winglet where it has one
  both(0, [lead, r * 0.6, wu], [lead - sweep, half, wu + dih], [lead - sweep - tip, half, wu + dih], [lead - root - (prop ? 0 : 0.03), r * 0.6, wu]);
  if (p.wl) both(1, [lead - sweep - tip * 0.1, half, wu + dih], [lead - sweep - tip * 0.8, half * 1.01, wu + dih + 0.045], [lead - sweep - tip * 1.1, half * 1.01, wu + dih + 0.045], [lead - sweep - tip, half, wu + dih]);
  if (k === 'bi') both(0, [lead + 0.07, 0, r * 1.5], [lead + 0.07, half, r * 1.5], [lead - 0.1, half, r * 1.5], [lead - 0.1, 0, r * 1.5]);
  // fin and tailplane: on top of the fin for a T
  const fh = jet ? r * 2 * (p.fh || (p.T ? 1.35 : 1.65)) : 0.17, fc = jet ? Math.min(0.19, r * 3.1) : 0.15, ft = fc * (p.T ? 0.62 : 0.4), fs = prop ? 0.04 : fh * 0.62;
  const T = p.T || (/^(lt|tt|ca|gl)$/.test(k) ? 1 : 0), th = T ? r * 0.7 + fh * T : r * 0.35, tb = -0.47 + (T ? -fs * T : 0), ts = Math.min(half * 0.42, jet ? 0.2 : 0.21), tc = jet ? 0.09 : 0.1;
  flat(1, [-0.46 + fc, 0, r * 0.7], [-0.46 - fs + ft, 0, r * 0.7 + fh], [-0.46 - fs, 0, r * 0.7 + fh], [-0.47, 0, r * 0.3]);
  parts[parts.length - 1].fin = 1;
  if (k === 'ca') both(0, [0.4, r * 0.4, 0], [0.38, 0.13, 0], [0.34, 0.13, 0], [0.34, r * 0.4, 0]);
  else both(0, [tb + tc + 0.02, 0, th], [tb + tc * 0.55 - (prop ? 0 : ts * 0.42), ts, th], [tb - (prop ? 0 : ts * 0.42), ts, th], [tb, 0, th]);
  // engines
  const e = (p.e || 0) / L / 2, g = Math.max(half * 0.33, r + e * 1.6), blade = L < 18 ? 0.115 : 0.065;
  const back = (s) => lead - sweep * (s / half);   // the leading edge out there
  if (k === 'w2' || k === 'w3') pod(back(g) + e * 2.7, g, wu - e * 1.2, e, e * 3.4);
  if (k === 'w4') { pod(back(half * 0.36) + e * 1.8, half * 0.36, wu - e * 1.1, e, e * 3.4); pod(back(half * 0.66) + e * 1.8, half * 0.66, wu - e * 0.8, e, e * 3.4); }
  if (/^h[246]$/.test(k)) for (const q of k === 'h2' ? [0.33] : k === 'h4' ? [0.3, 0.55] : [0.25, 0.43, 0.61]) pod(back(half * q) + e * 1.8, half * q, wu - e * 1.2, e, e * 3.6);
  if (k === 'r2' || k === 'r3') pod(-0.18, r + e * 1.15, r * 0.3, e, e * 4.6);
  if (k === 'hj') pod(-0.02, half * 0.3, r * 1.6, e, e * 4.6);
  if (k === 'r3' || k === 'w3') pod(-0.3, 0, r + e * 0.9, e, 0.16);
  if (k === 'ph' || k === 'pl') for (const q of p.n === 4 ? [0.3, 0.58] : [Math.max(0.28, (r + blade * 1.15) / half)]) { const x = lead + (L < 18 ? 0.09 : 0.07); pod(x, half * q, wu + (high ? -r * 0.12 : r * 0.1), r * 0.32, 0.2); disc([x + 0.01, half * q, wu], blade, 'f'); disc([x + 0.01, -half * q, wu], blade, 'f'); }
  if (k === 'tw' || k === 'tt') { pod(lead + 0.1, half * 0.34, wu, r * 0.42, 0.26); for (const q of [1, -1]) disc([lead + 0.11, half * 0.34 * q, wu], 0.105, 'f'); }
  if (/^(hi|td|cv|lo|lt|st|bi|pp)$/.test(k)) disc([0.5, 0, 0], 0.13, 'f');
  if (k === 'pp') disc([-0.14, 0, 0], 0.13, 'f');
  if (k === 'ca') disc([-0.42, 0, 0], 0.12, 'f');
  if (p.hump) parts.push({ k: 'pod', a: [p.hump - 0.52, 0, r * 0.62], b: [0.42, 0, r * 0.5], r: r * 0.66, body: 1 });
  if (p.big) parts.push({ k: 'pod', a: [-0.24, 0, r * 0.95], b: [0.24, 0, r * 0.95], r: r * 1.25, body: 1 });
  if (jet) return done([[-0.5, r * 0.45, r * 0.16], [-0.34, r * 0.2, r * 0.66], [-0.2, 0, r], [0.5 - r * 2.6, 0, r], [0.5 - r * 1.1, -r * 0.08, r * 0.76], [0.5 - r * 0.2, -r * 0.2, r * 0.28]]);
  return done([[-0.5, r * 0.3, r * 0.14], [-0.2, r * 0.15, r * 0.55], [0.02, r * 0.1, r], [0.18, r * 0.05, r], [0.3, -r * 0.1, r * 0.72], [0.47, -r * 0.1, r * 0.55]]);
}
