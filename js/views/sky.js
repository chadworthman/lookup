// The Sky view: the sky as seen from where you are, looking north. Across is how far east or west, up is altitude, and the
// colours follow the real sun. Every aircraft is its own type's silhouette (planes.js). It only draws: facts come from the
// model's flights and mapFrame(). Board: all of them, labelled where there's room. Single: one plane large, the rest faded.
// Loaded when first shown.
import { plane } from '../planes.js';
import { loadLogo, logoUrl, PLANE, HELI } from '../logo.js';
import * as S from '../sky.js';
import { moonAt, starsAt, starlight, litSide, phaseText, paintMoon, paintStar } from '../night.js';

export const COLOUR = { arr: '#ffd27a', landed: '#ffd27a', dep: '#9ff0d8' };   // by its own route; everything else white
const CSS = `
@font-face{font-family:Hanken;src:url(${new URL('../../fonts/hanken-latin.woff2', import.meta.url)}) format('woff2');font-weight:400 800;font-display:block;unicode-range:U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2191,U+2193,U+2212}
@font-face{font-family:Hanken;src:url(${new URL('../../fonts/hanken-latin-ext.woff2', import.meta.url)}) format('woff2');font-weight:400 800;font-display:block;unicode-range:U+100-2BA,U+1E00-1EFF}
html:has(main.sky){scrollbar-gutter:auto}main.sky{display:block;padding:0}main.sky~.credit{display:none}
.skyv{position:relative;height:calc(100dvh - var(--top,61px) - var(--tk,0px));overflow:hidden;color:#fff;cursor:pointer;touch-action:pan-y;user-select:none;-webkit-user-select:none;font:15px/1.3 Hanken,system-ui,sans-serif;font-variant-numeric:tabular-nums;
background:linear-gradient(#0000 calc(100% - ${S.GROUND}px),var(--sg) 0),radial-gradient(75% 60% at var(--sx) calc(100% - ${S.GROUND}px),var(--sglow),#0000),linear-gradient(var(--sa),var(--sb) 45%,var(--sc) calc(100% - ${S.GROUND}px))}
body.wall .skyv{height:calc(100dvh - var(--tk,0px))}body.wall main.sky{padding:0}
.skyv.solid{background:radial-gradient(75% 60% at var(--sx) 100%,var(--sglow),#0000),linear-gradient(var(--sa),var(--sb) 55%,var(--sc))}.skyv.solid .clear{align-content:start;padding-top:9vh;inset:0}.skyv.solid .big{text-shadow:0 0 9px #17324acc}
.skyv .nt{position:absolute;inset:0 0 auto;width:100%;height:calc(100% - ${S.GROUND}px);pointer-events:none;transition:opacity .8s}.skyv.one .nt{opacity:.45}
.skyv .lv{position:absolute;left:0;right:0;border-top:1px solid #ffffff24;font-size:13px;padding:3px 18px;color:#d3e4ef;transition:color .4s}
.skyv .cl{position:absolute;left:0;width:200%;pointer-events:none;animation:skydrift var(--t) linear infinite var(--dir);transition:opacity .8s}@keyframes skydrift{to{transform:translateX(-50%)}}
.skyv .ct{position:absolute;right:18px;font-size:13px;padding:3px 0;color:#eef5f9;white-space:nowrap;transition:color .4s}.skyv .ct.ceil{font-weight:650;color:#fff}.skyv.one .ct{color:#0000}
.skyv.cloudy .tx,.skyv.cloudy .ct,.skyv.cloudy .big{text-shadow:0 0 7px #17324acc,0 0 2px #17324a99}.skyv.one .cl{opacity:.45}
.skyv .gd{position:absolute;inset:auto 0 0;height:${S.GROUND}px;font-size:14px;color:#dbe6ea}
.skyv .twr{position:absolute;left:50%;bottom:100%;height:34px;transform:translateX(-50%)}
.skyv .gd span{position:absolute;bottom:9px;transform:translateX(-50%);white-space:nowrap}
.skyv .gd span::before{content:'';position:absolute;left:50%;bottom:calc(100% + 3px);height:9px;border-left:1px solid #ffffff80}
.skyv .gd .you{font-weight:650;color:#fff}.skyv .gd .you::before{height:13px;border-left:2px solid #fff;margin-left:-1px}
.skyv .gd .end{transform:none;font-weight:650;color:#fff}.skyv .gd .end::before{display:none}.skyv .gd .wst{left:18px}.skyv .gd .est{right:18px}
.skyv .pl{position:absolute;left:0;top:0;color:var(--c);transition:transform 1.05s linear,opacity .9s;outline:0}
.skyv .pl.out{opacity:0!important}
.skyv .pl>svg{position:absolute;overflow:visible;transform:translate(-50%,-50%);transition:width .7s ease,height .7s ease,top .7s ease}
.skyv .pl:focus-visible>svg{outline:2px solid #fff;outline-offset:6px;border-radius:4px}
.skyv .at{transition:transform 1.6s ease-in-out}
.skyv .d{fill:color-mix(in srgb,currentColor 66%,#1d3c5b)}.skyv .t,.skyv .l{fill:none;stroke:currentColor;stroke-width:1.1}.skyv .t{opacity:.75}
.skyv .w{fill:none;stroke:#1d3c5b;stroke-width:.55;stroke-dasharray:.55 .75;opacity:.7}.skyv .dt{opacity:0;transition:opacity .5s}.skyv .sel .dt{opacity:1}
.skyv .tx{position:absolute;display:flex;align-items:center;gap:8px;white-space:nowrap;line-height:1.15;transition:opacity .3s}.skyv .tx.off{opacity:0}
.skyv .tx b{display:block;font-size:18px;font-weight:650}.skyv .tx small{display:block;font-size:13.5px;color:#fff}.skyv .tx[data-k=code] small{display:none}
.skyv .lg{flex:none;width:34px;height:34px;border-radius:8px;background:#fff;padding:3px;object-fit:contain}.skyv .tx[data-k=code] .lg{width:24px;height:24px;border-radius:6px;padding:2px}
.skyv .lg[hidden]{display:none}
.skyv .warn{background:#ffb02e;color:#1d1f24!important;padding:0 .4em;border-radius:.2em;width:max-content}.skyv .warn.emergency{background:#ff6b5e}
.skyv.one .pl{opacity:.22}.skyv.one .pl.sel{opacity:1;z-index:2}.skyv.one .tx{display:none}.skyv.one .lv{color:#0000}
.skyv .big{position:absolute;left:4vw;right:4vw;top:min(4vh,36px);pointer-events:none;line-height:1.05;z-index:3;transition:opacity .45s}.skyv .big.off{opacity:0}
.skyv .big.low{top:auto;bottom:calc(${S.GROUND}px + min(4vh,36px))}
.skyv .big h1{margin:0;font-weight:700;letter-spacing:-.035em;white-space:nowrap}.skyv .big h1 span{display:inline-block}
.skyv .big .fx{display:flex;gap:.8em;align-items:center;margin-top:.6em;font-size:clamp(16px,min(1.9vw,3.4vh),32px);font-weight:500;line-height:1.35}
.skyv .nb{white-space:nowrap}.skyv .big .lg{width:3.6em;height:3.6em;border-radius:.5em;padding:.25em}
.skyv .big button{pointer-events:auto;align-self:center;width:44px;height:44px;flex:none;border-radius:50%;border:1px solid #ffffff80;background:#0000;color:#fff;font:20px system-ui;cursor:pointer}
.skyv .big button.on{background:var(--acc);border-color:var(--acc);color:#1d1f24}body.wall .skyv .big button{display:none}
.skyv .corner{position:absolute;right:14px;top:12px;z-index:4;display:grid;justify-items:end;gap:6px;cursor:default}body.wall .skyv .corner{right:68px}
body.wall .skyv :is(.corner,.tt){transition:opacity .4s}body.wall.idle .skyv :is(.corner,.tt):not(.open){opacity:0}
.skyv .tb{display:grid;grid-template-columns:auto 1fr;background:#17324ac9;border:1px solid #ffffff40;border-radius:8px;overflow:hidden;font-size:13px}
.skyv .tb>*{min-height:36px;display:flex;align-items:center}.skyv .tb>*+*{border-top:1px solid #ffffff1f}.skyv .tb>:nth-child(2){border-top:0}
.skyv .tb>span{padding:0 12px;color:#b9cedb}.skyv .tb>div{gap:4px;padding:0 5px 0 0}.skyv .tb>.two{display:grid;grid-template-columns:1fr 1fr;padding:4px 5px 4px 0}
.skyv .news{position:absolute;left:50%;bottom:9%;z-index:4;padding:10px 18px;border-radius:10px;background:#17324ae6;color:#fff;font:650 20px Hanken,system-ui,sans-serif;white-space:nowrap;opacity:0;transform:translate(-50%,10px);transition:opacity .5s,transform .5s;pointer-events:none}.skyv .news.on{opacity:1;transform:translate(-50%,0)}
.skyv .swap{flex:1;height:28px;padding:0 10px;border:0;border-radius:6px;background:none;color:#fff;font:650 14px Hanken,system-ui,sans-serif;cursor:pointer;white-space:nowrap}.skyv .swap:hover{background:#ffffff1a}
.skyv a.swap{display:flex;align-items:center;justify-content:center;text-decoration:none}.skyv a.swap:not([href]){color:#ffffff4d;background:none;cursor:default}
.skyv .swap[aria-pressed=false]{color:#ffffff99}.skyv .swap:disabled{color:#ffffff4d;background:none;cursor:default}.skyv .swap[aria-pressed=true]{background:#ffffff2e}
.skyv .sz{display:flex;flex:1;align-items:center;gap:8px;padding:0 7px 0 4px}.skyv .sz b{font:650 14px Hanken,system-ui,sans-serif;min-width:50px;white-space:nowrap;text-align:right;font-variant-numeric:tabular-nums}.skyv .sz input{flex:1;width:96px;min-width:0;height:34px;margin:0;accent-color:var(--acc);cursor:pointer;touch-action:none}
.skyv .more{flex:none;display:flex;align-items:center;gap:9px;height:32px;padding:0 12px;background:#17324ac9;border:1px solid #ffffff40;border-radius:8px}.skyv .more:hover{background:#25435dd9}
.skyv .more::after{content:'';width:6px;height:6px;margin-top:-4px;border:solid;border-width:0 2px 2px 0;transform:rotate(45deg);transition:transform .25s}.skyv .open>.more::after{margin-top:4px;transform:rotate(225deg)}
.skyv :is(.corner,.tt):not(.open)>:not(.more){display:none}
.skyv .tt{position:absolute;left:14px;bottom:12px;z-index:4;display:grid;justify-items:start;gap:6px;width:min(370px,calc(100% - 28px));cursor:default}.skyv .tt[hidden]{display:none}.skyv .tt:not(.open){width:auto}
.skyv .ls{width:100%;box-sizing:border-box;padding:4px 6px 6px;background:#17324ad9;border:1px solid #ffffff40;border-radius:8px}
.skyv .ls h3{margin:7px 6px 3px;font:650 13px Hanken,system-ui,sans-serif;color:${COLOUR.arr}}.skyv .ls h3.out{color:${COLOUR.dep}}.skyv .ls p{margin:0 6px;padding:3px 0;font-size:14px;color:#b9cedb}
.skyv .tr{display:grid;grid-template-columns:72px 1fr auto;gap:8px;align-items:baseline;width:100%;padding:4px 6px;border:0;border-radius:6px;background:none;color:#fff;font:500 14px/1.25 Hanken,system-ui,sans-serif;text-align:left;cursor:pointer}.skyv .tr:hover{background:#ffffff1a}.skyv .tr.now{background:#ffffff2e}
.skyv .tr b{font-weight:650}.skyv .tr span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.skyv .tr i{font-style:normal;font-variant-numeric:tabular-nums;color:#d5e3ec}
@media (max-width:640px){.skyv .big{top:58px}.skyv .tb{background:#17324af2}.skyv .more{height:38px}.skyv .tr{padding:9px 6px}.skyv .ls{background:#17324af2}.skyv .tb>*{min-height:44px}.skyv .swap{height:36px}}
.skyv .cred{position:absolute;right:12px;bottom:6px;font-size:11px;color:#dbe6ea;opacity:.85;z-index:2}@media (max-width:640px){.skyv .cred{left:12px;text-align:center}}
.skyv .clear{position:absolute;inset:0 0 ${S.GROUND}px;display:grid;place-content:center;text-align:center;pointer-events:none;transition:opacity .6s .9s,visibility 0s .9s}.skyv .clear[hidden]{opacity:0;visibility:hidden;transition:none}
.skyv .clear b{font-size:clamp(80px,20vw,260px);font-weight:650;letter-spacing:-.04em;line-height:1}.skyv .clear span{font-size:clamp(18px,2.4vw,34px)}
@media (max-width:640px){.skyv .ct{right:10px;font-size:12px}.skyv .lv{padding:2px 10px;font-size:12px}.skyv .gd{font-size:13px}.skyv .gd .wst{left:10px}.skyv .gd .est{right:10px}.skyv .tx b{font-size:16px}.skyv .tx small{font-size:13px}.skyv .tx{gap:6px}.skyv .lg{width:28px;height:28px;border-radius:6px}.skyv .big h1 span{display:block}}
@media (prefers-reduced-motion:reduce){.skyv,.skyv *{transition:none!important;animation:none!important}}`;
export const NO_LOGO = new Set([PLANE, HELI, 'FLE']);   // our own silhouettes, and Flair's, a plain black disc in the collection
const MIN_KEEP = 6;          // updates a moved label stays before it may grow again
export const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const hm = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
const ends = (f) => f.ends && [f.ends[0].city, f.ends[1].city];
export const id = (f) => f.flightNo || f.cs || f.reg || f.hex;
export const titleOf = (f) => { const e = ends(f); return e ? e.join(' → ') : f.msgKind === 'unk' && f.msgLine === 'Route unknown' ? f.airline || id(f) : f.msgLine; };
export const codesOf = (f) => (f.ends ? `${f.ends[0].code} → ${f.ends[1].code}` : id(f));
export const liveText = (f, units, brg) => `${f.gnd ? 'On the ground' : S.altWords(f.altFt, units.alt, f.trend)}, ${S.distWords(f.km ?? 0, units.dist)} ${S.point(brg)}`;
const pen = document.createElement('canvas').getContext('2d');
export const width = (text, font) => { pen.font = `${font}px Hanken, system-ui, sans-serif`; return pen.measureText(text).width; };
// Single's big words, shared with the model view: where from and to, then the facts. .now and .left are filled as they change.
export function fillBig(big, f, { W, H, phone, logo, onStar }) {
  const e = ends(f), title = titleOf(f);
  const h = el('h1'), parts = e ? [e[0], `→ ${e[1]}`] : [title], cap = Math.min(phone ? 52 : W * 0.078, H * (phone ? 0.09 : 0.17));
  h.append(...parts.flatMap((t, i) => (i ? [' ', el('span', '', t)] : [el('span', '', t)])));
  const wide = Math.max(...(phone ? parts : [parts.join(' ')]).map((t) => width(t, '700 100')));
  h.style.fontSize = `${Math.min(cap, (W * 0.9) / wide * 100)}px`;
  const fx = el('div', 'fx'), d = el('div');
  if (logo) { const im = el('img', 'lg'); im.alt = ''; im.src = logo; fx.append(im); }
  if (f.alert) d.append(el('div', `warn ${f.alert}`, f.msgLine));
  const facts = [id(f), f.airline !== id(f) && f.airline !== title && f.airline, f.type].filter(Boolean), who = el('div');
  facts.forEach((t, i) => who.append(i ? ' ' : '', el('span', 'nb', t + (i < facts.length - 1 ? ',' : ''))));
  d.append(who, el('div', 'now'), el('div', 'left'));
  fx.append(d);
  if (onStar) {
    const b = el('button', f.followed ? 'on' : '', f.followed === 'hex' ? '✈' : '★');
    b.type = 'button'; b.setAttribute('aria-label', `${id(f)}: follow, share, photo`); b.setAttribute('aria-haspopup', 'menu');
    b.onclick = (ev) => { ev.stopPropagation(); onStar(b); };
    fx.append(b);
  }
  big.replaceChildren(h, fx);
}
// the corner button between the flat sky and the model
export function swap(text, title, go) {
  const b = el('button', 'swap', text);
  b.type = 'button'; b.title = title;
  b.onclick = (e) => { e.stopPropagation(); go(); };
  return b;
}
// The view's controls as a small table: [name, control, ...] to a row, under a button that folds it away
// A panel that folds up under its button, and stays as you left it: full screen and not are remembered apart. Unless you've said, it's open,
// but folded on a phone, and in full screen unless `wall`
export function folding(panel, text, key, { wall = false } = {}) {
  const b = swap(text, text, () => { const on = !open(); try { localStorage.setItem(id(), on ? 'open' : 'shut'); } catch { mine[id()] = on ? 'open' : 'shut'; } sync(); }), mine = {};
  const walled = () => document.body.classList.contains('wall'), id = () => key + (walled() ? '-wall' : '');
  const open = () => { let v = mine[id()]; try { v ||= localStorage.getItem(id()); } catch { /* not kept */ } return v ? v === 'open' : innerWidth > 640 && (wall || !walled()); };
  const sync = () => { panel.classList.toggle('open', open()); b.setAttribute('aria-expanded', open()); };
  b.classList.add('more'); sync();
  return { button: b, sync };
}
export function controls(rows) {
  const corner = el('div', 'corner'), table = el('div', 'tb'), f = folding(corner, 'Options', 'lookup-options');
  for (const [name, ...of] of rows) if (!of[0].hidden) { const cell = el('div', of.length > 3 ? 'two' : ''); cell.append(...of); table.append(el('span', '', name), cell); }
  corner.onclick = (e) => e.stopPropagation();
  corner.append(f.button, table); corner.sync = f.sync;
  corner.box = () => ({ l: corner.offsetLeft - 6, r: 1e4, t: 0, b: corner.offsetTop + corner.offsetHeight + 6, hard: true });   // labels keep clear of it
  return corner;
}
// How far out the view reaches; the same setting as Range in the place menu. It follows once the hand rests
export function rangeSlider(range) {
  const row = el('label', 'sz'), i = el('input'), b = el('b');
  if (!range) return row.hidden = true, row;
  let timer = 0;
  Object.assign(i, { type: 'range', min: 5, max: 250, step: 5 });
  i.setAttribute('aria-label', 'Radius');
  const say = (km) => { b.textContent = range.text(km); i.setAttribute('aria-valuetext', b.textContent); };
  i.oninput = () => { say(+i.value); clearTimeout(timer); timer = setTimeout(() => { timer = 0; range.go(+i.value); }, 160); };
  i.onpointerup = () => i.blur();
  row.show = (km) => { if (!timer) { i.value = km; say(km); } };
  row.append(i, b);
  return row;
}
export const press = (b, on) => b.setAttribute('aria-pressed', !!on);
export const cloudButton = (go) => swap('Clouds', 'Clouds and ceiling (C)', () => go?.());
export const nowText = (f, units, brg, apt) => `${liveText(f, units, brg)} of ${apt || 'you'}${f.speedText && !f.gnd ? `, ${f.speedText}` : ''}`;
export const leftText = (t) => (t ? `${hm(t.up)} up, ${hm(t.left)} left` : '');
let forced = S.hourOf(location.search);   // read once: the address is rewritten soon after
// For testing, on this computer only: a slider for the hour there by the sun (12 is about noon). Double-click: now
export function hourSlider(redraw) {
  const row = el('label', 'sz'), i = el('input'), b = el('b');
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return row.hidden = true, row;
  Object.assign(i, { type: 'range', min: 0, max: 24, step: 0.25, value: forced ?? 12 });
  i.setAttribute('aria-label', 'Time of day (testing)'); row.title = 'Time of day, testing only (double-click: now)';
  const show = () => { b.textContent = forced == null ? 'Now' : `${Math.floor(forced) % 24}:${String(Math.round(forced % 1 * 60)).padStart(2, '0')}`; };
  i.oninput = () => { forced = +i.value; show(); redraw(); };
  i.onpointerup = () => i.blur();
  i.ondblclick = row.now = () => { if (forced == null) return; forced = null; i.value = 12; show(); redraw(); };
  show();
  row.append(i, b);
  return row;
}
const thereNow = (lon) => S.atHour(Date.now(), lon, forced);
export const sunNow = (lat, lon) => S.sunAt(thereNow(lon), lat, lon);
export const moonNow = (lat, lon) => moonAt(thereNow(lon), lat, lon);
export const starsNow = (lat, lon) => starsAt(thereNow(lon), lat, lon);
let styled = false, kept = null;   // kept: the flight Single was on, across mounts (mine: chosen by hand, so it stays put)

// The font, before any label is measured; a failed load goes on without it.
export const skyReady = () => {
  if (!styled) { styled = true; document.head.append(el('style', '', CSS)); }
  return Promise.race([Promise.all([document.fonts.load('650 18px Hanken'), document.fonts.load('400 13px Hanken')]).catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
};

// single: one plane large. onSingle(on): a tap asks for the other layout. onStar(f, button): its menu.
export function mountSky(container, { single = false, delayS = 10, onSingle, onStar, on3D, onClouds, range } = {}) {
  const box = el('div', 'skyv'), nightCv = el('canvas', 'nt'), still = el('div'), clouds = el('div'), planes = el('div'), big = el('div', 'big off'), clear = el('div', 'clear');
  const defs = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><linearGradient id="skytr" gradientUnits="userSpaceOnUse" x1="-170" x2="-48" y1="0" y2="0"><stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".7"/></linearGradient></svg>';
  box.innerHTML = defs;
  box.append(nightCv, clouds, still, planes, clear, big);
  const cb = cloudButton(onClouds), rs = rangeSlider(range), flat = swap('Elevation', 'From the side', () => {}), corner = controls([['View', flat, swap('3D', 'As a model (3)', () => on3D?.())], ['Show', cb], ['Radius', rs], ['Time', hourSlider(() => again?.())]]);
  press(flat, true); press(flat.nextSibling, false); box.append(corner);
  clear.hidden = true;
  container.append(box);
  const all = new Map();   // key -> what's drawn: {f, el, svg, at, tx, ...}
  let frame = null, W = 0, H = 0, phone = false, one = single, cur = kept, paused = false, timer = 0, delay = delayS, stillKey = '', bigKey = '', sunAtMin = '', nightKey = '', bigTimer = 0, cloudKey = '', tags = [];

  function measure() {
    W = box.clientWidth; H = box.clientHeight - S.GROUND; phone = W <= 640;
    return W > 0 && H > 0;
  }
  const pad = () => (document.body.classList.contains('wall') ? 52 : 26);

  // ---- the still parts: sun, altitude lines, the distance scale
  function paintSun() {
    const k = `${Math.floor(Date.now() / 6e4)},${forced},${frame.lat},${frame.lon}`;
    if (k === sunAtMin) return;
    sunAtMin = k;
    const c = S.skyColours(sunNow(frame.lat, frame.lon)), root = document.documentElement.style;   // on the root: the ticker takes the ground's colour
    for (const [n, v] of [['--sa', c.top], ['--sb', c.mid], ['--sc', c.low], ['--sg', c.ground], ['--sglow', c.glow], ['--sx', c.side]]) root.setProperty(n, v);
  }
  // the moon and stars behind it all: across is how far west or east, as for the planes; up is how high, overhead at the top
  function paintNight() {
    const k = [W, H, Math.floor(Date.now() / 6e4), forced, frame.lat, frame.lon].join();
    if (k === nightKey) return;
    nightKey = k;
    const dpr = Math.min(2, devicePixelRatio || 1), x = nightCv.getContext('2d'), sun = sunNow(frame.lat, frame.lon), moon = moonNow(frame.lat, frame.lon), dark = starlight(sun.el);
    const at = (to) => [(1 + to[0]) / 2 * W, H * (1 - Math.asin(to[2]) / (Math.PI / 2))];
    nightCv.width = W * dpr; nightCv.height = H * dpr; x.scale(dpr, dpr);
    if (dark) for (const s of starsNow(frame.lat, frame.lon)) paintStar(x, ...at(s.to), s, dark);
    if (moon.el < 0 || moon.lit < 0.015) return;
    const r = phone ? 13 : 18, [a, b] = at(moon.to), to = litSide(moon.to, sun.to), cx = clampTo(a, r + 8, W - r - 8), cy = clampTo(b, r + 8, H - r - 26), t = phaseText(moon);
    paintMoon(x, cx, cy, r, moon, Math.atan2(-to[2], to[0]), dark);
    x.font = `400 ${phone ? 11 : 13}px Hanken, sans-serif`; x.textAlign = 'center'; x.fillStyle = '#d3e4ef';
    const half = x.measureText(t).width / 2 + 8;
    x.fillText(t, clampTo(cx, half, W - half), cy + r + 16);
  }
  const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));
  function paintStill() {
    const u = frame.units, k = [W, H, frame.apt, frame.rangeKm, u.alt, u.dist, pad()].join();
    if (k === stillKey) return false;
    stillKey = k;
    const lines = S.altLines(u.alt, phone).map((a) => { const d = el('div', 'lv', a.text); d.style.top = `${S.yOf(a.ft, H, pad())}px`; return d; });
    const gd = el('div', 'gd'), you = el('span', 'you', frame.apt || 'You');
    if (frame.apt) gd.append(Object.assign(el('i', 'twr'), { innerHTML: '<svg viewBox="0 0 20 34" width="20" height="34" aria-hidden="true"><path fill="#ff9b3d" d="M7 34 8 12h4l1 22z"/><path fill="#1d3c5b" d="M6 12 3.5 5h13L14 12z"/><path fill="#ffb468" d="M2.5 5 4 3h5V0h2v3h5l1.5 2z"/></svg>' }));
    you.style.left = '50%';
    gd.append(el('span', 'end wst', 'West'), you, el('span', 'end est', 'East'));
    for (const t of S.distTicks(frame.rangeKm, u.dist, phone ? 2 : 5)) {
      const half = width(t.text, `400 ${phone ? 13 : 14}`) / 2, x = S.xOf(t.km, frame.rangeKm, W);
      if (x + half > W - (phone ? 48 : 60)) continue;   // clear of "East"
      for (const at of [x, W - x]) { const s = el('span', '', t.text); s.style.left = `${at}px`; gd.append(s); }
    }
    still.replaceChildren(...lines, gd);
    return true;
  }

  // ---- clouds: each layer a strip at its base's height, filled as much as reported, drawn once and drifting (the compositor's
  // work, not ours). Puffs low down, flatter in the middle, streaks up high. Twice the width, the halves alike, so it loops.
  function strip(l, tint, seed) {
    const high = l.ft >= 20000, mid = l.ft >= 6500 && !high, tall = Math.round((high ? 18 : mid ? 26 : 46) * (phone ? 0.75 : 1)), hgt = tall + 8;
    const cv = el('canvas', 'cl'), dpr = Math.min(2, devicePixelRatio || 1), x = cv.getContext('2d');
    cv.width = W * 2 * dpr; cv.height = hgt * dpr;
    cv.style.height = `${hgt}px`; cv.style.top = `${S.yOf(l.ft, H, pad()) - tall}px`;
    x.scale(dpr, dpr);
    let s = seed;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const puff = (cx, cy, rx, ry, a) => {
      for (const at of [cx - W, cx, cx + W, cx + 2 * W]) {
        if (at + rx < 0 || at - rx > 2 * W) continue;
        x.save(); x.translate(at, cy); x.scale(rx, ry);
        const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgb(${tint} / ${a})`); g.addColorStop(0.55, `rgb(${tint} / ${a * 0.75})`); g.addColorStop(1, `rgb(${tint} / 0)`);
        x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
      }
    };
    // clouds of uneven widths, together covering the share of the sky reported, with uneven gaps between
    const wides = [], gaps = [], unit = phone ? 0.6 : 1;
    if (l.share === 1) wides.push(W);
    else for (let left = l.share * W; left > 0;) { const w = Math.min(left + 40, (high ? 220 : 110) * unit + rnd() * 260 * unit); wides.push(w); left -= w; }
    for (let i = 0; i < wides.length; i++) gaps.push(0.25 + rnd());
    const spare = W - wides.reduce((a, b) => a + b, 0), share = gaps.reduce((a, b) => a + b, 0);
    let from = 0;
    wides.forEach((wide, i) => {
      from += Math.max(0, spare) * gaps[i] / share;
      const at = (u) => from + u * wide;
      if (high) for (let j = 0; j < wide / 24; j++) puff(at(rnd()), tall * (0.2 + rnd() * 0.65), 30 + rnd() * 50, 1.4 + rnd() * 2.2, 0.4);
      else {
        for (let j = 0; j <= wide / 16; j++) puff(at(j * 16 / wide), tall - 4, 24, tall * 0.2, 0.3);   // the flat floor
        for (let j = 0; j < Math.max(2, wide / (mid ? 34 : 46)); j++) {   // heads, taller toward the middle
          const u = 0.12 + rnd() * 0.76, up = tall * (mid ? 0.62 : 0.95) * (0.45 + rnd() * 0.55) * (l.cover === 1 ? 0.7 : 1 - (u * 2 - 1) ** 2 * 0.6), r = 9 + up * 0.42;
          for (let k = 0; k < 4; k++) puff(at(u) + (rnd() - 0.5) * r * 1.5, tall - up * (0.18 + k * 0.17), r * (1.7 - k * 0.27), r * (0.85 - k * 0.1), 0.26);
        }
      }
      from += wide;
    });
    if (!high) { const g = x.createLinearGradient(0, tall - 5, 0, tall + 1); g.addColorStop(0, '#0000'); g.addColorStop(1, '#000'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = g; x.fillRect(0, tall - 5, 2 * W, 20); }   // a flat base, at its height
    return cv;
  }
  function paintClouds() {
    const list = frame.clouds ? S.cloudLayers(frame.wx, Date.now()) : null;
    const el0 = list && list.length ? sunNow(frame.lat, frame.lon).el : 0, light = el0 > 8 ? 2 : el0 > -5 ? 1 : 0;
    const k = list ? [W, H, pad(), light, frame.units.alt, frame.wx.id, frame.wx.wspd, frame.wx.wdir, JSON.stringify(list)].join() : '';
    if (k === cloudKey) return;
    cloudKey = k; tags = [];
    box.classList.toggle('cloudy', !!list?.length);
    if (!list) { clouds.replaceChildren(); return; }
    const v = S.drift(frame.wx), tint = ['150 170 205', '255 214 190', '255 255 255'][light], out = [];
    let below = H + 99;
    list.forEach((l, i) => {
      const cv = strip(l, tint, 4211 + i * 977);
      cv.style.setProperty('--t', `${Math.round(W / Math.abs(v))}s`);
      cv.style.setProperty('--dir', v > 0 ? 'reverse' : 'normal');
      out.push(cv);
      const y = S.yOf(l.ft, H, pad()), text = S.cloudText(l, frame.units.alt);
      if (below - y < 18 && !l.ceiling) return;   // no room for its words under the layer above
      below = y;
      const t = el('div', `ct${l.ceiling ? ' ceil' : ''}`, text), w = width(text, `${l.ceiling ? 650 : 400} ${phone ? 12 : 13}`), top = Math.min(y, H - 24);
      t.style.top = `${top}px`;
      tags.push({ l: W - w - 24, r: W, t: top, b: top + 22 });
      out.push(t);
    });
    if (!list.length) { const t = el('div', 'ct', 'No cloud reported'); t.style.top = `${pad() - 20}px`; out.push(t); }
    clouds.replaceChildren(...out);
  }

  // ---- one plane
  const shape = (f) => plane(f.icao, { heli: f.heli, airline: !!f.logo && f.logo !== PLANE && f.logo !== HELI });
  function create(f) {
    const e = el('div', 'pl out'), p = { key: f.key, el: e, r: 1, slot: null, wait: 0, size: {}, sizeKey: '' };
    e.tabIndex = 0;
    e.setAttribute('role', 'button');
    p.tx = el('div', 'tx off');
    p.img = el('img', 'lg'); p.img.alt = ''; p.img.hidden = true;
    p.b = el('b'); p.sm = el('small');
    const words = el('div');
    words.append(p.b, p.sm);
    p.tx.append(p.img, words);
    return p;
  }
  function fill(p, f) {
    p.f = f;
    const kind = `${f.icao}|${f.heli}|${f.logo}`, high = f.altFt > 25000;
    if (p.kind !== kind || p.high !== high) {
      p.kind = kind; p.high = high;
      p.sh = shape(f);
      p.el.innerHTML = `<svg viewBox="0 0 100 36" fill="currentColor" aria-hidden="true"><g transform="translate(50 18)"><g class="at">${f.gnd ? '' : `<path d="M-48 0H-${high ? 380 : 170}" stroke="url(#skytr)" stroke-width="${high ? 5 : 2.5}"/>`}${p.sh.svg}</g></g></svg>`;
      p.svg = p.el.firstChild; p.at = p.svg.querySelector('.at'); p.att = '';
      p.el.append(p.tx);
      p.dw = 0; p.lift = 0;
    }
    if (p.logo !== f.logo) {
      p.logo = f.logo; p.img.hidden = true; p.has = false;
      if (f.logo && !NO_LOGO.has(f.logo)) loadLogo(f.logo).then((im) => { if (im && p.logo === f.logo) { p.img.src = logoUrl(f.logo); p.img.hidden = false; p.has = true; if (bigKey) big1(); } });
    }
    // facing its way across; one flying due north or south keeps the way it had
    const s = f.trk == null ? 0 : Math.sin(f.trk * Math.PI / 180);
    if (Math.abs(s) > 0.08) p.r = s < 0 ? -1 : 1;
    const at = `scale(${p.r},1) rotate(${f.gnd ? 0 : f.trend === 'up' ? -9 : f.trend === 'down' ? 5 : 0}deg)`;
    if (at !== p.att) { p.att = at; p.at.style.transform = at; }
    const o = S.offset(f, frame);
    p.brg = S.bearingOf(o);
    p.base = Math.max(20, 5.4 * p.sh.L ** 0.6) * (phone ? 0.78 : 1);   // longer planes draw longer, eased so a Cessna can still be seen
    p.w = p.base; p.up = p.sh.up; p.dn = p.sh.dn;
    p.X = S.xOf(o.e, frame.rangeKm, W);
    p.Y = Math.min(S.yOf(f.gnd ? 0 : f.altFt, H, pad()), H - p.w * p.dn);   // on the ground: standing on it
    p.trail = f.gnd ? 0 : p.w * (high ? 2.6 : 1.1);
    p.el.style.setProperty('--c', COLOUR[f.msgKind] || '#fff');
    p.el.style.transform = `translate(${p.X.toFixed(1)}px,${p.Y.toFixed(1)}px)`;
    words(p);
  }
  const live = (p) => liveText(p.f, frame.units, p.brg);
  // full: cities and details; mid: airport codes and details; code: airport codes alone
  function words(p) {
    const f = p.f, who = `${f.followed ? '★ ' : ''}${id(f)}`;
    p.title = titleOf(f);
    p.codes = codesOf(f);
    p.sub = f.alert ? f.msgLine : `${who} ${live(p)}`;
    p.sm.className = f.alert ? `warn ${f.alert}` : '';
    if (p.sm.textContent !== p.sub) p.sm.textContent = p.sub;
    const k = [p.title, p.codes, f.alert ? p.sub : who.length, p.has, phone, f.gnd].join('|');
    if (k !== p.sizeKey) {
      p.sizeKey = k;
      const sub = width(f.alert ? p.sub : `${who} ${f.gnd ? 'On the ground' : '↓88,800ft'}, 888${frame.units.dist} SW`, `400 ${phone ? 13 : 13.5}`) + (f.alert ? 12 : 0);
      const head = `650 ${phone ? 16 : 18}`, lg = p.has ? (phone ? 34 : 42) : 0, h = phone ? 36 : 40, sm = p.has ? 24 + (phone ? 6 : 8) : 0;
      p.size = {
        full: [Math.ceil(lg + Math.max(width(p.title, head), sub)) + 2, h], mid: [Math.ceil(lg + Math.max(width(p.codes, head), sub)) + 2, h],
        code: [Math.ceil(sm + width(p.codes, head)) + 2, p.has ? 24 : 21],
      };
      p.el.setAttribute('aria-label', `${p.title}, ${id(f)}`);
      show(p);
    }
  }
  function show(p) {
    if (!p.slot) return;
    p.tx.dataset.k = p.slot.k;
    p.b.textContent = p.slot.k === 'full' ? p.title : p.codes;
    p.tx.style.left = `${p.slot.d[0]}px`; p.tx.style.top = `${p.slot.d[1]}px`;
  }
  function labels() {
    const rank = (f) => (f.alert ? 0 : f.followed ? 1 : f.gnd ? 3 : 2);
    const list = [...all.values()].sort((a, b) => rank(a.f) - rank(b.f) || (a.f.km ?? 1e9) - (b.f.km ?? 1e9));
    list.forEach((p, i) => {
      const top = i < 4 && !p.f.gnd || !!p.f.alert || !!p.f.followed;
      p.kinds = phone ? (top ? ['mid', 'code'] : ['code']) : p.f.gnd ? ['code'] : ['full', 'mid', 'code'];
      p.must = top;
    });
    const lv = S.altLines(frame.units.alt).map((a) => { const y = S.yOf(a.ft, H, pad()); return { l: 0, r: phone ? 60 : 78, t: y, b: y + 20 }; });
    S.placeLabels(list, W, H, [...lv, ...tags, corner.box()]).forEach((slot, i) => {
      const p = list[i];
      p.wait--;
      if (slot === p.slot) return;
      const was = p.slot;
      p.slot = slot; p.wait = MIN_KEEP;
      clearTimeout(p.t);
      p.tx.classList.add('off');   // a label fades to its new spot rather than sliding across the sky
      if (slot) p.t = setTimeout(() => { show(p); p.tx.classList.remove('off'); }, was ? 310 : 0);
    });
  }
  function sizes() {
    for (const p of all.values()) {
      const sel = one && p.key === cur?.key, w = sel ? Math.max(phone ? 130 : 210, p.base * (phone ? 3.2 : 5)) : p.base;
      p.el.classList.toggle('sel', sel);
      // large and low: lifted clear of the ground (its nose dips a little too)
      const up = sel ? Math.min(0, H - p.Y - w * (p.dn + 0.05)) : 0;
      if (up !== p.lift) { p.lift = up; p.svg.style.top = `${up}px`; }
      if (w !== p.dw) { p.dw = w; p.svg.style.width = `${w}px`; p.svg.style.height = `${w * 0.36}px`; }
    }
  }

  // ---- Single
  const order = () => [...all.values()].map((p) => p.f);
  function big1() {
    const p = one && cur && all.get(cur.key);
    if (!p) { big.classList.add('off'); bigKey = ''; return; }
    const f = p.f, low = p.Y < H * 0.5;
    const text = [f.msgLine, f.type, f.airline, p.has, f.followed, low, W, H, p.title, f.alert].join('|') + p.key;
    if (text !== bigKey) {
      const first = !bigKey || !bigKey.endsWith(p.key);
      bigKey = text;
      const draw = () => {
        fillBig(big, f, { W, H: H + S.GROUND, phone, logo: p.has ? p.img.src : '', onStar: onStar && ((b) => onStar(all.get(p.key)?.f || f, b)) });
        big.style.color = COLOUR[f.msgKind] || '#fff';
        big.classList.toggle('low', low);
        big.classList.remove('off');
        now();
      };
      clearTimeout(bigTimer);
      if (first && !big.classList.contains('off')) { big.classList.add('off'); bigTimer = setTimeout(draw, 450); } else draw();
    }
    now();
  }
  function now() {
    const p = cur && all.get(cur.key), n = big.querySelector('.now');
    if (!p || !n) return;
    n.textContent = nowText(p.f, frame.units, p.brg, frame.apt);
    big.querySelector('.left').textContent = leftText(p.f.times);
  }
  function turn() {
    clearInterval(timer);
    timer = one && delay && !paused && !cur?.mine ? setInterval(() => { if (!document.hidden) step(1); }, delay * 1000) : 0;
  }
  function pick(key, mine = false) { const i = order().findIndex((f) => f.key === key); if (i >= 0) { cur = kept = { key, i, mine }; bigDraw(); } }
  function bigDraw() { sizes(); big1(); }
  function step(dir, mine) {
    const list = order();
    if (!list.length) return;
    const j = list.findIndex((f) => f.key === cur?.key), i = j < 0 ? 0 : (j + dir + list.length) % list.length;
    pick(list[i].key, mine);
  }
  function setSingle(on, key = null) {
    one = on;
    box.classList.toggle('one', on);
    if (!on && cur) cur.mine = false;
    if (key) pick(key, true);
    else if (on && !all.has(cur?.key)) step(0);
    bigDraw();
    if (!on && frame && W) labels();
    turn();
  }

  function update(list, fr, label = '') {
    if (!fr) return;
    frame = fr;
    press(cb, fr.clouds); rs.show?.(fr.rangeKm);
    if (!measure()) return;
    paintSun();
    paintNight();
    paintClouds();
    const fresh = paintStill();   // resized or a new range: nothing glides there, it's drawn there
    const here = list.filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.km != null && f.km <= fr.rangeKm * 1.02), keys = new Set(here.map((f) => f.key));
    const had = all.has(cur?.key);
    for (const [k, p] of all) if (!keys.has(k)) { all.delete(k); clearTimeout(p.t); p.el.classList.add('out'); setTimeout(() => p.el.remove(), 900); }
    const next = new Map();
    for (const f of here) {
      let p = all.get(f.key);
      const isNew = !p;
      if (isNew) p = create(f);
      if (fresh) { p.sizeKey = ''; p.el.style.transition = 'none'; }
      fill(p, f);   // a new plane has its place before it's on the page, so it fades in there
      next.set(f.key, p);
      if (isNew) { planes.append(p.el); requestAnimationFrame(() => requestAnimationFrame(() => p.el.classList.remove('out'))); }
      else if (fresh) { p.el.offsetWidth; p.el.style.transition = ''; }
    }
    all.clear();
    for (const [k, p] of next) all.set(k, p);
    if (one && cur?.mine && had && !all.has(cur.key)) { cur.mine = false; setTimeout(() => { if (one && box.isConnected) onSingle?.(false); }, 0); }   // the one chosen has gone: back to them all
    else if (one && !all.has(cur?.key)) { if (all.size) pick(order()[Math.min(cur?.i || 0, all.size - 1)].key); else { big.classList.add('off'); bigKey = ''; } }
    bigDraw();
    if (!one) labels();
    clear.hidden = !!all.size || !label;
    if (!clear.hidden) {
      const d = new Date(), t = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (clear.dataset.t !== t + label) { clear.dataset.t = t + label; clear.replaceChildren(el('b', '', t), el('span', '', label)); }
    }
  }

  // ---- pointer and keys: a tap picks the nearest plane or label within reach, so small planes are easy to hit
  let down = null, swiped = false;
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) { down = null; return; } down = [e.clientX, e.clientY]; swiped = false; });
  box.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dx = e.clientX - down[0], dy = e.clientY - down[1];
    if (one && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { swiped = true; step(dx < 0 ? 1 : -1, true); turn(); }
  });
  box.addEventListener('click', (e) => {
    if (swiped) return;
    const b = box.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    let best = 34, hit = null;
    for (const p of all.values()) {
      let d = Math.hypot(Math.max(0, Math.abs(x - p.X) - p.w / 2), y - p.Y);
      if (!one && p.slot) { const t = S.boxOf(p, p.slot.k, p.slot.d); if (x >= t.l && x <= t.r && y >= t.t && y <= t.b) d = 0; }
      if (d < best) { best = d; hit = p; }
    }
    if (hit) { if (one) { pick(hit.key, true); turn(); } else { cur = kept = { key: hit.key, i: 0, mine: true }; onSingle?.(true); } } else if (one) onSingle?.(false);
  });
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('zoomed') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.closest?.('.cmenu,.apop,#prefs')) return;
    const own = e.target.closest?.('.pl') && [...all.values()].find((p) => p.el === e.target);
    if (own && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); cur = kept = { key: own.key, i: 0, mine: true }; if (one) pick(own.key, true); else onSingle?.(true); }
    else if (!one) return;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1, true); turn(); }
    else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (cur?.mine) { cur.mine = false; paused = false; } else paused = !paused; turn(); }
    else if (e.key === 'Escape' && !document.body.classList.contains('wall')) onSingle?.(false);
  };
  addEventListener('keydown', onKey);
  let again = null;
  const ro = new ResizeObserver(() => again?.());
  ro.observe(box);
  setSingle(single);

  let last = [];
  const view = {
    update(list, fr, label) { last = [list, fr, label]; update(list, fr, label); },
    setSingle, focus: (key) => all.has(key) && (cur = kept = { key, i: 0, mine: true }, true),
    setDelay(s) { delay = s; turn(); }, setProfile() {}, setWall() { again(); },
    rotationMs: () => (one && !cur?.mine ? all.size * delay * 1000 : 0),
    unmount() { clearInterval(timer); clearTimeout(bigTimer); for (const p of all.values()) clearTimeout(p.t); removeEventListener('keydown', onKey); ro.disconnect(); box.remove(); },
  };
  again = () => { if (last.length) update(...last); };
  return view;
}
