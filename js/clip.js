// Copying a link, and the passing line that says so ("Link copied"). Loaded
// with export / share. copyText resolves true when the text is on the clipboard.
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* no permission or no focus: the old way */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* unsupported */ }
  ta.remove();
  return ok;
}

let el = null, timer = 0;
// A line at the bottom for 2.5 s (over full screen too).
export function toast(text, ms = 2500) {
  if (!el) {
    el = Object.assign(document.createElement('div'), { className: 'toast' });
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { el.hidden = true; }, ms);
}
