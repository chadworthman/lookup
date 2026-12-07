// Export / import, the page side: download the settings as a file, copy them
// as a link, read a file or a pasted link, and offer what an import would
// change in one line (Merge / Replace / Cancel). Loaded on first use (the
// settings panel's buttons, or a '#s=' link on load). The app does the applying.
import { exportSettings, toLink, fromLink, parseSettings, summary, REASONS } from './settings.js';

// app: {snapshot() -> [state, follows, prefs], rangeText(r), apply(data, how), done()}
let app = null, bar = null, closeBar = null;

export function init(a) { app = a; }

export const settingsLink = () => `${location.origin}${location.pathname}${toLink(exportSettings(...app.snapshot()))}`;

export function download() {
  const blob = new Blob([`${JSON.stringify(exportSettings(...app.snapshot()), null, 1)}\n`], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'lookup-settings.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// A pasted link (or just its '#s=...' part): the result of reading it.
export function readLink(text) {
  const i = String(text).indexOf('#s=');
  return i < 0 ? { ok: false, reason: 'shape' } : fromLink(String(text).slice(i));
}
export const readFile = (file) => (file.size > 64e3 ? Promise.resolve({ ok: false, reason: 'size' }) : file.text().then(parseSettings));
export const why = (res) => REASONS[res.reason] || REASONS.shape;

// The one-line offer along the top: what changes, then Merge / Replace / Cancel
// (just Apply when the import follows nothing). A refused import says why.
export function offer(res) {
  closeBar?.();
  bar = Object.assign(document.createElement('div'), { className: 'imp' });
  bar.setAttribute('role', 'dialog');
  bar.setAttribute('aria-label', 'Import settings');
  const btn = (text, fn, main) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text, className: main ? 'add' : 'btn' });
    b.onclick = () => { close(); fn(); };
    return b;
  };
  const key = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { removeEventListener('keydown', key); bar?.remove(); bar = closeBar = null; app.done(); };
  closeBar = close;
  const text = Object.assign(document.createElement('span'), { className: 'imt' });
  if (!res.ok) {
    text.append(Object.assign(document.createElement('b'), { textContent: 'Can’t import' }), ` · ${why(res)}`);
    bar.append(text, btn('OK', () => {}));
  } else {
    const d = res.data;
    text.append(Object.assign(document.createElement('b'), { textContent: 'Import' }), ` ${summary(d, app.rangeText)}`);
    const acts = d.follows.length
      ? [btn('Merge', () => app.apply(d, 'merge'), true), btn('Replace', () => app.apply(d, 'replace'))]
      : [btn('Apply', () => app.apply(d, 'merge'), true)];
    bar.append(text, ...acts, btn('Cancel', () => {}));
  }
  addEventListener('keydown', key);
  document.body.append(bar);
  bar.querySelector('button').focus({ preventScroll: true });
}
