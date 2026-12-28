// The night sky over a place: the moon (where it is, how much is lit and which side) and the stars. Pure sums, then two painters
// that both Sky views use. The bright stars are the real ones in their real places; the faint ones between are filler.
const RAD = Math.PI / 180, sin = (d) => Math.sin(d * RAD), cos = (d) => Math.cos(d * RAD), days = (ms) => ms / 864e5 - 10957.5;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// from where a thing is in the sky (right ascension and declination, degrees) to where it is from here: east, north, up
export function toward(ra, de, ms, lat, lon) {
  const ha = 280.46062 + 360.98564737 * days(ms) + lon - ra;
  return [-cos(de) * sin(ha), cos(lat) * sin(de) - sin(lat) * cos(de) * cos(ha), sin(lat) * sin(de) + cos(lat) * cos(de) * cos(ha)];
}
const equator = (l, b) => { const e = 23.439, y = sin(l) * cos(e) * cos(b) - sin(b) * sin(e); return [Math.atan2(y, cos(l) * cos(b)) / RAD, Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l)) / RAD]; };

// Good to about a third of a degree (the Astronomical Almanac's short series), a moon's width being half of one
export function moonAt(ms, lat, lon) {
  const d = days(ms), t = d / 36525, g = 357.529 + 0.98560028 * d;
  const l = 218.32 + 481267.881 * t + 6.29 * sin(135 + 477198.87 * t) - 1.27 * sin(259.3 - 413335.36 * t) + 0.66 * sin(235.7 + 890534.22 * t) + 0.21 * sin(269.9 + 954397.74 * t) - 0.19 * sin(357.5 + 35999.05 * t) - 0.11 * sin(186.5 + 966404.03 * t);
  const b = 5.13 * sin(93.3 + 483202.02 * t) + 0.28 * sin(228.2 + 960400.89 * t) - 0.28 * sin(318.3 + 6003.15 * t) - 0.17 * sin(217.6 - 407332.21 * t);
  const sun = 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const far = toward(...equator(l, b), ms, lat, lon), up = far[2] - 0.0166, len = Math.hypot(far[0], far[1], up);   // near enough that standing here, not at the Earth's middle, lowers it by up to a degree
  const to = [far[0] / len, far[1] / len, up / len], lit = (1 - cos(b) * cos(l - sun)) / 2, waxing = sin(l - sun) > 0;
  return { to, el: Math.asin(to[2]) / RAD, lit, waxing };
}
export function phaseText({ lit, waxing }) {
  if (lit > 0.985) return 'Full moon';
  if (lit < 0.015) return 'New moon';
  const p = `${Math.round(lit * 100)}%`;
  if (Math.abs(lit - 0.5) < 0.05) return `${waxing ? 'First' : 'Last'} quarter, ${p}`;
  return `${waxing ? 'Waxing' : 'Waning'} ${lit < 0.5 ? 'crescent' : 'gibbous'}, ${p}`;
}
// the way along the sky from the moon to the sun: its lit side faces there
export const litSide = (moon, sun) => { const k = dot(moon, sun); return sun.map((v, i) => v - k * moon[i]); };
export const starlight = (el) => Math.max(0, Math.min(1, (-5 - el) / 7));   // none until dusk, all by the end of it

// hours, degrees, magnitude; r: a reddish one
const BRIGHT = `6.75 -16.7 -1.5,6.4 -52.7 -.7,14.66 -60.8 -.3,14.26 19.2 0 r,18.62 38.8 0,5.28 46 .1,5.24 -8.2 .1,7.66 5.2 .4,1.63 -57.2 .5,5.92 7.4 .5 r,14.06 -60.4 .6,19.85 8.9 .8,12.44 -63.1 .8,4.6 16.5 .9 r,16.49 -26.4 1 r,13.42 -11.2 1,7.76 28 1.1 r,22.96 -29.6 1.2,20.69 45.3 1.3,12.8 -59.7 1.3,10.14 12 1.4,
6.98 -29 1.5,7.58 31.9 1.6,12.52 -57.1 1.6 r,17.56 -37.1 1.6,5.42 6.3 1.6,5.44 28.6 1.7,9.22 -69.7 1.7,5.6 -1.2 1.7,5.68 -1.9 1.8,12.9 56 1.8,11.06 61.8 1.8 r,3.41 49.9 1.8,7.14 -26.4 1.8,18.4 -34.4 1.8,13.79 49.3 1.9,17.62 -43 1.9,5.99 44.9 1.9,16.81 -69 1.9 r,6.63 16.4 1.9,20.43 -56.7 1.9,2.53 89.3 2,6.38 -18 2,
9.46 -8.7 2 r,2.12 23.5 2 r,18.92 -26.3 2,.73 -18 2,5.53 -.3 2.2,5.8 -9.7 2.1,1.16 35.6 2.1 r,.14 29.1 2.1,2.06 42.3 2.1,14.85 74.2 2.1 r,17.58 12.6 2.1,3.14 41 2.1,11.82 14.6 2.1,.68 56.5 2.2,.15 59.1 2.3,.95 60.7 2.4,1.43 60.2 2.7,1.91 63.7 3.4,20.37 40.3 2.2,19.51 28 3.1,20.77 34 2.5,19.75 45.1 2.9,
11.03 56.4 2.4,11.9 53.7 2.4,12.26 57 3.3,13.4 54.9 2.2,15.58 26.7 2.2,17.94 51.5 2.2 r,21.74 9.9 2.4,23.08 15.2 2.5,23.06 28.1 2.4,.22 15.2 2.8,16 -22.6 2.3,16.09 -19.8 2.6,16.84 -34.3 2.3 r,17.71 -39 2.4,10.33 19.8 2.1,11.24 20.5 2.6,3.04 4.1 2.5 r,15.35 71.8 3,3.79 24.1 2.9,18.98 -29.9 2.6,14.75 27.1 2.4,12.26 -58.7 2.8`
  .split(',').map((s) => { const [h, de, mag, r] = s.trim().split(' '); return [h * 15, +de, +mag, !!r]; });
export const STARS = (() => {
  let s = 90210;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, out = BRIGHT.slice();
  for (let i = 0; i < 800; i++) out.push([rnd() * 360, Math.asin(rnd() * 2 - 1) / RAD, 3.6 + rnd() * 1.8, false]);
  return out;
})();
export const starsAt = (ms, lat, lon) => STARS.map(([ra, de, mag, red]) => ({ to: toward(ra, de, ms, lat, lon), mag, red })).filter((s) => s.to[2] > 0.02);

export function paintStar(x, a, b, { mag, red }, k, big = 1) {
  const r = Math.max(0.55, 1.75 - 0.33 * mag) * big;
  x.globalAlpha = k * Math.max(0.28, Math.min(1, 1.12 - 0.15 * mag)); x.fillStyle = red ? '#ffd3b0' : '#eef4ff';
  if (r < 0.9) x.fillRect(a - r, b - r, 2 * r, 2 * r); else { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
  x.globalAlpha = 1;
}

// angle: which way its lit side faces, on the screen. night 0-1: pale by day, with the unlit part showing only after dark
const SEAS = [[-0.35, -0.38, 0.3], [0.12, -0.42, 0.2], [0.38, -0.18, 0.24], [-0.52, 0.05, 0.32], [0.58, 0.12, 0.17], [-0.22, 0.32, 0.22]];
export function paintMoon(x, cx, cy, r, { lit }, angle, night, k = 1) {
  x.save(); x.translate(cx, cy);
  const g = x.createRadialGradient(0, 0, r * 0.8, 0, 0, r * 5);
  g.addColorStop(0, `rgb(214 226 250 / ${0.34 * lit * night * k})`); g.addColorStop(1, 'rgb(214 226 250 / 0)');
  x.fillStyle = g; x.fillRect(-r * 5, -r * 5, r * 10, r * 10);
  x.globalAlpha = k * night; x.fillStyle = '#35425f'; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  x.globalAlpha = k * (0.6 + 0.4 * night); x.rotate(angle);
  x.beginPath(); x.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); x.ellipse(0, 0, Math.abs(1 - 2 * lit) * r, r, 0, Math.PI / 2, lit > 0.5 ? Math.PI * 1.5 : -Math.PI / 2, lit <= 0.5); x.closePath();
  x.fillStyle = '#f1efe6'; x.fill(); x.clip(); x.rotate(-angle);
  for (const [a, b, z] of SEAS) { const s = x.createRadialGradient(a * r, b * r, 0, a * r, b * r, z * r); s.addColorStop(0, '#8f96a6b0'); s.addColorStop(0.6, '#8f96a670'); s.addColorStop(1, '#8f96a600'); x.fillStyle = s; x.fillRect(-r, -r, 2 * r, 2 * r); }
  x.restore();
}
