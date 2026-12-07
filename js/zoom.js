// Full screen: one large instance of the view on screen (the same view, on
// its bigger panel, with the Zoomed profile) showing one flight, with its
// Map / Flight plan / Share links. Esc, a click or ✕ closes; focus stays inside while
// open and goes back to the card after. The app feeds it flights and decides
// what runs behind it. Loaded on the first card click.

// The zoomed card itself (also the Single layout's card): the view at size
// 'zoom' in a box, the model's alert badge and the links below it.
// update(f, fresh): fresh re-mounts the view, so the new flight types in / flips in.
// size: the view's panel, 'zoom' or 'tall' (Single on a portrait phone).
// A flight with every word blanked: the flap board flips it to empty tiles (no logo, no colour patch, no alert).
const KEEP = new Set(['key', 'hex']);
const blanked = (f) => ({ ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' && !KEEP.has(k) ? '' : v])), logo: null, colour: 'none', alert: null, routed: false, times: null, progress: null });
const BLANK_MS = 1000;   // long enough for every tile to reach blank (1-3 flips each, staggered)

// blankFirst (the flap board in Single): a new flight is preceded by the old one flipping to blank.
// onStar(f, button): the ★ (follow, links, photo) as on a board card; ✈ / a lit ★ when followed.
export function zoomCard({ mount, profile, onShare, onStar, size = 'zoom', blankFirst = false }) {
  let f = null, prof = profile, sz = size, wait = 0;
  const box = Object.assign(document.createElement('div'), { className: 'zbox' });
  const bar = Object.assign(document.createElement('div'), { className: 'zbar' });
  const link = (text) => Object.assign(document.createElement('a'), { textContent: text, target: '_blank', rel: 'noopener' });
  const map = link('Map'), plan = link('Flight plan');
  const share = Object.assign(document.createElement('button'), { type: 'button', className: 'zshare', textContent: 'Share' });
  share.onclick = () => onShare && f && onShare(f);
  // the model's alert as a badge (emergency red, diversion amber)
  const badge = Object.assign(document.createElement('span'), { className: 'zalert' });
  const star = Object.assign(document.createElement('button'), { type: 'button', className: 'zstar', textContent: '★', hidden: !onStar });
  star.onclick = (e) => { e.stopPropagation(); if (onStar && f) onStar(f, star); };
  bar.append(badge, star, map, plan, share);
  const make = () => mount(box, { typeIn: true, profile: prof, size: sz });
  let view = make();

  // blank: false skips blankFirst's flip to blank (the old flight isn't on screen)
  function update(next, fresh = false, blank = true) {
    if (wait) { if (next) f = next; if (!fresh) return; clearTimeout(wait); wait = 0; }   // mid-blank: the next flight waits its turn
    const was = f;
    if (next) f = next;   // a flight that has gone keeps its last card
    if (!f) return;
    if (fresh && blankFirst && blank && was && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view.update([blanked({ ...was, key: was.key })]);
      wait = setTimeout(() => { wait = 0; view.unmount(); view = make(); view.update([f]); }, BLANK_MS);
      return;
    }
    if (fresh) { view.unmount(); view = make(); }
    view.update([f]);
    badge.textContent = f.alertText || '';
    badge.hidden = !f.alert;
    badge.dataset.alert = f.alert || '';
    map.href = f.mapUrl;
    map.hidden = !f.mapUrl;
    plan.hidden = !f.planUrl;
    if (f.planUrl) plan.href = f.planUrl;
    share.hidden = !onShare || !f.shareable;
    star.textContent = f.followed === 'hex' ? '✈' : '★';
    star.classList.toggle('on', !!f.followed);
    star.setAttribute('aria-label', `${f.flightNo || f.cs || f.hex}: follow, map`);
  }
  return {
    box, bar, update,
    flight: () => f,
    links: () => [map, plan, share].filter((n) => !n.hidden),
    setProfile(p) { prof = p; view.setProfile(p); },
    setSize(s) { if (s !== sz) { sz = s; if (f) update(f, true); else { view.unmount(); view = make(); } } },
    unmount() { clearTimeout(wait); wait = 0; view.unmount(); },
  };
}

export function openZoom({ mount, profile, flight, onClose, onShare, onStar }) {
  const el = document.createElement('div');
  el.className = 'zoom';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  const card = zoomCard({ mount, profile, onShare, onStar });
  const x = Object.assign(document.createElement('button'), { type: 'button', className: 'btn zx', textContent: '✕' });
  x.setAttribute('aria-label', 'Close');
  card.bar.append(x);
  el.append(card.box, card.bar);
  document.body.append(el);
  document.body.classList.add('zoomed');

  function update(next) {
    card.update(next);
    const f = card.flight();
    el.setAttribute('aria-label', f.flightNo || f.cs || f.hex);
  }
  // the aircraft's photo, small in the corner (the model's flight.aircraft), once the cache has it
  let pic = null;
  function setPhoto(ac) {
    if (!ac || !ac.thumb || pic || !el.isConnected) return;
    pic = Object.assign(document.createElement('a'), { className: 'zpic', href: ac.photo || ac.thumb, target: '_blank', rel: 'noopener', title: [ac.reg, ac.typeText, ac.owner].filter(Boolean).join(' · ') });
    pic.append(Object.assign(new Image(), { src: ac.thumb, width: 72, height: 48, alt: ac.altText, referrerPolicy: 'no-referrer' }));
    el.append(pic);
  }
  const focusables = () => [...card.links(), ...(pic ? [pic] : []), x];
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') {
      const fs = focusables(), i = fs.indexOf(document.activeElement);
      e.preventDefault();
      fs[(i + (e.shiftKey ? -1 : 1) + fs.length) % fs.length].focus();
    }
  }
  function close() {
    if (!el.isConnected) return;
    removeEventListener('keydown', key, true);
    card.unmount();
    el.remove();
    document.body.classList.remove('zoomed');
    onClose(card.flight());
  }
  // a click anywhere closes, except on a link (it opens in a new tab) or Share
  el.onclick = (e) => { if (e.target === x || !e.target.closest('a,button')) close(); };
  addEventListener('keydown', key, true);
  update(flight);
  x.focus({ preventScroll: true });
  return { update, setPhoto, setProfile: card.setProfile, close, key: flight.key };
}
