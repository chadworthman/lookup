// What a card says, shared by both display models so the two views always
// agree: which lines show (in order, hidden ones closed up) and what the
// bottom row says at a given phase. Pure; every word is a Flight field.
// `profile` is one display profile from prefs (prefs.board or prefs.zoom).
//
// Board (card layout v2): beside the logo airline / flight no. + route /
// type; full width the message line, the position line (always) and a row
// rotating over the other chosen bottom kinds. Zoom (the full-screen card,
// a bigger panel): every chosen line and every chosen bottom kind get a row
// of their own; only what doesn't fit rotates, in the last row.
import { DEFAULT_PREFS } from '../prefs.js';

// A line's colour, the same on both displays: the route amber, position and distance cyan, times amber, the rest white;
// an alert colours the message line (red for an emergency, warn for a diversion). i: the line's index, last: the bottom row's.
const COLOUR = { position: 'cyan', distance: 'cyan', times: 'amber', id: 'white', speed: 'cyan' };
export function lineColour(kind, f, i, last, zoom) {
  return kind === 'message' && f.alert ? (f.alert === 'emergency' ? 'red' : 'warn')
    : kind === 'route' && f.routed ? 'amber' : kind === 'position' ? 'cyan'
    : (zoom || i === last) ? COLOUR[kind] || (i === last ? 'cyan' : 'white') : 'white';
}
export const SLOTS = 5;   // text lines on a card above the bottom row
const SIDE_SLOTS = 3;     // of those, the ones beside the logo
const ARROW = { up: '↑', down: '↓', level: '→' };   // trend as a glyph
const join = (...xs) => xs.filter(Boolean).join(' ');
const BLANK = { kind: null, text: '' };

// Flight no. + route, as the two toggles choose: both is the model's routeLine.
const routeText = (f, l) => (l.route && l.flightNo ? f.routeLine : l.route ? f.route : l.flightNo ? f.flightNo || f.route : '');

// The position line: the chosen subset of distance, trend + altitude, heading,
// speed. Stale data (the model gave an age) shows how old it is instead of
// altitude and speed, which would be out of date.
function positionText(f, pf) {
  return f.ageText ? join(f.kmText, f.ageText)
    : join(pf.dist && f.kmText, pf.alt && `${ARROW[f.trend] || ''}${f.altText}`, pf.heading && f.headingText, pf.speed && f.speedText);
}

// Chosen [kind, text] pairs that have text; a repeat of one above is dropped
// (a tail with no airline shows its registration as "airline").
function pick(pairs, seen) {
  const out = [];
  for (const [kind, v] of pairs) {
    const text = String(v || '');
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push({ kind, text });
  }
  return out;
}
const fill = (xs, n) => Array.from({ length: n }, (_, i) => xs[i] || BLANK);

// The SLOTS lines in card order ({kind, text}; kind null for a blank slot).
// Board: empty lines close up within their group (beside the logo / below it).
export function cardLines(f, profile = DEFAULT_PREFS.board) {
  const l = profile.lines, seen = new Set();
  const airline = ['airline', l.airline && f.airline], route = ['route', routeText(f, l)];
  // an alert's message line always shows, even when the message line is off
  const type = ['type', l.type && f.type], msg = ['message', (l.message || f.alert) && f.msgLine];
  const side = fill(pick([airline, route, type], seen), SIDE_SLOTS);
  const position = { kind: 'position', text: positionText(f, profile.positionFields) };
  return fill([...side, ...pick([msg], seen), position], SLOTS);
}

// The bottom row at `phase`: the chosen kinds that have text take turns. On
// the board, position has its own line, so it doesn't take a turn here.
const bottomText = (f, pf) => ({ position: positionText(f, pf), distance: f.distText, times: f.timesText, id: f.idText, speed: f.speedText });
export function bottomRow(f, phase = 0, profile = DEFAULT_PREFS.board) {
  const text = { ...bottomText(f, profile.positionFields), position: '' };
  const kinds = profile.bottom.filter((k) => text[k]);
  if (!kinds.length) return { kind: null, text: '' };
  const kind = kinds[(phase >>> 0) % kinds.length];
  return { kind, text: text[kind] };
}

// The zoomed card's n rows ({kind, text}, blanks at the end): the chosen
// lines, then the chosen bottom kinds, each once. The reg line is left out
// when the id row (flight no. + reg) shows. More than n: the last row takes
// turns over the ones that don't fit.
export function zoomRows(f, phase = 0, profile = DEFAULT_PREFS.zoom, n = 9) {
  const l = profile.lines, seen = new Set(), text = bottomText(f, profile.positionFields);
  const idShown = profile.bottom.includes('id') && text.id;
  const all = pick([['airline', l.airline && f.airline], ['route', routeText(f, l)], ['type', l.type && f.type],
    ['message', (l.message || f.alert) && f.msgLine], ['reg', !idShown && l.reg && f.reg],
    ...profile.bottom.map((k) => [k, text[k]])], seen);
  if (all.length <= n) return fill(all, n);
  const rest = all.slice(n - 1);
  return [...all.slice(0, n - 1), rest[(phase >>> 0) % rest.length]];
}

// A line too long for its slot scrolls: at `ms` into its loop, how many steps
// along it is (0..span). Pause at the start, step along every stepMs, pause at
// the end, step back, loop. Renderers pick the step: a dot column (matrix) or
// a tile (flap).
export function scrollAt(ms, span, stepMs, pauseMs = 2000) {
  if (!(span > 0) || !(ms > 0)) return 0;
  const run = span * stepMs, t = ms % (2 * (pauseMs + run));
  if (t < pauseMs) return 0;
  if (t < pauseMs + run) return Math.floor((t - pauseMs) / stepMs);
  if (t < 2 * pauseMs + run) return span;
  return span - Math.floor((t - 2 * pauseMs - run) / stepMs);
}

// A card's rect is in (or near) the window: worth painting now. Without a window (tests) everything is.
export const onScreen = (r) => typeof innerHeight !== 'number' || (r.bottom > -200 && r.top < innerHeight + 200 && r.right > 0 && r.left < innerWidth);
