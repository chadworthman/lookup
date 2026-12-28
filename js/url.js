// Page state <-> query string (?apt=YYT&r=80&mode=flap&only=1&layout=single), so a view can
// be bookmarked or shared. No commas: Spacefast's edge rate-limits them.
// ?f=<callsign> / ?h=<ICAO address> (a shared flight) opens it full screen: state.watch.
import { CS_RE, HEX_RE } from './rules.js';
export const MODES = ['matrix', 'flap'];
export const LAYOUTS = ['board', 'single', 'map', 'sky', 'sky-single', 'model', 'model-single'];

// A shared 3D view's angle, only ever in a shared link: v=<bearing looked along>_<tilt>_<zoom %>, g=photo for the satellite ground
function camOf(q) {
  const m = /^(\d{1,3})_(\d{1,2})_(\d{2,3})$/.exec(q.get('v') || '');
  if (!m) return null;
  const at = (v, a, b) => Math.min(b, Math.max(a, +v));
  return { yaw: +m[1] % 360, tilt: at(m[2], 0, 90), zoom: at(m[3], 60, 400) / 100, ground: q.get('g') === 'photo' ? 'photo' : 'model' };
}
export const camUrl = (c) => `&v=${Math.round(c.yaw) % 360}_${Math.round(c.tilt)}_${Math.round(c.zoom * 100)}${c.ground === 'photo' ? '&g=photo' : ''}`;

function watchOf(q) {
  const f = (q.get('f') || '').toUpperCase(), h = (q.get('h') || '').toLowerCase();
  return CS_RE.test(f) ? { kind: 'cs', id: f } : HEX_RE.test(h) ? { kind: 'hex', id: h } : null;
}

export function fromUrl(search, { mode = 'matrix' } = {}) {
  const q = new URLSearchParams(search);
  const apt = (q.get('apt') || '').toUpperCase();
  const r = parseInt(q.get('r'), 10);
  const m = q.get('mode'), cam = camOf(q);
  return {
    apt: /^[A-Z0-9]{3,4}$/.test(apt) ? apt : null,
    r: Number.isFinite(r) ? Math.min(250, Math.max(5, r)) : 150,
    mode: MODES.includes(m) ? m : MODES.includes(mode) ? mode : 'matrix',
    only: q.get('only') === '1',
    layout: LAYOUTS.includes(q.get('layout')) ? q.get('layout') : 'board',
    watch: watchOf(q),
    ...(cam && { cam }),
  };
}

export function toUrl({ apt, r, mode, only, layout, watch }) {
  const w = watch ? `&${watch.kind === 'cs' ? 'f' : 'h'}=${watch.id}` : '';
  return `?${apt ? `apt=${apt}&` : ''}r=${r}&mode=${mode}${only ? '&only=1' : ''}${layout && layout !== 'board' ? `&layout=${layout}` : ''}${w}`;
}
