// Airline colours for the model view, by ICAO code: fuselage; fin, or its lower and upper halves; engines. From memory of
// each airline's current scheme, simplified to what shows on a small model. Any other airline takes its fin from its logo.
const T = `AAL d3d8dc 1f4f8f/b8242f d3d8dc
ACA f6f6f4 1b1b1d 1b1b1d
ROU f6f6f4 8f1d2c 8f1d2c
JZA f6f6f4 1b1b1d f6f6f4
AFL e2e6ea 1d3f8a 1d3f8a
AFR f6f6f4 1c2f6b/c8283a f6f6f4
AIC f6f1ea 9c1d35/d9a441 f6f1ea
AMX f6f6f4 14285a f6f6f4
ANA f6f6f4 1c3f94 f6f6f4
ASA f6f6f4 0b2f55/1c8c8a f6f6f4
AUA f6f6f4 d8232a f6f6f4
AVA f6f6f4 d6232b d6232b
BAW f6f6f4 1c2f63/b8242f 1c2f63
BCS f2c230 f2c230/cc2229 f2c230
BOX f2c230 f2c230/cc2229 f2c230
DHK f2c230 f2c230/cc2229 f2c230
CJT f6f6f4 1b1b1d/c62630 f6f6f4
CCA f6f6f4 c8232c f6f6f4
CES f6f6f4 1d3a7a/c8232c f6f6f4
CFG f6f6f4 e8a93a f6f6f4
CMP f6f6f4 14438a f6f6f4
CPA f6f6f4 0f5f5c f6f6f4
CSN f6f6f4 1c6fb5/c8232c f6f6f4
DAL f6f6f4 14284f/c01933 14284f
DLH f6f6f4 0a1d4d f6f6f4
EIN f6f6f4 0d7a6f 0d7a6f
ETD e6ddcc b8945a e6ddcc
EWG f6f6f4 a01f56 f6f6f4
EXS dfe2e6 d2232a dfe2e6
EZY f6f6f4 f26a1b f26a1b
FDX f6f6f4 4b2a86 f6f6f4
FFT f6f6f4 0f7a45 f6f6f4
FIN f6f6f4 14235c f6f6f4
FLE f6f6f4 a5cf3c 1b1b1d
GTI f6f6f4 16305f/d2a63c f6f6f4
HAL f6f6f4 5a2a82/c2347e f6f6f4
IBE f6f6f4 c8202f/f2b233 f6f6f4
ICE f6f6f4 11265a/f0b92f 11265a
JAL f6f6f4 c8202f f6f6f4
JBU f6f6f4 123a7c 123a7c
KAL 8fc6e6 8fc6e6/1d3c8c dfe6ea
KLM 45a9dd f6f6f4/45a9dd 45a9dd
LAN f6f6f4 1c1f5c/d32a4a f6f6f4
LOT f6f6f4 14305f f6f6f4
NAX f6f6f4 d2232a f6f6f4
NKS f3d92b f3d92b/1b1b1d f3d92b
POE f6f6f4 16293f f6f6f4
QFA f6f6f4 d2141f f6f6f4
QTR dcdfe3 6a1738 dcdfe3
RYR f6f6f4 12316f/edc23a f6f6f4
SAS e9edf0 12286a e9edf0
SCX f6f6f4 15325f/ee7a28 15325f
SIA f6f6f4 14285a/d9a63f f6f6f4
SVA f0ede4 1e6b4c f0ede4
SWA 2f4eb2 2f4eb2/e8a72c 2f4eb2
SWG f6f6f4 f07a22 f07a22
SWR f6f6f4 d8232a f6f6f4
TAP f6f6f4 1d7a45/cc2a30 f6f6f4
THY f6f6f4 c8202f f6f6f4
TOM bcdcf0 1c5fa8 1c5fa8
TSC f6f6f4 1c6fb5 1c6fb5
UAE f6f6f4 1d7a45/c8202f f6f6f4
UAL f6f6f4 16409a 16409a
UPS f6f6f4 4a2f20/e0a02a f6f6f4
VIR f1f1f3 c81f33 c81f33
VLG f6f6f4 f2cb2f f6f6f4
VOI f6f6f4 2a2a30 f6f6f4
WJA f6f6f4 17375e/1e9c97 17375e
WZZ f6f6f4 c6187e/5a2a82 f6f6f4`;
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
export const LIVERIES = Object.fromEntries(T.split('\n').map((l) => { const [k, body, fin, pods] = l.split(' '); return [k, { body: rgb(body), fin: fin.split('/').map(rgb), pods: rgb(pods) }]; }));

// The strongest colour in some RGBA pixels, by hue; a logo that's all black gives near black, one with nothing in it null
export function mainColour(d) {
  const bins = Array.from({ length: 18 }, () => [0, 0, 0, 0]);
  let dark = 0, seen = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo;
    seen++;
    if (hi < 70) dark++;
    if (c < 45) continue;
    const h = hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4, bin = bins[Math.floor(h * 3) % 18];
    bin[0] += r * c; bin[1] += g * c; bin[2] += b * c; bin[3] += c;
  }
  const top = bins.reduce((a, b) => (b[3] > a[3] ? b : a));
  if (top[3] > seen * 3) return top.slice(0, 3).map((v) => Math.round(v / top[3]));
  return dark > seen * 0.12 ? [34, 36, 42] : null;
}
const read = new Map();
// {body, fin: [lower, upper?], pods} or null: unknown, or its logo hasn't loaded yet
export function livery(code, img) {
  if (LIVERIES[code]) return LIVERIES[code];
  if (!img) return null;
  if (!read.has(code)) {
    let c = null;
    try { const cv = document.createElement('canvas'), q = cv.getContext('2d', { willReadFrequently: true }); cv.width = cv.height = 32; q.drawImage(img, 0, 0, 32, 32); c = mainColour(q.getImageData(0, 0, 32, 32).data); } catch { /* unreadable */ }
    read.set(code, c && { body: [246, 246, 244], fin: [c], pods: [246, 246, 244] });
  }
  return read.get(code);
}
