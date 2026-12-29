// The app: feeds the model its inputs (cache answers, centre, filters, the
// clock) and mounts the one view on screen. It never words flight data:
// every fact on a card comes from model.flights(). This file only decides
// when to ask the cache, which view draws, and what the header controls do.
import { createModel } from './model.js';
import { createApi, pollMs, skyLabel } from './api.js';
import { locate } from './locate.js';
import { fromUrl, toUrl, MODES } from './url.js';
import { km } from './geo.js';
import { shortPlace, toCallsign } from './names.js';
import { sound } from './sound.js';
import { createGrid, fitGrid } from './grid.js';
import { normalizePrefs, PREFS_KEY, DELAYS } from './prefs.js';
import { searchAirports } from './search.js';

const FIRST = 60;             // cards mounted at once; 60 more each time the end scrolls near
const IDLE_MS = 10 * 60e3;
const MAX_BACKOFF = 3;        // failed answers stretch the poll up to 8x

// Each view is loaded only when it's first shown, so a page in one mode never downloads the other.
const VIEWS = {
  matrix: () => import('./views/matrix.js').then((m) => m.mountMatrix),
  flap: () => import('./views/flap.js').then((m) => m.mountFlap),
};
const singleP = () => import('./single.js').then((m) => m.mountSingle);
// the flat sky, or the same sky as a model
const skyP = (solid) => Promise.all([import('./views/sky.js').then((m) => m.skyReady().then(() => m.mountSky)), solid ? import('./views/skymodel.js').then((m) => m.mountSkyModel) : null]).then(([a, b]) => b || a);
const mapP = () => import('./views/map.js').then((m) => m.mountMap);

const $ = (id) => document.getElementById(id);
const grid = $('grid');
const api = createApi();
const pref = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};
// Opened with no query (the home-screen app always opens at /): the last airport, range and to/from, kept on this device only
const state = fromUrl(location.search || pref.get('lookup-where') || '', { mode: pref.get('lookup-mode') });
if (!location.search) state.mode = MODES.includes(pref.get('lookup-mode')) ? pref.get('lookup-mode') : state.mode;
if (!/[?&]layout=/.test(location.search) && ['single', 'map', 'sky', 'sky-single', 'model', 'model-single'].includes(pref.get('lookup-layout'))) state.layout = pref.get('lookup-layout');   // remembered, like the mode
// Sky is one model seen from three angles. An address or a last visit naming the older flat drawing ('sky') gets the model from the side; ?flat=1 still shows the drawing
const oldFlat = /[?&]flat=1/.test(location.search);
if (/^sky/.test(state.layout) && !oldFlat) { state.layout = state.layout.replace('sky', 'model'); pref.set('lookup-angle', 'side'); }
// The sky is its own site now, Skyorama: an address naming it goes there, to the same airport; a last visit that ended on it comes back to the cards
const skyUrl = () => `https://skyorama.space.fast/map/${state.apt ? `#${state.apt}` : ''}`;
if (/^(sky|model)/.test(state.layout) && !oldFlat) {
  if (/[?&]layout=/.test(location.search)) location.replace(skyUrl());
  state.layout = pref.get('lookup-board') === 'single' ? 'single' : 'board'; pref.set('lookup-layout', state.layout);
}
let prefs = normalizePrefs((() => { try { return JSON.parse(pref.get(PREFS_KEY)); } catch { return null; } })());

let model, places, airlines, airports = null, airportsP = null;
let view = null, mounting = 0, firstMount = true;
const layout = createGrid();
let limit = FIRST, moreInView = false, mounted = 0;
let gen = 0, timer = 0, fails = 0, nearAt = 0, shownCell = null, lastErr = '', locating = 0;
let lastInput = Date.now(), urlTimer = 0, renderQueued = false;
let zoom = null, zoomY = 0, noFade = false, chipsKey = '';   // the full-screen card, if open
let single = false;   // the Single layout is the view on screen
let mapOn = false;    // the Map layout is
let skyOn = false;    // the Sky view is: layouts 'sky' (flat) and 'model' (the same as a 3D model), each with a '-single'
const isSkyL = (l) => /^(sky|model)/.test(l), skyKind = (l) => l.replace('-single', '');
const closeUp = () => !!zoom || single || state.layout.endsWith('-single');   // one flight large: it polls faster
let watchOpen = !!state.watch;   // a shared flight's link (?f= / ?h=) still to open
let ticker = null, tickerP = null;   // the strip along the bottom (its code loads after first paint)
const tkEl = $('ticker');
// the ticker's look: the mode's, except on the map, which is all LED dots, and the sky, which has its own
function tkMode() { return isSkyL(state.layout) ? 'sky' : state.layout === 'map' ? 'matrix' : state.mode; }
tkEl.hidden = !prefs.ticker.on;   // its room is kept from the first paint
tkEl.dataset.mode = tkMode();

// ---- drawing ---------------------------------------------------------------
function render() {
  renderQueued = false;
  if (!model) return;
  renderChips();
  feedTicker();
  if (watchOpen && !zoom) {   // a shared flight's link: full screen as soon as the cache answers
    const w = model.watched();
    if (w) { watchOpen = false; openFull(w, true); }
  }
  if (zoom) { zoom.update(zoom.watch ? model.watched() : model.flights().find((f) => f.key === zoom.key)); return; }
  if (!view) return;
  const now = Date.now();
  const { list, count } = layout.lay(model.flights(), now);
  if (skyOn) {
    const sky = skyLabel(!!shownCell, lastErr);
    const fr = model.mapFrame();
    view.update(list.filter((f) => !f.leaving), fr && { ...fr, clouds: prefs.sky.clouds, wind: prefs.sky.wind, winds: windsNow(), show: { ...prefs.show, only: state.only } }, shownCell || lastErr ? sky[0] + sky.slice(1).toLowerCase() : '');
    $('count').textContent = shownCell || count ? `${count} aircraft` : '';
    return;
  }
  if (mapOn) {
    view.update(list.filter((f) => !f.leaving), model.mapFrame());
    $('count').textContent = shownCell || count ? `${count} aircraft` : '';
    return;
  }
  if (single) {
    view.update(list.filter((f) => !f.leaving), model.mapFrame());
    $('count').textContent = shownCell || count ? `${count} aircraft` : '';
    showEmpty(list.length, now);
    return;
  }
  if (moreInView && mounted >= limit && limit < list.length) limit += FIRST;
  const shown = list.slice(0, limit);
  mounted = shown.length;
  fit();
  view.update(shown);

  // fade in new cards, fade out leaving ones (the views own the cards; this
  // only sets a class), and give each card its ★ button (a badge when followed)
  const byKey = new Map(shown.map((f) => [f.key, f]));
  for (const el of grid.children) {
    const key = el.dataset.key;
    if (!key) continue;
    if (!el._in) {
      el._in = 1;
      if (!noFade) {
        el.classList.add('out');
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.toggle('out', layout.leaving(key))));
      }
    } else el.classList.toggle('out', layout.leaving(key));
    dressCard(el, byKey.get(key));
  }
  noFade = false;

  $('count').textContent = shownCell || count ? `${count} aircraft` : '';
  showEmpty(list.length, now);
}
// Nothing to show (once the cache has answered): a clock in the view's style (LED dots or flap tiles) over SKIES CLEAR,
// BLOCKED when the edge refuses this device (403), or NO SIGNAL when the cache can't be reached; the map keeps its plain text (the map itself is still worth seeing).
let clock = null, clockMode = '', clockP = null;
let emptyTimer = 0;   // the empty sky's turn-taking between the clock and the Christmas picture
function dropClock() { clearTimeout(emptyTimer); clock?.unmount(); clock = null; clockMode = ''; }
// In the season, an empty sky takes turns: the clock for 30 s, then the season's picture (the LED village, or the flap
// greeting), then the clock again. NO SIGNAL keeps the clock.
async function emptyXmas(empty, mode) {
  if (!empty.isConnected || clockMode !== mode) return;
  dropClock();
  empty.replaceChildren();
  clockMode = 'xmas:' + mode;
  const v = mode === 'flap' ? (await import('./views/xmas-flap.js')).mountXmasFlap(empty) : (await import('./views/xmas-led.js')).mountXmasLed(empty, { msgAt: 1.5 });
  if (clockMode !== 'xmas:' + mode || !empty.isConnected) { v.unmount(); return; }
  clock = v;
  clock.el = empty.firstChild;
  emptyTimer = setTimeout(() => { if (!empty.isConnected) return; dropClock(); empty.replaceChildren(); showEmpty(0, Date.now()); }, XMAS_SHOW[mode === 'flap' ? 'flap' : 'led']);
}
function showEmpty(n, now) {
  let empty = grid.querySelector('.empty');
  if (n || !(shownCell || lastErr)) { dropClock(); empty?.remove(); return; }
  if (!empty) { dropClock(); empty = document.createElement('div'); empty.className = 'empty'; grid.append(empty); }
  const label = skyLabel(!!shownCell, lastErr), mode = state.mode;
  if (mode === 'map') {
    dropClock();
    const d = new Date(now);
    empty.replaceChildren(label, Object.assign(document.createElement('small'), { textContent: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }));
    return;
  }
  empty.classList.add('hasclock');
  if (clock && (clockMode === mode || clockMode === 'xmas:' + mode) && empty.contains(clock.el)) { if (clockMode === mode) clock.setLabel(label); return; }
  dropClock();
  empty.replaceChildren();
  clockMode = mode;
  (clockP ||= import('./views/clock.js')).then(({ mountClock }) => {
    if (clockMode !== mode || !empty.isConnected || clock) return;
    clock = mountClock(empty, mode);
    clock.el = empty.firstChild;
    clock.setLabel(label);
    if (xmasSeason() && shownCell) emptyTimer = setTimeout(() => emptyXmas(empty, mode), 30000);
  });
}
// Makes a card a button (Enter / click: full screen) with a ★ for its menu.
function dressCard(el, f) {
  if (!f) return;
  let star = el._star;
  if (!star) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    star = el._star = Object.assign(document.createElement('button'), { type: 'button', className: 'star' });
    star.setAttribute('aria-haspopup', 'menu');
    star.setAttribute('aria-expanded', 'false');
    el.append(star);
  }
  const name = f.flightNo || f.cs || f.hex;
  if (el._name !== name) { el._name = name; el.setAttribute('aria-label', `${name}: full screen`); star.setAttribute('aria-label', `${name}: follow, map`); }
  const icon = f.followed === 'hex' ? '✈' : '★';
  if (star.textContent !== icon) star.textContent = icon;
  star.classList.toggle('on', !!f.followed);
}
// The followed flights, under the header: each with ✕ to stop following.
// The ★ button's count and its Following panel (the chips row under the header is no longer drawn): each followed flight with
// what it's doing now, Show (its card, when it's about) and remove.
function renderChips() {
  const ch = model.chips(), fl = model.flights();
  const rows = ch.map((c) => {
    const f = fl.find((x) => !x.leaving && (c.kind === 'hex' ? x.hex === c.id : x.cs === c.id));
    const st = f ? [f.routed ? f.route : '', f.msgLine, f.altText].filter(Boolean).join(' · ') : c.sub;
    return { c, f, st };
  });
  const k = JSON.stringify(rows.map((r) => [r.c.icon, r.c.id, r.c.text, r.st, !!r.f]));
  if (k === chipsKey) return;
  chipsKey = k;
  $('chips').hidden = true;
  $('favn').textContent = ch.length ? String(ch.length) : '';
  $('favempty').hidden = !!ch.length;
  $('favclear').parentNode.hidden = !ch.length;
  $('favlist').replaceChildren(...rows.map(({ c, f, st }) => {
    const li = document.createElement('li');
    const ic = Object.assign(document.createElement('span'), { className: 'ic', textContent: c.icon, title: c.kind === 'hex' ? 'This trip' : 'Every day' });
    const nm = Object.assign(document.createElement('span'), { className: 'nm', textContent: c.text });
    nm.append(Object.assign(document.createElement('span'), { className: 'st', textContent: st }));
    const show = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Show', disabled: !f });
    show.onclick = () => { if (f) { closeFavs(); openFull(f); } };
    const rm = Object.assign(document.createElement('button'), { type: 'button', className: 'rm', textContent: '✕', title: 'Stop following' });
    rm.setAttribute('aria-label', `Stop following ${c.text}`);
    rm.onclick = () => unfollowIt(c.id);
    li.append(ic, nm, show, rm);
    return li;
  }));
}
const favsOpen = () => !$('favpanel').hidden;
function openFavs() { closeLoc(); $('favpanel').hidden = false; $('favs').setAttribute('aria-expanded', 'true'); $('favadd').focus(); }
function closeFavs(refocus) {
  if (!favsOpen()) return;
  $('favpanel').hidden = true;
  $('favs').setAttribute('aria-expanded', 'false');
  if (refocus) $('favs').focus();
}
function followIt(kind, id) {
  model.follow({ kind, id });
  layout.force = true;
  fillFollows(gen);
}
function unfollowIt(id) { model.unfollow(id); layout.force = true; }
// The ★ menu: follow this aircraft (not a "~" address: those can't be followed) or every flight under its callsign, and links out.
// a card's ★ menu (board cards, Single, full screen)
function starMenu(f, star) { import('./cardmenu.js').then((m) => m.openMenu(star, menuFor(f, star), f.flightNo || f.cs || f.hex)); }
function menuFor(f, star) {
  const ch = model.chips(), no = f.flightNo || f.cs;
  const hexOn = ch.some((c) => c.kind === 'hex' && c.id === f.hex), csOn = ch.some((c) => c.kind === 'cs' && c.id === f.cs);
  const items = [];
  if (!f.hex.startsWith('~')) items.push({ icon: '✈', label: hexOn ? 'Stop following this flight' : 'Follow this flight', pick: () => (hexOn ? unfollowIt(f.hex) : followIt('hex', f.hex)) });
  if (f.cs) items.push({ icon: '★', label: csOn ? `Stop following ${no}` : `Every ${no}`, pick: () => (csOn ? unfollowIt(f.cs) : followIt('cs', f.cs)) });
  if (f.mapUrl) items.push({ icon: '◎', label: 'Map', href: f.mapUrl });
  if (f.planUrl) items.push({ icon: '↗', label: 'Flight plan', href: f.planUrl });
  if (f.shareable) items.push({ icon: '⤴', label: 'Share this flight', pick: () => shareIt(f) });
  if (!f.hex.startsWith('~')) items.push({ icon: '▣', label: 'Aircraft photo', pick: () => showPhoto(f, { rect: star.getBoundingClientRect() }, star) });
  return items;
}
// ---- aircraft details: asked of the cache only on hover / the ★ menu / full screen, kept by the model
const asking = new Map();   // hex -> the one request in flight, shared by every caller
function askAircraft(hex) {
  if (!model.wantsAircraft(hex)) return Promise.resolve(model.aircraftOf(hex));
  if (!asking.has(hex)) {
    asking.set(hex, (async () => {
      try {
        const a = await api.aircraft(hex);
        model.ingestAircraft(a && !a.err ? a : { hex, a: null });
      } catch { model.ingestAircraft({ hex, a: null }); }
      finally { asking.delete(hex); }
      return model.aircraftOf(hex);
    })());
  }
  return asking.get(hex);
}
let popP = null, popMod = null, popTimer = 0, popKey = null, popMove = null;
const popM = () => (popP ||= import('./popover.js').then((m) => (popMod = m)));
async function showPhoto(f, at, star = null) {
  const [m, ac] = await Promise.all([popM(), askAircraft(f.hex)]);
  if (star ? zoom : popKey !== f.key || zoom || single) return;   // the pointer has moved on, or a card is full screen
  m.openPhoto(ac || null, { at, avoid: star ? null : document.querySelector(`.card[data-key="${CSS.escape(f.key)}"] .star`), empty: model.aircraftNote(f.hex), menu: star });
}
// a full-screen card (or Single) takes over: no hover timer, no hover pop-over
function dropHover() {
  clearTimeout(popTimer); popTimer = 0; popKey = null;
  if (popP) popP.then((m) => m.dropHoverPhoto());
}
// Desktop: hover ~250 ms anywhere on a card (never the ★) shows its aircraft.
function wireHover() {
  const stop = () => { clearTimeout(popTimer); popTimer = 0; popKey = null; };
  grid.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || single || zoom) return;
    const card = e.target.closest('.card[data-key]');
    const key = card && !e.target.closest('.star') ? card.dataset.key : null;
    popMove = { x: e.clientX, y: e.clientY };
    if (key && key === popKey) {
      // still on the same card: keep its pop-over open (back from the pop-over); reopen it if it closed
      if (popMod && popMod.photoOpen()) { popMod.keepHoverPhoto(); return; }
      if (popTimer) return;
    }
    stop();
    if (popP) popP.then((m) => m.leavePhoto());
    if (!key) return;
    const f = flightOf(key);
    if (!f || f.hex.startsWith('~')) return;
    popKey = key;
    popTimer = setTimeout(() => { popTimer = 0; if (!zoom && !single) showPhoto(f, popMove); }, 250);
  });
  grid.addEventListener('pointerleave', () => { stop(); if (popP) popP.then((m) => m.leavePhoto()); });
}
const flightOf = (key) => model.flights().find((f) => f.key === key);
function wireCards() {
  wireHover();
  grid.addEventListener('click', (e) => {
    if (single) return;   // Single's card handles its own taps
    const card = e.target.closest('.card[data-key]');
    const f = card && flightOf(card.dataset.key);
    if (!f) return;
    const star = e.target.closest('.star');
    if (star) import('./cardmenu.js').then((m) => m.openMenu(star, menuFor(f, star), f.flightNo || f.cs || f.hex));
    else openFull(f);
  });
  grid.addEventListener('keydown', (e) => {
    if (!single && (e.key === 'Enter' || e.key === ' ') && e.target.matches('.card[data-key]')) {
      e.preventDefault();
      const f = flightOf(e.target.dataset.key);
      if (f) openFull(f);
    }
  });
}
// Full screen: the grid's view unmounts (only the view on screen runs) and
// one zoomed card of the same view mounts over it; closing brings the grid back.
// watch: a shared flight's link (its card comes from model.watched()).
async function openFull(f, watch = false) {
  if (zoom) return;
  if (skyOn && !watch && view?.focus(f.key)) { if (state.layout.endsWith('-single')) view.setSingle(true, f.key); else setLayout(`${state.layout}-single`); return; }   // on the sky, it's shown there
  dropHover();
  const my = ++mounting;
  const [{ openZoom }, mount] = await Promise.all([import('./zoom.js'), VIEWS[state.mode]()]);
  if (my !== mounting || zoom) return;
  zoomY = scrollY;
  view?.unmount();
  view = null;
  ticker?.hold(true);
  zoom = openZoom({ mount, profile: prefs.zoom, flight: f, onClose: closedFull, onShare: shareIt, onStar: starMenu });
  zoom.watch = watch;
  dropHover();
  const z = zoom;
  askAircraft(f.hex).then((ac) => { if (zoom === z && ac) z.setPhoto(ac); });
  if (timer || watch) schedule();   // the poll quickens while someone watches one card
}
// Map and Sky are views beside Matrix and Flap. Board / Single are the layouts of those two (the one last used comes back when
// the map is left) and of Sky, which switches between them in place.
function setLayout(l) {
  const inSky = skyOn && isSkyL(l) && isSkyL(state.layout) && skyKind(l) === skyKind(state.layout);
  state.layout = l;
  pref.set('lookup-layout', l);
  if (l === 'board' || l === 'single') pref.set('lookup-board', l);
  saveUrl();
  if (inSky) { view.setSingle(l.endsWith('-single')); showLayout(); if (timer) schedule(); return; }
  limit = FIRST;
  layout.force = true;
  setMode(state.mode);
}
// only flights to or from the airport chosen
function setOnly(on) {
  state.only = $('only').checked = !!on;
  model.setFilter({ only: state.only });
  changedFilter();
}
// ground vehicles, parked aircraft, only this airport's flights: the menus' settings, from Sky's own panel
function flipShow(k) {
  if (k === 'only') { setOnly(!state.only); view?.setShow?.({ ...prefs.show, only: state.only }); return; }
  const p = normalizePrefs({ ...prefs, show: { ...prefs.show, [k]: !prefs.show[k] } });
  applyPrefs(p); view?.setShow?.({ ...p.show, only: state.only });
  if (panelLoaded) import('./panel.js').then((m) => m.refreshPanel(p));
}
// the sky's clouds or wind on/off
function flipSky(k) {
  const p = normalizePrefs({ ...prefs, sky: { ...prefs.sky, [k]: !prefs.sky[k] } });
  applyPrefs(p);
  if (panelLoaded) import('./panel.js').then((m) => m.refreshPanel(p));
  const name = k === 'wind' ? 'Wind' : 'Clouds';
  (clipP ||= import('./clip.js')).then((c) => c.toast(`${name} ${p.sky[k] ? 'on' : 'off'}`, 1200));
}
function flip3D() { const k = skyKind(state.layout); setLayout(state.layout.replace(k, k === 'sky' ? 'model' : 'sky')); }
async function closedFull(f) {
  if (zoom.watch) { model.watch(null); state.watch = null; saveUrl(); }
  zoom = null;
  ticker?.hold(false);
  noFade = true;
  await setMode(state.mode);
  scrollTo(0, zoomY);
  grid.querySelector(`.card[data-key="${CSS.escape(f.key)}"]`)?.focus({ preventScroll: true });
  if (timer) schedule();
}

// Cards fill the space: columns and card width from the count, the window and the mode.
// Single: one card as big as the room below the header and above the ticker allows (CSS, from these).
function fit() {
  grid.style.setProperty('--tk', `${tkEl.offsetHeight}px`);
  if (!single && !mapOn && !skyOn) { fitGrid(grid, mounted, state.mode, $('bar'), tkEl.offsetHeight); return; }
  grid.style.gridTemplateColumns = '';
  // Single on the wall: the board takes the screen's shape, 2:1 down to 1.6:1 (taller tiles / dot rows), so a 4:3 iPad has no wide bands
  const zar = single && walled() ? Math.max(1.6, Math.min(2, (grid.clientWidth - 20) / (innerHeight - tkEl.offsetHeight - 60))) : 0;
  if (zar && zar < 2) grid.style.setProperty('--zar', zar.toFixed(3)); else grid.style.removeProperty('--zar');
  grid.style.setProperty('--top', `${$('bar').offsetHeight}px`);
  grid.style.setProperty('--tk', `${tkEl.offsetHeight}px`);
}
// Nothing to say (once the first answer is in): the strip hides and its room goes back to the cards.
function feedTicker() {
  if (!prefs.ticker.on) return;
  const items = model.tickerItems(prefs);
  tkEl.classList.toggle('empty', !items.length && !!shownCell);
  ticker?.update(items);
}
// The ticker: on/off, speed and mode from the prefs; the page keeps its height clear.
function setTicker() {
  const t = prefs.ticker;
  tkEl.hidden = !t.on;
  tkEl.dataset.mode = tkMode();
  if (!t.on) { ticker?.unmount(); ticker = null; return; }
  if (ticker) { ticker.setSpeed(t.speed); ticker.setSize(t.size); ticker.setMode(tkMode()); return; }
  (tickerP ||= import('./views/ticker.js')).then((m) => {
    if (ticker || !prefs.ticker.on) return;
    ticker = m.mountTicker(tkEl, { mode: tkMode(), speed: prefs.ticker.speed, size: prefs.ticker.size });
    if (zoom) ticker.hold(true);
    queueRender();
  });
}
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => { document.body.style.paddingBottom = tkEl.offsetHeight ? `${tkEl.offsetHeight}px` : ''; document.documentElement.style.setProperty('--tkh', `${tkEl.offsetHeight}px`); fit(); }).observe(tkEl);
  new ResizeObserver(fit).observe($('bar'));   // the header can wrap to a second row once its text is in
}
let fitTimer = 0;
addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(fit, 120); });
function queueRender() {
  if (!renderQueued) { renderQueued = true; requestAnimationFrame(render); }
}

const showLayout = () => { const l = isSkyL(state.layout) ? (state.layout.endsWith('-single') ? 'single' : 'board') : state.layout; for (const b of $('layout').children) b.classList.toggle('on', b.dataset.l === l); };
// Unmounts the view on screen completely, then mounts the other from the model's current flights.
// Single is the same view on its zoom-size panel, in a card that steps through the flights.
async function setMode(m) {
  const my = ++mounting;
  const one = state.layout === 'single', isMap = state.layout === 'map', isSky = isSkyL(state.layout);
  const [mount, mountOne, mountMap, mountSky] = await Promise.all([isSky ? null : VIEWS[m](), one ? singleP() : null, isMap ? mapP() : null, isSky ? skyP(skyKind(state.layout) === 'model') : null]);
  if (my !== mounting) return;
  if (zoom) return;
  view?.unmount();
  dropClock();
  grid.querySelector('.empty')?.remove();
  state.mode = m;
  single = one;
  mapOn = isMap;
  skyOn = isSky;
  if (one || isMap || isSky) dropHover();
  grid.classList.toggle('flapmode', m === 'flap');
  grid.classList.toggle('single', one);
  grid.classList.toggle('map', isMap);
  grid.classList.toggle('sky', isSky);
  $('layout').classList.toggle('dim', isMap);   // board / single are for the cards, not the map
  showLayout();
  tkEl.dataset.mode = tkMode();
  ticker?.setMode(tkMode());
  for (const b of $('mode').children) b.classList.toggle('on', b.dataset.m === (isMap ? 'map' : isSky ? 'sky' : m));
  $('mhint').hidden = isSky || m !== 'flap';
  $('snd').hidden = m !== 'flap';
  fit();   // the header's and ticker's room, before a view measures its own
  view = isSky ? mountSky(grid, { single: state.layout.endsWith('-single'), delayS: prefs.single.delayS, onStar: starMenu, onAirport: useAirport, onFollow: followPlane, onSingle: (on) => setLayout(skyKind(state.layout) + (on ? '-single' : '')), on3D: flip3D, onClouds: () => flipSky('clouds'), onWind: () => flipSky('wind'), labels: pref.get('lookup-labels') !== 'off', onLabels: (on) => pref.set('lookup-labels', on ? 'on' : 'off'), onShow: flipShow, range: { text: (r) => model.rangeText(r), go: setRange }, angle: pref.get('lookup-angle') || '3d', onAngle: (k) => pref.set('lookup-angle', k), start: state.cam, size: pref.get('lookup-scale'), onSize: (v) => pref.set('lookup-scale', v), ground: pref.get('lookup-ground') || 'photo', onGround: (g) => pref.set('lookup-ground', g), lines: pref.get('lookup-lines') !== 'off', onLines: (on) => pref.set('lookup-lines', on ? 'on' : 'off') })
    : isMap ? mountMap(grid, { onOpen: (f) => openFull(f) }) : one ? mountOne(grid, { mount, profile: prefs.zoom, delayS: prefs.single.delayS, onShare: shareIt, onStar: starMenu, blankFirst: m === 'flap', walled })
    : mount(grid, { typeIn: firstMount, profile: prefs.board });   // the matrix type-in plays on first load only
  if (skyKind(state.layout) === 'model') delete state.cam;   // a shared angle is for the first look only
  firstMount = false;
  fit();
  render();
  askWx(model.cell());
  if (timer) schedule();   // Single polls like full screen
}

// ---- the cache -------------------------------------------------------------
// One round: nearby aircraft, then missing routes one at a time (each one
// fills in its own card), then followed flights. A newer round (centre
// change, tab hidden) makes an older one stop at its next step.
async function refresh() {
  const my = ++gen;
  clearTimeout(timer);
  timer = 0;
  const cell = model.cell();
  if (document.hidden) return;
  if (!cell) {   // no centre yet (location blocked): a shared flight is still asked for
    if (zoom?.watch || watchOpen) { nearAt = Date.now(); await fillFollows(my); if (my === gen) schedule(); }
    return;
  }
  nearAt = Date.now();
  askWx(cell);
  const ans = await api.near(cell);
  if (my !== gen) return;
  // For a cell it has never fetched, the cache answers {a: [], err}. For the
  // cell already on screen that would blank the grid: keep the last answer.
  const hollow = !!ans.err && !(ans.a && ans.a.length);
  if (!(hollow && shownCell === cell)) model.ingestNear(ans, Date.now());
  if (!hollow) shownCell = cell;
  else if (shownCell !== cell) shownCell = null;
  lastErr = ans.err || '';
  fails = ans.err ? fails + 1 : 0;
  await loadRouteFiles();
  if (!hollow) await fillRoutes(my);
  // After load or a centre change, re-sort once as soon as the first routes
  // are in, rather than reshuffling 30 s later in front of the viewer.
  if (my === gen && !hollow && layout.settle) { layout.settle = false; layout.force = true; queueRender(); }
  await fillFollows(my);
  if (skyOn || model.wantsAirports()) loadAirports();   // the sky's other towers;   // a plane could be diverting: the check needs them
  if (my === gen) schedule();
}
// The ticker's weather: the cell's airports' METARs, asked when the cell changes and every 10 minutes (only while the ticker or the sky shows weather)
let wxCell = null, wxAt = 0;
// winds aloft for the cell, for the 3D sky's height scale, asked for once an hour (a failure: again after a minute)
let winds = { cell: '', at: 0, next: 0, l: [] };
const windsNow = () => (winds.cell === model.cell() && Date.now() - winds.at < 6 * 3600e3 ? winds.l : []);
function askWinds(cell) {
  if (!cell || !skyOn || skyKind(state.layout) !== 'model' || (cell === winds.cell && Date.now() < winds.next)) return;
  if (cell !== winds.cell) winds = { cell, at: 0, l: [] };
  winds.next = Date.now() + 60e3;
  api.winds(cell).then((a) => {
    if (winds.cell !== cell || a.err || !Array.isArray(a.l) || !a.l.length) return;
    winds = { cell, at: a.at, next: Math.max(Date.now() + 60e3, a.at + 3600e3), l: a.l };
    render();
  });
}
function askWx(cell) {
  askWinds(cell);
  if (!cell || !((prefs.ticker.on && prefs.ticker.kinds.includes('weather')) || (skyOn && prefs.sky.clouds))) return;
  if (cell === wxCell && Date.now() - wxAt < 10 * 60e3) return;
  if (cell !== wxCell) model.setWx([]);
  wxCell = cell;
  wxAt = Date.now();
  api.wx(cell).then((a) => { if (!a.err && wxCell === cell && Array.isArray(a.m)) { model.setWx(a.m); feedTicker(); } else if (a.err) wxAt = 0; });
}
function schedule() {
  clearTimeout(timer);
  const wait = (alone ? 6 : 1) * pollMs({ fullscreen: closeUp(), idleMs: Date.now() - lastInput }) * 2 ** Math.min(fails, MAX_BACKOFF);
  timer = setTimeout(refresh, Math.max(0, nearAt + wait - Date.now()));
}
// data/routes: each airline's flight numbers and their stops (tools/routes.mjs), loaded the first time one of its planes is near.
// index.json lists the airlines that have a file; the rest are set to none without asking. A failed load is tried next round
let routeIndex = null;
async function loadRouteFiles() {
  const want = model.routeFilesWanted();
  if (!want.length) return;
  routeIndex ||= await fetch('data/routes/index.json').then((r) => (r.ok ? r.json() : null)).then((a) => (Array.isArray(a) ? new Set(a) : null)).catch(() => null);
  if (!routeIndex) return;
  await Promise.all(want.map(async (code) => {
    if (!routeIndex.has(code)) return model.setRouteFile(code, 0);
    const f = await fetch(`data/routes/${code}.json`).then((r) => (r.ok ? r.json() : r.status === 404 ? 0 : null)).catch(() => null);
    if (f !== null) model.setRouteFile(code, f);
  }));
}
async function fillRoutes(my) {
  let nulls = 0;
  for (;;) {
    const cs = model.routeQueue()[0];
    if (!cs || my !== gen) return;
    const ans = await api.route(cs);
    if (my !== gen) return;
    // a failed lookup (r null) is asked again later; the model waits a minute before re-queueing it
    model.ingestRoute(ans.cs === cs ? ans : { cs, r: null });
    if (ans.err) return;                                   // cache unreachable: next round
    if (ans.r == null) { if (++nulls >= 3) return; }       // adsbdb down or at the cap: next round
    else nulls = 0;
  }
}
// Each /api/flight refreshes one stale entry, so ask again while some are stale.
// Follow in the 3D sky: that one aircraft asked for far more often than the rest, more so as it nears the ground
let tailed = null, tailTimer = 0, alone = false;   // alone: nothing else is on show, so the rest are hardly asked for
function followPlane(hex, solo = false) {
  alone = !!hex && solo;
  if (timer) schedule();
  if (hex === tailed) return;
  tailed = hex;
  clearTimeout(tailTimer);
  model.keep(hex);
  if (hex && !hex.startsWith('~')) tail();
}
async function tail() {
  const hex = tailed, f = model.flights().find((k) => k.key === hex);
  if (!document.hidden) { const a = await api.live(hex); if (tailed !== hex) return; if (!a.err) model.ingestFlights(a, Date.now()); }
  tailTimer = setTimeout(tail, f && !f.gnd && f.altFt > 12000 ? 10e3 : 4e3);
}
async function fillFollows(my) {
  const q = model.followQuery();
  for (let left = q.cs.length + q.hex.length; left > 0; left--) {
    const ans = await api.flights(q);
    if (my !== gen || ans.err) return;
    model.ingestFlights(ans, Date.now());
    if (!(ans.stale && ans.stale.length)) return;
  }
}

// ---- location ----------------------------------------------------------------
const loadAirports = () => (airportsP ||= fetch('data/airports.json').then((r) => r.json()).then((a) => { model?.setAirports(a); return (airports = a); }).catch(() => { airportsP = null; return null; }));
const placeOf = (code) => shortPlace(code, '', airports[code][2], places);
const coords = (lat, lon) => `${lat.toFixed(2)}, ${lon.toFixed(2)}`.replace(/-/g, '−');
let label = null, noteTimer = 0;   // what the location label says when no note is showing
function show(main, sub) {
  const b = document.createElement('b');
  b.textContent = main;
  $('locname').replaceChildren(b, sub ? Object.assign(document.createElement('span'), { className: 'sub', textContent: sub }) : '');
}
function setLabel(main, sub) {
  clearTimeout(noteTimer);
  label = [main, sub];
  show(main, sub);
}
// A passing message; the label comes back after 5 s if there's a centre to label.
function note(main, sub) {
  show(main, sub);
  clearTimeout(noteTimer);
  if (label) noteTimer = setTimeout(() => show(...label), 5000);
}
// A located centre is labelled by its nearest airport's place, else its coordinates (on screen only).
function labelSpot(lat, lon) {
  if (!airports) { setLabel(coords(lat, lon)); return; }
  let best = null, bd = Infinity;
  for (const code in airports) {
    const a = airports[code];
    const d = km(lat, lon, a[0], a[1]);
    if (d < bd) { bd = d; best = code; }
  }
  setLabel(placeOf(best), coords(lat, lon));
}
function centreMoved() {
  layout.force = true;
  layout.settle = true;
  limit = FIRST;
  saveUrl();
  refresh();
}
function useAirport(code) {
  const a = airports && airports[code];
  if (!a) return false;
  locating++;                      // a Find me still waiting no longer moves the centre
  document.querySelector('.loc').classList.remove('wait');
  state.apt = code;
  $('apt').value = code;
  $('apt').classList.remove('bad');
  $('only').disabled = false;
  const name = placeOf(code);
  model.setCentre({ lat: a[0], lon: a[1], label: name, apt: code });
  setLabel(name, code);
  centreMoved();
  return true;
}
// Find me: the airport, to/from and centre stay as they are until a real
// position arrives, so a blocked or failed lookup loses nothing.
async function findMe() {
  const loc = document.querySelector('.loc');
  closeLoc();
  if (!label) show('Locating');
  loc.classList.add('wait');
  const my = ++locating;
  const r = await locate();
  if (my !== locating) return;
  loc.classList.remove('wait');
  if (r.err) {
    note(r.err === 'denied' ? 'Location blocked' : 'No location', 'enter an airport');
    openLoc();
    return;
  }
  state.apt = null;
  state.only = false;
  $('apt').value = '';
  $('only').checked = false;
  $('only').disabled = true;
  model.setFilter({ only: false });
  model.setCentre({ lat: r.lat, lon: r.lon });
  labelSpot(r.lat, r.lon);
  centreMoved();
  if (!airports) loadAirports().then(() => { if (my === locating && airports) labelSpot(r.lat, r.lon); });
}

// ---- controls ------------------------------------------------------------------
const locOpen = () => !$('locpanel').hidden;
function openLoc() {
  $('locpanel').hidden = false;
  $('where').setAttribute('aria-expanded', 'true');
  $('apt').focus();
}
function closeLoc(refocus) {
  if (!locOpen()) return;
  $('locpanel').hidden = true;
  $('where').setAttribute('aria-expanded', 'false');
  if (refocus) $('where').focus();
}
function saveUrl() {
  clearTimeout(urlTimer);   // debounced: Safari throws if replaceState is called too often
  urlTimer = setTimeout(() => {
    history.replaceState(null, '', toUrl(state));
    pref.set('lookup-where', toUrl({ apt: state.apt, r: state.r, only: state.only, mode: state.mode }));
  }, 300);
}
function changedFilter() {
  layout.force = true;
  saveUrl();
}
// Settings screen: units go to the model, card choices to the view on screen; both re-word live.
function setRange(r) { state.r = r; $('range').value = r; showRange(); model.setFilter({ r }); changedFilter(); }
const showRange = () => { $('rv').textContent = $('rv2').textContent = model.rangeText(state.r); };
function applyPrefs(p) {
  prefs = p;
  pref.set(PREFS_KEY, JSON.stringify(p));
  model.setPrefs(p);
  view?.setProfile(single ? p.zoom : p.board);
  view?.setDelay?.(p.single.delayS);
  zoom?.setProfile(p.zoom);
  setTicker();
  showRange();
  askWx(model.cell());   // weather just switched on
}
const showSound = () => { $('snd').textContent = pref.get('lookup-sound') === '1' ? '🔊' : '🔇'; };

// ---- share ---------------------------------------------------------------------
// The view (header Share) or one flight (its menu, full screen, Single): the
// system share sheet when there is one, else the clipboard and "Link copied".
// Never the visitor's location (share.js).
async function shareIt(flight = null) {
  const [{ shareUrl }, { copyText, toast }] = await Promise.all([import('./share.js'), import('./clip.js')]);
  const url = shareUrl(state, { flight, base: location.origin + location.pathname, cam: view?.angle?.() });
  if (!url) return;
  const title = flight ? `${flight.flightNo || flight.cs || flight.hex} · lookup` : state.apt ? `Planes over ${state.apt}` : 'lookup';
  const bare = !flight && !state.apt;   // centred on the visitor: say the link leaves that out
  if (navigator.share) {
    try { await navigator.share({ title, url }); if (bare) toast('Shared without your location. Pick an airport to include one.', 5000); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  toast((await copyText(url)) ? (bare ? 'Link copied without your location. Pick an airport to include one.' : 'Link copied') : url, bare ? 5000 : 2500);
}

// ---- export / import ---------------------------------------------------------
// The code (transfer.js, settings.js) loads on first use: the settings panel's
// buttons, or a '#s=' link. Location never goes in: only a chosen airport.
let panelLoaded = false;
const transferP = () => import('./transfer.js').then((t) => { t.init(transferApp); return t; });
const transferApp = {
  snapshot: () => [{ ...state, sound: pref.get('lookup-sound') === '1' }, model.chips(), prefs],
  rangeText: (r) => model.rangeText(r),
  apply: applySettings,
  done: () => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); },
};
// A panel button: answers with the line the panel shows under them.
async function onTransfer(x, arg) {
  const t = await transferP();
  if (x === 'download') { t.download(); return ''; }
  if (x === 'copy') {
    const { copyText } = await import('./clip.js');
    return (await copyText(t.settingsLink())) ? 'Link copied' : 'Couldn’t copy';
  }
  t.offer(x === 'file' ? await t.readFile(arg) : t.readLink(arg));
  return '';
}
const offerLink = () => { if (location.hash.startsWith('#s=')) transferP().then((t) => t.offer(t.readLink(location.hash))); };
// An accepted import: follows merged or replaced; every other choice it carries replaces today's.
async function applySettings(d, how) {
  const { mergeFollows } = await import('./settings.js');
  const cur = model.chips().map(({ kind, id }) => ({ kind, id }));
  const next = mergeFollows(cur, d.follows, how);
  const keep = new Set(next.map((f) => `${f.kind}:${f.id}`));
  for (const f of cur) if (!keep.has(`${f.kind}:${f.id}`)) model.unfollow(f.id);
  for (const f of next) model.follow(f);   // ones already followed are left as they are
  layout.force = true;
  if (d.prefs) {
    applyPrefs(d.prefs);
    if (panelLoaded) (await import('./panel.js')).refreshPanel(d.prefs);
  }
  if (d.sound != null) { pref.set('lookup-sound', d.sound ? '1' : '0'); sound.setOn(d.sound); showSound(); }
  if (d.r != null) { state.r = d.r; $('range').value = d.r; showRange(); model.setFilter({ r: d.r }); }
  if (d.mode) pref.set('lookup-mode', d.mode);
  if (d.layout && !isSkyL(d.layout)) { state.layout = d.layout; pref.set('lookup-layout', d.layout); }
  if (d.mode || d.layout) setMode(d.mode || state.mode);
  if (d.apt && d.apt !== state.apt && await loadAirports()) useAirport(d.apt);
  if (d.only != null && state.apt) { state.only = d.only; $('only').checked = d.only; model.setFilter({ only: d.only }); }
  changedFilter();
  fillFollows(gen);
}

// The airport box: a combobox listing up to 8 airports by code, city or name.
function wireAirportSearch(apt) {
  const list = $('aptlist');
  let hits = [], active = -1;
  const draw = () => {
    list.replaceChildren(...hits.map((h, i) => {
      const li = Object.assign(document.createElement('li'), { id: `apt-${h.code}`, textContent: h.label });
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === active));
      li.onpointerdown = (e) => { e.preventDefault(); pick(i); };   // keeps focus in the box; works for touch
      return li;
    }));
    list.hidden = !hits.length;
    if (hits.length) list.style.left = `${Math.min(0, innerWidth - 8 - apt.getBoundingClientRect().left - list.offsetWidth)}px`;   // never off the right edge
    apt.setAttribute('aria-expanded', String(!!hits.length));
    if (active >= 0) apt.setAttribute('aria-activedescendant', `apt-${hits[active].code}`); else apt.removeAttribute('aria-activedescendant');
  };
  const close = () => { hits = []; active = -1; draw(); };
  // a flight number ("AC858", "ACA858") offers to follow it, above the airports it might also match
  const flightOf = (v) => (/\d/.test(v) ? toCallsign(v, airlines) : null);
  const search = () => {
    const cs = flightOf(apt.value);
    hits = [...(cs ? [{ code: `fl-${cs}`, follow: cs, label: `★ Follow ${cs}` }] : []), ...searchAirports(apt.value, airports, places)];
    active = hits.length ? 0 : -1;
    draw();
  };
  function pick(i) {
    const h = hits[i];
    close();
    if (h && h.follow) { followIt('cs', h.follow); apt.value = state.apt || ''; }
    else if (h && h.code !== state.apt) useAirport(h.code);
    else apt.value = state.apt || '';
    apt.blur();
    closeLoc();
  }
  apt.onfocus = () => { apt.select(); loadAirports(); };
  apt.oninput = () => {
    apt.classList.remove('bad');
    if (airports) search(); else loadAirports().then(search);
  };
  apt.onkeydown = (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
      draw();
    } else if (e.key === 'Escape') {
      if (!hits.length) closeLoc(true);
      close();
      apt.value = state.apt || '';
    } else if (e.key === 'Enter') {
      if (hits.length) pick(Math.max(0, active));
      else loadAirports().then(() => { const v = apt.value.trim().toUpperCase(); if (v === state.apt || useAirport(v)) closeLoc(); else apt.classList.add('bad'); });
    }
  };
  apt.onblur = () => { if (hits.length) { close(); if (!apt.classList.contains('bad')) apt.value = state.apt || ''; } };
}
function wire() {
  const range = $('range'), apt = $('apt'), only = $('only'), snd = $('snd'), gear = $('gear');
  range.value = state.r;
  showRange();
  only.checked = state.only;
  range.oninput = () => setRange(+range.value);
  only.onchange = () => setOnly(only.checked);
  wireAirportSearch(apt);
  $('findme').onclick = findMe;
  // the location button opens its panel: search (airport, city or flight), Find me, range, to/from
  $('where').onclick = () => { closeFavs(); return locOpen() ? closeLoc(true) : openLoc(); };
  // Following: the ★ button opens the panel; add by flight number (or a 6-character aircraft code), remove one or all
  $('favs').onclick = () => (favsOpen() ? closeFavs(true) : openFavs());
  const addFav = () => {
    // an aircraft's 6-character code when a plane on screen has it (some look like flight numbers: AC8581), else a flight number
    const box = $('favadd'), v = box.value.trim(), hex = v.toLowerCase();
    const live = /^[0-9a-f]{6}$/.test(hex) && model.flights().some((f) => f.hex === hex);
    const cs = live ? null : toCallsign(v, airlines);
    if (live) followIt('hex', hex);
    else if (cs) followIt('cs', cs);
    else { box.classList.add('bad'); return; }
    box.value = '';
    chipsKey = '';
    renderChips();
  };
  $('favgo').onclick = addFav;
  $('favadd').onkeydown = (e) => { if (e.key === 'Enter') addFav(); else if (e.key === 'Escape') closeFavs(true); };
  $('favadd').oninput = () => $('favadd').classList.remove('bad');
  $('favclear').onclick = () => { for (const c of model.chips()) unfollowIt(c.id); };
  addEventListener('pointerdown', (e) => { if (favsOpen() && !e.target.closest('.favwrap')) closeFavs(); });
  $('meta').onclick = openLoc;
  addEventListener('pointerdown', (e) => { if (locOpen() && !e.target.closest('.loc')) closeLoc(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && locOpen() && !$('aptlist').childElementCount) closeLoc(true); });
  // the panel's code loads on the first click
  gear.onclick = () => import('./panel.js').then((m) => { panelLoaded = true; m.togglePanel({ prefs, single: single || skyOn, onChange: applyPrefs, onTransfer, opener: gear, onShare: () => shareIt(), sound: { get: () => pref.get('lookup-sound') === '1', set: (on) => { if (on !== (pref.get('lookup-sound') === '1')) snd.click(); } } }); });
  $('share').onclick = $('share2').onclick = () => shareIt();
  $('layout').onclick = (e) => {
    const to = e.target.closest('[data-l]')?.dataset.l, l = to && isSkyL(state.layout) ? skyKind(state.layout) + (to === 'single' ? '-single' : '') : to;
    if (l && l !== state.layout) setLayout(l);
  };
  const skyl = $('skyl'); skyl.onpointerenter = skyl.onpointerdown = skyl.onfocus = skyl.onclick = () => { skyl.href = skyUrl(); };   // to the airport on screen
  $('mode').onclick = (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (!m) return;
    if (m === 'map') { if (state.layout !== 'map') setLayout('map'); return; }
    if (state.layout === 'map' || isSkyL(state.layout)) {   // back from the map or the sky: this look, the last layout
      state.mode = m;
      pref.set('lookup-mode', m);
      if (m === 'flap' && pref.get('lookup-sound') === '1') sound.setOn(true);
      setLayout(pref.get('lookup-board') === 'single' ? 'single' : 'board');
      return;
    }
    if (m === state.mode) return;
    pref.set('lookup-mode', m);
    if (m === 'flap' && pref.get('lookup-sound') === '1') sound.setOn(true);   // this click is the gesture audio needs
    setMode(m);
    saveUrl();
  };
  snd.onclick = () => {
    const on = pref.get('lookup-sound') !== '1';
    pref.set('lookup-sound', on ? '1' : '0');
    sound.setOn(on);
    showSound();
  };
  showSound();
  // browsers allow audio only after a gesture: a remembered "on" starts at the first tap
  if (pref.get('lookup-sound') === '1') addEventListener('pointerdown', () => sound.setOn(true), { once: true });

  const touched = () => {
    const wasIdle = Date.now() - lastInput >= IDLE_MS;
    lastInput = Date.now();
    if (wasIdle && timer) schedule();   // back from idle: the slow poll shortens again
  };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, touched, { passive: true });
  // paused while hidden; on return, ask at once if a poll is due
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { gen++; clearTimeout(timer); timer = 0; return; }
    if (!model.cell() && !(zoom?.watch || watchOpen)) return;   // a shared flight polls with no centre too
    if (Date.now() - nearAt >= pollMs({ fullscreen: closeUp(), idleMs: Date.now() - lastInput })) refresh();
    else schedule();
  });
  // lazy-mount: render() adds cards while the end of the grid is near the screen
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver((es) => { moreInView = es[0].isIntersecting; if (moreInView) queueRender(); }, { rootMargin: '800px' }).observe($('more'));
  } else limit = Infinity;
}

async function main() {
  const get = (n) => fetch(`data/${n}.json`).then((r) => r.json());
  let types, colours, airlineNames, notable;
  [types, airlines, places, colours, airlineNames, notable] = await Promise.all(['types', 'airlines', 'places', 'colours', 'airline-names', 'notable'].map(get));
  model = createModel({ types, airlines, places, colours, airlineNames, notable });
  // airline names by ICAO code, for cards whose route isn't known yet: after first paint (7 KB)
  setTimeout(() => fetch('data/airline-icao.json').then((r) => r.json()).then((n) => model.setIcaoNames(n)).catch(() => {}), 0);
  model.setPrefs(prefs);
  model.setFilter({ r: state.r, only: state.only });
  model.subscribe(queueRender);
  if (state.watch) { model.watch(state.watch); fillFollows(gen); }   // a shared flight: ask at once, centre or not
  wire();
  wireCards();
  setMode(state.mode);
  requestAnimationFrame(() => setTimeout(setTicker));   // after first paint
  offerLink();   // a settings link: offer it
  addEventListener('hashchange', offerLink);
  setInterval(() => { if (!document.hidden) model.tick(Date.now()); }, 1000);
  if (state.apt && await loadAirports() && useAirport(state.apt)) return;
  findMe();
}
main();

// ---- wall (F) --------------------------------------------------------------
// F: the display alone, full screen (wall / TV use): header, chips and menus
// hide, the cards (and the ticker) re-fit the whole screen, the cursor hides
// after 3 s still. F or Esc leaves, as does leaving browser full screen. No
// Fullscreen API (iPhone): the CSS alone. There ↑/↓ change the delay (Single:
// per flight; Board: the bottom rows' rotation), 0 stopping it.
const walled = () => document.body.classList.contains('wall');
// the Fullscreen API, prefixed where Safari still wants it (iPad); without it (iPhone) the wall is the CSS alone
const fullEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
function goFull() {
  const el = document.documentElement, go = el.requestFullscreen || el.webkitRequestFullscreen;
  try { const p = go && go.call(el); if (p && p.catch) p.catch(() => {}); } catch { /* refused: the CSS wall stays */ }
}
function leaveFull() {
  const out = document.exitFullscreen || document.webkitExitFullscreen;
  try { const p = out && out.call(document); if (p && p.catch) p.catch(() => {}); } catch { /* already out */ }
}
let idleTimer = 0;
function stir() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (walled()) idleTimer = setTimeout(() => document.body.classList.add('idle'), 3000);
}
function setWall(on) {
  if (on === walled()) return;
  document.body.classList.toggle('wall', on);
  stir();
  if (on) goFull();
  else if (fullEl()) leaveFull();
  fit();
  view?.setWall?.(on);
  keepAwake();
  if (on) scheduleXmas(); else endXmas(true);
}
// The Christmas interlude (off by default; ?xmas=1 turns it on): on the wall, once a rotation (Single: every
// flight once) or once a minute, whichever is longer, the display gives way to the season's picture for a while, then comes back:
// the LED village in Matrix and Map, the split-flap greeting in Flap. A tap ends it early.
const XMAS_Q = new URLSearchParams(location.search).get('xmas');
const xmasSeason = () => XMAS_Q === '1';
const XMAS_SHOW = { led: 27000, flap: 14000 };
let xmasView = null, xmasTimer = 0;
const rotationMs = () => (single ? view?.rotationMs?.() || 0 : 0);
function scheduleXmas() {
  clearTimeout(xmasTimer);
  if (!walled() || !xmasSeason()) return;
  xmasTimer = setTimeout(showXmas, Math.max(60000, rotationMs()));
}
async function showXmas() {
  if (!walled() || xmasView || zoom) { scheduleXmas(); return; }
  const kind = state.mode === 'flap' && !mapOn ? 'flap' : 'led';
  const box = $('xmas');
  box.hidden = false;
  box.dataset.kind = kind;
  const inner = box.firstElementChild;
  xmasView = kind === 'flap'
    ? (await import('./views/xmas-flap.js')).mountXmasFlap(inner)
    : (await import('./views/xmas-led.js')).mountXmasLed(inner, { msgAt: 1.5 });
  requestAnimationFrame(() => box.classList.add('on'));
  xmasTimer = setTimeout(() => endXmas(false), XMAS_SHOW[kind]);
}
function endXmas(now) {
  clearTimeout(xmasTimer);
  const box = $('xmas');
  if (!xmasView) return;
  const v = xmasView;
  xmasView = null;
  box.classList.remove('on');
  setTimeout(() => { v.unmount(); if (!xmasView) box.hidden = true; }, now ? 0 : 900);   // fade out, then let go of it
  if (!now) scheduleXmas();
}
$('xmas').addEventListener('pointerdown', () => endXmas(false));
// the screen stays on while it's on the wall (full screen, or opened from the home screen): the Screen Wake Lock API (Safari 16.4+).
// The lock drops when the page is hidden, so it's asked for again when the page comes back
let lock = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function keepAwake() {
  const want = (walled() || standalone()) && document.visibilityState === 'visible';
  if (!want) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock && !lock.released) return;
  try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; }   // refused (low battery, no gesture yet): try at the next tap
}
document.addEventListener('visibilitychange', keepAwake);
addEventListener('pointerdown', () => { if (!lock || lock.released) keepAwake(); }, { passive: true });
keepAwake();
// out of full screen: out of the wall; into it without the wall (F pressed twice quickly): back out
const onFullChange = () => {
  if (!fullEl()) setWall(false);
  else if (!walled()) leaveFull();
};
document.addEventListener('fullscreenchange', onFullChange);
document.addEventListener('webkitfullscreenchange', onFullChange);
// the header's full-screen button and the wall's ✕ (no keyboard on an iPad); a tap in the wall shows the ✕ again
$('fs').onclick = () => setWall(true);
$('wallx').onclick = () => setWall(false);
addEventListener('pointerdown', () => { if (walled()) stir(); }, { passive: true });
addEventListener('pointermove', () => { if (walled()) stir(); }, { passive: true });
let clipP = null;   // one promise, so quick presses say their lines in order
function nudge(dir) {
  const single = !zoom && (state.layout === 'single' || isSkyL(state.layout));   // the delay is per flight there
  const now = single ? prefs.single.delayS : prefs.board.rotateS;
  const s = DELAYS[Math.max(0, Math.min(DELAYS.length - 1, DELAYS.indexOf(now) + dir))];
  // Single: its flight delay and the card's bottom row move together (0 stops both), as the panel does
  const p = normalizePrefs(single ? { ...prefs, single: { delayS: s }, board: { ...prefs.board, rotateS: s } } : { ...prefs, board: { ...prefs.board, rotateS: s } });
  applyPrefs(p);
  if (panelLoaded) import('./panel.js').then((m) => m.refreshPanel(p));
  (clipP ||= import('./clip.js')).then((m) => m.toast(s ? `Delay ${s} s` : 'Rotation off', 1500));
}
// Ignored while typing, with a modifier held, or over a zoomed card (it has its own Esc).
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('zoomed')) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (e.key === 'f' || e.key === 'F') { e.preventDefault(); if (!e.repeat) setWall(!walled()); }
  else if ((e.key === 'm' || e.key === 'M') && state.mode === 'flap') {   // M: flip sound on/off (a key press is the gesture audio needs)
    e.preventDefault();
    if (e.repeat) return;
    $('snd').click();
    (clipP ||= import('./clip.js')).then((c) => c.toast(pref.get('lookup-sound') === '1' ? 'Sound on' : 'Sound off', 1200));
  }
  else if ((e.key === 'c' || e.key === 'C') && skyOn) { e.preventDefault(); if (!e.repeat) flipSky('clouds'); }   // C: the sky's clouds on/off
  else if ((e.key === 'w' || e.key === 'W') && skyOn) { e.preventDefault(); if (!e.repeat) flipSky('wind'); }   // W: its winds
  else if (e.key === 'v' || e.key === 'V') {   // V: matrix -> flap -> map -> matrix (anywhere, handy on a wall)
    e.preventDefault();
    if (e.repeat) return;
    const click = (id, attr, v) => $(id).querySelector(`[data-${attr}="${v}"]`).click();   // as the buttons: remembered, URL, flip sound
    let say;
    if (state.layout === 'map' || isSkyL(state.layout)) { click('mode', 'm', 'matrix'); say = 'Matrix'; }
    else if (state.mode === 'flap') { click('mode', 'm', 'map'); say = 'Map'; }
    else { click('mode', 'm', 'flap'); say = 'Flap'; }
    (clipP ||= import('./clip.js')).then((c) => c.toast(say, 1200));
  }
  else if (e.key === 's' || e.key === 'S') {   // S: board <-> single (from the map: back to the cards, in the other layout)
    e.preventDefault();
    if (e.repeat) return;
    const from = state.layout === 'map' ? (pref.get('lookup-board') === 'single' ? 'single' : 'board') : state.layout.endsWith('single') ? 'single' : 'board';
    const l = from === 'single' ? 'board' : 'single';
    $('layout').querySelector(`[data-l="${l}"]`).click();
    (clipP ||= import('./clip.js')).then((c) => c.toast(l === 'single' ? 'Single' : 'Board', 1200));
  }
  else if (e.key === 'r' || e.key === 'R') {   // R: ask the cache now (and re-sort the cards at once)
    e.preventDefault();
    if (e.repeat) return;
    layout.force = true;
    refresh();
    (clipP ||= import('./clip.js')).then((c) => c.toast('Refreshing', 1000));
  }
  else if (!walled()) return;
  else if (e.key === 'Escape') setWall(false);
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudge(e.key === 'ArrowUp' ? 1 : -1); }
});
