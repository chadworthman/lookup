// The aircraft photo pop-over: a compact card (thumbnail, registration, type,
// maker, owner, credit) by the pointer or the ★. The model words everything
// (flight.aircraft); this only draws it. Esc, leaving it or a click elsewhere
// closes. One at a time. Loaded the first time one is wanted.
let cur = null;

export function closePhoto() {
  if (!cur) return;
  const { el, off, menu } = cur;
  cur = null;
  off();
  el.remove();
  if (menu && menu.isConnected) menu.focus({ preventScroll: true });
}

const mk = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '' });

// ac: flight.aircraft (an object). at: {x, y} the pointer, or {rect} an element to sit under.
// avoid: element (the ★) the pop-over must never cover. keep: element whose hover keeps it open.
export function openPhoto(ac, { at, avoid, empty = '', menu = null } = {}) {
  closePhoto();
  if (!ac && !empty) return;
  const el = mk('div', 'apop');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Aircraft');
  const src = ac && (ac.thumb || ac.photo);
  if (src) {
    const a = Object.assign(mk('a', 'apic'), { href: ac.photo || ac.thumb, target: '_blank', rel: 'noopener' });
    a.append(Object.assign(new Image(), { src, width: 200, height: 133, loading: 'lazy', alt: ac.altText, decoding: 'async', referrerPolicy: 'no-referrer' }));
    el.append(a);
  }
  const lines = ac ? [[ac.reg, ac.typeText].filter(Boolean).join('  '), ac.maker, ac.owner].filter(Boolean) : [];
  if (!lines.length && !src) { if (!empty) return; lines.push(empty); }
  lines.forEach((t, i) => el.append(mk('div', i ? 'apl' : 'apl apn', t)));
  if (src) {
    const c = Object.assign(mk('a', 'apc', 'Photo: airport-data.com'), { href: 'https://www.airport-data.com/', target: '_blank', rel: 'noopener' });
    el.append(c);
  }
  document.body.append(el);
  place(el, at, avoid);
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePhoto(); } };
  // menu: the ★ it came from (focus goes there on close); a hover one closes when the pointer leaves
  const away = (e) => { if (!el.contains(e.target)) closePhoto(); };
  let t = 0;
  const leave = () => { clearTimeout(t); t = setTimeout(closePhoto, 250); };
  const w0 = innerWidth;
  const gone = (e) => { if (e.type !== 'resize' || innerWidth !== w0) closePhoto(); };
  addEventListener('keydown', key, true);
  document.addEventListener('pointerdown', away, true);
  addEventListener('resize', gone);
  addEventListener('scroll', gone, { passive: true, capture: true });
  el.addEventListener('pointerenter', () => clearTimeout(t));
  if (!menu) el.addEventListener('pointerleave', leave);   // a grace period to move back onto the card
  if (menu) {   // keyboard/touch: focus the photo link, or a close button when there is no photo
    let f = el.querySelector('.apic');
    if (!f) { f = Object.assign(mk('button', 'apx', '✕'), { type: 'button' }); f.setAttribute('aria-label', 'Close'); f.onclick = closePhoto; el.append(f); }
    f.focus({ preventScroll: true });
  }
  cur = {
    el, leave, menu, keep: () => clearTimeout(t),
    off() {
      clearTimeout(t);
      removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', away, true);
      removeEventListener('resize', gone);
      removeEventListener('scroll', gone, true);
    },
  };
}

// a grace period for the pointer to travel from the card into the pop-over
export function leavePhoto() { leaveHoverPhoto(); }
export const photoOpen = () => !!cur;
// close only a pop-over opened by hover (the zoom opening, the pointer leaving); a menu-opened one stays
export function leaveHoverPhoto() { if (cur && !cur.menu) cur.leave(); }
export function keepHoverPhoto() { if (cur && !cur.menu) cur.keep(); }
export function dropHoverPhoto() { if (cur && !cur.menu) closePhoto(); }

function place(el, at = {}, avoid) {
  const w = el.offsetWidth, h = el.offsetHeight, M = 8;
  let x, y;
  if (at.rect) { x = at.rect.right - w; y = at.rect.bottom + 6; }
  else { x = (at.x ?? 0) + 14; y = (at.y ?? 0) + 18; }
  x = Math.max(M, Math.min(innerWidth - M - w, x));
  if (y + h > innerHeight - M) y = Math.max(M, (at.rect ? at.rect.top : at.y ?? 0) - 6 - h);
  if (avoid) {   // never over the ★: slide below it
    const s = avoid.getBoundingClientRect();
    if (x < s.right && x + w > s.left && y < s.bottom && y + h > s.top) y = Math.min(innerHeight - M - h, s.bottom + 6);
  }
  el.style.left = `${x}px`;
  el.style.top = `${Math.max(M, y)}px`;
}
