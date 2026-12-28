// Sky as a table-top model: a round wooden board with the ground's real relief (terrain.js) under flock and resin, or under a
// satellite picture; clouds with depth, lit by the sun (clouds.js); and every aircraft a painted model of its own type (solid.js) on a brass wire, at its
// true place, heading and height. The sun is where it really is, and lights it all.
// Drag turns it all the way round and tilts it, a right drag (or two fingers) slides it, a pinch or the wheel zooms, a double click puts it back, and left alone it turns slowly. Orthographic: a
// mile is a mile wherever it is. Heights, ground and sky alike, are on one even scale, drawn taller than life or they'd all lie flat.
// Same shape as mountSky (update, setSingle, focus, ...). One canvas; it stops when hidden. Loaded when first shown.
import { camera, axes, solid } from '../solid.js';
import { loadLogo } from '../logo.js';
import { livery, LIVERIES } from '../livery.js';
import * as S from '../sky.js';
import { km } from '../geo.js';
import { drawLevel, nameWinds } from './wind.js';
import { cloudWorks, KINDS, PER, REACH } from '../clouds.js';
import { starlight, litSide, phaseText, paintMoon, paintStar } from '../night.js';
import { relief, photo, middle, stage, PHOTO_CREDIT } from '../terrain.js';
import { backdrop, board, OUT, DEEP } from './board.js';
import { closeness, taller, fieldFor, onFinal, settle, watchTower, timetable } from '../follow.js';
import { mountTimetable } from './timetable.js';
import { drawRunways, runwaysOf, icaoOf } from './runways.js';
import { COLOUR, NO_LOGO, el, id, titleOf, codesOf, liveText, nowText, leftText, width, fillBig, swap, cloudButton, sunNow, moonNow, starsNow, hourSlider, rangeSlider, controls, press } from './sky.js';

let TALL = 0.7 / 40000;              // 40,000 ft stands this share of the ground's radius high; more on a phone, which has the room
const RIM = 1.035;                   // the board's edge, just outside the map
const SPIN = 2.2;                    // degrees a second, left alone
const REST_MS = 5000;                // how long after a touch it starts turning again
const KM_PER_DEG = 111.32, GEO_T = 5, GEO_Q = 0.005;   // coast tiles: geo/v1 (tools/geo-tiles.py), as the Map's
const FONT = 'Hanken, system-ui, sans-serif';
const tiles = new Map();
const tile = (k) => { if (!tiles.has(k)) tiles.set(k, fetch(new URL(`../../geo/v1/${k}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return tiles.get(k); };
const nums = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const TILT = () => (innerWidth <= 640 ? 50 : 32);
let kept = null, pose = { yaw: 0 };   // the flight and the angle, across mounts. kept.mine: chosen by hand, so it stays put

export function mountSkyModel(container, { single = false, delayS = 10, onSingle, onStar, onAirport, onFollow, on3D, ground: ground0 = 'photo', onGround, start = null, size = 0, onSize, onClouds, onWind, onShow, lines = true, onLines, labels = true, onLabels, range, angle: angle0 = '3d', onAngle } = {}) {
  const box = el('div', 'skyv solid'), cv = el('canvas'), big = el('div', 'big off'), news = el('div', 'news'), clear = el('div', 'clear');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab';
  cv.setAttribute('role', 'img');
  clear.hidden = true;
  const lb = swap('Stands', 'Stands under the aircraft (L)', () => rule()), mb = swap('Model', 'Model ground (G)', () => surface === 'photo' && resurface()), gb = swap('Satellite', 'Satellite picture (G)', () => surface !== 'photo' && resurface()), credit = el('div', 'cred', PHOTO_CREDIT);
  // How many times life size the aircraft are, all alike: 250 unless you say (600 on a phone, where that would be specks). Close in,
  // where that would fill the board, it stops at the largest step that doesn't, and the readout says so
  const STEPS = [5, 10, 15, 25, 50, 100, 150, 250, 400, 600, 1000, 1500], FIRST = STEPS.indexOf(150), USUAL = innerWidth <= 640 ? 600 : 250, sz = el('label', 'sz'), si = el('input'), sn = el('b');
  let chosen = STEPS.includes(+size) ? +size : USUAL, times = 0;
  Object.assign(si, { type: 'range', step: 1 });
  si.setAttribute('aria-label', 'Aircraft size, times life size'); sz.title = `Aircraft, times life size (double-click: ${USUAL}×)`;
  function rescale(perMetre) {   // pixels to a metre of ground, before zooming; an A320 is 37.6 m
    const most = Math.max(0, STEPS.findLastIndex((v) => v * 37.6 * perMetre <= 130)), at = Math.min(STEPS.indexOf(chosen), most);
    si.min = Math.max(0, Math.min(FIRST, most - 2)); si.max = most; si.value = at;
    // zooming in magnifies the ground, not the aircraft: they keep their size on screen, so the multiple falls
    const n = [...all.values()].filter((p) => !p.gone).length;
    times = STEPS[at] * (n ? S.roomy(n) : 1) / Math.max(1, zoom);
    const r = times < 20 ? 1 : times < 100 ? 5 : 10, t = `${Math.round(times / r) * r}×`;
    if (sn.textContent !== t) { sn.textContent = t; si.setAttribute('aria-valuetext', t.replace('×', ' times')); }
  }
  const resize = (v) => { chosen = v; onSize?.(v); kick(); };
  si.oninput = () => resize(STEPS[+si.value]);
  si.onpointerup = () => si.blur();   // the hotkeys work again
  si.ondblclick = () => resize(USUAL);
  sz.append(si, sn);
  const vb = swap('Vehicles', 'Ground vehicles', () => onShow?.('vehicles')), pb = swap('Parked', 'Parked aircraft', () => onShow?.('parked')), setShow = (s) => { press(vb, s?.vehicles); press(pb, s?.parked); press(ob, s?.only && frame?.apt); ob.disabled = tb.disabled = !frame?.apt; tune(); };
  const wb = swap('Wind', 'Wind ribbons (W)', () => onWind?.()), nb = swap('Labels', 'Aircraft labels (N)', () => name());
  const fb = swap('Follow', 'Stay with the selected aircraft, close in, by itself (T)', () => follow()), tb = swap('Tower', 'Watch the airport: every landing and takeoff as it happens (A)', () => stand(!guard));
  // LiveATC's own page for the airport, in a small window beside this one so both can be had at once (a tab on a phone)
  const atc = Object.assign(el('a', 'swap', 'Listen to ATC'), { target: '_blank', rel: 'noopener noreferrer', title: 'The airport on LiveATC.net, if someone there is streaming it' });
  atc.onclick = (e) => { e.stopPropagation(); if (!atc.href) return; if (!phone && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); window.open(atc.href, '_blank', 'popup,noopener,noreferrer,width=620,height=760'); } };
  function tune() {
    const code = frame?.apt;
    if (atc.dataset.apt === (code || '')) return;
    atc.dataset.apt = code || ''; atc.removeAttribute('href');
    if (code) icaoOf(code).then((id) => { if (id && frame.apt === code) atc.href = `https://www.liveatc.net/search/?icao=${id}`; });
  }
  const ob = swap('This airport', 'Only flights to or from this airport', () => onShow?.('only'));
  const cb = cloudButton(onClouds), rs = rangeSlider(range), hs = hourSlider(() => again()), angles = { side: swap('Elevation', 'From the side, facing north (3)', () => lookFrom('side')), '3d': swap('3D', 'At an angle; drag to turn (3)', () => lookFrom('3d')), top: swap('Above', 'Straight down, north up (3)', () => lookFrom('top')) };
  const corner = controls([['View', ...Object.values(angles)], ['Ground', mb, gb], ['Show', cb, wb, lb, nb], ['Include', vb, pb], ['Only', ob], ['Radio', atc], ['Radius', rs], ['Aircraft', sz], ['Time', hs], ['Camera', fb, tb, swap('Reset', 'As it was, and the time to now (0, or double-click)', () => reset(true))]]);
  credit.hidden = true;
  news.setAttribute('role', 'status');
  const sheet = mountTimetable((key) => { if (!all.has(key)) return; pick(key, true); tail(true); });
  box.append(cv, clear, big, news, credit, corner, sheet.box);
  container.append(box);
  const x = cv.getContext('2d');
  const all = new Map();   // key -> {f, from, to, at (when), a (alpha), ...}
  let frame = null, W = 0, H = 0, dpr = 1, phone = false, one = single, cur = kept, delay = delayS, paused = false, timer = 0, raf = 0, last = 0, alive = true;
  // side and top hold still, north away from you or up; 3d turns
  let kind = start ? (start.tilt < 2 ? 'side' : start.tilt > 88 ? 'top' : '3d') : angles[angle0] ? angle0 : '3d';
  const restTilt = () => ({ side: 0, top: 90 }[kind] ?? TILT()), showKind = () => { for (const k in angles) press(angles[k], k === kind); press(lb, lines); };
  showKind();
  let yaw = kind === '3d' ? pose.yaw : 0, tilt = kind === '3d' ? pose.tilt ?? TILT() : restTilt(), zoom = 1, spinV = 0, tiltV = 0, touched = -1e9, zoomK = 1, target = [0, 0, 0];
  let land, rel = null, mesh = null, relKey = '', pic = null, picKey = '', surface = start?.ground || ground0;
  if (start) { ({ yaw, tilt, zoom } = start); touched = performance.now() + 7000; }   // a shared view: held a while before it turns
  let ground = null, groundKey = '', night = 0, decks = [], deckKey = '', solvedAt = 0, bigKey = '', bigTimer = 0;
  const logos = new Map();

  // how high 40,000 ft stands: from the side the board is only a line, so the height fills the room there is
  const tall = () => { const t = phone ? 1.05 : 0.7; return (kind === 'side' ? clamp((H - (phone ? 200 : 210)) * RIM / (W / 2 - (phone ? 8 : 60)), t, phone ? 3 : 1.4) : t) / 40000; };
  function stretch(to) {   // everything already placed goes along
    const k = to / TALL;
    if (k === 1) return;
    TALL = to; frame.tall = to;
    for (const p of all.values()) for (const v of new Set([p.pos, p.from, p.to, ...p.track])) if (v) v[2] *= k;
  }
  function measure() {
    const r = box.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; phone = W <= 640; dpr = d; if (!frame) TALL = tall();
    const w = Math.round(W * d), h = Math.round(H * d);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return W > 0 && H > 0;
  }

  // ---- the layout, painted once from above: resin water, sand and flock; terrain.js drapes it over the relief
  const paint = (rgb, k = 1) => mix(rgb.map((v) => v * k), [26, 40, 66], 0.58 * night);
  const random = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647;
  async function paintMap(range, k, me = { lat: frame.lat, lon: frame.lon }, fine = 1) {   // fine: how wide the coasts are drawn
    const N = phone ? 1100 : 1900, mid = N / 2, R = mid / RIM, cos = Math.cos(me.lat * Math.PI / 180), s = R / range;
    const dLat = range / KM_PER_DEG, dLon = dLat / cos, want = [];
    for (let la = Math.floor((me.lat - dLat) / GEO_T) * GEO_T; la <= me.lat + dLat; la += GEO_T) for (let lo = Math.floor((me.lon - dLon) / GEO_T) * GEO_T; lo <= me.lon + dLon; lo += GEO_T) want.push([la, lo]);
    const got = (await Promise.all(want.map(async ([la, lo]) => [la, lo, await tile(`${la}_${lo}`)]))).filter((t) => t[2]);
    if (!alive || (k && groundKey !== k)) return null;
    const sheet = () => { const c = el('canvas'); c.width = c.height = N; return [c, c.getContext('2d')]; };
    const [g, q] = sheet(), [turf, t] = sheet(), rnd = random(7919);
    const trace = (c, kind, close) => {
      c.beginPath();
      for (const [la, lo, d] of got) for (const line of d[kind] || []) {
        let qx = line[0], qy = line[1];
        const put = (f) => c[f](mid + (lo + qx * GEO_Q - me.lon) * KM_PER_DEG * cos * s, mid - (la + qy * GEO_Q - me.lat) * KM_PER_DEG * s);
        put('moveTo');
        for (let i = 2; i < line.length; i += 2) { qx += line[i]; qy += line[i + 1]; put('lineTo'); }
        if (close) c.closePath();
      }
    };
    // the flock: green, patchy, and speckled
    t.fillStyle = paint([116, 146, 82]); trace(t, 'L', true); t.fill('evenodd');
    t.globalCompositeOperation = 'destination-out'; trace(t, 'W', true); t.fill('evenodd');
    t.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 90; i++) {
      const a = rnd() * N, b = rnd() * N, z = N * (0.03 + rnd() * 0.09), o = t.createRadialGradient(a, b, 0, a, b, z), c = [[92, 124, 66], [146, 166, 96], [160, 154, 98], [84, 118, 74]][i % 4];
      o.addColorStop(0, paint(c)); o.addColorStop(1, paint(c).replace(')', ' / 0)')); t.globalAlpha = 0.55; t.fillStyle = o; t.fillRect(a - z, b - z, 2 * z, 2 * z);
    }
    const speck = (c, light, dark, n) => { const w = el('canvas'); w.width = w.height = 200; const o = w.getContext('2d'); for (let i = 0; i < n; i++) { o.fillStyle = i % 2 ? light : dark; o.fillRect(rnd() * 200, rnd() * 200, 1.6, 1.6); } c.globalAlpha = 1; c.fillStyle = c.createPattern(w, 'repeat'); c.fillRect(0, 0, N, N); };
    speck(t, '#ffffff26', '#0a1c0a30', 9000);
    // the board
    const disc = (c, rad) => { c.beginPath(); c.arc(mid, mid, rad * R, 0, 7); };
    disc(q, RIM); q.fillStyle = paint([150, 112, 74]); q.fill(); q.save(); q.clip();
    speck(q, '#ffffff12', '#00000018', 5000);
    q.restore();
    // the map: resin water, paler in the shallows, then sand, then the turf
    disc(q, 1.006); q.fillStyle = paint([92, 72, 50]); q.fill();
    q.save(); disc(q, 1); q.clip();
    q.fillStyle = paint([40, 104, 140]); q.fillRect(0, 0, N, N);
    q.lineJoin = q.lineCap = 'round';
    for (const [w, c] of [[0.075, [50, 120, 152]], [0.045, [66, 140, 165]], [0.022, [104, 172, 182]]]) { q.strokeStyle = paint(c); q.lineWidth = R * w * fine; for (const z of ['c', 'l']) { trace(q, z); q.stroke(); } }
    q.save(); q.shadowColor = '#0c1c2a90'; q.shadowBlur = N / 300; q.shadowOffsetY = N / 700; q.drawImage(turf, 0, 0); q.restore();
    q.strokeStyle = paint([226, 208, 160]); q.lineWidth = R * 0.0075 * fine; for (const z of ['c', 'l']) { trace(q, z); q.stroke(); }
    q.strokeStyle = '#ffffff70'; q.lineWidth = R * 0.003 * fine; q.setLineDash([N / 120 * fine, N / 160 * fine]); trace(q, 'b'); q.stroke(); q.setLineDash([]);
    q.restore();
    return g;
  }
  async function paintGround() {
    const k = [frame.lat, frame.lon, frame.rangeKm, night, phone].join();
    if (k === groundKey) return;
    groundKey = k;
    const g = await paintMap(frame.rangeKm, k);
    if (!g) return;
    ground = g;
    skin();
    kick();
  }
  // the relief under it, and the satellite picture if that's wanted. Without either the ground is flat, or painted
  const photoOn = () => surface === 'photo' && !!pic && !!mesh;
  const mapOnly = (g) => { const c = el('canvas'), n = Math.round(g.width / RIM), o = (g.width - n) / 2; c.width = c.height = n; c.getContext('2d').drawImage(g, -o, -o); return c; };
  function skin() { if (mesh && (photoOn() || ground)) mesh.skin(photoOn() ? pic : mapOnly(ground)); }
  function seat() { for (const p of all.values()) if (p.f) { p.from = p.to = p.pos = rise(p.f, p.pos[0], p.pos[1]); p.track = []; } }
  const rise = (f, e, n) => { const h = hAt(e, n); return [e, n, f.gnd ? h + Math.min(0.004, 9 / K) : Math.max(h + Math.min(0.006, 9 / K), zOf(f.altFt))]; };   // clear of the ground by a few pixels
  async function shape() {
    const at = [frame.lat, frame.lon, frame.rangeKm], k = at.join();
    if (k !== relKey) {
      const again = !!relKey;
      relKey = k; mesh?.drop(); rel = mesh = pic = null; picKey = '';
      if (again) { await new Promise((r) => setTimeout(r, 200)); if (!alive || relKey !== k) return; }   // nothing is fetched for a radius only passed through
      const got = await relief(...at, phone ? 257 : 385);
      settled = true;
      if (!alive || relKey !== k) return;
      if (got) { rel = got; land ??= stage(); mesh = land?.add(rel) || null; if (!mesh) rel = null; seat(); skin(); kick(); }
    }
    if (surface === 'photo' && picKey !== k && mesh) {
      picKey = k;
      const quick = await photo(...at, 384, rel);   // a rough one first: a dozen tiles
      if (!alive || picKey !== k) return;
      if (quick && surface === 'photo') { pic = quick; skin(); marks(); kick(); }
      const got = await photo(...at, phone ? 1024 : 2048, rel);
      if (!alive || picKey !== k) return;
      pic = got || quick; skin(); marks(); kick();
      if (!got) picKey = '';
    }
  }
  function marks() { credit.hidden = !photoOn(); press(gb, surface === 'photo'); press(mb, surface !== 'photo'); }
  function rule() { lines = !lines; showKind(); onLines?.(lines); kick(); }
  press(mb, surface !== 'photo'); press(gb, surface === 'photo');
  function resurface() { surface = surface === 'photo' ? 'model' : 'photo'; onGround?.(surface); shape(); skin(); marks(); kick(); }
  // each reported cloud layer, clouds added until they cover the share reported (few 1-2 eighths, scattered 3-4, broken 5-7,
  // overcast 8): real volumes (clouds.js), or painted tufts (wool) where there's no WebGL2
  let wool = null, works, veil = null, smudge = null;
  // ---- the sun, where it really is: everything is lit from there and throws its shadow the other way. sun.k: 0 once it's down
  let sun = { to: [0, 0, 1], k: 0 }, cast = [0, 0], glare = [0, 0];
  function light(now) {
    sun = { ...now, k: clamp((now.el + 0.8) / 4, 0, 1) };
    const flat = Math.hypot(sun.to[0], sun.to[1]) || 1, long = Math.min(2.4, flat / Math.max(0.05, sun.to[2]));   // shadow per height, kept to a length that stays readable
    cast = [-sun.to[0] / flat * long, -sun.to[1] / flat * long];
  }
  const facing = (e, n, u = 0) => (0.72 + 0.4 * sun.k * Math.max(0, e * sun.to[0] + n * sun.to[1] + u * sun.to[2]));
  function sunSpot(to = sun.to) { const d = 1.36, p = P(to[0] * d, to[1] * d, to[2] * d); return [clamp(p[0], 26, W - 26), clamp(p[1], phone ? 40 : 34, H - 30), p[2]]; }
  // ---- the moon on a silver arm, lit from the sun's side, and the stars on a dome behind it all
  let blow = 0, told = 0, gusts = [];   // the winds' ribbons and their names, each faded in and out, and what they last were
  function name() { labels = !labels; press(nb, labels); onLabels?.(labels); kick(); }
  press(nb, labels);
  let grown = 0;   // the size the aircraft are at, easing to `times`
  let stood = lines ? 1 : 0;   // the stands, faded in and out
  let lamps = kind === '3d' ? 1 : 0;   // the sun and moon themselves show in 3D only
  let coming = 0, settled = false;   // logos on their way; the relief is in, or failed
  let moon = null, stars = [], dark = 0, skyKey = '';
  function sky(fr, real) {
    dark = starlight(real.el); moon = moonNow(fr.lat, fr.lon);
    if (moon.el < 0 || moon.lit < 0.015) moon = null;
    const k = [fr.lat, fr.lon, Math.round(real.el * 4), Math.round(real.az)].join();   // the stars turn slowly
    if (k !== skyKey) { skyKey = k; stars = dark ? starsNow(fr.lat, fr.lon) : []; }
  }
  function drawStars() {   // a backdrop: a third of the way round the sky fills the width, and it turns with the board
    const k = dark * clamp((80 - tilt) / 20, 0, 1) * (1 - 0.6 * focusT);   // none when looking down
    if (!k) return;
    const flat = Math.max(0.02, Math.cos(tilt * Math.PI / 180)), wide = Math.max(W, 900), low = H * (0.62 + tilt / 300);
    for (const s of stars) {
      const p = cam.at(s.to[0], s.to[1], 0), a = W / 2 + Math.atan2(p[0], -p[2] / flat) / (Math.PI / 3) * wide / 2, b = low - Math.asin(s.to[2]) / (Math.PI / 2.6) * H * 0.9;
      if (a > 0 && a < W && b > 0) paintStar(x, a, b, s, k);
    }
  }
  function drawMoon(tags) {
    if (lamps < 0.02) return;
    const [a, b] = sunSpot(moon.to), f = Math.hypot(moon.to[0], moon.to[1]) || 1, [e, n, u] = moon.to, foot = P(e / f * RIM, n / f * RIM, 0), bow = P(e / f * 1.34, n / f * 1.34, u * 0.62), k = lamps * (1 - 0.6 * focusT), z = phone ? 11 : 15, to = cam.at(...litSide(moon.to, sun.to));
    x.globalAlpha = (0.45 + 0.35 * dark) * k; x.strokeStyle = '#b9c6d6'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(foot[0], foot[1]); x.quadraticCurveTo(bow[0], bow[1], a, b); x.stroke(); x.globalAlpha = 1;
    paintMoon(x, a, b, z, moon, Math.atan2(to[1], to[0]), dark, k);
    if (focusT > 0.3 || lamps < 0.5) return;
    const t = phaseText(moon), font = `400 ${phone ? 11 : 13}`, w = width(t, font), left = a + z + 8 + w > W - (phone ? 8 : 190), at = left ? a - z - 7 : a + z + 7;
    say.push([t, at, b, font, left ? 'right' : 'left', '#d3e4ef', 1 - focusT]); tags.push({ l: left ? at - w : a - z, r: left ? a + z : at + w, t: b - z, b: b + z });
  }
  function drawSun() {
    if (!sun.k || lamps < 0.02) return;
    const [a, b] = sunSpot(), f = Math.hypot(sun.to[0], sun.to[1]) || 1, foot = P(sun.to[0] / f * RIM, sun.to[1] / f * RIM, 0), bow = P(sun.to[0] / f * 1.34, sun.to[1] / f * 1.34, sun.to[2] * 0.62);
    x.globalAlpha = 0.9 * sun.k * lamps * (1 - 0.6 * focusT); x.strokeStyle = '#d9b56a'; x.lineWidth = 2; x.beginPath(); x.moveTo(foot[0], foot[1]); x.quadraticCurveTo(bow[0], bow[1], a, b); x.stroke();
    const z = phone ? 13 : 17, g = x.createRadialGradient(a, b, z * 0.6, a, b, z * 6);
    g.addColorStop(0, '#ffe9b0a0'); g.addColorStop(0.3, '#ffd98a38'); g.addColorStop(1, '#ffd98a00');
    x.globalAlpha = sun.k * lamps * (1 - 0.6 * focusT); x.fillStyle = g; x.fillRect(a - z * 6, b - z * 6, z * 12, z * 12);
    x.fillStyle = sun.el < 8 ? '#ffc56e' : '#fff0c2'; x.beginPath(); x.arc(a, b, z, 0, 7); x.fill();
    x.globalAlpha = 1;
  }
  // its light across the board: warm on the near side of it, cool on the far
  function wash() {
    if (!sun.k) return;
    const c = P(0, 0, 0), f = Math.hypot(sun.to[0], sun.to[1]) || 1, a = P(sun.to[0] / f * RIM, sun.to[1] / f * RIM, 0), g = x.createLinearGradient(a[0], a[1], 2 * c[0] - a[0], 2 * c[1] - a[1] + 0.01), k = sun.k * f;
    g.addColorStop(0, `rgb(255 226 150 / ${0.34 * k})`); g.addColorStop(0.45, 'rgb(255 226 150 / 0)'); g.addColorStop(0.55, 'rgb(14 30 64 / 0)'); g.addColorStop(1, `rgb(14 30 64 / ${0.34 * k})`);
    ring(RIM, 0); x.fillStyle = g; x.fill();
  }
  // the clouds': soft, on the ground away from the sun, by the same shortened fall as the aircraft's
  function shadeDecks() {
    if (!sun.k || !works || cam.sp < 0.05) return;
    if (!smudge) { smudge = el('canvas'); smudge.width = smudge.height = 64; const c = smudge.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgb(10 26 34 / 1)'); g.addColorStop(0.45, 'rgb(10 26 34 / .6)'); g.addColorStop(1, 'rgb(10 26 34 / 0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    const l = Math.hypot(...cast) || 1;
    for (const d of decks) {
      if (d.kind === KINDS.high) continue;
      const far = Math.min(0.2, zOf(d.ft + (rel ? rel.at(0, 0) : 0)) * l); x.globalAlpha = (d.kind === KINDS.mid ? 0.1 : d.share > 0.5 ? 0.12 : 0.3) * sun.k * (1 - 0.5 * focusT);
      for (const t of d.tufts) {
        const e = t.e + cast[0] / l * far, n = t.n + cast[1] / l * far, r = t.z * K * 1.25;
        if (Math.hypot(e, n) + t.z > 1) continue;
        const p = P(e, n, hAt(e, n)); x.drawImage(smudge, p[0] - r, p[1] - r * cam.sp, 2 * r, 2 * r * cam.sp);
      }
    }
    x.globalAlpha = 1;
  }
  // an upright thing's shadow on the ground
  function shade(e, n, high, wide) {
    if (!sun.k) return;
    const e1 = e + cast[0] * high, n1 = n + cast[1] * high, a = P(e, n, hAt(e, n)), b = P(e1, n1, hAt(e1, n1));
    x.strokeStyle = `rgb(10 26 24 / ${0.34 * sun.k})`; x.lineWidth = wide; x.lineCap = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); x.lineCap = 'butt';
  }
  // an aircraft's: its own outline, on the ground away from the sun (nearer than it would really fall, or most would miss the board)
  // All in one shape, so planes in line on an approach don't pile up black
  function shadePlanes() {
    if (!sun.k) return;
    x.beginPath();
    for (const p of all.values()) {
      const l = Math.hypot(...cast) || 1, far = Math.min(0.2, (p.pos[2] - hAt(p.pos[0], p.pos[1])) * l), e = p.pos[0] + cast[0] / l * far, n = p.pos[1] + cast[1] / l * far;
      if (Math.hypot(e, n) > 0.98 || !(p.a > 0.01)) continue;
      const o = P(e, n, hAt(e, n)), ax = axes(p.heading), z = p.px * p.a, w = p.sh.body.reduce((m, q) => Math.max(m, q[2]), 0);
      const put = (pts) => { const q = pts.map(([f, s]) => { const c = cam.at(ax.f[0] * f + ax.s[0] * s, ax.f[1] * f + ax.s[1] * s, 0); return [o[0] + c[0] * z, o[1] + c[1] * z]; }); if (q.reduce((m, a, i) => { const b = q[(i + 1) % q.length]; return m + a[0] * b[1] - b[0] * a[1]; }, 0) < 0) q.reverse(); q.forEach((a, i) => x[i ? 'lineTo' : 'moveTo'](a[0], a[1])); x.closePath(); };
      for (const t of p.sh.parts) if (t.k === 'flat' && !t.tone) put(t.pts);
      put([[-0.5, 0], [-0.3, w], [0.42, w], [0.5, 0], [0.42, -w], [-0.3, -w]]);
    }
    x.fillStyle = `rgb(10 26 24 / ${0.36 * sun.k})`; x.fill();
  }
  function teaseWool() {
    wool = Array.from({ length: 8 }, (_, i) => {
      const c = el('canvas'), o = c.getContext('2d'), rnd = random(101 + i * 57), high = i > 3;
      c.width = 220; c.height = 130;
      for (let j = 0; j < (high ? 90 : 150); j++) {
        const a = rnd() * 6.283, d = rnd() ** 0.7, px = 110 + Math.cos(a) * d * 78, up = Math.sin(a) * d, py = 72 + up * (high ? 16 : 34), z = (high ? 9 : 14) + rnd() * 14 * (1 - d * 0.6);
        const sh = clamp(0.93 - up * 0.13 + rnd() * 0.05, 0.74, 1), v = (n) => Math.round(255 * sh * n), g = o.createRadialGradient(px, py - z * 0.25, 0, px, py, z);
        g.addColorStop(0, `rgb(${v(1)} ${v(1)} ${v(1)} / .85)`); g.addColorStop(0.55, `rgb(${v(0.98)} ${v(0.99)} ${v(1)} / .5)`); g.addColorStop(1, `rgb(${v(0.96)} ${v(0.98)} ${v(1)} / 0)`);
        o.fillStyle = g; o.fillRect(px - z, py - z, 2 * z, 2 * z);
      }
      return c;
    });
  }
  function paintDecks() {
    const list = frame.clouds ? S.cloudLayers(frame.wx, Date.now()) || [] : [], k = JSON.stringify(list);
    if (k === deckKey) return;
    deckKey = k;
    if (list.length && works === undefined) works = cloudWorks(phone ? 224 : 352, random);
    if (list.length && !works && !wool) teaseWool();
    decks = list.map((l, n) => {
      const rnd = random(977 + n * 4211), high = l.kind === 'high' || l.kind === 'mid', tufts = [], cells = [];
      for (let e = -0.95; e <= 0.95; e += 0.05) for (let m = -0.95; m <= 0.95; m += 0.05) if (Math.hypot(e, m) < 0.95) cells.push([e, m, false]);
      for (let left = cells.length * (1 - Math.min(0.97, l.share)), open = cells.length, i = 0; open > left && i < 400; i++) {
        const [e, m] = cells[Math.floor(rnd() * cells.length)], z = 0.09 + rnd() * 0.07;
        tufts.push({ e, n: m, z, i: Math.floor(rnd() * 4) + (high ? 4 : 0) });
        for (const c of cells) if (!c[2] && Math.hypot(c[0] - e, c[1] - m) < z) { c[2] = true; open--; }
      }
      return { ...l, tufts, kind: KINDS[l.kind] ?? KINDS.heap, big: { high: 1.8, mid: 1.6, sheet: 1.4, storm: 1.9 }[l.kind] || (l.type === 'SF' || l.type === 'CF' ? 0.8 : 1.2) };
    });
  }
  // a layer is put together off to one side, solid, then laid over the scene in one go: clouds that overlap don't show through each other
  function drawDeck(d, u, k = 1) {
    if (works) {
      const q = Math.min(dpr, 1.5), w = Math.round(W * q), h = Math.round(H * q);
      veil ||= el('canvas');
      if (veil.width !== w || veil.height !== h) { veil.width = w; veil.height = h; }
      const c = veil.getContext('2d'), put = d.tufts.map((t) => [P(t.e, t.n, u), t]).sort((a, b) => a[0][2] - b[0][2]);
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.setTransform(q, 0, 0, q, 0, 0);
      for (const [p, t] of put) {
        const r = t.z * K * d.big, z = r * REACH, y = p[1] - works.mid * cam.cp * r, pic = works.pic(d.kind, t.i % PER);
        if (pic && p[0] > -z && p[0] < W + z && y > -z && y < H + z) c.drawImage(pic, p[0] - z, y - z, 2 * z, 2 * z);
      }
      x.globalAlpha = (d.kind === KINDS.high ? 0.7 : d.kind === KINDS.mid ? 0.85 : d.share > 0.5 ? 0.66 : 0.9) * (1 - 0.4 * cam.cp ** 8) * (1 - 0.6 * focusT) * (1 - 0.35 * cam.sp ** 8) * k; x.drawImage(veil, 0, 0, W, H); x.globalAlpha = 1;
      return;
    }
    const thin = (d.share > 0.5 ? 0.32 : 0.62) * (1 - 0.55 * focusT) * (1 - 0.3 * night) * (1 - 0.45 * cam.sp ** 8) * k, put = d.tufts.map((t) => [P(t.e, t.n, u), t]).sort((a, b) => a[0][2] - b[0][2]);
    x.globalAlpha = thin;
    for (const [p, t] of put) { const w = t.z * K * 2.3, h = w * 0.59 * (0.55 * cam.cp + 0.85 * cam.sp + 0.7 * cam.sp ** 6); x.drawImage(wool[t.i], p[0] - w / 2, p[1] - h * 0.6, w, h); }
    x.globalAlpha = 1;
  }
  // ---- the camera
  let cam = camera(0, 30), K = 100, ox = 0, oy = 0;
  function aim() {
    cam = camera(yaw, tilt);
    const roomW = W / 2 - (phone ? 8 : 60), roomH = (H - (phone ? 90 : 96)) / (2 * RIM * cam.sp + 40000 * TALL * cam.cp + 0.05);
    K = Math.min(roomW / OUT, roomH) * zoom * zoomK;
    if (tailT > 0.001) K = Math.exp(Math.log(K) + (Math.log(near * frame.rangeKm * zoom) - Math.log(K)) * tailT);
    if (tailing || guard) {   // the smallest step: this close it's plenty
      const p = cur && all.get(cur.key), v = p ? `${Math.max(5, Math.round(p.px / (p.sh.L * K / (frame.rangeKm * 1000))))}×` : ''; si.value = si.min; si.disabled = true; if (sn.textContent !== v) sn.textContent = v;
    } else { si.disabled = false; rescale(Math.min(roomW / OUT, roomH) / (frame.rangeKm * 1000)); }
    const [px, py] = cam.at(...target);
    const held = Math.max(focusT, tailT);   // on an aircraft, or the airport in Tower
    ox = W / 2 - px * K + pan[0] * (1 - held) + nudge[0] * held;
    // unzoomed, the middle is halfway up the sky. Zooming in holds on to the airport (or you): brought to the middle, or in Elevation kept where it stands
    const lift = 20000 * TALL * cam.cp * K / (zoom > 1 ? zoom ** (1 + clamp(tilt / 20, 0, 1)) : 1);
    oy = H / 2 - raised * tailT + pan[1] * (1 - held) + nudge[1] * held + lift * (1 - held) - py * K + (one && held ? (phone ? 0.08 : 0.06) * H * held : 0);
  }
  let face = start && kind === 'side' ? start.yaw : 0;   // the way Elevation faces
  let nudge = [0, 0], nudged = '';   // the same with one aircraft selected (whose), given up when it's another's turn
  let pan = [0, 0], home = false;   // slid by hand; home: easing back to the middle
  let focusT = 0;   // 0 the whole model, 1 on one plane
  const zOf = (ft) => (ft - (rel ? rel.base : 0)) * TALL, hAt = (e, n) => {
    if (!rel) return 0;
    const h = Math.hypot(e, n) <= 1 ? rel.at(e, n) - rel.base : 0;
    if (tailT < 0.02 || !field?.mesh) return h * TALL;
    const [a, b] = fieldAt(), k = NEAR / frame.rangeKm, u = (e - a) / k, v = (n - b) / k, t = clamp((1 - Math.hypot(u, v)) / 0.3, 0, 1) * tailT;   // on the airport's own ground
    return (t ? h + (field.rel.at(u, v) - rel.base - h) * t : h) * TALL;
  };
  const P = (e, n, u) => { const p = cam.at(e, n, u); return [ox + p[0] * K, oy + p[1] * K, p[2]]; };
  // lay a from-above picture on the plane at height u
  function lay(img, u) {
    const o = P(0, 0, u), ex = P(1, 0, u), nx = P(0, 1, u), N = img.width / 2 / RIM;
    x.save();
    x.transform((ex[0] - o[0]) / N, (ex[1] - o[1]) / N, -(nx[0] - o[0]) / N, -(nx[1] - o[1]) / N, o[0], o[1]);
    x.drawImage(img, -img.width / 2, -img.width / 2);
    x.restore();
  }
  function stroke(pts) {
    const m = 60;
    let on = false; x.beginPath();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1]; let t0 = 0, t1 = 1;
      for (const [p, q] of [[-dx, a[0] + m], [dx, W + m - a[0]], [-dy, a[1] + m], [dy, H + m - a[1]]]) { if (!p) { if (q < 0) t1 = -1; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p); }
      if (t0 > t1) { on = false; continue; }
      if (!on || t0 > 0) x.moveTo(a[0] + dx * t0, a[1] + dy * t0);
      x.lineTo(a[0] + dx * t1, a[1] + dy * t1); on = t1 === 1;
    }
    x.stroke();
  }
  const ring = (r, u) => { x.beginPath(); const o = P(0, 0, u); x.ellipse(o[0], o[1], r * K, r * K * cam.sp, 0, 0, 7); };
  function words(t, px, py, font, align = 'center', fill = '#fff') {
    x.font = `${font}px ${FONT}`; x.textAlign = align; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.lineWidth = 3; x.strokeStyle = '#17324acc'; x.strokeText(t, px, py); x.fillStyle = fill; x.fillText(t, px, py);
  }
  const towers = [];   // the other airports' as drawn: [code, x, y]
  let hover = '';
  // the one under the pointer, the nearest if two are close, whatever labels lie over it; only an aircraft right there comes first
  function towerAt(px, py) {
    if (tailT > 0.5) return '';
    let best = 1e9, code = '';
    for (const [c, X, Y] of towers) { const up = Math.max(12, 30 * cam.cp), d = Math.hypot(px - X, py - (Y - up / 3)); if (Math.abs(px - X) < 20 && py > Y - up - 4 && py < Y + 22 && d < best) { best = d; code = c; } }
    for (const p of all.values()) if (!p.gone && !p.f.gnd && p.a > 0.5) { const d = Math.hypot(px - p.X, py - p.Y); if (d < 9 && d < best) return ''; }
    return code;
  }
  const say = [];   // the scales' words: [text, x, y, font, align, colour, alpha]
  function sayAll() {
    const taken = one ? [] : [...all.values()].filter((p) => p.shown && p.la > 0).map((p) => S.boxOf({ X: p.X, Y: p.Y, size: p.sizes }, p.shown.k, p.shown.d));
    for (const [t, px, py, font, align, fill, a] of say) {
      const w = width(t, font), l = align === 'left' ? px : align === 'right' ? px - w : px - w / 2;
      const free = !taken.some((b) => b.l < l + w + 3 && b.r > l - 3 && b.t < py + 9 && b.b > py - 9);
      if (free) { x.globalAlpha = a; words(t, px, py, font, align, fill); taken.push({ l, r: l + w, t: py - 8, b: py + 8 }); }
    }
    say.length = 0; x.globalAlpha = 1;
  }
  // a little control tower where the airport is; just a dot when the centre is wherever you are
  function drawTower(c, k = 1, lit = true) {
    const h = Math.max(9, (phone ? 20 : 25) * cam.cp) * k, w = (phone ? 2.6 : 3.2) * k, flat = Math.max(0.25, cam.sp);
    x.fillStyle = '#0b1c2a66'; x.beginPath(); x.ellipse(c[0], c[1], w * 2.4, w * 2.4 * flat, 0, 0, 7); x.fill();
    x.fillStyle = lit ? '#ff9b3d' : '#e9dcc6';
    if (!frame.apt && lit) { x.beginPath(); x.ellipse(c[0], c[1], 5, 5 * Math.max(0.5, cam.sp), 0, 0, 7); x.fill(); return; }
    const t = c[1] - h;
    x.beginPath(); x.moveTo(c[0] - w, c[1]); x.lineTo(c[0] - w * 0.62, t); x.lineTo(c[0] + w * 0.62, t); x.lineTo(c[0] + w, c[1]); x.ellipse(c[0], c[1], w, w * flat, 0, 0, Math.PI); x.fill();
    x.fillStyle = '#1d3c5b'; x.beginPath(); x.moveTo(c[0] - w * 1.3, t); x.lineTo(c[0] - w * 2, t - w * 1.9); x.lineTo(c[0] + w * 2, t - w * 1.9); x.lineTo(c[0] + w * 1.3, t); x.closePath(); x.fill();
    x.fillStyle = lit ? '#ffb468' : '#fff6e4'; x.beginPath(); x.ellipse(c[0], t - w * 1.9, w * 2.2, Math.max(1.4, w * 2.2 * flat), 0, 0, 7); x.fill();
  }
  // ---- Follow: one aircraft by itself, close in, down to the runway and after, until told otherwise
  let tailing = false, tailT = 0, low = 0, near = 0, landed = false, newsTimer = 0;   // tailT: eased in and out; low: its height above the ground as drawn, ft, eased; near: pixels to a km, eased
  function tail(on) {
    on = !!on && one && !!cur && all.has(cur.key);
    press(fb, on && !guard);
    if (on === tailing) return;
    tailing = on; if (!guard) { clearTimeout(newsTimer); newsTimer = 0; quiet(); }
    if (on) { const p = all.get(cur.key); cur.mine = true; landed = !!p.f.gnd; low = Math.max(0, (p.pos[2] - hAt(p.pos[0], p.pos[1])) / TALL); turn(); }
    zoom = 1; nudge = [0, 0]; onFollow?.(on ? cur.key : null, !guard); kick();
  }
  let waiting = '';   // Tower's words between flights
  function tell(t) { news.textContent = t; news.className = 'news on'; clearTimeout(newsTimer); newsTimer = setTimeout(() => { newsTimer = 0; quiet(); }, 12000); }
  function quiet() { if (newsTimer) return; if (waiting && news.textContent !== waiting) news.textContent = waiting; news.className = waiting ? 'news on' : 'news'; }
  const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function follow() { if (guard && tailing) { guard = null; waiting = ''; press(tb, false); press(fb, true); quiet(); onFollow?.(cur.key, true); } else tail(!tailing); }   // from Tower: stay with this one
  // ---- Tower: the airport close in, and each landing and takeoff followed as it happens (which, follow.js decides)
  let guard = null, lifted = 0, raised = 0;   // lifted: how far up the aircraft goes to clear the table, px; raised: eased
  function stand(on) {
    on = !!on && !!frame?.apt;
    if (on === !!guard) return;
    guard = on ? { watch: watchTower(), apt: frame.apt, log: new Map() } : null; waiting = ''; press(tb, on);
    if (on) { tail(false); cur = null; if (!one) onSingle?.(true); else { card(); turn(); } args && update(...args); }
    else { tail(false); quiet(); if (one) onSingle?.(false); }
    zoom = 1; nudge = [0, 0]; kick();
  }
  function keepWatch(here) {
    if (guard.apt !== frame.apt) { if (!frame.apt) { setTimeout(() => stand(false), 0); return; } guard = { watch: watchTower(), apt: frame.apt, log: new Map() }; tail(false); cur = null; }
    if (!tailing) approach({ lat: frame.lat, lon: frame.lon, ends: [{ code: frame.apt }] });
    const { now: is, next } = guard.watch.step(here, field?.code === frame.apt ? field.runs : null, { apt: frame.apt, at: [frame.lat, frame.lon], elevation: rel ? rel.at(0, 0) : 0 }, Date.now());
    if (is && is.key !== cur?.key && all.has(is.key)) {
      if (tailing) tail(false);
      cur = kept = { key: is.key, i: 0, mine: true }; tail(true);
      if (is.what === 'off' && !all.get(is.key).f.gnd) { landed = false; tell(`Took off, ${clock()}`); }
    } else if (!is && cur) { tail(false); cur = null; }
    const n = next && all.get(next.key)?.f;
    waiting = is ? '' : n ? `Next in, ${n.flightNo || n.cs}${n.ends ? ` from ${n.ends[0].city || n.ends[0].code}` : ''}, ${Math.max(2, Math.round(next.eta / 60))} min` : `Watching ${frame.apt}`;
    fb.disabled = !tailing; quiet();
    listing(here);
  }
  // its arrivals and departures; the notice sits clear above them where there isn't room beside
  function listing(here) {
    sheet.show(guard && here ? timetable(here, guard.apt, Date.now(), guard.log) : null, cur?.key, clamp(Math.floor((H * 0.45 - 90) / (phone ? 74 : 52)), 2, 6));
    const tall = guard && W < 1100 ? sheet.box.offsetHeight : 0;
    news.style.bottom = tall ? `${tall + 26}px` : ''; lifted = tall * 0.4;
  }
  // the ground close to: round the airport it's near, with its runways and, from the satellite, a sharper middle; elsewhere the
  // satellite's under the aircraft, laid again further on as it goes. The one before stays until the next has faded in
  const NEAR = 16, CORE = 5;   // km
  let field = null, before = null, laying = '';
  const peel = (o) => { o?.mesh?.drop(); o?.core?.drop(); };
  function under(f) {   // en route: [name, lat, lon] a little ahead of it, or where it was laid last while that still does
    if (surface !== 'photo' || !tailing || f.lat == null) return null;
    if (field?.route) { const o = S.offset(f, field); if (Math.hypot(o.e, o.n) < 7.5) return [field.code, field.lat, field.lon]; }
    const a = (f.trk ?? 0) * Math.PI / 180, d = f.trk == null || f.gnd ? 0 : 5, lat = f.lat + d * Math.cos(a) / KM_PER_DEG, lon = f.lon + d * Math.sin(a) / KM_PER_DEG / Math.cos(f.lat * Math.PI / 180);
    return [`~${lat.toFixed(2)}_${lon.toFixed(2)}`, lat, lon];
  }
  async function approach(f) {
    const port = land && mesh && fieldFor(f, frame.airports), at = port || (land && mesh && under(f));
    if (!at) return;
    const [code, lat, lon] = at, route = !port, k = [code, relKey, surface, night].join();
    if (field?.key === k || laying === k || (route && laying.startsWith('~'))) return;
    laying = k;
    const same = field?.code === code ? field : null, real = surface === 'photo', stale = () => !alive || !land || laying !== k;
    try {
      const [got, runs] = await Promise.all([same?.rel || relief(lat, lon, NEAR, 257), route ? null : same?.runs || runwaysOf(code)]);
      if (stale() || !got) return;
      const img = real ? await photo(lat, lon, NEAR, phone || (route && f.altFt > 10000) ? 1024 : 2048, got) : await paintMap(NEAR, null, { lat, lon }, 0.9).then((g) => g && mapOnly(g));
      if (stale() || !img) return;
      const mine = same || { code, lat, lon, route, rel: got, mesh: land.add(got), at: performance.now() };
      mine.mesh.skin(img); mine.core?.drop(); mine.core = null;
      Object.assign(mine, { key: k, real, runs });
      if (!same) { peel(before); before = field; field = mine; }
      kick();
      if (!real || route) return;
      const mid = middle(got, CORE / NEAR), fine = await photo(lat, lon, CORE, phone ? 1024 : 2048, mid);
      if (!fine || !alive || !land || field !== mine || mine.key !== k) return;
      mine.core = land.add(mid); mine.core.skin(fine); mine.coreAt = performance.now(); kick();
    } finally { if (laying === k) laying = ''; }
  }
  const fieldAt = (o = field) => { const d = S.offset(o, frame); return [d.e / frame.rangeKm, d.n / frame.rangeKm]; };
  function layField() {
    if (!field || tailT < 0.02) return;
    const now = performance.now(), shade = (since) => clamp((now - since) / 700, 0, 1);
    if (before && shade(field.at) === 1) { peel(before); before = null; }
    for (const o of [before, field]) {
      if (!o) continue;
      const [e, n] = fieldAt(o), q = P(e, n, (o.rel.base - rel.base) * TALL), t = o === before ? 1 : shade(o.at);
      const lay = (m, km, a, more) => { const k = km / frame.rangeKm; m.draw({ cam, K: K * k, ox: q[0], oy: q[1], tall: TALL / k, sun, night, rings: [], ringA: 0, real: o.real, fade: 0.7, bare: true, a: a * tailT, km, ...more }); };
      lay(o.mesh, NEAR, t);
      if (o.core) lay(o.core, CORE, t * shade(o.coreAt), { lift: o.mesh.boost * NEAR / CORE });
    }
  }
  let shown = null;   // the relief's picture this frame
  function drawTop() {
    if (ground && !mesh) lay(ground, 0);
    const rings = S.distTicks(frame.rangeKm, frame.units.dist, phone ? 2 : 4).map((t) => t.km / frame.rangeKm).filter((v) => v < 0.98);
    shown = mesh && land.begin(W, H, dpr) && mesh.draw({ cam, K, ox, oy, tall: TALL, sun, night, rings, ringA: 1 - focusT * 0.6, real: photoOn(), km: frame.rangeKm }) ? land.canvas : null;
    if (shown) { layField(); x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(shown, 0, 0); x.restore(); } else if (!ground) { ring(RIM, 0); x.fillStyle = paint([104, 134, 76]); x.fill(); }
    if (!shown) wash();
  }
  function drawGround(tags) {
    if (tailT > 0.6) { drawTop(); return; }   // close in, the ring and the rest are far off the edges
    board({ x, P, K, cam, yaw, phone, paint, facing, ground: drawTop, sun });
    const h = DEEP * cam.cp * K;
    // distance rings, their miles written along the near side
    const far = 1 - focusT * 0.6, f = phone ? 12 : 13;
    x.globalAlpha = far;
    for (const t of S.distTicks(frame.rangeKm, frame.units.dist, phone ? 2 : 4)) {
      const r = t.km / frame.rangeKm, ge = -cam.sy * r, gn = -cam.cy * r;
      if (r < 0.98 && !shown) { x.strokeStyle = '#ffffff58'; x.lineWidth = 1; ring(r, 0); x.stroke(); }
      const p = P(ge, gn, hAt(ge, gn));
      if (r * K * cam.sp > 22) { say.push([t.text, p[0], p[1], `500 ${f}`, 'center', '#eaf3f7', far]); tags.push({ l: p[0] - 24, r: p[0] + 24, t: p[1] - 9, b: p[1] + 9 }); }
    }
    // side on the rings are a line: the miles go along the board's front edge instead, both ways from the middle
    const ruled = clamp(1 - cam.sp / 0.1, 0, 1) * far;
    if (ruled > 0.02) for (const t of S.distTicks(frame.rangeKm, frame.units.dist, phone ? 2 : 4)) for (const s of [-1, 1]) {
      const r = s * t.km / frame.rangeKm, p = P(cam.cy * r, -cam.sy * r, 0);
      if (Math.abs(r) > 0.98 || p[0] < 16 || p[0] > W - 16) continue;
      x.globalAlpha = ruled; x.strokeStyle = '#ffffffb0'; x.lineWidth = 1; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0], p[1] + 6); x.stroke(); x.globalAlpha = far;
      say.push([t.text, p[0], p[1] + (phone ? 14 : 16), `500 ${f}`, 'center', '#eaf3f7', ruled]); tags.push({ l: p[0] - 24, r: p[0] + 24, t: p[1], b: p[1] + 25, hard: true });
    }
    // side on, just what's at either end of the board, whichever way it faces
    const ends = [-1, 1].map((s) => [S.POINTS[Math.round((yaw + 90 * s + 720) / 45) % 8], cam.cy * s, -cam.sy * s]);
    for (const [t, e, n] of kind === 'side' ? ends : [['N', 0, 1], ['E', 1, 0], ['S', 0, -1], ['W', -1, 0]]) {
      if (cam.sp > 0.16) continue;   // they're on the ring
      const p = P(e * (OUT + 0.055), n * (OUT + 0.055), 0);
      say.push([t, clamp(p[0], 11, W - 11), p[1] + (n * cam.cy + e * cam.sy < -1e-6 ? h : 0), `700 ${phone ? 15 : 18}`, 'center', t === 'N' ? '#ffb468' : '#fff', far]);
    }
    towers.length = 0;
    for (const [code, lat, lon] of frame.airports) {
      const o = S.offset({ lat, lon }, frame), e = o.e / frame.rangeKm, n = o.n / frame.rangeKm;
      if (Math.hypot(e, n) > 0.97 || code === frame.apt) continue;
      const p = P(e, n, hAt(e, n)), over = hover === code;
      if (tailT > 0.5 && field?.code === code) continue;   // it would stand on the runways
      drawTower(p, over ? 1.05 : 0.78, over); towers.push([code, p[0], p[1]]);   // a tap on one goes there
      if (focusT < 0.5) { say.push([code, p[0], p[1] + (phone ? 11 : 12), `650 ${phone ? 11 : 13}`, 'center', over ? '#ffb468' : '#f3ead9', 1 - focusT]); tags.push({ l: p[0] - 15, r: p[0] + 15, t: p[1] - 26 * cam.cp, b: p[1] + 19, hard: true }); }
    }
    const c0 = P(0, 0, hAt(0, 0));
    if (!frame.apt) drawTower(c0);
    if (!one) { say.push([frame.apt || 'You', c0[0], c0[1] + (phone ? 12 : 14), `700 ${f}`, 'center', '#ffb468', 1]); tags.push({ l: c0[0] - 18, r: c0[0] + 18, t: c0[1] - 34 * cam.cp, b: c0[1] + 21 }); }
    x.globalAlpha = 1;
  }
  // height marks up a pole at the left edge of the ground, whichever way it's turned
  function drawPole(tags) {
    const a = 1 - Math.max(focusT, tailT);
    if (a < 0.05) return;
    const o = P(0, 0, 0), left = Math.max(phone ? 6 : 14, o[0] - K * OUT), up = (ft) => o[1] - zOf(ft) * cam.cp * K;
    if (40000 * TALL * cam.cp * K < 60) return;   // looking nearly straight down
    x.globalAlpha = a;
    x.strokeStyle = '#ffffff90'; x.lineWidth = 1; x.beginPath(); x.moveTo(left, Math.min(H, o[1])); x.lineTo(left, Math.max(0, up(42000))); x.stroke();
    for (const l of S.altLines(frame.units.alt, phone).filter((q) => q.ft > 8000 && zOf(q.ft) > 0.06)) {
      const y = up(l.ft);
      if (frame.clouds) {   // with the clouds: a faint hoop round the sky at that height, the far side fainter
        x.lineWidth = 1;
        for (const [from, k] of [[Math.PI, '2e'], [0, '4a']]) { x.strokeStyle = `#dcebf5${k}`; x.beginPath(); x.ellipse(o[0], y, K * RIM, K * RIM * cam.sp, 0, from, from + Math.PI); x.stroke(); }
      }
      x.beginPath(); x.moveTo(left - 4, y); x.lineTo(left + 5, y); x.strokeStyle = '#fff'; x.stroke();
      say.push([l.text, left + 9, y, `400 ${phone ? 11 : 13}`, 'left', '#e3eef5', a]);
      tags.push({ l: left, r: left + (phone ? 52 : 72), t: y - 9, b: y + 9, hard: true });
    }
    x.globalAlpha = 1;
  }

  // ---- one aircraft
  const SUNLIT = [255, 255, 255], SHADE = [23, 50, 74];
  function drawPlane(p, px, alpha) {
    if (!(alpha > 0.01) || p.X < -px || p.X > W + px || p.Y < -px || p.Y > H + px) return;
    const eye = tilt < 20 ? camera(yaw, 20) : cam;   // side on, the wings are seen as from a little above, so the way it's heading shows
    const { sh } = p, back = isSel(p) ? 0 : 0.5 * focusT, rgb = back ? p.rgb.map((v, i) => v + ([70, 100, 105][i] - v) * back) : p.rgb, size = px, ax = axes(p.heading, p.f.gnd ? 0 : p.climb), c = P(...p.pos);
    const level = tilt < 20 ? (1 - Math.max(0, tilt) / 20) * eye.sp * (ax.f[0] * eye.sy + ax.f[1] * eye.cy) : 0;   // but not the body: it would look nose up or down as the board turns
    const at = ([f, s, u]) => {
      const q = eye.at(ax.f[0] * f + ax.s[0] * s + ax.u[0] * u, ax.f[1] * f + ax.s[1] * s + ax.u[1] * u, ax.f[2] * f + ax.s[2] * s + ax.u[2] * u);
      return [c[0] + q[0] * size, c[1] + (q[1] + f * level) * size, q[2]];
    };
    x.globalAlpha = alpha;
    const over = clamp((cam.sp - 0.6) / 0.35, 0, 1);   // the more from above, the more it needs an edge against the ground and clouds
    if (over) {
      const w = sh.body.reduce((m, q) => Math.max(m, q[2]), 0), ring = (pts) => { pts.forEach((v, i) => { const q = at(v); x[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); x.closePath(); };
      x.beginPath();
      for (const t of sh.parts) if (t.k === 'flat' && !t.tone) ring(t.pts.map(([f, s]) => [f, s, 0]));
      ring([[-0.5, 0, 0], [-0.3, w, 0], [0.42, w, 0], [0.5, 0, 0], [0.42, -w, 0], [-0.3, -w, 0]]);
      x.strokeStyle = `rgb(8 24 44 / ${0.7 * over})`; x.lineWidth = clamp(size * 0.09, 1, 7); x.lineJoin = 'round'; x.stroke();
    }
    const L = p.paint, dull = (c) => c.map((v, i) => v + ([70, 100, 105][i] - v) * back), cream = dull(L ? L.body : [250, 247, 238]), top = mix(cream, SUNLIT, 0), side = mix(cream, SHADE, 0.2), pod = L ? dull(L.pods) : cream, podTop = mix(pod, SHADE, 0.12), podSide = mix(pod, SHADE, 0.34), fin = L && L.fin.map((c) => mix(dull(c), SHADE, 0.08)), wing = L ? mix(dull([232, 236, 240]), SHADE, 0.02) : mix(rgb, SHADE, p.colour === '#ffffff' ? 0.06 : 0.08);
    const tube = (secs, fill, under) => {
      // the outline of a tapering tube: sections joined edge to edge, and a disc at each so it holds up end on
      const q = secs.map(([f, u, r, s = 0]) => [...at([f, s, u]), r * size]), a = q[0], b = q[q.length - 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = len > 0.5 ? -(b[1] - a[1]) / len : 0, ny = len > 0.5 ? (b[0] - a[0]) / len : 1;
      const paint = (style, dx, dy, k) => {
        x.fillStyle = style; x.beginPath();
        q.forEach(([X, Y, , r], i) => x[i ? 'lineTo' : 'moveTo'](X + nx * r * k + dx * r, Y + ny * r * k + dy * r));
        for (let i = q.length - 1; i >= 0; i--) x.lineTo(q[i][0] - nx * q[i][3] * k + dx * q[i][3], q[i][1] - ny * q[i][3] * k + dy * q[i][3]);
        x.closePath(); x.fill();
        x.beginPath(); for (const [X, Y, , r] of q) { x.moveTo(X + dx * r + r * k, Y + dy * r); x.arc(X + dx * r, Y + dy * r, r * k, 0, 7); } x.fill();
      };
      if (size > 13) {   // lacquer: a strip of sky along the top, the paint, a shaded belly and a little light back off the ground
        const r = Math.max(...q.map((v) => v[3])), up = ny > 0 ? -1 : 1, cx = (a[0] + b[0]) / 2, cy = q.reduce((m, v) => m + v[1], 0) / q.length, g = x.createLinearGradient(cx + nx * r * up, cy + ny * r * up, cx - nx * r * up, cy - ny * r * up), c = nums(fill);
        for (const [t, k] of [[0, -0.16], [0.15, -0.02], [0.2, 0.92], [0.33, 0.92], [0.39, 0.06], [0.56, -0.12], [0.8, -0.52], [0.92, -0.56], [1, -0.3]]) g.addColorStop(t, k > 0 ? mix(c, [255, 255, 255], k) : mix(c, [34, 54, 84], -k));
        paint(g, 0, 0, 1);
      } else paint(under, 0, 0, 1);
    };
    // an engine's polished lip and the dark inside it, when it faces this way
    const lip = ({ b, r }) => {
      if (at([b[0] + 0.1, b[1], b[2]])[2] <= at(b)[2]) return;
      x.beginPath(); for (let i = 0; i <= 20; i++) { const g = i / 20 * 6.2832, q = at([b[0] + r * 0.12, b[1] + Math.cos(g) * r * 0.86, b[2] + Math.sin(g) * r * 0.86]); x[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }
      x.fillStyle = '#1c2530'; x.fill(); x.strokeStyle = '#dfe6ec'; x.lineWidth = Math.max(0.8, r * size * 0.16); x.stroke();
    };
    // windows and doors, printed along the side that's seen
    const print = () => {
      const S1 = sh.body, on = (f) => { let i = 1; while (i < S1.length - 1 && S1[i][0] < f) i++; const a = S1[i - 1], b = S1[i], t = clamp((f - a[0]) / (b[0] - a[0] || 1), 0, 1); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
      const s = at([0, 1, 0])[2] > at([0, -1, 0])[2] ? 1 : -1, put = (f, k, h) => { const [u, r] = on(f); return at([f, s * r * Math.sqrt(1 - h * h) * k, u + r * h]); };
      const wide = Math.hypot(put(0.2, 1, 0)[0] - put(0, 1, 0)[0], put(0.2, 1, 0)[1] - put(0, 1, 0)[1]) / (0.2 * size); if (wide < 0.25) return;
      const n = Math.round(clamp(sh.L * 1.05, 18, 62)), z = Math.max(0.5, size * 0.0042);
      x.fillStyle = `rgb(38 54 74 / ${size > 120 ? 0.9 : 0.6})`; x.beginPath();
      for (let i = 0; i <= n; i++) { const f = -0.3 + 0.64 * i / n; if (Math.abs(f - 0.03) < 0.012) continue; const p = put(f, 1, 0.24); x.moveTo(p[0] + z * wide, p[1]); x.ellipse(p[0], p[1], z * wide, z * 1.3, 0, 0, 7); }
      x.fill();
      if (size < 130) return;
      x.strokeStyle = 'rgb(60 78 100 / .6)'; x.lineWidth = Math.max(0.6, size * 0.0026);
      for (const f of [0.37, -0.335]) { x.beginPath(); [[f, 0.5], [f + 0.017, 0.5], [f + 0.017, -0.14], [f, -0.14]].forEach(([a, h], i) => { const p = put(a, 1, h); x[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); x.closePath(); x.stroke(); }
    };
    const draw = (part) => {
      if (part.k === 'flat') {
        const q = part.pts.map(at);
        if (size > 20 && !part.fin && !part.tone) {   // cast, so it has thickness: its underside, in shade
          const d = part.pts.map(([f, s, u]) => at([f, s, u - 0.016]));
          x.fillStyle = x.strokeStyle = mix(nums(wing), [30, 48, 74], 0.55); x.lineWidth = 0.6; x.beginPath();
          q.forEach((a, i) => { const j = (i + 1) % q.length; [a, q[j], d[j], d[i]].forEach(([X, Y], k) => x[k ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); });
          d.forEach(([X, Y], i) => x[i ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); x.fill(); x.stroke();
        }
        x.fillStyle = part.fin && fin ? fin[0] : part.tone ? (fin ? fin[fin.length - 1] : mix(rgb, SHADE, 0.2)) : wing;
        x.beginPath(); q.forEach(([X, Y], i) => x[i ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); x.fill();
        x.strokeStyle = x.fillStyle; x.lineWidth = Math.max(0.7, size * 0.008); x.stroke();   // some thickness, seen edge on
        if (part.fin && fin?.[1]) {   // its upper half in the second colour
          const [a, b, c, e] = q, h = (m, n) => [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2];
          x.fillStyle = x.strokeStyle = fin[1]; x.beginPath(); [h(a, b), b, c, h(c, e)].forEach(([X, Y], i) => x[i ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); x.fill(); x.stroke();
        }
        if (size > 20 && q.length === 4) {   // the gloss: a band of light running out along it, shade toward the back, and a bare metal leading edge
          const [a, b, c, e] = q, m = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], A = m(a, b, 0.5), B = m(e, c, 0.5);
          if (Math.hypot(A[0] - B[0], A[1] - B[1]) > 1.5) {
            const g = x.createLinearGradient(...A, ...B), k = part.fin ? 0.62 : 0.95;
            for (const [t, v] of [[0, 'rgb(255 255 255 / 0)'], [0.2, 'rgb(255 255 255 / 0)'], [0.27, `rgb(255 255 255 / ${k})`], [0.42, `rgb(255 255 255 / ${k})`], [0.5, 'rgb(40 60 90 / .04)'], [1, 'rgb(30 48 78 / .4)']]) g.addColorStop(t, v);
            x.fillStyle = g; x.beginPath(); q.forEach(([X, Y], i) => x[i ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); x.fill();
          }
          if (size > 60) {
            x.lineCap = 'round'; x.strokeStyle = '#8d99a6'; x.lineWidth = size * 0.011; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke();
            x.strokeStyle = '#f7fafc'; x.lineWidth = size * 0.005; x.stroke(); x.lineCap = 'butt';
          }
          if (size > 130) {   // the flaps and the rudder, scored in
            x.strokeStyle = 'rgb(50 68 92 / .5)'; x.lineWidth = Math.max(0.6, size * 0.0026); x.beginPath();
            const p = m(a, e, 0.74), q = m(b, c, 0.7); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]);
            for (const t of part.fin ? [0.5] : [0.36, 0.68]) { const u = m(p, q, t), v = m(e, c, t); x.moveTo(u[0], u[1]); x.lineTo(v[0], v[1]); }
            x.stroke();
          }
        }
      } else if (part.k === 'pod') tube([[part.a[0], part.a[2], part.r * 0.62, part.a[1]], [(part.a[0] + part.b[0]) / 2, (part.a[2] + part.b[2]) / 2, part.r, (part.a[1] + part.b[1]) / 2], [part.b[0], part.b[2], part.r * 0.92, part.b[1]]], part.body ? top : podTop, part.body ? side : podSide), !part.body && size > 60 && lip(part);
      else {
        x.beginPath();
        for (let i = 0; i <= 20; i++) { const g = i / 20 * 6.2832, a = Math.cos(g) * part.r, b = Math.sin(g) * part.r, [f, s, u] = part.c, q = at(part.axis === 'f' ? [f, s + a, u + b] : part.axis === 's' ? [f + a, s, u + b] : [f + a, s + b, u]); x[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }
        x.fillStyle = `rgb(255 255 255 / ${size > 60 ? 0.16 : 0.24})`; x.fill(); x.strokeStyle = '#ffffff70'; x.lineWidth = Math.max(0.5, size * 0.004); x.stroke();
      }
    };
    // what's behind the body first, then the body, then what's in front
    const depth = (part) => { const m = part.k === 'flat' ? part.pts.reduce((a, q) => [a[0] + q[0] / part.pts.length, a[1] + q[1] / part.pts.length, a[2] + q[2] / part.pts.length], [0, 0, 0]) : part.k === 'pod' ? part.a.map((v, i) => (v + part.b[i]) / 2) : part.c; return at(m)[2]; };
    const order = sh.parts.map((part) => [depth(part), part]).sort((a, b) => a[0] - b[0]);
    for (const [d, part] of order) if (d < 0) draw(part);
    tube(sh.body.map(([f, u, r]) => [f, u, r]), top, side);
    if (size > 70 && !p.f.heli && sh.L > 20 && sh.body.length > 4) print();
    if (size > (tilt < 20 ? 24 : 70) && sh.body.length > 4) {   // the windscreen
      const [f, u, r] = sh.body[sh.body.length - 2], q = [[f + r * 0.5, -r * 0.55, u + r * 0.62], [f + r * 0.5, r * 0.55, u + r * 0.62], [f - r * 0.1, r * 0.62, u + r * 1.02], [f - r * 0.1, -r * 0.62, u + r * 1.02]].map(at);
      if (at([f + r, 0, u + r])[2] > at([f, 0, u])[2]) { x.fillStyle = '#1d3c5b'; x.beginPath(); q.forEach(([X, Y], i) => x[i ? 'lineTo' : 'moveTo'](X, Y)); x.closePath(); x.fill(); }
    }
    for (const [d, part] of order) if (d >= 0) draw(part);
    x.globalAlpha = 1;
  }
  const isSel = (p) => one && p.key === cur?.key;
  function place(p, now) {
    const t = clamp((now - p.when) / 1050, 0, 1.4);   // a late word doesn't stop it in the air
    p.pos = p.from.map((v, i) => v + (p.to[i] - v) * (i < 2 ? t : Math.min(1, t)));
    let d = ((p.goHead - p.heading + 540) % 360) - 180;
    p.heading += Math.abs(d) < 0.05 ? d : d * 0.06;   // turns ease round
    p.climb += (p.goClimb - p.climb) * 0.05;
    const q = P(...p.pos);
    p.X = q[0]; p.Y = q[1]; p.z = q[2];
    const base = Math.max(16, p.sh.L * grown / Math.max(1, zoom) * K / zoomK / (frame.rangeKm * 1000));
    p.px = base * (1 + (isSel(p) ? (clamp((phone ? 100 : 150) * grown / 250 / Math.max(1, zoom) ** 1.5, phone ? 48 : 64, 260) / base - 1) * focusT : 0));   // picked out, but it goes by the slider and the zoom too
    if (tailT) p.px += (Math.max(isSel(p) ? (phone ? 56 : 72) : 32, p.sh.L * 1.7 * K / (frame.rangeKm * 1000)) - p.px) * tailT;
  }
  // the one selected: the shortest way from where it left (solid) and on to where it's going (dashed), as far as the board goes,
  // each end marked if it's on the board, or named with its distance where the line runs off
  function drawRoute(p) {
    if (!p.f.routeEnds || p.f.gnd || focusT < 0.02) return;
    const R = frame.rangeKm, place = (v) => [frame.lat + v[1] * R / KM_PER_DEG, frame.lon + v[0] * R / KM_PER_DEG / Math.cos(frame.lat * Math.PI / 180)], alt = Math.max(0, p.f.altFt || 0);
    const c = big.getBoundingClientRect(), b = box.getBoundingClientRect(), k = corner.box(), covered = (q) => (!big.classList.contains('off') && q[0] < c.right - b.left + 30 && q[1] < c.bottom - b.top + 14) || (q[0] > k.l - 60 && q[1] < k.b + 14);
    p.f.routeEnds.forEach((end, i) => {
      if (!i && tailT > 0.9) return;
      if (i && tailT > 0.5 && p.final) { if (p.final.km < 0.3) return; end = p.final.at; }   // on to the runway itself
      const from = !i && p.track[0] || p.pos, here = place(from), far = km(...here, ...end);   // back to where it left from the first place seen, on from where it is
      if (!(far > 1)) return;
      const go = Math.min(far, 2.1 * R), drop = Math.max(1, Math.min(far, alt / 330)), pts = [P(from[0], from[1], from[2])], under = [P(from[0], from[1], hAt(from[0], from[1]))];   // it comes down over the last stretch, about 330 ft a km
      let there = go === far, tip = null;
      // it leaves the way the nose points (or the tail, going back) and curves round onto the straight way there
      const on = (s) => { const [lat, lon] = S.along(here, end, clamp(s / far, 0, 1)), o = S.offset({ lat, lon }, frame); return [o.e / R, o.n / R, 0]; }, way = (s) => { const a = on(Math.max(0, s - 0.3)), b = on(s + 0.3); return S.bearingOf({ e: b[0] - a[0], n: b[1] - a[1] }); };
      const nose = (((i ? p.heading : (from[3] ?? p.heading) + 180) % 360) + 360) % 360, off = Math.abs(((nose - way(0.3) + 540) % 360) - 180), join = off < 3 ? 0 : Math.min(go, far < 12 ? far : far * 0.8, 8 + off / 4);
      let lead = [], a = from, face = nose;
      if (off > 110) {   // nearly the other way: round in a half turn first, not a hairpin
        const s = ((way(0.3) - nose + 540) % 360) - 180 < 0 ? -1 : 1, r = Math.min(5, go * 0.15) * 2 / R, w = (nose + 90 * s) * Math.PI / 180;
        a = [from[0] + Math.sin(w) * r, from[1] + Math.cos(w) * r, from[2]]; face = nose + 180;
        lead = S.bend(from, nose, a, face, 14, 2).map((q) => [q[0], q[1], 0]);
      }
      const steps = join ? lead.concat(S.bend(a, face, on(join), way(Math.min(join, far - 0.3)), 24, off > 110 ? 1 : 1 + off / 240).map((q, j) => [q[0], q[1], join * (j + 1) / 24])) : [];
      for (let j = 1; j <= 44 && go > join; j++) { const s = join + (go - join) * j / 44, q = on(s); steps.push([q[0], q[1], s]); }
      for (const [e, n, s] of steps) {
        if (Math.hypot(e, n) > 1) { there = false; break; }
        const g = hAt(e, n), q = P(e, n, Math.max(g, from[2] * Math.min(1, (far - s) / drop)));
        pts.push(q); under.push(P(e, n, g));
        if (q[0] > 40 && q[0] < W - 40 && q[1] > 24 && q[1] < H - 24 && !covered(q)) tip = q;
      }
      const line = stroke;
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.globalAlpha = 0.3 * focusT; x.strokeStyle = '#0a1a28'; x.lineWidth = 3; line(under);
      x.globalAlpha = 0.95 * focusT * (i ? 1 : 1 - tailT); x.strokeStyle = p.colour; x.lineWidth = i ? 2.2 : 2.6; if (i) x.setLineDash([9, 8]); line(pts); x.setLineDash([]); x.lineCap = 'butt';
      if (there) { const q = pts[pts.length - 1]; x.fillStyle = p.colour; x.beginPath(); x.arc(q[0], q[1], 4.5, 0, 7); x.fill(); }
      if (tip && p.f.ends && Math.hypot(tip[0] - p.X, tip[1] - p.Y) > p.px * 0.55) { const t = `${p.f.ends[i].code} ${S.distWords(far, frame.units.dist)}`, w = width(t, `650 ${phone ? 13 : 15}`) / 2 + 6; say.push([t, clamp(tip[0], w, W - w), tip[1] - 14, `650 ${phone ? 13 : 15}`, 'center', p.colour, focusT]); }
    });
    x.globalAlpha = 1;
  }
  function drawPost(p, alpha) {
    if (!(alpha > 0.01)) return;
    const g = P(p.pos[0], p.pos[1], hAt(p.pos[0], p.pos[1])), wide = phone ? 4 : 5;
    if (p.f.gnd) return;
    if (stood > 0.01) {
    x.globalAlpha = alpha * stood; x.fillStyle = p.colour; x.beginPath(); x.ellipse(g[0], g[1], wide, Math.max(1.4, wide * cam.sp), 0, 0, 7); x.fill();   // the stand
    x.globalAlpha = alpha * 0.9 * stood; x.strokeStyle = '#e2bf74'; x.lineWidth = isSel(p) ? 2 : 1.2;
    x.beginPath(); x.moveTo(g[0], g[1]); x.lineTo(p.X, p.Y); x.stroke();
    }
    if (p.track.length) {   // where it has been, as seen since you opened this: smoothly through the places it reported, each the way it was heading. All of it if it's selected, else the last few minutes
      const l = p.track[p.track.length - 1], ahead = l && ((p.pos[0] - l[0]) * Math.sin(p.heading * Math.PI / 180) + (p.pos[1] - l[1]) * Math.cos(p.heading * Math.PI / 180)) < 0;   // still easing up to its newest report: not there yet
      const t = (isSel(p) ? p.track : p.track.slice(-5)).slice(0, ahead ? -1 : undefined), n = t.length; x.strokeStyle = p.colour; x.lineWidth = isSel(p) ? 2.4 : 1.6; x.lineJoin = 'round';
      for (let i = 0; i < n; i++) {
        const a = t[i], b = i < n - 1 ? t[i + 1] : [...p.pos, p.heading];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) continue;
        x.globalAlpha = alpha * 0.8 * (i + 1) / n * (1 - 0.4 * tailT); stroke([P(a[0], a[1], a[2]), ...S.bend(a, a[3], b, b[3], 8).map((q) => P(...q))]);
      }
    }
    x.globalAlpha = 1;
  }

  // ---- labels, placed by the same rules as the flat sky's
  function measureLabel(p) {
    const f = p.f, who = `${f.followed ? '★ ' : ''}${id(f)}`, u = frame.units;
    p.title = titleOf(f); p.codes = codesOf(f);
    p.sub = f.alert ? f.msgLine : `${who} ${liveText(f, u, p.brg)}`;
    const im = logos.get(f.logo), room = im !== undefined && im !== false, k = [p.title, p.codes, who, f.alert && p.sub, room, phone].join('|');   // room for a logo still on its way, so nothing shifts when it lands
    p.logo = im || null;
    if (k === p.sizeKey) return;
    p.sizeKey = k;
    const head = `650 ${phone ? 15 : 17}`, sub = width(f.alert ? p.sub : `${who} ${f.gnd ? 'On the ground' : '↓88,800ft'}, 888${u.dist} SW`, `400 ${phone ? 12.5 : 13}`), lg = room ? (phone ? 34 : 40) : 0, h = phone ? 34 : 38, sm = room ? 30 : 0;
    p.room = room;
    p.sizes = { full: [lg + Math.max(width(p.title, head), sub) + 4, h], mid: [lg + Math.max(width(p.codes, head), sub) + 4, h], code: [sm + width(p.codes, head) + 4, im ? 24 : 20] };
  }
  function solve(tags) {
    const rank = (f) => (f.alert ? 0 : f.followed ? 1 : f.gnd ? 3 : 2);
    const list = [...all.values()].filter((p) => !p.gone).sort((a, b) => rank(a.f) - rank(b.f) || (a.f.km ?? 1e9) - (b.f.km ?? 1e9));
    const boxes = list.map((p, i) => {
      const must = i < 4 && !p.f.gnd || !!p.f.alert || !!p.f.followed;
      return { X: p.X, Y: p.Y, w: p.px * 0.95, up: 0.26, dn: 0.26, r: Math.cos((p.heading - yaw - 90) * Math.PI / 180) >= 0 ? 1 : -1, trail: p.px, must, kinds: phone ? (must ? ['mid', 'code'] : ['code']) : p.f.gnd ? ['code'] : ['full', 'mid', 'code'], size: p.sizes, slot: p.slot, wait: p.wait };
    });
    S.placeLabels(boxes, W, H, [...tags, corner.box()]).forEach((slot, i) => { const p = list[i]; p.wait--; if (slot !== p.slot) { p.slot = slot; p.wait = 6; } });
  }
  function drawLabel(p, dt) {
    const want = p.slot, same = want && p.shown && want.k === p.shown.k && want.i === p.shown.i;
    if (same && p.shown !== want) { const go = Math.min(1, dt / 90), d = p.shown.d.map((v, i) => (Math.abs(want.d[i] - v) < 0.5 ? want.d[i] : v + (want.d[i] - v) * go)); p.shown = { ...want, d }; }   // the same spot, its label or plane a new size: it slides
    p.la = clamp((p.la || 0) + (same && !one && labels ? dt / 260 : -dt / 200), 0, 1);   // fades out where it was, and in where it goes
    if (!same && p.la === 0) p.shown = want;
    const s = p.shown;
    if (!s || !p.la) return;
    const b = S.boxOf({ X: p.X, Y: p.Y, size: p.sizes }, s.k, s.d), small = s.k === 'code', mid = (b.t + b.b) / 2, lg = p.room ? (small ? 24 : phone ? 28 : 34) : 0;
    x.globalAlpha = p.la * p.a;
    if (p.logo) { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(b.l, mid - lg / 2, lg, lg, lg * 0.24); x.fill(); x.drawImage(p.logo, b.l + 3, mid - lg / 2 + 3, lg - 6, lg - 6); }
    const tx = b.l + (lg ? lg + 6 : 0), head = `650 ${phone ? 15 : 17}`;
    words(s.k === 'full' ? p.title : p.codes, tx, small ? mid : b.t + (phone ? 9 : 10), head, 'left', p.colour);
    if (!small) {
      const y = b.b - (phone ? 8 : 9), f = `400 ${phone ? 12.5 : 13}`;
      if (p.f.alert) { x.font = `${f}px ${FONT}`; x.fillStyle = p.f.alert === 'emergency' ? '#ff6b5e' : '#ffb02e'; x.fillRect(tx - 3, y - 8, x.measureText(p.sub).width + 6, 16); x.fillStyle = '#1d1f24'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(p.sub, tx, y); } else words(p.sub, tx, y, f, 'left');
    }
    x.globalAlpha = 1;
  }

  // ---- a frame
  let drag = false, tagsNow = [], since = 0, calm = false;   // calm: the logos and the relief are in (or late), so labels can take their places for good
  function draw(now) {
    raf = 0;
    if (!alive || !frame || document.hidden) { last = 0; return; }
    const idle = !drag && !(tailT && low < 4000) && now - touched > 400 && Math.abs(spinV) < 0.02;
    if (idle && last && now - last < 30) { raf = requestAnimationFrame(draw); return; }   // 30 a second is plenty for a slow turn
    const dt = last ? Math.min(60, now - last) : 16;
    last = now;
    if (!drag && kind === '3d') {
      yaw += spinV * dt; tilt = clamp(tilt + tiltV * dt, 0, 90);
      spinV *= 0.995 ** dt; tiltV *= 0.992 ** dt;
      if (!reduced.matches && !paused) yaw += SPIN * dt / 1000 * clamp((now - touched - REST_MS) / 3000, 0, 1);   // starts gently
    }
    yaw = (yaw + 360) % 360;
    if (byHand && !drag && kind === '3d' && (tilt < 3 || tilt > 87)) {   // let go side on, or straight down: that's Elevation (facing the same way), or Above
      kind = tilt < 3 ? 'side' : 'top'; face = yaw; byHand = home = false; tiltV = 0; showKind(); onAngle?.(kind);
    }
    if (kind === '3d') pose = { yaw, tilt };
    const sel = one && cur && all.get(cur.key), ease = reduced.matches ? 1 : 1 - 0.9965 ** dt;
    focusT += ((sel ? 1 : 0) - focusT) * ease;
    const close = tailing && sel || guard;
    tailT += ((close ? 1 : 0) - tailT) * ease * 0.7; if (!close && tailT < 0.004) tailT = 0;
    if (!sel && guard) low += (2500 - low) * ease;   // the whole airport, between flights
    if (sel && tailT) low += (Math.max(0, (sel.pos[2] - hAt(sel.pos[0], sel.pos[1])) / TALL) - low) * ease;
    let high = tall(); if (tailT) high = Math.exp(Math.log(high) + (Math.log(taller(low) * 0.0003048 / frame.rangeKm) - Math.log(high)) * tailT);   // true to life near the ground
    stretch(Math.abs(high / TALL - 1) < 0.002 ? high : TALL + (high - TALL) * ease);
    const full = times * Math.max(1, zoom); grown = grown ? grown + (full - grown) * ease : full;
    lamps += ((kind === '3d' && !close ? 1 : 0) - lamps) * ease; blow = clamp(blow + (frame.wind && frame.winds?.length ? dt : -dt) / 600, 0, 1); told = clamp(told + (frame.winds?.length ? dt : -dt) / 600, 0, 1); stood += ((lines ? 1 : 0) - stood) * ease;
    if (home || kind !== '3d') {
      if (kind === 'side' && !drag && !home) { yaw += spinV * dt; face = yaw; spinV *= 0.995 ** dt; }
      const north = kind === 'side' ? face : 0, turn = ((yaw - north) % 360 + 540) % 360 - 180, to = kind === 'side' && close ? 14 : restTilt();   // close in, a little above: dead level is inside the ground
      yaw -= turn * ease; tilt += (to - tilt) * ease;
      const there = Math.abs(turn) < 0.05 && Math.abs(tilt - to) < 0.05;
      if (there) { yaw = (north + 360) % 360; tilt = to; }
      if (home) { pan = pan.map((v) => v * (1 - ease)); if (!zoomed) zoom += (1 - zoom) * ease; if (there && Math.hypot(...pan) < 0.5 && (zoomed || Math.abs(zoom - 1) < 0.005)) { pan = [0, 0]; if (!zoomed) zoom = 1; home = false; } }
    }
    if (!one || home || nudged !== cur?.key) nudge = nudge.map((v) => v * (1 - ease));
    zoomK = 1 + (phone ? 0.9 : 0.8) * focusT;
    const want = sel || !guard ? closeness(low, phone) : phone ? 95 : 190;   // on the flight, or the whole airport
    raised += (lifted - raised) * ease;
    near = near && tailT > 0.02 ? near * (want / near) ** ease : want;
    const spot = sel ? sel.pos : guard ? [0, 0, hAt(0, 0)] : [0, 0, 0]; target = target.map((v, i) => v + (spot[i] - v) * ease);
    if (kind !== '3d' && !home) {   // held in place; zoomed in, a right drag slides it as far as its edges
      const r = Math.max(0, zoom - 1) * K / (zoom * zoomK) * RIM, up = kind === 'top' ? r : r * 20000 * TALL;
      pan = [clamp(pan[0], -r, r), clamp(pan[1], -up, kind === 'side' ? 2 * up : up)];
    }
    aim();
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    for (const p of all.values()) { p.a = clamp((p.a || 0) + (p.gone || (tailing && !isSel(p)) ? -dt : dt) / 800, 0, 1); if (p.gone && !p.a) all.delete(p.key); else place(p, now); }
    const tags = [];
    const lit = cam.at(...sun.to);   // the sun as seen from here: how far right, how far up
    glare = sun.k ? [clamp(0.5 + lit[0] * 0.9, 0, 1), lit[0], clamp(-lit[1], -0.4, 1)] : [0, 0, 1];
    const behind = sun.k && sunSpot()[2] < 0;
    const back = moon && sunSpot(moon.to)[2] < 0;
    backdrop({ x, W, H, P, K, cam, colours: frame.colours, night });
    drawStars();
    if (back) drawMoon(tags);
    if (behind) drawSun();
    drawGround(tags);
    if (frame.apt && tailT < 0.5) { shade(0, 0, 0.06, phone ? 5 : 6); drawTower(P(0, 0, hAt(0, 0))); }
    const open = clamp(1 - tailT * 4, 0, 1), sky = open > 0.03 ? decks : [];   // followed close in, the clouds would only be in the way
    if (sky.length && works) { works.see([...new Set(sky.map((d) => d.kind))], cam, sun, night); shadeDecks(); }
    shadePlanes();
    if (field?.runs && tailT > 0.02) drawRunways(x, field.runs, { P, hAt, K, frame, night, a: tailT });
    if (tailT < 1) drawPole(tags);
    const list = [...all.values()].sort((a, b) => a.pos[2] - b.pos[2] || a.z - b.z), dim = (p) => p.a * (isSel(p) ? 1 : 1 - 0.65 * focusT);
    if (sel) drawRoute(sel);
    for (const p of list) drawPost(p, dim(p));
    const air = told && gusts.length ? { x, P, K, RIM: OUT, zOf, cam, W, H, phone, now, still: reduced.matches, say, tags, width, fade: blow * open, focusT, units: frame.units, plane: sel && !sel.f.gnd ? { ft: sel.f.altFt || 0, heading: sel.f.trk ?? sel.heading, X: sel.X, Y: sel.Y, px: sel.px } : null } : null;
    if (air) nameWinds(gusts, { ...air, fade: told * (sel ? 1 : 1 - tailT) });
    // from the ground up, each cloud layer and wind in its place among the planes
    let i = 0;
    const between = (top) => { const some = []; while (i < list.length && list[i].pos[2] < top) some.push(list[i++]); some.sort((a, b) => isSel(a) - isSel(b) || a.z - b.z).forEach((p) => drawPlane(p, p.px, p.a)); };
    const winds = air && blow && open > 0.03 ? gusts.map((l) => [zOf(l[0]), l]) : [];
    const upTo = (top) => { while (winds.length && winds[0][0] < top) { const [u, l] = winds.shift(); between(u); drawLevel(l, air); } between(top); };
    for (const d of sky) {
      const du = zOf(d.ft + (rel ? rel.at(0, 0) : 0));   // reported above the airport
      upTo(du);
      drawDeck(d, du, open);
      const o = P(0, 0, du), ly = o[1] - (cam.sp > 0.97 ? 26 + 18 * decks.indexOf(d) : 0), t = S.cloudText(d, frame.units.alt), font = `${d.ceiling ? 650 : 400} ${phone ? 11 : 13}`, w = width(t, font), rx = Math.min(W - 10, o[0] + K * RIM + (phone ? 0 : w * 0.5));
      if (focusT < 0.3) { say.push([t, rx, ly, font, 'right', '#fff', 1 - focusT]); tags.push({ l: rx - w, r: rx, t: ly - 10, b: ly + 10 }); }
    }
    upTo(Infinity);
    if (moon && !back) drawMoon(tags);
    if (sun.k && !behind) drawSun();
    tagsNow = tags;
    since ||= now;
    calm ||= now - since > 1800 || (now - since > 300 && !coming && settled);
    if (calm && !one && now - solvedAt > (idle ? 500 : 140)) { solvedAt = now; solve(tags); }
    for (const p of list) if (p.sizes) drawLabel(p, dt);
    sayAll();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(draw);   // one loop, whatever asked for a frame meanwhile
  }
  const kick = () => { if (!raf && alive) raf = requestAnimationFrame(draw); };
  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVis);

  // ---- Single: its words, and stepping
  const order = () => [...all.values()].filter((p) => !p.gone).sort((a, b) => a.i - b.i);
  function card() {
    const p = one && cur && all.get(cur.key);
    if (!p || p.gone) { big.classList.add('off'); bigKey = ''; return; }
    const f = p.f, k = [f.msgLine, f.type, f.airline, !!logos.get(f.logo), f.followed, W, H, f.alert, p.title].join('|') + p.key;
    if (k !== bigKey) {
      const swapIn = bigKey && !bigKey.endsWith(p.key);
      bigKey = k;
      const go = () => { fillBig(big, f, { W: phone ? W : corner.offsetLeft, H, phone, logo: logos.get(f.logo)?.src, onStar: onStar && ((b) => onStar(all.get(p.key)?.f || f, b)) }); big.style.color = p.colour; big.classList.remove('off'); facts(); };
      clearTimeout(bigTimer);
      if (swapIn) { big.classList.add('off'); bigTimer = setTimeout(go, 450); } else go();
    }
    facts();
  }
  function facts() {
    const p = cur && all.get(cur.key), n = big.querySelector('.now');
    if (p && n) { const quiet = tailing && p.f.fix ? Math.round((Date.now() - p.f.fix.t) / 60e3) : 0; n.textContent = nowText(p.f, frame.units, p.brg, frame.apt) + (quiet > 0 ? `, last heard ${quiet}m ago` : ''); big.querySelector('.left').textContent = leftText(p.f.times); }
  }
  function pick(key, mine = false) { const l = order(), i = l.findIndex((p) => p.key === key); if (i >= 0) { if (guard) { guard = null; waiting = ''; press(tb, false); fb.disabled = !one; tail(false); quiet(); } if (tailing && key !== cur?.key) tail(false); cur = kept = { key, i, mine }; card(); kick(); } }
  function step(dir, mine) { const l = order(); if (!l.length) return; const j = l.findIndex((p) => p.key === cur?.key); pick(l[j < 0 ? 0 : (j + dir + l.length) % l.length].key, mine); }
  function turn() { clearInterval(timer); timer = one && delay && !paused && !guard && !cur?.mine ? setInterval(() => { if (!document.hidden) step(1); }, delay * 1000) : 0; }
  function setSingle(on, key = null) {
    one = on; if (!on && cur) cur.mine = false;
    box.classList.toggle('one', on);
    if (key) pick(key, true); else if (on && !guard && !all.has(cur?.key)) step(0);
    fb.disabled = !on; if (!on) { if (guard) { guard = null; waiting = ''; press(tb, false); } tail(false); quiet(); }
    card(); turn(); kick();
  }

  function update(flights, fr, label = '') {
    if (!fr || !measure()) return;
    corner.sync(); sheet.sync(); if (!guard) listing();
    const real = sunNow(fr.lat, fr.lon), c = S.skyColours(real), now = performance.now(), root = document.documentElement.style;
    for (const [n, v] of [['--sa', c.top], ['--sb', c.mid], ['--sc', c.low], ['--sg', c.ground], ['--sglow', c.glow], ['--sx', c.side]]) root.setProperty(n, v);
    const moved = frame && (frame.tall !== TALL || frame.lat !== fr.lat || frame.lon !== fr.lon || frame.rangeKm !== fr.rangeKm);
    frame = { ...fr, colours: c, tall: TALL };
    press(cb, fr.clouds); press(wb, fr.wind); if (fr.winds?.length) gusts = fr.winds; setShow(fr.show); rs.show?.(fr.rangeKm);
    light(real); sky(fr, real);
    night = Math.round(clamp((3 - real.el) / 12, 0, 1) * 8) / 8;
    paintGround(); paintDecks(); shape();
    const here = flights.filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.km != null && (f.km <= fr.rangeKm || (tailing && f.key === cur?.key))), keys = new Set(here.map((f) => f.key));
    if (tailing && cur && !keys.has(cur.key) && all.has(cur.key)) { const p = all.get(cur.key); keys.add(cur.key); p.from = p.to = p.pos; }   // no longer heard: it stays where it was last seen
    for (const p of all.values()) if (!keys.has(p.key)) p.gone = true;
    here.forEach((f, i) => {
      const held = tailing && f.key === cur?.key, o = S.offset(f, fr), to = rise(f, o.e / fr.rangeKm, o.n / fr.rangeKm);
      let p = all.get(f.key);
      if (held && p) {
        approach(f);
        const fin = p.final = field?.runs ? onFinal(f.gnd ? { ...f, trend: 'level' } : f, field.runs) : null;
        if (fin) {
          if (fin.km < 0) { const q = S.offset({ lat: fin.at[0], lon: fin.at[1] }, fr), go = Math.min(-fin.km, fin.long * 0.8) / fr.rangeKm, a = fin.way * Math.PI / 180; to[0] = q.e / fr.rangeKm + Math.sin(a) * go; to[1] = q.n / fr.rangeKm + Math.cos(a) * go; }   // down the middle, and not off the far end if it's gone quiet
          let h = hAt(to[0], to[1]);
          if (fin.km < 0) { const [a, b] = [fin.at, fin.end].map((v) => { const q = S.offset({ lat: v[0], lon: v[1] }, fr); return hAt(q.e / fr.rangeKm, q.n / fr.rangeKm); }); h = a + (b - a) * clamp(-fin.km / fin.long, 0, 1); }   // the runway's own slope
          to[2] = h + (f.gnd ? Math.min(0.004, 9 / K) : Math.max(Math.min(0.006, 9 / K), settle((zOf(f.altFt) - h) / TALL, fin) * TALL));
        }
        if (f.gnd && !landed) { landed = true; tell(`Landed${field ? ` at ${f.ends?.find((e) => e.code === field.code)?.city || field.code}` : ''}, ${clock()}`); }
        else if (!f.gnd && landed && f.trend === 'up') { landed = false; tell(`Took off, ${clock()}`); }
      }
      if (!p) all.set(f.key, p = { key: f.key, a: 0, heading: f.trk ?? 0, climb: 0, slot: null, wait: 0, pos: to, track: [], tracked: 0 });
      if (f.trk != null) p.goHead = f.trk; else p.goHead ??= p.heading;
      p.goClimb = f.trend === 'up' ? 9 : f.trend === 'down' ? -5 : 0;
      Object.assign(p, { f, i, gone: false, from: moved ? to : p.pos, to, when: now, brg: S.bearingOf(o), colour: COLOUR[f.msgKind] || '#ffffff' });
      if (moved) { p.track = []; p.tracked = 0; }
      if (f.fix && !f.gnd && f.fix.t > p.tracked) { p.tracked = f.fix.t; const q = S.offset(f.fix, fr), e = q.e / fr.rangeKm, n = q.n / fr.rangeKm; const at = rise({ altFt: f.fix.alt }, e, n), fin = held && field?.runs ? onFinal({ ...f.fix, trend: f.trend }, field.runs) : null, g = hAt(e, n); if (fin) at[2] = g + settle((zOf(f.fix.alt) - g) / TALL, fin) * TALL; p.track.push([...at, f.fix.trk]); if (p.track.length > 40) p.track.shift(); }   // the places it reported, not where it was drawn in between
      p.rgb = hex(p.colour);
      p.code = LIVERIES[f.logo] || !NO_LOGO.has(f.logo) ? f.logo : /^([A-Z]{3})\d/.exec(f.cs || '')?.[1];   // a cargo line with no logo still has its callsign
      p.paint = f.heli ? null : livery(p.code, logos.get(p.code));
      p.sh = solid(f.icao, { heli: f.heli, airline: !!f.logo && !NO_LOGO.has(f.logo) });
      if (f.logo && !NO_LOGO.has(f.logo) && !logos.has(f.logo)) { logos.set(f.logo, null); coming++; loadLogo(f.logo).catch(() => null).then((im) => { coming--; if (!im) logos.set(f.logo, false); if (im && alive) { logos.set(f.logo, im); for (const q of all.values()) if (q.f.logo === f.logo) { measureLabel(q); q.paint = q.f.heli ? null : livery(f.logo, im); } card(); } }); }
      measureLabel(p);
    });
    if (guard) keepWatch(here);
    else if (tailing && all.has(cur.key)) { /* held on to */ }
    else if (one && cur?.mine && all.has(cur.key) && !keys.has(cur.key)) { cur.mine = false; setTimeout(() => { if (alive && one) onSingle?.(false); }, 0); }   // the one chosen has gone: back to them all, not on to another
    else if (one && !keys.has(cur?.key)) { const l = order(); if (l.length) pick(l[Math.min(cur?.i || 0, l.length - 1)].key); }
    card();
    cv.setAttribute('aria-label', `Model of the sky around you: ${here.length} aircraft${here.length ? `. Nearest: ${titleOf(here.reduce((a, b) => ((b.km ?? 1e9) < (a.km ?? 1e9) ? b : a)))}` : ''}`);
    clear.hidden = !!here.length || !label;
    if (!clear.hidden) clear.replaceChildren(el('span', '', label));
    kick();
  }

  // ---- hands: drag turns and tilts, a pinch or the wheel zooms, a tap picks
  // In Elevation a sideways drag turns you round the horizon, still side on; an up or down one carries on into 3D
  const fingers = new Map();
  let way = '', gone = [0, 0], byHand = false, zoomed = false;   // byHand: 3D's angle was last set by a drag; zoomed: by the wheel since it was last sent home, so it stays
  let far = 0, gap = 0, lastMove = 0, sliding = false, midX = 0, midY = 0;
  const slide = (dx, dy) => { if (one) { nudge = [clamp(nudge[0] + dx, -W * 0.6, W * 0.6), clamp(nudge[1] + dy, -H * 0.6, H * 0.6)]; nudged = cur?.key; home = false; return; } pan = [clamp(pan[0] + dx, -W * 0.6, W * 0.6), clamp(pan[1] + dy, -H * 0.6, H * 0.6)]; home = false; };
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  function loosen() { if (kind === '3d') return; kind = '3d'; home = false; showKind(); onAngle?.('3d'); }   // turning Elevation or Above by hand carries on into 3D from there
  function lookFrom(k) { kind = k; showKind(); onAngle?.(k); reset(); }
  function reset(all) {
    if (all) { hs.now?.(); if (one) onSingle?.(false); }   // nobody selected either
    face = 0; byHand = zoomed = false; home = true; spinV = tiltV = 0; touched = performance.now(); kick(); }
  cv.addEventListener('dblclick', () => { if (!one) reset(true); });
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    home = false;
    if (fingers.size === 1) { sliding = e.button === 2 || (e.button === 0 && e.ctrlKey); far = 0; way = ''; gone = [0, 0]; drag = true; spinV = tiltV = 0; cv.style.cursor = 'grabbing'; }
    gap = 0; touched = performance.now(); kick();
  });
  cv.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) { if (e.pointerType === 'mouse' && onAirport) { const r = cv.getBoundingClientRect(), t = towerAt(e.clientX - r.left, e.clientY - r.top); if (t !== hover) { hover = t; cv.style.cursor = t ? 'pointer' : 'grab'; kick(); } } return; }
    const dx = e.clientX - was[0], dy = e.clientY - was[1], now = performance.now(), dt = Math.max(4, now - lastMove);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    lastMove = touched = now;
    if (fingers.size > 1) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (gap) { zoom = clamp(zoom * d / gap, 0.6, 4); slide(mx - midX, my - midY); }
      midX = mx; midY = my; gap = d; far = 99;
      return;
    }
    far += Math.abs(dx) + Math.abs(dy);
    if (sliding) { slide(dx, dy); return; }
    gone[0] += Math.abs(dx); gone[1] += Math.abs(dy);
    if (far < 6) return;
    way ||= kind === 'side' && gone[0] >= gone[1] ? 'round' : 'free';
    const per = 180 / Math.max(320, Math.min(W, 900));   // the width of the model is half a turn
    if (way === 'round') { yaw += dx * per; face = yaw; spinV = clamp(dx * per / dt, -0.5, 0.5); return; }
    loosen(); byHand = true;
    yaw += dx * per; tilt = clamp(tilt + dy * per, 0, 90);
    spinV = clamp(dx * per / dt, -0.5, 0.5); tiltV = clamp(dy * per / dt, -0.3, 0.3);
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    gap = 0; touched = performance.now();
    if (fingers.size) return;
    drag = false; cv.style.cursor = 'grab';
    if (touched - lastMove > 80 || reduced.matches) spinV = tiltV = 0;   // let go standing still
    if (far < 6 && !sliding && e.type === 'pointerup') tap(e);
    sliding = false;
  };
  cv.addEventListener('pointerup', lift);
  cv.addEventListener('pointercancel', lift);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { if (kind === 'side') home = false; else loosen(); yaw -= e.deltaX * 0.22; face = yaw; spinV = 0; touched = performance.now(); kick(); return; }   // two fingers sideways turn it
    zoomed = true; zoom = clamp(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), 0.6, 4); touched = performance.now(); kick();
  }, { passive: false });
  function tap(e) {
    const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
    let best = 30, hit = null;
    for (const p of all.values()) {
      if (p.gone || (tailing && !isSel(p))) continue;
      let d = Math.max(0, Math.hypot(px - p.X, py - p.Y) - p.px * 0.35);
      if (!one && p.shown && p.la > 0.5) { const b = S.boxOf({ X: p.X, Y: p.Y, size: p.sizes }, p.shown.k, p.shown.d); if (px >= b.l && px <= b.r && py >= b.t && py <= b.b) d = 0; }
      if (d < best) { best = d; hit = p; }
    }
    const code = onAirport && towerAt(px, py);
    if (code) { hover = ''; onAirport(code); return; }
    if (hit) { if (one) { pick(hit.key, true); turn(); } else { cur = kept = { key: hit.key, i: 0, mine: true }; onSingle?.(true); } } else if (one && !tailing && !guard) onSingle?.(false);   // following goes on until it's stopped
  }
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('zoomed') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.closest?.('.cmenu,.apop,#prefs')) return;
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); if (!e.repeat) name(); return; }
    if ((e.key === 't' || e.key === 'T') && one) { e.preventDefault(); if (!e.repeat) follow(); return; }
    if (e.key === 'a' || e.key === 'A') { e.preventDefault(); if (!e.repeat) stand(!guard); return; }
    if (e.key === '3') { e.preventDefault(); if (!e.repeat) { const l = Object.keys(angles); lookFrom(l[(l.indexOf(kind) + 1) % l.length]); } return; }
    if (e.key === '0') { e.preventDefault(); reset(true); return; }
    if (e.key === 'l' || e.key === 'L') { e.preventDefault(); if (!e.repeat) rule(); return; }
    if (e.key === 'g' || e.key === 'G') { e.preventDefault(); if (!e.repeat) resurface(); return; }
    const side = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (side) { e.preventDefault(); if (one) { step(side, true); turn(); } else if (kind === '3d') { spinV = side * 0.09; touched = performance.now(); kick(); } }
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) { if (tailing || guard) return; if (cur?.mine) { cur.mine = false; paused = false; } else paused = !paused; turn(); } }
    else if (e.key === 'Escape' && guard) stand(false);
    else if (e.key === 'Escape' && tailing) tail(false);
    else if (e.key === 'Escape' && one && !document.body.classList.contains('wall')) onSingle?.(false);
  };
  addEventListener('keydown', onKey);
  let args = null;
  const again = () => { if (args) update(...args); };
  const ro = new ResizeObserver(again);
  ro.observe(box);
  setSingle(single);
  return {
    update(...a) { args = a; update(...a); }, setSingle, setShow, focus: (key) => all.has(key) && (cur = kept = { key, i: 0, mine: true }, true),
    setDelay(s) { delay = s; turn(); }, setProfile() {}, setWall() { again(); },
    rotationMs: () => (one && !cur?.mine ? all.size * delay * 1000 : 0),
    angle: () => ({ yaw, tilt, zoom, ground: surface }),
    probe: () => ({ yaw, tilt, zoom, planes: [...all.values()].map((p) => ({ title: p.title, X: p.X, Y: p.Y, label: p.la > 0.5 && p.shown ? S.boxOf({ X: p.X, Y: p.Y, size: p.sizes }, p.shown.k, p.shown.d) : null })), tags: tagsNow }),
    unmount() { if (tailing) onFollow?.(null); clearTimeout(newsTimer); alive = false; land?.drop(); works?.drop(); cancelAnimationFrame(raf); clearInterval(timer); clearTimeout(bigTimer); document.removeEventListener('visibilitychange', onVis); removeEventListener('keydown', onKey); ro.disconnect(); box.remove(); },
  };
}
