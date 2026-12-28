// Settings panel: loaded on the first ⚙ click. It shows the prefs as radios
// and checkboxes and hands every change straight back (applied live); it
// never words flight data. Slides in from the right; a full-width sheet on phones.
// Detail (low / high) picks the board's cards; one rotation delay serves
// Single and the board (0: off). Defaults resets everything, with 5 s to undo.
// Export / import: the buttons hand their action to opts.onTransfer (the app
// loads transfer.js for it) and show the line it answers.
import { UNITS, DELAYS, DETAIL, TICKER_SPEED, TICKER_SIZE, normalizePrefs } from './prefs.js';

const CSS = `
.prefs{position:fixed;top:0;right:0;bottom:0;z-index:20;width:300px;max-width:100%;overflow-y:auto;padding:14px 18px 24px;background:var(--bar);border-left:1px solid var(--line);box-shadow:-10px 0 30px #0005;color:var(--ink);transform:translateX(105%);visibility:hidden;transition:transform .25s ease,visibility 0s .25s}
.prefs.open{transform:none;visibility:visible;transition:transform .25s ease}
.prefs .ph{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
.prefs .ph b{font:700 13px ui-monospace,Menlo,monospace;letter-spacing:.12em;color:var(--acc)}
.prefs .px{background:none;border:0;color:var(--dim);font-size:18px;min-width:40px;min-height:40px;cursor:pointer}
.prefs .foot{display:flex;align-items:center;gap:10px;margin-top:8px;padding-top:12px;border-top:1px solid var(--line);font-size:13px;color:var(--dim)}
.prefs .foot button{min-height:38px;padding:0 14px;background:none;border:1px solid var(--line);border-radius:6px;color:var(--ink);font:600 13px system-ui;cursor:pointer}
.prefs .foot .undo{border:0;color:var(--acc);padding:0 6px;text-decoration:underline}
.prefs fieldset{border:0;border-top:1px solid var(--line);margin:0;padding:10px 0 12px}
.prefs legend{padding:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.prefs .r{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:6px 0;font-size:13px}
.prefs .seg label{position:relative}
.prefs .seg input,.prefs .ck input{position:absolute;opacity:0;width:1px;height:1px}
.prefs .seg span{display:block;padding:7px 7px;font:600 12px system-ui;color:var(--dim);cursor:pointer}
.prefs .seg input:checked+span{background:var(--acc);color:#1d1f24}
.prefs .ck{display:grid;grid-template-columns:1fr 1fr;gap:6px}.prefs .ck.one{grid-template-columns:1fr}
.prefs .ck label{position:relative}
.prefs .ck span{display:flex;align-items:center;gap:7px;min-height:34px;padding:0 9px;border:1px solid var(--line);border-radius:5px;font-size:13px;color:var(--dim);cursor:pointer}
.prefs .ck span::before{content:'';width:9px;height:9px;border-radius:2px;border:1px solid var(--dim)}
.prefs .ck input:checked+span{color:var(--ink);border-color:var(--acc)}
.prefs .ck input:checked+span::before{background:var(--acc);border-color:var(--acc)}
.prefs .ck input:disabled+span{cursor:default;opacity:.75}
.prefs .gap{height:6px}
.prefs input:focus-visible+span,.prefs button:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.prefs .xr{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.prefs .xr button{min-height:36px;padding:0 11px;background:none;border:1px solid var(--line);border-radius:6px;color:var(--ink);font:600 13px system-ui;cursor:pointer}
.prefs .xr input{flex:1;min-width:0;min-height:36px;padding:0 8px;background:var(--field);border:1px solid var(--line);border-radius:6px;color:var(--ink);font:13px system-ui}
.prefs .xmsg{margin:4px 0 0;font-size:12px;color:var(--acc)}

.prefs fieldset.tk legend{display:flex;width:100%;align-items:center;justify-content:space-between}
.prefs .sw{position:relative;display:inline-block;width:38px;height:22px;cursor:pointer}
.prefs .sw input{position:absolute;opacity:0;width:1px;height:1px}
.prefs .sw span{position:absolute;inset:0;border-radius:11px;background:var(--line);transition:background .15s}
.prefs .sw span::after{content:'';position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:var(--ink);transition:transform .15s}
.prefs .sw input:checked+span{background:var(--acc)}
.prefs .sw input:checked+span::after{transform:translateX(16px);background:#1d1f24}
.prefs .pills{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}
.prefs .pills label{position:relative}
.prefs .pills input{position:absolute;opacity:0;width:1px;height:1px}
.prefs .pills span{display:inline-flex;align-items:center;min-height:32px;padding:0 12px;border:1px solid var(--line);border-radius:16px;font-size:13px;color:var(--dim);cursor:pointer}
.prefs .pills input:checked+span{color:var(--ink);background:#ff9b3d2b;border-color:var(--acc)}
.prefs .seg{display:flex;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.prefs .seg [hidden]{display:none}
.prefs details{margin:4px 0 0;font-size:13px;color:var(--dim)}
.prefs summary{cursor:pointer;padding:4px 0;list-style:none}
.prefs summary::before{content:'▸ ';font-size:10px}
.prefs details[open] summary::before{content:'▾ '}
@media (max-width:640px){.prefs{width:100%;border-left:0}.prefs .seg span{padding:9px 13px}}
@media (prefers-reduced-motion:reduce){.prefs,.prefs.open{transition:none}}`;

const radios = (name, label, vals, show = (v) => v) =>
  `<div class="r">${label}<div class="seg">${vals.map((v) => `<label><input type="radio" name="${name}" value="${v}"><span>${show(v)}</span></label>`).join('')}</div></div>`;
const checks = (group, items, one = false) =>
  `<div class="ck${one ? ' one' : ''}">${items.map(([k, t]) => `<label><input type="checkbox" name="${group}" value="${k}"><span>${t}</span></label>`).join('')}</div>`;
const cap = (v) => v[0].toUpperCase() + v.slice(1);

const chips = (group, items) =>
  `<div class="pills">${items.map(([k, t]) => `<label><input type="checkbox" name="${group}" value="${k}"><span>${t}</span></label>`).join('')}</div>`;
// one choice for all three units; "Custom" appears only when they're mixed
const PRESETS = { metric: { dist: 'km', alt: 'm', speed: 'km/h' }, imperial: { dist: 'mi', alt: 'ft', speed: 'mph' }, aviation: { dist: 'nm', alt: 'ft', speed: 'kt' } };
const presetOf = (u) => Object.keys(PRESETS).find((k) => Object.keys(UNITS).every((x) => PRESETS[k][x] === u[x])) || 'custom';

const HTML = `<div class="ph"><b>SETTINGS</b><button type="button" class="px" aria-label="Close settings">✕</button></div>
<form>
<fieldset><legend>Display</legend>
${radios('detail', 'Detail', DETAIL, cap)}
${radios('delay', 'Rotate', DELAYS, (v) => (v ? `${v}s` : 'Off'))}
${radios('snd', 'Flap sound', ['off', 'on'], cap)}
</fieldset>
<fieldset><legend>Units</legend>
<div class="r"><div class="seg">${['metric', 'imperial', 'aviation', 'custom'].map((v) => `<label${v === 'custom' ? ' class="cu"' : ''}><input type="radio" name="uset" value="${v}"><span>${cap(v)}</span></label>`).join('')}</div></div>
<details class="each"><summary>Each unit</summary>
${radios('dist', 'Distance', UNITS.dist)}${radios('alt', 'Altitude', UNITS.alt)}${radios('speed', 'Speed', UNITS.speed)}
</details>
</fieldset>
<fieldset class="tk"><legend>Ticker <label class="sw"><input type="checkbox" name="tk" value="on" aria-label="Ticker along the bottom"><span></span></label></legend>
<div class="tkmore">${chips('tkinds', [['alerts', 'Alerts'], ['followed', 'Following'], ['airport', 'Your airport'], ['weather', 'Weather'], ['records', 'Records'], ['counts', 'Counts'], ['time', 'Time']])}
${radios('tspeed', 'Speed', TICKER_SPEED, cap)}
${radios('tsize', 'Size', TICKER_SIZE, cap)}</div>
</fieldset>
<fieldset><legend>Include</legend>
${chips('show', [['arr', 'Arrivals'], ['dep', 'Departures'], ['enr', 'Overflights'], ['vehicles', 'Ground vehicles'], ['parked', 'Parked aircraft']])}
</fieldset>
<fieldset><legend>Share &amp; backup</legend>
<div class="xr"><button type="button" class="shv">Share view</button><button type="button" data-x="copy">Copy settings</button><button type="button" data-x="download">Download</button><button type="button" data-x="file">Import</button></div>
<details><summary>Paste a settings link</summary><div class="xr"><input class="xin" placeholder="Paste a settings link" aria-label="Settings link" autocomplete="off" spellcheck="false"><button type="button" data-x="paste">Import</button></div></details>
<input type="file" class="xfile" accept=".json,application/json" hidden>
<p class="xmsg" role="status" hidden></p>
</fieldset>
<div class="foot"><button type="button" class="reset">Defaults</button><span class="done" hidden>Reset · <button type="button" class="undo">Undo</button></span></div>
</form>`;

let el = null, form = null, opts = null, undoTimer = 0, before = null;

function build() {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  el = Object.assign(document.createElement('aside'), { id: 'prefs', className: 'prefs', innerHTML: HTML });
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Settings');
  document.body.append(el);
  form = el.querySelector('form');
  form.onchange = (e) => {
    const n = e.target.name;
    if (e.target.closest('.xr') || e.target.type === 'file') return;
    if (n === 'snd') { opts.sound?.set(e.target.value === 'on'); return; }
    if (n === 'uset' && PRESETS[e.target.value]) for (const k in UNITS) form.elements[k].value = PRESETS[e.target.value][k];
    read(n === 'delay');
  };
  el.querySelector('.shv').onclick = () => opts.onShare?.();
  el.querySelector('.px').onclick = () => close(true);
  el.querySelector('.reset').onclick = reset;
  // Export / import: the app answers each action with a line to show (or nothing)
  const msg = el.querySelector('.xmsg'), file = el.querySelector('.xfile'), xin = el.querySelector('.xin');
  const say = (t) => { msg.textContent = t || ''; msg.hidden = !t; };
  const act = (x, arg) => Promise.resolve(opts.onTransfer?.(x, arg)).then(say);
  for (const b of el.querySelectorAll('[data-x]')) {
    b.onclick = () => {
      say('');
      if (b.dataset.x === 'file') file.click();
      else if (b.dataset.x === 'paste') act('paste', xin.value).then(() => { xin.value = ''; });
      else act(b.dataset.x);
    };
  }
  xin.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); el.querySelector('[data-x="paste"]').click(); } };
  file.onchange = () => { if (file.files[0]) act('file', file.files[0]); file.value = ''; };
  el.querySelector('.undo').onclick = undo;
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(true); });
  addEventListener('pointerdown', (e) => { if (isOpen() && !el.contains(e.target) && !opts.opener.contains(e.target)) close(false); });
}

const boxes = (group) => [...form.querySelectorAll(`input[name="${group}"]`)];
const isOpen = () => el && el.classList.contains('open');

// Puts the prefs into the form. The delay shown is the one on screen (Single's or the board's).
function fill(all) {
  for (const k in UNITS) form.elements[k].value = all.units[k];
  const ps = presetOf(all.units);
  form.elements.uset.value = ps;
  el.querySelector('.cu').hidden = ps !== 'custom';
  if (ps === 'custom') el.querySelector('.each').open = true;
  form.elements.snd.value = opts.sound?.get() ? 'on' : 'off';
  el.querySelector('.tkmore').hidden = !all.ticker.on;
  form.elements.detail.value = all.detail;
  form.elements.delay.value = String(opts.single ? all.single.delayS : all.board.rotateS);
  for (const b of boxes('show')) b.checked = all.show[b.value];
  boxes('tk')[0].checked = all.ticker.on;
  for (const b of boxes('tkinds')) b.checked = all.ticker.kinds.includes(b.value);
  form.elements.tspeed.value = all.ticker.speed;
  form.elements.tsize.value = all.ticker.size;
}

// One delay for both: Single's flights and the board's (and zoom's) bottom rows.
function read(delayed) {
  const on = (g) => Object.fromEntries(boxes(g).map((b) => [b.value, b.checked]));
  const d = +form.elements.delay.value, p = opts.prefs;
  set(normalizePrefs({
    ...p,
    units: Object.fromEntries(Object.keys(UNITS).map((k) => [k, form.elements[k].value])),
    detail: form.elements.detail.value,
    board: { rotateS: delayed ? d : p.board.rotateS },
    single: { delayS: delayed ? d : p.single.delayS },
    show: on('show'),
    sky: p.sky,   // its buttons are on the sky itself
    ticker: { on: boxes('tk')[0].checked, kinds: boxes('tkinds').filter((b) => b.checked).map((b) => b.value), speed: form.elements.tspeed.value, size: form.elements.tsize.value },
  }));
}
function set(p) {
  fill(p);
  opts.prefs = p;
  opts.onChange(p);
}
// Defaults: every choice back to DEFAULT_PREFS; "Undo" for 5 s puts them back.
function reset() {
  before = opts.prefs;
  set(normalizePrefs(null));
  showDone(true);
}
function undo() {
  if (before) set(before);
  showDone(false);
  el.querySelector('.reset').focus();
}
function showDone(on) {
  clearTimeout(undoTimer);
  el.querySelector('.done').hidden = !on;
  if (on) undoTimer = setTimeout(() => showDone(false), 5000);
  else before = null;
}
function open() {
  if (!el) build();
  fill(opts.prefs);
  el.getBoundingClientRect();   // lay out off-screen first, so it slides in
  el.classList.add('open');
  opts.opener.setAttribute('aria-expanded', 'true');
  el.querySelector('input:checked').focus({ preventScroll: true });
}
function close(refocus) {
  el.classList.remove('open');
  opts.opener.setAttribute('aria-expanded', 'false');
  if (refocus) opts.opener.focus();
}

// Prefs changed from outside (an import): the open form shows them.
export function refreshPanel(p) {
  if (!opts) return;
  opts.prefs = p;
  if (el) fill(p);
}

export function togglePanel(o) {
  opts = o;
  if (isOpen()) close(true); else open();
}
