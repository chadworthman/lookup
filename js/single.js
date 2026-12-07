// The Single layout: one zoom-size card that steps through the nearby flights
// in grid order (followed first, then nearest) every prefs.single.delayS
// seconds. Each step re-mounts the card, so the new flight types in (matrix)
// or flips in (flap). A tap / click / Space pauses (⏸), ←/→ or a swipe step.
// It has the board view's shape (update, setProfile, unmount), so the app
// mounts it in the grid's place: only one view runs. Loaded when first shown.
// On the wall (full screen) the rotation alternates: a flight's card, then the
// dot-matrix map with that flight lit (its route and details), then the next
// card. ←/→ step card to card; the map turn is the rotation's own.
import { zoomCard } from './zoom.js';

// How long the map shows after a card: the delay, at most 10 s. Pure.
export const mapSeconds = (delayS) => Math.min(delayS, 10);

// The index to show next: pure. order: the flights' keys in grid order now;
// current: {key, i} last shown (its index then), or null; dir: 1, -1 or 0 (stay).
// A current flight that has left hands over to the one that slid into its place.
export function nextIndex(order, current, dir = 1) {
  const n = order.length;
  if (!n) return -1;
  if (!current) return 0;
  const j = order.indexOf(current.key);
  if (j >= 0) return (((j + dir) % n) + n) % n;
  const i = Math.min(Math.max(0, current.i), n);
  return dir < 0 ? (i - 1 + n) % n : i % n;
}

const SWIPE_PX = 40;
// The flight on show ({key, i}), kept across mounts: back from full screen or
// the board, Single resumes on it (if it's still about).
let place = null;

export function mountSingle(container, { mount, profile, delayS = 10, onShare, onStar, blankFirst = false, walled = () => false }) {
  const wrap = Object.assign(document.createElement('div'), { className: 'single' });
  // a portrait phone gets the tall panel, so the card fills the height (re-chosen on rotation)
  const portrait = matchMedia('(orientation: portrait) and (max-width: 640px)');
  const sizeNow = () => (portrait.matches ? 'tall' : 'zoom');
  const card = zoomCard({ mount, profile, onShare, onStar, size: sizeNow(), blankFirst });
  const turned = () => { wrap.classList.toggle('tall', portrait.matches); card.setSize(sizeNow()); };
  portrait.addEventListener('change', turned);
  const pos = Object.assign(document.createElement('span'), { className: 'zpos' });
  card.bar.prepend(pos);
  wrap.append(card.box, card.bar);
  wrap.classList.toggle('tall', portrait.matches);
  container.append(wrap);
  let list = [], cur = place, paused = false, timer = 0, delay = delayS, alive = true;
  // the map turn: its view while it shows (mounted for the turn only, so its canvases are let go between turns)
  let map = null, frame = null, mapping = 0;
  const mapBox = Object.assign(document.createElement('div'), { className: 'smap', hidden: true });
  wrap.prepend(mapBox);
  const placed = (f) => f && Number.isFinite(f.lat) && Number.isFinite(f.lon);
  const mapNow = () => !!map || mapping > 0;
  async function showMap() {
    const f = list[cur.i], my = ++mapping;
    const { mountMap } = await import('./views/map.js');
    if (my !== mapping || !alive) return;
    mapping = 0;
    card.box.hidden = true;
    mapBox.hidden = false;   // shown first, so the map measures its room
    map = mountMap(mapBox, { focus: f.key });
    map.update(list, frame);
    pos.textContent = label(cur.i);
    arm();
  }
  function endMap() {
    mapping = 0;
    if (!map) return;
    map.unmount();
    map = null;
    mapBox.hidden = true;
    card.box.hidden = false;
  }
  const label = (i) => `${paused ? '⏸ ' : ''}${map ? '◎ ' : ''}${list.length > 1 ? `${i + 1}/${list.length}` : ''}`;

  function show(i, fresh, blank = true) {
    const f = list[i];
    cur = place = { key: f.key, i };
    card.update(f, fresh, blank);
    pos.textContent = label(i);
  }
  // on the wall a card hands over to the map; otherwise (and from the map) to the next card
  const mapNext = () => walled() && !map && placed(list[cur?.i]);
  function arm() {
    clearTimeout(timer);
    timer = 0;
    if (!alive || delay <= 0 || paused || document.hidden || mapping) return;
    if (map) timer = setTimeout(() => step(1), mapSeconds(delay) * 1000);
    else if (list.length > 1 || mapNext()) timer = setTimeout(() => (mapNext() ? showMap() : step(1)), delay * 1000);
  }
  function step(dir) {
    if (!list.length) return;
    const fromMap = mapNow();
    endMap();
    const i = nextIndex(list.map((f) => f.key), cur, dir);
    show(i, list[i].key !== cur?.key, !fromMap);   // out of the map the next card comes straight in (no flip to blank first)
    arm();
  }
  function setPaused(p) {
    paused = p;
    if (cur) { if (map) pos.textContent = label(cur.i); else show(cur.i, false); }
    arm();
  }

  // tap pauses / resumes; a sideways swipe steps (and doesn't count as a tap)
  let x0 = null, swiped = false;
  wrap.addEventListener('pointerdown', (e) => { x0 = e.clientX; swiped = false; });
  wrap.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) >= SWIPE_PX) { swiped = true; step(dx < 0 ? 1 : -1); }
  });
  wrap.addEventListener('click', (e) => {
    if (swiped) { swiped = false; return; }
    if (e.target.closest('a,button')) return;
    setPaused(!paused);
  });
  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || document.body.classList.contains('zoomed')) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === ' ' && t && /^(BUTTON|A)$/.test(t.tagName)) return;   // Space presses the focused button
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
    else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
  }
  addEventListener('keydown', key);
  // a hidden tab doesn't rotate: the timer stops, and starts afresh on return
  const vis = () => { if (document.hidden) { clearTimeout(timer); timer = 0; } else arm(); };
  document.addEventListener('visibilitychange', vis);

  return {
    // flights: in grid order, leavers already dropped
    update(flights, fr) {
      if (!alive) return;
      list = flights;
      if (fr) frame = fr;
      wrap.hidden = !list.length;
      if (!list.length) { clearTimeout(timer); timer = 0; endMap(); return; }
      const j = cur ? list.findIndex((f) => f.key === cur.key) : -1;
      if (mapNow()) {   // the map turn: the planes move on it; its flight gone (or no map to show), on to the next card
        if (j >= 0 && placed(list[j]) && frame) { cur = place = { key: cur.key, i: j }; map?.update(list, frame); pos.textContent = label(j); return; }
        step(1);
        return;
      }
      if (j >= 0) { show(j, false); if (!timer) arm(); return; }
      show(nextIndex(list.map((f) => f.key), cur, 0), true);   // first flight, or the shown one left
      arm();
    },
    setProfile(p) { card.setProfile(p); },
    setDelay(s) { if (s !== delay) { delay = s; arm(); } },
    // off the wall: no more map turns (one showing gives way to its card)
    setWall(on) { if (!on && mapNow()) { endMap(); if (cur) show(cur.i, false); } arm(); },
    // one time round every flight (with its map turn on the wall), ms; 0 when it doesn't rotate
    rotationMs() { return delay > 0 ? list.length * (delay + (walled() ? mapSeconds(delay) : 0)) * 1000 : 0; },
    unmount() {
      alive = false;
      clearTimeout(timer);
      endMap();
      removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', vis);
      portrait.removeEventListener('change', turned);
      card.unmount();
      wrap.remove();
    },
  };
}
