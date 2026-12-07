// Export / import of follows + settings: pure (tested in node). An export is
// {v, follows, mode, layout, sound, r, apt, only, prefs}: never a location
// (only an airport the visitor chose). It travels as a JSON file or a link
// ('#s=' + base64url JSON: URL-safe, no commas). Every import is checked:
// size, shape, version, follow ids (the model's rules), prefs (normalizePrefs).
import { validFollow } from './rules.js';
import { normalizePrefs } from './prefs.js';
import { MODES, LAYOUTS } from './url.js';

export const VERSION = 1;
export const MAX_BYTES = 8192;
export const MAX_FOLLOWS = 50;   // an import refuses more; an export keeps the first 50
export const REASONS = {
  size: 'Too big to be lookup settings',
  json: 'Not readable',
  shape: 'Not lookup settings',
  version: 'From a newer lookup',
  follows: 'Has a flight that can’t be followed',
  count: 'Too many follows',
};
const APT_RE = /^[A-Z0-9]{3,4}$/;

export function exportSettings(state, follows, prefs) {
  return {
    v: VERSION,
    follows: follows.slice(0, MAX_FOLLOWS).map(({ kind, id }) => ({ kind, id })),
    mode: state.mode,
    layout: state.layout || 'board',
    sound: !!state.sound,
    r: state.r,
    apt: state.apt || null,
    only: !!(state.apt && state.only),
    prefs,
  };
}

const b64url = (s) => {
  let bin = '';
  for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export const toLink = (o) => `#s=${b64url(JSON.stringify(o))}`;

export function fromLink(hash) {
  const m = /^#?s=(.*)$/.exec(String(hash || ''));
  if (!m) return { ok: false, reason: 'shape' };
  if (m[1].length > Math.ceil((MAX_BYTES * 4) / 3) + 4) return { ok: false, reason: 'size' };
  let text;
  try {
    if (!/^[A-Za-z0-9_-]*$/.test(m[1])) throw new Error('not base64url');
    text = unb64url(m[1]);
  } catch { return { ok: false, reason: 'json' }; }
  return parseSettings(text);
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const fkey = (f) => `${f.kind}:${f.id}`;

// JSON text -> {ok: true, data} | {ok: false, reason}. In data a missing or
// unusable choice is null: the import leaves it as it is.
export function parseSettings(text) {
  if (String(text).length > MAX_BYTES) return { ok: false, reason: 'size' };
  let o;
  try { o = JSON.parse(text); } catch { return { ok: false, reason: 'json' }; }
  if (!isObj(o) || !('v' in o)) return { ok: false, reason: 'shape' };
  if (o.v !== VERSION) return { ok: false, reason: 'version' };
  if ('follows' in o && !Array.isArray(o.follows)) return { ok: false, reason: 'shape' };
  if ((o.follows || []).length > MAX_FOLLOWS) return { ok: false, reason: 'count' };
  const follows = [], seen = new Set();
  for (const f of o.follows || []) {
    if (!isObj(f) || !validFollow(f)) return { ok: false, reason: 'follows' };
    if (seen.has(fkey(f))) continue;
    seen.add(fkey(f));
    follows.push({ kind: f.kind, id: f.id });
  }
  const r = parseInt(o.r, 10);
  const apt = typeof o.apt === 'string' ? o.apt.toUpperCase() : '';
  const bool = (x) => (typeof x === 'boolean' ? x : null);
  return {
    ok: true,
    data: {
      v: VERSION,
      follows,
      mode: MODES.includes(o.mode) ? o.mode : null,
      layout: LAYOUTS.includes(o.layout) ? o.layout : null,
      sound: bool(o.sound),
      r: Number.isFinite(r) ? Math.min(150, Math.max(5, r)) : null,
      apt: APT_RE.test(apt) ? apt : null,
      only: bool(o.only),
      prefs: isObj(o.prefs) ? normalizePrefs(o.prefs) : null,
    },
  };
}

// The follows after an import: merge keeps today's and adds the new ones;
// replace takes the import's (one already followed keeps its saved sighting).
export function mergeFollows(current, incoming, how) {
  const have = new Map(current.map((f) => [fkey(f), f]));
  if (how === 'replace') return incoming.map((f) => have.get(fkey(f)) || { kind: f.kind, id: f.id });
  return [...current, ...incoming.filter((f) => !have.has(fkey(f))).map((f) => ({ kind: f.kind, id: f.id }))];
}

// What an import changes, in one line ("3 follows, flap, single, 80 km, YYT").
// rangeText: the model's wording of a range in the visitor's units.
export function summary(d, rangeText) {
  const n = d.follows.length;
  const bits = [
    n && `${n} follow${n === 1 ? '' : 's'}`,
    d.mode, d.layout,
    d.r != null && rangeText(d.r),
    d.apt,
    d.apt && d.only && 'to/from only',
  ].filter(Boolean);
  return bits.join(', ') || 'nothing to change';
}
