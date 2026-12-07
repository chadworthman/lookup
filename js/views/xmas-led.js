// The LED Christmas village: a 128x64 dot picture (northern lights, two snowy houses with lights, a pine, a walking reindeer, a
// waving elf, "Merry Christmas!" gliding across the sky), drawn on its own canvas 10 times a second.
// mountXmasLed(box, { msgAt }) -> { unmount() }. Used by /christmasdisplay/ and as the wall's seasonal interlude.
import { glyph, ADVANCE } from '../font.js';
// An LED dot panel like the cards': W x H dots, unlit dots faint, lit ones with a soft glow. Each scene draws into a frame
// (dot -> [r, g, b]) 10 times a second, on a fixed beat: time is counted in whole frames, and whatever slides across moves a whole
// number of dots each frame (the message 1, the reindeer 1 every other), so nothing judders 1-1-2 on its way. Cheap enough for a Raspberry Pi: the frame is one 128x64 image
// scaled up sharp, under a grille drawn once (the background, with round holes for the dots, a little see-through between them for
// the glow): two image draws a frame, not 8,000 circles.
const FPS = 10, W = 128, H = 64, BG = '#0b0c0e', UNLIT = '#17191c';
let cv = null, x = null, MSG_AT = 4;   // the canvas being drawn; seconds before the first message
// the frame: each dot's colour and whether it's lit, in typed arrays (no garbage per dot)
const RGB = new Uint8ClampedArray(W * H * 3), LIT = new Uint8Array(W * H);
const frame = {
  has: (i) => LIT[i] === 1,
  get: (i) => (LIT[i] ? [RGB[i * 3], RGB[i * 3 + 1], RGB[i * 3 + 2]] : undefined),
  set: (i, c) => { LIT[i] = 1; RGB[i * 3] = c[0]; RGB[i * 3 + 1] = c[1]; RGB[i * 3 + 2] = c[2]; },
  clear: () => LIT.fill(0),
};
const UNLIT_RGB = [0x17, 0x19, 0x1c];
let sm = null, img = null, grille = null;   // the 128x64 image; the grille at the screen's size
const key = (cx, cy) => cy * W + cx;
const set = (cx, cy, rgb) => { cx = Math.round(cx); cy = Math.round(cy); if (cx >= 0 && cx < W && cy >= 0 && cy < H) frame.set(key(cx, cy), rgb); };
const dim = ([r, g, b], k) => [r * k | 0, g * k | 0, b * k | 0];
const lerp = (a, b, k) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k | 0);

function paint() {
  const r = cv.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2560 / Math.max(1, r.width));   // never wider than 2560 px
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (!sm) { sm = document.createElement('canvas'); sm.width = W; sm.height = H; img = sm.getContext('2d').createImageData(W, H); }
  if (cv.width !== w || cv.height !== h || !grille) {
    cv.width = w; cv.height = h;
    const pt = w / W, rad = pt * 0.36;
    grille = document.createElement('canvas'); grille.width = w; grille.height = h;
    const g = grille.getContext('2d');
    g.fillStyle = BG; g.globalAlpha = 0.86; g.fillRect(0, 0, w, h);   // between the dots: mostly background, a hint of the colour (the glow)
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.beginPath();
    for (let cy = 0; cy < H; cy++) for (let cx = 0; cx < W; cx++) { const px = (cx + .5) * pt, py = (cy + .5) * pt; g.moveTo(px + rad, py); g.arc(px, py, rad, 0, 7); }
    g.fill();
  }
  const d = img.data;
  for (let i = 0; i < W * H; i++) {
    const o = i * 4;
    if (LIT[i]) { d[o] = RGB[i * 3]; d[o + 1] = RGB[i * 3 + 1]; d[o + 2] = RGB[i * 3 + 2]; } else { d[o] = UNLIT_RGB[0]; d[o + 1] = UNLIT_RGB[1]; d[o + 2] = UNLIT_RGB[2]; }
    d[o + 3] = 255;
  }
  sm.getContext('2d').putImageData(img, 0, 0);
  x.imageSmoothingEnabled = false; x.drawImage(sm, 0, 0, w, h);
  x.drawImage(grille, 0, 0);
}

// a few shared pieces
const rnd = (s) => { const v = Math.sin(s * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };   // steady noise
function snow(t, n, speed, bright = 1) {
  for (let i = 0; i < n; i++) {
    const sp = speed * (0.6 + rnd(i) * 0.8), y = (rnd(i + 50) * H + t * sp) % (H + 4) - 2;
    const xx = (rnd(i + 99) * W + Math.sin(t * 0.6 + i) * 2.5 + W) % W;
    const k = (0.55 + rnd(i + 7) * 0.45) * bright;
    set(xx, y, dim([235, 240, 255], k));
  }
}
function stars(t, n, top = 0.45) {
  for (let i = 0; i < n; i++) { const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (0.8 + rnd(i) * 1.2) + i * 3)); set(rnd(i + 3) * W, rnd(i + 17) * H * top, dim([255, 244, 214], tw)); }
}
function ground(y0, bumps) {
  for (let cx = 0; cx < W; cx++) {
    const top = y0 + Math.round(Math.sin(cx / 13 + bumps) * 1.6 + Math.sin(cx / 5.3) * 0.6);
    for (let cy = top; cy < H; cy++) set(cx, cy, cy === top ? [236, 242, 252] : (cx + cy) % 3 ? [196, 206, 224] : [170, 182, 204]);
  }
}
const STAR = ['.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '..###.###..', '.###...###.', '.##.....##.'];
function star5(cx, cy, rgb) { STAR.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch === '#') set(cx - 5 + xx, cy + yy, rgb); })); }

// a wreath centred on (cx, cy), the ring between radii R1 and R2 (dots), the bow at the bottom
function wreath(t, cx, cy, R1, R2) {
  for (let yy = -R2; yy <= R2; yy++) for (let xx = -R2; xx <= R2; xx++) {
    const a = Math.atan2(yy, xx), d = Math.hypot(xx, yy);
    // a needly edge: the radii wobble with the angle
    const outer = R2 - 0.8 + 0.8 * Math.sin(a * 26 + 1), inner = R1 + 0.6 * Math.sin(a * 20);
    if (d > outer || d < inner) continue;
    const n = rnd(xx * 31 + yy * 17), k = (d - inner) / (outer - inner);
    if (d > outer - 1 || d < inner + 1) { set(cx + xx, cy + yy, [26, 92, 48]); continue; }
    set(cx + xx, cy + yy, n < 0.22 ? [40, 128, 66] : lerp([86, 206, 110], [40, 144, 74], Math.abs(k - 0.4) + n * 0.3));
  }
  // berries in threes
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + 0.35, r = (R1 + R2) / 2 + (i % 2 ? 1 : -1) * (R2 - R1) / 4;
    const bx = cx + Math.cos(a) * r, by = cy + Math.sin(a) * r;
    if (by > cy + R2 * 0.56) continue;   // the bow is there
    for (const [dx, dy] of [[0, 0], [1, 1], [-1, 1]]) set(bx + dx, by + dy, [220, 40, 44]);
  }
  // lights round the ring
  const LC = [[255, 200, 60], [255, 70, 60], [80, 150, 255], [255, 255, 235]];
  const NL = Math.round(R2 * 2.6);
  for (let i = 0; i < NL; i++) {
    const a = i / NL * Math.PI * 2, r = (R1 + R2) / 2 + Math.sin(i * 2.7) * (R2 - R1) * 0.38;
    const bx = cx + Math.cos(a) * r, by = cy + Math.sin(a) * r;
    if (by > cy + R2 * 0.6 && Math.abs(bx - cx) < 9) continue;
    set(bx, by, dim(LC[i % LC.length], 0.78 + 0.22 * Math.sin(t * 0.8 + i * 1.9)));
  }
  // the bow: two loops, a knot, two tails
  const BIG = [
    '.rrr.......rrr.',
    'rrrrrr...rrrrrr',
    'rrRrrrr.rrrrRrr',
    'rrrRrrRRRrrRrrr',
    'rrrrrrRRRrrrrrr',
    'rrrrrr.R.rrrrrr',
    '.rrrr.rrr.rrrr.',
    '......r.r......',
    '.....rr.rr.....',
    '....rr...rr....',
    '...rrr...rrr...',
  ], SMALL = [
    '.rr...rr.',
    'rrrr.rrrr',
    'rrrrRrrrr',
    '.rr.R.rr.',
    '...r.r...',
    '..rr.rr..',
  ];
  const BOW = R2 >= 16 ? BIG : SMALL, bw = BOW[0].length >> 1;
  BOW.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch !== '.') set(cx - bw + xx, cy + R2 - (R2 >= 16 ? 6 : 3) + yy, ch === 'R' ? [150, 22, 26] : [222, 44, 48]); }));
}


// ---- wallpapers for the wreath: each paints one dot; a white chair rail and wainscot run along the bottom for all of them
const MOTIF = ['....#....', '...#.#...', '..#...#..', '.#..#..#.', '#..###..#', '.#..#..#.', '..#...#..', '...#.#...', '....#....'];
const FLAKE = ['..#.#..', '#..#..#', '.#.#.#.', '..###..', '.#.#.#.', '#..#..#', '..#.#..'];
const PAPERS = {
  // teal with a gold diamond-and-dot motif on a half-drop repeat
  'Diamonds': (xx, yy) => {
    const tx = Math.floor(xx / 14), ox = xx - tx * 14 - 2, oy = ((yy + (tx % 2) * 8) % 16) - 3;
    if (ox >= 0 && ox < 9 && oy >= 0 && oy < 9 && MOTIF[oy][ox] === '#') return [176, 146, 84];
    if ((xx % 14 === 9 || xx % 14 === 10) && (yy + (tx % 2) * 8) % 16 === 13) return [120, 102, 64];
    return [34, 62, 70];
  },
  // Regency stripes: wide burgundy and cream bands, a fine gold line at each edge
  'Stripes': (xx) => {
    const k = xx % 16;
    if (k === 0 || k === 8) return [196, 160, 90];
    return k < 8 ? [116, 34, 44] : [214, 204, 178];
  },
  // a Christmas tartan: red ground, wide dark-green and narrow navy bands both ways, a thin gold overcheck
  'Tartan': (xx, yy) => {
    const band = (v) => { const k = v % 24; return k < 7 ? 'g' : k === 12 || k === 13 ? 'n' : k === 18 ? 'y' : ''; };
    const a = band(xx), b = band(yy + 5);
    if (a === 'y' || b === 'y') return (a === 'y') === (b === 'y') ? [214, 176, 80] : [184, 140, 70];
    const C = { g: [26, 74, 44], n: [26, 34, 70], '': [150, 30, 36] };
    const ca = C[a], cb = C[b];
    return a && b ? lerp(ca, cb, 0.5).map((v) => v * 0.8 | 0) : a ? lerp(ca, C[''], 0.35) : b ? lerp(cb, C[''], 0.35) : C[''];
  },
  // slate blue scattered with small white snowflakes, two sizes, on a staggered grid
  'Snowflakes': (xx, yy) => {
    const tx = Math.floor(xx / 18), ty = Math.floor((yy + (tx % 2) * 9) / 18);
    const ox = xx - tx * 18 - 5, oy = (yy + (tx % 2) * 9) - ty * 18 - 5;
    if ((tx + ty) % 2 === 0) { if (ox >= 0 && ox < 7 && oy >= 0 && oy < 7 && FLAKE[oy][ox] === '#') return [226, 232, 244]; }
    else if ((ox === 3 && Math.abs(oy - 3) <= 1) || (oy === 3 && Math.abs(ox - 3) <= 1)) return [168, 182, 210];
    return [48, 64, 100];
  },
  // a natural fieldstone wall: rounded stones of irregular size and shape (cells around jittered points), each its own grey,
  // brown or bluish tone, domed (lighter toward its top left), set in dark mortar
  'Stone': (() => {
    const G = 18, seeds = new Map();
    const seed = (gx, gy) => {
      const k = gx * 1000 + gy;
      if (!seeds.has(k)) seeds.set(k, [gx * G + 2 + rnd(k * 3.1) * (G - 4), gy * G * 0.85 + 2 + rnd(k * 7.3) * (G * 0.85 - 4), rnd(k * 11.7), rnd(k * 5.9)]);
      return seeds.get(k);
    };
    const TONES = [[150, 146, 138], [136, 126, 112], [164, 152, 132], [122, 126, 132], [176, 166, 150], [112, 104, 96]];
    return (xx, yy) => {
      const gx = Math.floor(xx / G), gy = Math.floor(yy / (G * 0.85));
      let d1 = 1e9, d2 = 1e9, best = null;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const s0 = seed(gx + i, gy + j), d = Math.hypot((xx - s0[0]) * (0.8 + s0[3] * 0.4), yy - s0[1]);
        if (d < d1) { d2 = d1; d1 = d; best = s0; } else if (d < d2) d2 = d;
      }
      if (d2 - d1 < 2) return [44, 40, 36];   // mortar between stones
      const base = TONES[Math.floor(best[2] * TONES.length)];
      const dome = Math.max(0.8, 1.14 - d1 / 20 - ((xx - best[0]) + (yy - best[1])) * 0.013);
      const speck = rnd(xx * 17 + yy * 29) < 0.1 ? 0.85 : 1;
      return dim(base, Math.min(1.25, dome * speck));
    };
  })(),
  // white with a light blue pattern: small pale-blue sprigs on a wide half-drop grid, a faint dot between them
  'Delft': (() => {
    const SPRIG = ['..#..', '.#.#.', '#.#.#', '.#.#.', '..#..'];
    return (xx, yy) => {
      const tx = Math.floor(xx / 18), oy = (yy + (tx % 2) * 9) % 18, ox = xx % 18;
      if (ox >= 6 && ox < 11 && oy >= 6 && oy < 11 && SPRIG[oy - 6][ox - 6] === '#') return [120, 150, 206];
      if (ox === 17 && oy === 17) return [178, 194, 226];
      return [234, 236, 242];
    };
  })(),
};
const wallpapered = (paper) => (t) => {
  const P = PAPERS[paper];
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++)
    set(xx, yy, yy >= 54 && paper !== 'Stone' ? (yy === 54 ? [236, 234, 226] : yy === 55 ? [180, 178, 172] : xx % 21 === 0 ? [176, 174, 168] : [214, 212, 204]) : P(xx, yy));
  for (let yy = 0; yy < 4; yy++) set(64, yy, [200, 40, 44]);   // the ribbon it hangs from
  wreath(t, 64, 29, 13, 25);
};


// a reindeer, side on, facing left: antlers, a red nose, a cream throat and belly, a white tail; two leg frames for walking
const DEER = [
  '..a...a...............',
  '..a.a.a.a.............',
  '...aaaaa..............',
  '....aaa...............',
  '....aa................',
  '...dddd...............',
  '.rddedd...............',
  'rddddDd...............',
  '...bddd..ddddddddd....',
  '....bdddddddddddddddw.',
  '....bbddddddddddddddww',
  '.....bbdddddddddddddd.',
  '......bbbbbdddddddddd.',
];
const LEGS = [[
  '.......dd.dd....dd.dd.',
  '.......dd.dd....dd.dd.',
  '.......d..d.....d..d..',
  '.......d..d.....d..d..',
  '.......k..k.....k..k..',
], [
  '.......dd..dd..dd..dd.',
  '......dd....dd.dd...d.',
  '......d.....d..d....d.',
  '.....d.......dd.....d.',
  '.....k.......k......k.',
]];
const DEER_C = { d: [132, 84, 46], D: [96, 60, 32], b: [216, 198, 162], a: [200, 172, 122], k: [34, 28, 24], e: [16, 16, 16], w: [240, 240, 240] };
// draws a sprite (rows of colour keys, '.' clear) with a dark outline round it, so it reads on any background
function sprite(rows, C, x0, y0, glow = {}) {
  const at = (xx, yy) => (rows[yy] && rows[yy][xx]) || '.';
  const wd = Math.max(...rows.map((r) => r.length));
  for (let yy = -1; yy <= rows.length; yy++) for (let xx = -1; xx <= wd; xx++)
    if (at(xx, yy) === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(xx + dx, yy + dy) !== '.')) set(x0 + xx, y0 + yy, [40, 28, 22]);
  rows.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch !== '.') set(x0 + xx, y0 + yy, glow[ch] || C[ch]); }));
}
function reindeer(t, x0, y0) {
  sprite(DEER.concat(LEGS[Math.floor(t * 2.2) % 2]), DEER_C, x0, y0, { r: dim([255, 60, 50], 0.75 + 0.25 * Math.sin(t * 3)) });
}
// an elf: a green pointed hat with a white bobble and trim, pointed ears, a red tunic, a belt with a gold buckle, striped legs,
// curly-toed shoes; it waves one arm
const ELF = [
  '........gw.',
  '.......gg..',
  '......ggg..',
  '.....gggg..',
  '....ggggg..',
  '..wwwwwww..',
  '..ppppppp..',
  '.ppkpppkpp.',
  '..ppqppqp..',
  '...ppmpp...',
  '..RRRRRRR..',
  '.pRRRRRRRp.',
  '..RRRRRRR..',
  '..kkkyykk..',
  '..RRRRRRR..',
  '...rw.wr...',
  '...wr.rw...',
  '.kkk...kkk.',
];
const ELF_UP = { 11: '.pRRRRRRR..', 10: '..RRRRRRRR.', 9: '...ppmpp.Rp', 8: '..ppqppqp.R' };
const ELF_C = { g: [96, 214, 104], w: [240, 240, 240], p: [238, 194, 160], k: [30, 26, 24], q: [232, 128, 132], m: [190, 70, 70], R: [210, 44, 44], y: [236, 196, 80], r: [210, 44, 44] };
function elf(t, x0, y0) {
  const up = Math.floor(t * 1.4) % 2;
  sprite(ELF.map((row, i) => (up && ELF_UP[i]) || row), ELF_C, x0, y0);
}


// a house: siding with corner boards, a low roof under thick snow with icicles, a round attic window, four framed windows with
// glazing bars, shutters and snowy window boxes, a framed door with a knob and a small wreath, a step, a brick chimney with smoke,
// lights along the eave and up the roof edges
function house(t, x0, w, wall, door, bulb) {
  const base = 52, top = 30, mid = x0 + (w >> 1);
  for (let yy = top; yy < base; yy++) for (let xx = x0; xx < x0 + w; xx++)
    set(xx, yy, xx === x0 || xx === x0 + w - 1 ? dim(wall, 1.15) : (yy - top) % 3 === 2 ? dim(wall, 0.72) : dim(wall, 0.9));
  // roof: each row in by two dots a side, so it's low; all snow, shaded, the eave row a touch blue
  const rows = (w >> 2) + 3, roofY = (i) => top - 1 - i, left = (i) => x0 - 3 + 2 * i, right = (i) => x0 + w + 2 - 2 * i;
  for (let i = 0; i < rows; i++) for (let xx = left(i); xx <= right(i); xx++)
    set(xx, roofY(i), i === 0 ? [188, 202, 226] : xx <= left(i) + 1 || i === rows - 1 ? [244, 248, 255] : (xx + i) % 7 === 0 ? [208, 218, 236] : [226, 232, 246]);
  // icicles under the eave
  for (let xx = left(0) + 1; xx < right(0); xx += 3) { const l = 1 + (rnd(xx) * 3 | 0); for (let k = 0; k < l; k++) set(xx, top + k, [196, 226, 252]); }
  // round attic window in the gable
  const ay = roofY(4);
  for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) { const d = Math.hypot(xx, yy); if (d <= 2.4) set(mid + xx, ay + yy, d > 1.5 ? [236, 236, 232] : dim([255, 200, 100], 0.85)); }
  // windows: white frame, warm panes with a cross of glazing bars, dark shutters, a snowy box below
  const win = (wx) => {
    const wy = top + 5, lit = 0.8 + 0.2 * Math.sin(t * 1.3 + wx * 0.7);
    for (let yy = wy; yy < wy + 9; yy++) for (let xx = wx; xx < wx + 8; xx++) {
      const frame = yy === wy || yy === wy + 8 || xx === wx || xx === wx + 7, bar = xx === wx + 3 || xx === wx + 4 ? false : false;
      set(xx, yy, frame || yy === wy + 4 || xx === wx + 4 ? [238, 236, 228] : dim([255, 196, 96], lit * (yy < wy + 4 ? 1 : 0.88)));
    }
    for (let yy = wy; yy < wy + 9; yy++) for (const xx of [wx - 2, wx - 1, wx + 8, wx + 9]) set(xx, yy, (yy - wy) % 3 === 1 ? dim(door, 0.7) : door);
    for (let xx = wx - 1; xx < wx + 9; xx++) { set(xx, wy + 9, [120, 76, 44]); set(xx, wy + 10, [120, 76, 44]); set(xx, wy + 8 + 1 - 1, [238, 236, 228]); }
    for (let xx = wx - 1; xx < wx + 9; xx++) set(xx, wy + 9, [236, 242, 252]);   // snow on the box
  };
  win(x0 + 4); win(x0 + w - 12);
  // door: white frame, panels, a gold knob, a small wreath with a red bow; a stone step below
  const dx = mid - 4, dy = top + 8;
  for (let yy = dy; yy < base; yy++) for (let xx = dx; xx < dx + 9; xx++) {
    const frame = xx === dx || xx === dx + 8 || yy === dy;
    set(xx, yy, frame ? [238, 236, 228] : (xx === dx + 2 || xx === dx + 6) && yy > dy + 8 && yy < base - 2 ? dim(door, 0.75) : door);
  }
  set(dx + 6, dy + 8, [236, 196, 80]); set(dx + 6, dy + 9, [200, 160, 60]);
  for (let a = 0; a < 12; a++) set(mid + Math.round(Math.cos(a / 12 * 6.283) * 2.2), dy + 5 + Math.round(Math.sin(a / 12 * 6.283) * 2.2), [60, 170, 80]);
  set(mid, dy + 7, [230, 50, 50]); set(mid - 1, dy + 8, [230, 50, 50]); set(mid + 1, dy + 8, [230, 50, 50]);
  for (let xx = dx - 1; xx < dx + 10; xx++) { set(xx, base, [150, 150, 156]); set(xx, base + 1, [120, 120, 126]); }
  // brick chimney on the right slope, sitting on the roof, smoke drifting up
  const cx = x0 + w - 11, surf = (xx) => roofY(Math.floor((x0 + w + 2 - xx) / 2)), ct = surf(cx) - 5;
  for (let xx = cx; xx < cx + 5; xx++) for (let yy = ct; yy <= surf(xx); yy++)
    set(xx, yy, yy === ct ? [236, 242, 252] : yy === ct + 1 ? [150, 70, 52] : (yy % 3 === 0 || (xx + (yy % 6 < 3 ? 0 : 2)) % 4 === 0) ? [90, 50, 40] : [150, 70, 52]);
  for (let i = 0; i < 8; i++) { const age = (t * 1.5 + i * 1.2 + x0) % 10; if (age < 6) set(cx + 2 + Math.sin(age * 0.8 + x0) * 2 + age * 0.7, ct - 1 - age * 1.8, dim([200, 204, 218], 0.95 - age / 9)); }
  // lights: along the eave, then up both roof edges
  for (let xx = left(0); xx <= right(0); xx += 2) bulb(xx, roofY(0) + 1);
  for (let i = 1; i < rows; i++) { bulb(left(i) - 1, roofY(i)); bulb(right(i) + 1, roofY(i)); }
}



// the snowy village at dusk (aurora false: an evening sky, the moon) or at night under the northern lights
function village(t, aurora) {
  // an evening sky: deep blue overhead, through violet, to a warm glow on the horizon
  const SKY = aurora ? [[0, [6, 10, 30]], [30, [12, 22, 52]], [50, [24, 46, 72]]] : [[0, [20, 28, 70]], [22, [52, 50, 112]], [38, [124, 76, 120]], [50, [226, 132, 90]]];
  for (let yy = 0; yy < 52; yy++) {
    let k = 0; while (k < SKY.length - 2 && yy > SKY[k + 1][0]) k++;
    const [y0, c0] = SKY[k], [y1, c1] = SKY[k + 1], c = lerp(c0, c1, Math.min(1, Math.max(0, (yy - y0) / (y1 - y0))));
    for (let xx = 0; xx < W; xx++) set(xx, yy, c);
  }
  // the aurora: curtains whose lower edge waves slowly along the sky, bright green at the edge fading up through teal to violet,
  // with fine vertical rays that drift
  if (aurora) for (let xx = 0; xx < W; xx++) {
    const edge = 26 + 6 * Math.sin(xx * 0.045 + t * 0.12) + 3 * Math.sin(xx * 0.11 - t * 0.09);
    const ray = 0.55 + 0.45 * Math.sin(xx * 0.8 + t * 0.2) * Math.sin(xx * 0.23 - t * 0.12);
    const len = 16 + 6 * Math.sin(xx * 0.07 + t * 0.1);
    for (let yy = Math.max(0, Math.floor(edge - len)); yy <= edge + 2 && yy < 50; yy++) {
      const k = Math.min(1, Math.max(0, (edge - yy) / len)), a = Math.max(0, ray * (1 - k) ** 1.3 * Math.max(0, Math.min(1, 0.3 + (edge - yy) / 6)));   // the lower edge fades in over five dots
      const col = k < 0.35 ? lerp([90, 255, 160], [40, 200, 170], k / 0.35) : lerp([40, 200, 170], [150, 80, 210], (k - 0.35) / 0.65);
      const i = key(xx, yy), base = frame.get(i) || [0, 0, 0];
      frame.set(i, lerp(base, col, Math.min(1, a * 1.3)));
    }
  }
  stars(t, aurora ? 40 : 30, aurora ? 0.6 : 0.38);
  if (!aurora) for (let yy = -7; yy <= 7; yy++) for (let xx = -7; xx <= 7; xx++) if (Math.hypot(xx, yy) <= 6.5 && Math.hypot(xx - 3, yy - 2) > 5.5) set(108 + xx, 12 + yy, [255, 236, 170]);
  snow(t, 12, 2.2, 0.85);
  ground(50, 1.3);
  // every 35 s, "Merry Christmas!" glides across the sky in the cards' 5x7 letters, dressed up: gilded (pale gold at the top to
  // deep gold at the bottom), a soft shadow, the letters bobbing in a gentle wave, a white glint running along them and a few
  // sparkles trailing behind
  const MSG = 'Merry Christmas!', ph = (t - MSG_AT) % 35, len = MSG.length * ADVANCE;
  if (t > MSG_AT && ph < (W + len + 12) / FPS) {
    const x0 = W - Math.round(ph * FPS), glint = Math.round(t * FPS) % (len + 30) - 10;   // one dot a frame
    [...MSG].forEach((ch, i) => {
      const bob = Math.round(Math.sin(t * 2.2 - i * 0.55) * 1.2), lx = x0 + i * ADVANCE;
      glyph(ch).forEach((col, gx) => { for (let bit = 0; bit < 8; bit++) if (col >> bit & 1) {
        const xx = lx + gx, yy = 4 + bit + bob, near = Math.abs(i * ADVANCE + gx - glint);
        set(xx + 1, yy + 1, [10, 12, 28]);
        const gold = lerp([255, 238, 160], [208, 136, 40], bit / 7);
        set(xx, yy, near < 2 ? lerp(gold, [255, 255, 255], 1 - near / 2) : gold);
      } });
    });
    for (let k = 0; k < 5; k++) {   // sparkles trailing behind the last letter
      const sx = x0 + len + 3 + k * 4 + Math.round(rnd(k + Math.floor(t * 3)) * 3), sy = 4 + Math.round(rnd(k * 7 + Math.floor(t * 3)) * 8);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 5 + k * 1.7));
      set(sx, sy, dim([255, 240, 190], tw));
      if (tw > 0.8) { set(sx + 1, sy, dim([255, 230, 160], 0.5)); set(sx - 1, sy, dim([255, 230, 160], 0.5)); set(sx, sy + 1, dim([255, 230, 160], 0.5)); set(sx, sy - 1, dim([255, 230, 160], 0.5)); }
    }
  }
  // two houses, big enough for detail
  const LC = [[255, 70, 60], [80, 220, 110], [255, 200, 60], [80, 150, 255], [255, 110, 210]];
  let n = 0;
  const bulb = (bx, by) => { set(bx, by, dim(LC[n % LC.length], 0.8 + 0.2 * Math.sin(t * 0.9 + n * 2.3))); n++; };
  house(t, 5, 44, [168, 56, 46], [40, 96, 62], bulb);
  house(t, 80, 42, [70, 112, 156], [176, 40, 40], bulb);
  // one tall pine between them, two small ones at the edges, each with snow on its tips and lights wound round
  const pine = (px, top, h) => {
    for (let i = 0; i < h; i++) { const r = Math.floor(i * 0.42) + 1 - (i % 4 === 0 && i ? 1 : 0); for (let xx = -r; xx <= r; xx++) set(px + xx, top + i, i % 4 === 0 && Math.abs(xx) === r ? [236, 242, 252] : xx < 0 ? [36, 116, 64] : [26, 92, 52]); }
    set(px, top + h, [96, 62, 34]); set(px, top + h + 1, [96, 62, 34]);
    for (let i = 3; i < h; i += 3) { const r = Math.floor(i * 0.42); bulb(px - r + 1, top + i); bulb(px + r - 1, top + i + 1); }
  };
  pine(64, 22, 28); pine(1, 36, 14); pine(126, 34, 16);
  // the reindeer walks slowly across the snow in front of the houses, right to left, then comes round again
  reindeer(t, W - Math.round(t * FPS / 2) % (W + 30), 45);   // one dot every other frame
  elf(t, 52, 45);   // an elf on the snow between the houses, waving
  snow(t * 1.4, 14, 3.4, 1);
}

export function mountXmasLed(box, { msgAt = 4 } = {}) {
  const c = document.createElement('canvas');
  c.className = 'xmasled';
  c.style.cssText = 'display:block;width:100%;aspect-ratio:2/1;background:#0b0c0e;border-radius:6px';
  c.setAttribute('aria-label', 'A snowy village at night under the northern lights, a reindeer and an elf, Merry Christmas across the sky');
  box.append(c);
  cv = c; x = c.getContext('2d'); MSG_AT = msgAt;
  const t0 = performance.now();
  let shownTick = -1, raf = 0, alive = true;
  const loop = (now) => {
    if (!alive) return;
    const k = Math.max(0, Math.floor((now - t0) * FPS / 1000));
    if (k !== shownTick) { shownTick = k; frame.clear(); village(k / FPS, true); paint(); }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return { unmount() { alive = false; cancelAnimationFrame(raf); c.remove(); grille = null; } };
}
