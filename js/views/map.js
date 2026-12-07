// The Map layout (prototype): every flight in range on one dot-matrix panel, the same dots and glow as the
// matrix cards. Centred on the location with range rings, north up; nearby airports as dim dots with their
// codes; each plane a lit dot with a short trail behind it (its track) and its flight number. Alerts red,
// followed flights amber. It only draws: positions and words come from the model's flights and mapFrame().
// Redrawn when the model changes (about once a second, as the planes are dead-reckoned): the still layer
// (unlit dots, rings, airports) is drawn once per size or frame into its own canvas and copied under the planes.
import { glyph, ADVANCE } from '../font.js';
import { logoDots } from '../logo.js';

const BG = '#0b0c0e', UNLIT = '#17191c', WATER = '#14263a';   // unlit dots on land / on water
const RGB = { white: [225, 232, 255], amber: [255, 170, 60], cyan: [110, 210, 255], red: [255, 74, 61], ring: [70, 78, 92], apt: [120, 130, 150], centre: [255, 155, 61] };
const KM_PER_DEG = 111.32;
// Natural Earth 1:10m coastlines, lakes and land borders, in 5° tiles (tools/geo-tiles.py): points in 0.005° steps
const GEO_T = 5, GEO_Q = 0.005;
const geoTiles = new Map();   // "lat_lon" -> {c, l, b} | null (none there) | a Promise while loading
const GEO_RGB = { c: [62, 104, 148], l: [62, 104, 148], b: [100, 86, 116] };
const LOGO = 15;
// route lines: behind the plane (flown) and ahead of it, every other dot; the hovered plane's brighter
const ROUTE = { flown: [58, 66, 80], ahead: [110, 78, 40], flownHi: [150, 165, 190], aheadHi: [255, 165, 70], flownLo: [38, 42, 50], aheadLo: [62, 46, 28] };
// a plane's colour: alerts red, followed amber, on the ground dim, else white
const colour = (f) => (f.alert && f.alert !== 'maybe' ? RGB.red : f.followed ? RGB.amber : f.gnd ? RGB.ring : RGB.white);   // a label's logo: 15 x 15 dots, the height of its two lines

// focus: a flight's key held lit (its route bright, its details beside it), the pointer ignored: Single's map turn on the wall.
export function mountMap(container, { onOpen, focus = null } = {}) {
  const wrap = Object.assign(document.createElement('div'), { className: 'mapwrap' });
  const cv = Object.assign(document.createElement('canvas'), { className: 'mapc' });
  wrap.append(cv);
  container.append(wrap);
  const x = cv.getContext('2d');
  let flights = [], frame = null, still = null, stillKey = '', P = 4, W = 0, H = 0, dpr = 1, alive = true;
  let hits = [];   // [{f, cx, cy}] in dots, for clicks
  // small logos by airline code: dots, null (none), or undefined while loading (a redraw follows)
  const logos = new Map();
  function logoOf(icao) {
    if (!icao) return null;
    if (!logos.has(icao)) {
      logos.set(icao, undefined);
      logoDots(icao, LOGO).then((px) => { logos.set(icao, px || null); if (alive) draw(); });
    }
    return logos.get(icao);
  }

  // dots across and down for the canvas's size; P: css px per dot
  function fit() {
    const r = cv.getBoundingClientRect();
    dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    P = 3;
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (!w || !h) return false;
    if (w === cv.width && h === cv.height) return false;
    cv.width = w; cv.height = h;
    W = Math.floor(r.width / P); H = Math.floor(r.height / P);
    stillKey = '';
    return true;
  }
  // km -> dots: the range ring sits just inside the shorter side
  const scale = () => (Math.min(W, H) / 2 - 3) / frame.rangeKm;
  const project = (lat, lon) => {
    const k = scale();
    return [W / 2 + (lon - frame.lon) * KM_PER_DEG * Math.cos(frame.lat * Math.PI / 180) * k, H / 2 - (lat - frame.lat) * KM_PER_DEG * k];
  };

  // ---- dots into a buffer, then onto a canvas (one fill per colour: Safari's canvas chokes on a fill per dot)
  function buffer() { return new Map(); }   // "x,y" -> rgb
  const put = (buf, cx, cy, rgb) => { cx = Math.round(cx); cy = Math.round(cy); if (cx >= 0 && cy >= 0 && cx < W && cy < H) buf.set(cx + ',' + cy, rgb); };
  function text(buf, s, x0, y0, rgb) {
    let cx = Math.round(x0);
    for (const ch of String(s)) {
      glyph(ch).forEach((col, i) => { for (let b = 0; b < 7; b++) if (col >> b & 1) put(buf, cx + i, y0 + b, rgb); });
      cx += ADVANCE;
    }
  }
  const textW = (s) => [...String(s)].length * ADVANCE - 1;
  function paint(g, buf, glow) {
    const s = P * dpr, rad = s * 0.36, groups = new Map();
    for (const [k, rgb] of buf) { const key = rgb.join(','); const a = groups.get(key); if (a) a.push(k); else groups.set(key, [k]); }
    for (const pass of glow ? [0, 1] : [1]) {
      for (const [key, list] of groups) {
        g.fillStyle = pass ? `rgb(${key})` : `rgba(${key},.22)`;
        g.beginPath();
        const r = pass ? rad : rad * 1.55;
        for (const k of list) {
          const [cx, cy] = k.split(',').map(Number), px = (cx + 0.5) * s, py = (cy + 0.5) * s;
          g.moveTo(px + r, py); g.arc(px, py, r, 0, 7);
        }
        g.fill();
      }
    }
  }

  // The tiles the view touches; one not loaded yet starts loading and redraws the still layer when it arrives
  function geoInView() {
    const k = scale(), cos = Math.cos(frame.lat * Math.PI / 180);
    const dLat = H / 2 / (KM_PER_DEG * k), dLon = W / 2 / (KM_PER_DEG * cos * k);
    const out = [];
    let ready = true;
    for (let la = Math.floor((frame.lat - dLat) / GEO_T) * GEO_T; la <= frame.lat + dLat; la += GEO_T) {
      for (let lo = Math.floor((frame.lon - dLon) / GEO_T) * GEO_T; lo <= frame.lon + dLon; lo += GEO_T) {
        const key = `${la}_${lo}`;
        if (!geoTiles.has(key)) {
          geoTiles.set(key, fetch(new URL(`../../geo/v1/${key}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null)
            .then((t) => { geoTiles.set(key, t); if (alive) { stillKey = ''; draw(); } }));
        }
        const t = geoTiles.get(key);
        if (t instanceof Promise) ready = false;
        else if (t) out.push([la, lo, t]);
      }
    }
    out.ready = ready;
    return out;
  }
  // coast, lakes and borders as lines of dim dots (a dot every step along each segment)
  function drawGeo(buf) {
    for (const [la, lo, t] of geoInView()) {
      for (const kind of ['b', 'l', 'c']) {
        for (const line of t[kind] || []) {
          let qx = line[0], qy = line[1], prev = project(la + qy * GEO_Q, lo + qx * GEO_Q);
          for (let i = 2; i < line.length; i += 2) {
            qx += line[i]; qy += line[i + 1];
            const p = project(la + qy * GEO_Q, lo + qx * GEO_Q);
            const n = Math.max(1, Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1])));
            if (!(prev[0] < -n && p[0] < -n) && !(prev[0] > W + n && p[0] > W + n) && !(prev[1] < -n && p[1] < -n) && !(prev[1] > H + n && p[1] > H + n)) {
              // borders dashed: every other dot
              for (let j = 0; j < n; j++) if (kind !== 'b' || j % 2 === 0) put(buf, prev[0] + (p[0] - prev[0]) * j / n, prev[1] + (p[1] - prev[1]) * j / n, GEO_RGB[kind]);
            }
            prev = p;
          }
        }
      }
    }
  }

  // Which dots are water: a W x H mask, one pixel a dot (land filled, then lakes cleared; a tile with no file is open sea).
  // null while a tile is still loading (no tint until it's in, so the sea doesn't flash across land)
  function waterMask(tiles) {
    if (!tiles.ready) return null;
    const m = document.createElement('canvas');
    m.width = W; m.height = H;
    const g = m.getContext('2d', { willReadFrequently: true });
    const fill = (kind, colour) => {
      g.fillStyle = colour;
      for (const [la, lo, t] of tiles) {
        if (!t[kind] || !t[kind].length) continue;
        g.beginPath();
        for (const ring of t[kind]) {
          let qx = ring[0], qy = ring[1];
          const p0 = project(la + qy * GEO_Q, lo + qx * GEO_Q);
          g.moveTo(p0[0] + 0.5, p0[1] + 0.5);
          for (let i = 2; i < ring.length; i += 2) {
            qx += ring[i]; qy += ring[i + 1];
            const p = project(la + qy * GEO_Q, lo + qx * GEO_Q);
            g.lineTo(p[0] + 0.5, p[1] + 0.5);
          }
          g.closePath();
        }
        g.fill('evenodd');
      }
    };
    fill('L', '#fff');
    fill('W', '#000');
    const d = g.getImageData(0, 0, W, H).data, water = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) water[i] = d[i * 4] < 128 ? 1 : 0;
    return water;
  }

  // the still layer: background, unlit dots, range rings, N, airports, the centre
  function drawStill() {
    const key = [cv.width, cv.height, frame.lat, frame.lon, frame.rangeKm, frame.airports.length].join();
    if (key === stillKey) return;
    stillKey = key;
    still ||= document.createElement('canvas');
    still.width = cv.width; still.height = cv.height;
    const g = still.getContext('2d'), s = P * dpr;
    g.fillStyle = BG;
    g.fillRect(0, 0, still.width, still.height);
    const water = waterMask(geoInView());
    for (const [colour, wet] of [[UNLIT, 0], [WATER, 1]]) {
      if (wet && !water) continue;
      g.fillStyle = colour;
      g.beginPath();
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        if ((water ? water[j * W + i] : 0) !== wet) continue;
        const px = (i + 0.5) * s, py = (j + 0.5) * s;
        g.moveTo(px + s * 0.29, py); g.arc(px, py, s * 0.29, 0, 7);
      }
      g.fill();
    }
    const buf = buffer(), k = scale(), R = frame.rangeKm * k;
    drawGeo(buf);
    for (const f of [1, 0.5]) {
      const r = R * f, n = Math.max(24, Math.round(2 * Math.PI * r / 3));
      for (let i = 0; i < n; i++) put(buf, W / 2 + r * Math.cos(2 * Math.PI * i / n), H / 2 + r * Math.sin(2 * Math.PI * i / n), RGB.ring);
    }
    // labels never overlap: each one claims its box, and one that would clash or run off the edge is left out
    const taken = [];
    const label = (s, lx, ly, rgb) => {
      const box = [lx - 1, ly - 1, lx + textW(s) + 1, ly + 8];
      if (box[0] < 0 || box[1] < 0 || box[2] >= W || box[3] >= H || taken.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return;
      taken.push(box);
      text(buf, s, lx, ly, rgb);
    };
    // the centre: a small amber cross, and its airport's code
    for (let d = -2; d <= 2; d++) { put(buf, W / 2 + d, H / 2, RGB.centre); put(buf, W / 2, H / 2 + d, RGB.centre); }
    if (frame.apt) label(frame.apt, W / 2 + 4, H / 2 - 3, RGB.apt);
    label('N', W / 2 - 2, H / 2 - R - 10, RGB.ring);
    // nearest airports first, so they keep their codes when it's crowded
    const apts = frame.airports.map(([code, lat, lon]) => [code, ...project(lat, lon)]).sort((a, b) => ((a[1] - W / 2) ** 2 + (a[2] - H / 2) ** 2) - ((b[1] - W / 2) ** 2 + (b[2] - H / 2) ** 2));
    for (const [code, ax, ay] of apts) {
      if (ax < 2 || ay < 2 || ax > W - 2 || ay > H - 2) continue;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(buf, ax + dx, ay + dy, RGB.apt);
    }
    paint(g, buf, true);
  }

  // a dotted line a to b (dot coordinates), only the part inside the panel (Liang-Barsky), a dot every `step` (1: solid)
  function dotted(buf, a, b, rgb, step = 2) {
    let t0 = 0, t1 = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [p, q] of [[-dx, a[0]], [dx, W - 1 - a[0]], [-dy, a[1]], [dy, H - 1 - a[1]]]) {
      if (p === 0) { if (q < 0) return; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return; if (r > t0) t0 = r; } else { if (r < t0) return; if (r < t1) t1 = r; }
    }
    const x0 = a[0] + dx * t0, y0 = a[1] + dy * t0, x1 = a[0] + dx * t1, y1 = a[1] + dy * t1;
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step);
    for (let i = 0; i <= n; i++) put(buf, x0 + (x1 - x0) * i / (n || 1), y0 + (y1 - y0) * i / (n || 1), rgb);
  }

  // A plane's route as two curves meeting at the plane along its track (no corner there): origin -> plane bends into the
  // plane's heading, plane -> destination leaves along it. Quadratic curves, their control point half the leg out along the
  // track; without a track, straight lines.
  function route(buf, f, p, flownRgb, aheadRgb, step) {
    const [o, d] = f.routeEnds, a = project(o[0], o[1]), b = project(d[0], d[1]);
    const u = f.trk == null ? null : [Math.sin(f.trk * Math.PI / 180), -Math.cos(f.trk * Math.PI / 180)];
    const leg = (from, to, sign, rgb) => {
      if (!u) { dotted(buf, from, to, rgb, step); return; }
      const L = Math.hypot(to[0] - from[0], to[1] - from[1]) / 2;
      const c = [p[0] + sign * u[0] * L, p[1] + sign * u[1] * L];
      const N = 24, pt = (t) => [(1 - t) ** 2 * from[0] + 2 * (1 - t) * t * c[0] + t * t * to[0], (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * c[1] + t * t * to[1]];
      let prev = pt(0);
      for (let i = 1; i <= N; i++) { const q = pt(i / N); dotted(buf, prev, q, rgb, step); prev = q; }
    };
    leg(a, p, -1, flownRgb);
    leg(p, b, 1, aheadRgb);
  }

  // the live layer: planes, their labels, then the airports' codes wherever there's still room
  function draw() {
    if (!alive || !frame || !W) return;
    drawStill();
    x.drawImage(still, 0, 0);
    const buf = buffer(), taken = [];
    const clash = (box) => box[0] < 0 || box[1] < 0 || box[2] >= W || box[3] >= H || taken.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
    // a label at the first free spot of right, left, above, below (dx, dy from the point); false when none is free
    const label = (s, px, py, rgb, gap = 4) => {
      const w = textW(s);
      for (const [lx, ly] of [[px + gap, py - 3], [px - gap - w, py - 3], [px - w / 2, py - gap - 7], [px - w / 2, py + gap]]) {
        const box = [Math.round(lx) - 1, Math.round(ly) - 1, Math.round(lx) + w + 1, Math.round(ly) + 8];
        if (clash(box)) continue;
        taken.push(box);
        text(buf, s, lx, ly, rgb);
        return box;
      }
      return false;
    };
    hits = [];
    // the hovered plane holds still (frozen where it was when the pointer found it), so it stays under the pointer
    const list = flights.filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon)).map((f) => ({ f, p: frozen && frozen.key === f.key ? frozen.p : project(f.lat, f.lon) }))
      .filter(({ p }) => p[0] >= 0 && p[1] >= 0 && p[0] < W && p[1] < H)
      // alerts and followed first, then nearest: their labels win any clash
      .sort((a, b) => (b.f.alert ? 2 : b.f.followed ? 1 : 0) - (a.f.alert ? 2 : a.f.followed ? 1 : 0) || (a.f.km ?? 1e9) - (b.f.km ?? 1e9));
    // routes first, under everything: origin -> plane (flown), plane -> destination (ahead), clipped to the panel
    // while a plane is hovered its route is solid and bright, the others fade back; it's drawn last so it's on top
    const lit = hover && list.find((e) => e.f.key === hover && e.f.routeEnds);
    for (const { f, p } of list) {
      if (!f.routeEnds || (lit && f.key === hover)) continue;
      route(buf, f, p, lit ? ROUTE.flownLo : ROUTE.flown, lit ? ROUTE.aheadLo : ROUTE.ahead, 2);
    }
    if (lit) route(buf, lit.f, lit.p, ROUTE.flownHi, ROUTE.aheadHi, 1);
    for (const { f, p: [px, py] } of list) {
      const rgb = colour(f);
      // the trail: four dots behind it along its track, fading out
      if (f.trk != null) {
        const a = f.trk * Math.PI / 180, dx = -Math.sin(a), dy = Math.cos(a);
        for (let i = 2; i <= 5; i++) put(buf, px + dx * i, py + dy * i, rgb.map((v) => Math.round(v * (0.75 - i * 0.1))));
      }
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) put(buf, px + dx, py + dy, rgb);
      taken.push([Math.round(px) - 2, Math.round(py) - 2, Math.round(px) + 2, Math.round(py) + 2]);   // planes keep their own spot clear
      hits.push({ f, cx: px, cy: py });
    }
    // a full label where there's room (logo, flight, and its route or altitude), else just the flight; hover shows the rest
    const rich = (f, px, py) => {
      const name = f.flightNo || f.cs || f.hex, sub = f.routed ? f.route : f.altText, logo = logoOf(f.logo);
      const lw = logo ? LOGO + 2 : 0, w = lw + Math.max(textW(name), textW(sub)), h = 16;
      for (const [lx, ly] of [[px + 4, py - 8], [px - 4 - w, py - 8], [px - w / 2, py - 5 - h], [px - w / 2, py + 5]]) {
        const X = Math.round(lx), Y = Math.round(ly), box = [X - 1, Y - 1, X + w + 1, Y + h + 1];
        if (clash(box)) continue;
        taken.push(box);
        if (logo) logo.forEach((rgb, i) => rgb && put(buf, X + i % LOGO, Y + (i / LOGO | 0), rgb));
        text(buf, name, X + lw, Y, colour(f));
        text(buf, sub, X + lw, Y + 9, f.routed ? RGB.amber : RGB.cyan);
        return box;
      }
      return false;
    };
    // a plane's label is part of what the pointer can find it by
    for (const { f, p: [px, py] } of list) {
      const box = rich(f, px, py) || label(f.flightNo || f.cs || f.hex, px, py, colour(f));
      const h = hits.find((x) => x.f === f);
      if (h && box) h.box = box;
    }
    for (const [code, lat, lon] of frame.airports) {
      if (code === frame.apt) continue;
      const [ax, ay] = project(lat, lon);
      if (ax >= 2 && ay >= 2 && ax <= W - 2 && ay <= H - 2) label(code, ax + 1, ay, RGB.ring, 3);
    }
    paint(x, buf, true);
    const hv = hover && list.find((e) => e.f.key === hover);
    if (hv) details(hv.f, hv.p);
    else if (!focus) { hover = null; frozen = null; panel = null; }
  }

  // The hovered (or tapped) plane's details, in a dark panel over the map beside it: logo, flight and route, type,
  // altitude and speed. The panel is drawn last so nothing shows through.
  function details(f, [px, py]) {
    const logo = logoOf(f.logo), lw = logo ? LOGO + 3 : 0;
    const rows = [[f.flightNo || f.cs || f.hex, colour(f)], [f.routed ? f.route : f.msgLine, RGB.amber], [f.type, RGB.white], [[f.altText, f.speedText].filter(Boolean).join(' '), RGB.cyan]].filter((r) => r[0]);
    const w = lw + Math.max(...rows.map((r) => textW(r[0]))) + 6, h = Math.max(rows.length * 9 + 5, logo ? LOGO + 6 : 0);
    let bx = Math.round(px + 6), by = Math.round(py - h / 2);
    if (bx + w >= W) bx = Math.round(px - 6 - w);
    by = Math.max(1, Math.min(H - h - 1, by));
    panel = [bx, by, bx + w, by + h];
    const s = P * dpr;
    x.fillStyle = BG;
    x.fillRect(bx * s, by * s, w * s, h * s);
    // its outline: a ring of amber dots just inside the panel's edge
    const pb = buffer();
    for (let i = bx; i < bx + w; i++) { put(pb, i, by, RGB.centre); put(pb, i, by + h - 1, RGB.centre); }
    for (let j = by; j < by + h; j++) { put(pb, bx, j, RGB.centre); put(pb, bx + w - 1, j, RGB.centre); }
    if (logo) logo.forEach((rgb, i) => rgb && put(pb, bx + 3 + i % LOGO, by + 3 + (i / LOGO | 0), rgb));
    rows.forEach(([t, rgb], i) => text(pb, t, bx + 3 + lw, by + 3 + i * 9, rgb));
    paint(x, pb, true);
  }
  let hover = focus, frozen = null, panel = null;   // the plane whose details show, where it's held, and its panel (dots)

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (fit()) draw(); }) : null;
  ro?.observe(cv);
  fit();

  // a click on (or near) a plane opens its card
  const near = (e) => {
    const r = cv.getBoundingClientRect(), cx = (e.clientX - r.left) / P, cy = (e.clientY - r.top) / P;
    // the plane whose label (logo, flight, route) the pointer is on, else the nearest plane within 8 dots
    const on = hits.find((h) => h.box && cx >= h.box[0] - 1 && cx <= h.box[2] + 1 && cy >= h.box[1] - 1 && cy <= h.box[3] + 1);
    if (on) return on;
    let best = null, bd = 64;
    for (const h of hits) { const d = (h.cx - cx) ** 2 + (h.cy - cy) ** 2; if (d < bd) { bd = d; best = h; } }
    return best;
  };
  // mouse: hover shows the details, a click opens the card. Touch: a tap shows the details, a second tap on the same plane opens it
  let touch = false;
  cv.addEventListener('pointerdown', (e) => { touch = e.pointerType !== 'mouse'; });
  cv.addEventListener('click', (e) => {
    if (focus) return;
    const h = near(e);
    if (touch) {
      const k = h ? h.f.key : null;
      if (k && k === hover) onOpen?.(h.f);
      else setHover(h);
      return;
    }
    if (h) onOpen?.(h.f);
    else if (hover && inPanel(e)) { const f = flights.find((x) => x.key === hover); if (f) onOpen?.(f); }
  });
  const setHover = (h) => {
    const k = h ? h.f.key : null;
    if (k === hover) return;
    hover = k;
    frozen = h ? { key: k, p: [h.cx, h.cy] } : null;
    if (!h) panel = null;
    draw();
  };
  const inPanel = (e) => {
    if (!panel) return false;
    const r = cv.getBoundingClientRect(), cx = (e.clientX - r.left) / P, cy = (e.clientY - r.top) / P;
    return cx >= panel[0] - 2 && cx <= panel[2] + 2 && cy >= panel[1] - 2 && cy <= panel[3] + 2;
  };
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || focus) return;
    const h = near(e);
    cv.style.cursor = h || inPanel(e) ? 'pointer' : '';
    if (!h && inPanel(e)) return;   // over the open panel: it stays
    setHover(h);
  });
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !focus) setHover(null); });

  return {
    update(list, fr) { flights = list; if (fr) frame = fr; draw(); },
    setProfile() {},
    unmount() { alive = false; ro?.disconnect(); wrap.remove(); },
  };
}
