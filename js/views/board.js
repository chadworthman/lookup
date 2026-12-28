// What the Sky model stands in: a brushed metal ring engraved with the compass, in open air at altitude.
const RAD = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const nums = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), rgb = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 255))).join(' ')})`, mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const OUT = 1.12, DEEP = 0.05;   // the ring's outer edge and its depth, the ground's radius being 1

// deep blue overhead, paling to a band of haze level with the ground
export function backdrop({ x, W, H, P, K, cam, colours, night }) {
  const top = nums(colours.top), mid = nums(colours.mid), low = nums(colours.low);
  const y = clamp((P(0, 0, 0)[1] - K * 0.9 * cam.sp) / H, 0.2, 0.85), haze = mix(low, [206, 224, 232], 0.42 * (1 - night)), g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(mix(top, [12, 28, 60], 0.12))); g.addColorStop(y * 0.45, rgb(mix(top, mid, 0.8))); g.addColorStop(y * 0.85, rgb(mix(mid, haze, 0.7))); g.addColorStop(y, rgb(haze)); g.addColorStop(y + (1 - y) * 0.45, rgb(mix(haze, mid, 0.7))); g.addColorStop(1, rgb(mix(mid, top, 0.5)));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
}

// half a ring lying flat between two radii: the far half goes under the ground, the near half over it
function flat(x, P, K, cam, r0, r1, u, near) {
  const o = P(0, 0, u), a = near ? 0 : Math.PI;
  x.beginPath(); x.ellipse(o[0], o[1], r1 * K, r1 * K * cam.sp, 0, a, a + Math.PI); x.ellipse(o[0], o[1], r0 * K, r0 * K * cam.sp, 0, a + Math.PI, a, true); x.closePath();
}
// the wall below the edge, in slices round the near side; colour(t, across) for each
function wall(x, P, cam, yaw, r, u0, u1, colour, n = 96, r2 = r) {
  for (let i = 0; i < n; i++) {
    const t = (yaw + 90 + 180 * i / n) * RAD, t2 = (yaw + 90 + 180 * (i + 1.35) / n) * RAD, e = Math.sin(t), m = Math.cos(t), a = P(e * r, m * r, u0), b = P(Math.sin(t2) * r, Math.cos(t2) * r, u0), c = P(Math.sin(t2) * r2, Math.cos(t2) * r2, u1), d = P(e * r2, m * r2, u1);
    x.fillStyle = colour(t, e, m); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.lineTo(c[0], c[1]); x.lineTo(d[0], d[1]); x.fill();
  }
}
const line = (x, P, yaw, r, at, n = 90) => { x.beginPath(); for (let i = 0; i <= n; i++) { const t = (yaw + 90 + 180 * i / n) * RAD, p = P(Math.sin(t) * r, Math.cos(t) * r, at(t)); x[i ? 'lineTo' : 'moveTo'](p[0], p[1]); } };

// ground: paints what's inside the ring, between its far half and its near half
export function board({ x, P, K, cam, yaw, phone, paint, facing, ground, sun }) {
  const c = P(0, 0, 0), foot = P(0, 0, -DEEP), sp = Math.max(0.1, cam.sp);
  const shine = (e, n) => sun.k * Math.max(0, e * sun.to[0] + n * sun.to[1]) ** 6;
  if (cam.sp > 0.03) {   // a soft shadow well below it
    x.save(); x.translate(foot[0], foot[1] + K * 0.16); x.scale(1, sp);
    const g = x.createRadialGradient(0, 0, K * OUT * 0.8, 0, 0, K * OUT * 1.25); g.addColorStop(0, 'rgb(8 16 28 / .26)'); g.addColorStop(1, 'rgb(8 16 28 / 0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, K * OUT * 1.25, 0, 7); x.fill(); x.restore();
  }
  const metal = [70, 82, 96];
  wall(x, P, cam, yaw, OUT, 0, -DEEP, (t, e, n) => paint(mix(metal, [172, 190, 204], 0.12 + 0.62 * shine(e, n)), facing(e, n)));
  line(x, P, yaw, OUT, () => -DEEP * 0.55); x.strokeStyle = 'rgb(16 26 38 / .55)'; x.lineWidth = 1.5; x.stroke();
  const top = (near) => {   // brushed round, so the light lies across it in two opposite fans
    flat(x, P, K, cam, 0.998, OUT, 0.0005, near);
    const at = Math.atan2(-(cam.at(sun.to[0], sun.to[1], 0)[1]) || 1, cam.at(sun.to[0], sun.to[1], 0)[0] || 0), g = x.createConicGradient(-at, c[0], c[1]);
    for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, paint(mix([62, 74, 88], [142, 160, 176], 0.12 + 0.6 * (0.35 + 0.65 * sun.k) * Math.abs(Math.cos(i / 16 * Math.PI * 2)) ** 5)));
    x.fillStyle = g; x.fill();
  };
  const marks = (near) => {
    for (let d = 0; d < 360; d += phone ? 10 : 5) {
      const t = d * RAD, e = Math.sin(t), n = Math.cos(t); if ((e * cam.sy + n * cam.cy < 0) !== near) continue;
      const big = d % 30 === 0, r0 = 1 + 0.012, r1 = 1 + (big ? 0.034 : 0.024), a = P(e * r0, n * r0, 0.001), b = P(e * r1, n * r1, 0.001);
      x.strokeStyle = d ? `rgb(240 246 250 / ${big ? 0.95 : 0.5})` : '#ffb468'; x.lineWidth = big ? 1.6 : 1; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
      if (!big || cam.sp < 0.16) continue;
      // the letters and numbers lie on the ring itself, turned to be read from the middle out
      const s = d % 90 ? String(d / 10) : 'NESW'[d / 90]; if (phone && d % 90) continue;
      const r = 1 + 0.076, p = P(e * r, n * r, 0.001), flip = near ? -1 : 1, z = K * (d % 90 ? 0.043 : 0.064) / 100;   // the far side reads upright, and so does the near
      const ux = P(e * r + n * flip, n * r - e * flip, 0.001), uy = P(e * r - e * flip, n * r - n * flip, 0.001);
      x.save(); x.transform((ux[0] - p[0]) / K * z * 1, (ux[1] - p[1]) / K * z, (uy[0] - p[0]) / K * z, (uy[1] - p[1]) / K * z, p[0], p[1]);
      x.font = `${d % 90 ? 600 : 700} 100px Hanken, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = d ? (d % 90 ? '#d6e2ea' : '#fff') : '#ffb468'; x.fillText(s, 0, 6); x.restore();
    }
  };
  top(false); marks(false); ground(); top(true); marks(true);
  for (const [r, s, w] of [[1.002, 'rgb(12 20 32 / .7)', 2], [OUT - 0.002, 'rgb(226 238 246 / .45)', 1]]) { x.beginPath(); x.ellipse(c[0], c[1], r * K, r * K * cam.sp, 0, 0, 7); x.strokeStyle = s; x.lineWidth = w; x.stroke(); }
}
