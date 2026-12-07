// Flap display model: lays a model Flight out on the split-flap board: 22x6
// tiles on the grid, 24x8 zoomed (Single and the full-screen card).
// Pure. It only places, cuts and upper-cases; every word comes from the
// Flight as the model wrote it ("views don't interpret"). Which lines and
// bottom-row kinds show is card.js, shared with the matrix, so both views
// say the same thing.
import { DEFAULT_PREFS } from '../prefs.js';
import { cardLines, bottomRow, zoomRows, lineColour } from './card.js';

// The characters a drum carries, in flip order. Anything else can't be shown,
// so it becomes a blank flap.
// "°" sits right after ".", not at the end: a tile blanking to " " lands a few
// flaps short and steps through the drum's end, so it rarely shows there.
export const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.°:↑↓→/~?⬆⬈➡⬊⬇⬋⬅⬉';   // the last eight: heading arrows   // ":" for clock times (14:05), mid-drum like "°"

// tall: Single on a portrait phone (the board's columns, every zoomed row stacked)
export const TILES = { board: [22, 6], zoom: [24, 8], tall: [22, 11] };   // columns, rows (zoom: 32x10 left a third of its tiles blank; a flight fills about 22x8)
// the panel's width / height: tall keeps the board's tile shape
export const ASPECT = { board: 2, zoom: 2, tall: 12 / 11 };
const LEFT = '     ';   // the 4 logo columns + 1 blank; text starts after them

// Upper case, apostrophes dropped (ST. JOHNS reads better than ST. JOHN S),
// other off-drum characters blanked, cut and padded to n columns.
// accents fold to the plain letter (MONTRÉAL -> MONTREAL); apostrophes go; anything else not on the drum is a blank
const drum = (s) => [...String(s || '').toUpperCase().replace(/['’]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')].map((c) => (DRUM.includes(c) ? c : ' '));
const fit = (s, n) => drum(s).slice(0, n).join('').padEnd(n, ' ');

// size: 'board' (the grid's cards) or 'zoom' (the one full-screen card)
export function flapLayout(f, phase = 0, profile = DEFAULT_PREFS.board, size = 'board') {
  if (!TILES[size]) size = 'board';
  const zoom = size !== 'board', [COLS, ROWS] = TILES[size];
  const lines = zoom ? zoomRows(f, phase, profile, ROWS) : [...cardLines(f, profile), bottomRow(f, phase, profile)];
  const texts = lines.map((l) => l.text);
  // an alert tints the message row's tiles: red for an emergency, amber for a diversion
  const tint = lines.map((l) => (l.kind === 'message' && f.alert ? (f.alert === 'emergency' ? 'red' : 'amber') : null));
  // each row's ink: the LED display's colour for that line (white, amber, cyan)
  const ink = lines.map((l, i) => lineColour(l.kind, f, i, lines.length - 1, zoom));
  // rows 0-2 sit beside the 4x3 logo block (when it's on), the rest full width
  const width = texts.map((t, i) => (i < 3 && profile.logo ? COLS - LEFT.length : COLS));
  const rows = texts.map((t, i) => (width[i] < COLS ? LEFT : '') + fit(t, width[i]));
  const full = texts.map((t) => drum(t).join(''));   // each row's whole text, uncut (for scrolling)
  return {
    cols: COLS, logo: (profile.logo && f.logo) || null, colour: f.colour, block: profile.logo, rows,
    tint, ink, frame: f.alert || null,
    full, width, over: full.map((t, i) => [...t].length > width[i]),
  };
}
