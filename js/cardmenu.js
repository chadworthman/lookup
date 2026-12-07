// A small pop-up menu by a button (the ★ on a card). Items are
// {icon, label, pick} or {icon, label, href} (opens in a new tab). Arrow keys
// move, Enter picks, Esc / Tab / a click elsewhere closes; focus goes back to
// the button. One menu at a time. Loaded on the first ★ click.
let open = null;

export function closeMenu() {
  if (!open) return;
  const { el, anchor, off } = open;
  open = null;
  off();
  el.remove();
  anchor.setAttribute('aria-expanded', 'false');
  if (anchor.isConnected) anchor.focus({ preventScroll: true });
}

export function openMenu(anchor, items, label = 'Flight') {
  const again = open && open.anchor === anchor;
  closeMenu();
  if (again || !items.length) return;   // a second click on the same ★ closes it
  const el = document.createElement('ul');
  el.className = 'cmenu';
  el.setAttribute('role', 'menu');
  el.setAttribute('aria-label', label);
  const btns = items.map((it) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'none');
    const b = document.createElement(it.href ? 'a' : 'button');
    b.setAttribute('role', 'menuitem');
    b.tabIndex = -1;
    if (it.href) Object.assign(b, { href: it.href, target: '_blank', rel: 'noopener' });
    else b.type = 'button';
    const ic = Object.assign(document.createElement('span'), { className: 'ic', textContent: it.icon || '' });
    ic.setAttribute('aria-hidden', 'true');
    b.append(ic, it.label);
    b.onclick = (e) => {
      e.stopPropagation();
      if (it.pick) { closeMenu(); it.pick(); } else setTimeout(closeMenu);
    };
    li.append(b);
    el.append(li);
    return b;
  });
  document.body.append(el);
  // below the button, right edges lined up, kept on screen
  const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  const top = r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - 6 - h) : r.bottom + 6;
  el.style.left = `${Math.max(8, Math.min(innerWidth - 8 - w, r.right - w))}px`;
  el.style.top = `${top}px`;
  const focusAt = (i) => btns[(i + btns.length) % btns.length].focus();
  const key = (e) => {
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); focusAt(i + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); focusAt(e.key === 'Home' ? 0 : -1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    else if (e.key === 'Tab') closeMenu();
  };
  const away = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
  // a phone's address bar hiding fires resize with the same width: only a real resize (or a scroll) dismisses
  const w0 = innerWidth;
  const gone = (e) => { if (e.type !== 'resize' || innerWidth !== w0) closeMenu(); };
  el.addEventListener('keydown', key);
  document.addEventListener('pointerdown', away, true);
  addEventListener('resize', gone);
  addEventListener('scroll', gone, { passive: true });
  open = {
    el, anchor,
    off() {
      document.removeEventListener('pointerdown', away, true);
      removeEventListener('resize', gone);
      removeEventListener('scroll', gone);
    },
  };
  anchor.setAttribute('aria-expanded', 'true');
  focusAt(0);
}
