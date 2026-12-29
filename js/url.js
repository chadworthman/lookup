// Page state <-> query string (?apt=YYT&r=80&mode=flap&only=1&layout=single), so a view can
// be bookmarked or shared. No commas: Spacefast's edge rate-limits them.
// ?f=<callsign> / ?h=<ICAO address> (a shared flight) opens it full screen: state.watch.
import { CS_RE, HEX_RE } from './rules.js';
export const MODES = ['matrix', 'flap'];
export const LAYOUTS = ['board', 'single', 'map'];

function watchOf(q) {
  const f = (q.get('f') || '').toUpperCase(), h = (q.get('h') || '').toLowerCase();
  return CS_RE.test(f) ? { kind: 'cs', id: f } : HEX_RE.test(h) ? { kind: 'hex', id: h } : null;
}

export function fromUrl(search, { mode = 'matrix' } = {}) {
  const q = new URLSearchParams(search);
  const apt = (q.get('apt') || '').toUpperCase();
  const r = parseInt(q.get('r'), 10);
  const m = q.get('mode');
  return {
    apt: /^[A-Z0-9]{3,4}$/.test(apt) ? apt : null,
    r: Number.isFinite(r) ? Math.min(250, Math.max(5, r)) : 150,
    mode: MODES.includes(m) ? m : MODES.includes(mode) ? mode : 'matrix',
    only: q.get('only') === '1',
    layout: LAYOUTS.includes(q.get('layout')) ? q.get('layout') : 'board',
    watch: watchOf(q),
  };
}

export function toUrl({ apt, r, mode, only, layout, watch }) {
  const w = watch ? `&${watch.kind === 'cs' ? 'f' : 'h'}=${watch.id}` : '';
  return `?${apt ? `apt=${apt}&` : ''}r=${r}&mode=${mode}${only ? '&only=1' : ''}${layout && layout !== 'board' ? `&layout=${layout}` : ''}${w}`;
}
