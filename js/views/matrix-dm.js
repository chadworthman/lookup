// Matrix display model: lays a model Flight out on the dot panel: 128x64 everywhere, like a real HUB75 panel (Chad,
// 2026-11-30): the board, Single and the full-screen card differ only in how big the dots are drawn. Pure. It only places, truncates and
// picks a colour per line; every word comes from the Flight as the model
// wrote it ("views don't interpret"). Which lines and bottom-row kinds show
// is card.js, shared with the flap.
import { DEFAULT_PREFS } from '../prefs.js';
import { cardLines, bottomRow, zoomRows, lineColour } from './card.js';

// the sizes the views ask for, all the one 128x64 panel
export const PANEL = { board: [128, 64], zoom: [128, 64], tall: [128, 64] };   // dots across, down
const LOGO_X = 35;   // text right of the 30-dot logo starts here
// [x, y, chars] of the text slots: three beside the logo, then two full width, then the bottom row at y 55
const YS = { board: [2, 12, 22, 34, 44, 55] };
function slots(size, logo) {
  const [W] = PANEL[size], side = Math.floor((W - LOGO_X) / 6), full = Math.floor(W / 6);
  const ys = YS[size] || YS.board;
  return ys.map((y, i) => (i < 3 && logo ? [LOGO_X, y, side] : [1, y, full]));
}

const cut = (s, n) => String(s || '').slice(0, n);

// size: 'board' (the grid's cards), 'zoom' (the one full-screen card) or 'tall' (zoom's rows on a portrait panel)
export function matrixLayout(f, phase = 0, profile = DEFAULT_PREFS.board, size = 'board') {
  if (!PANEL[size]) size = 'board';
  const zoom = size !== 'board';
  const at = slots(size, profile.logo);
  // six rows, the board's: the zoomed card's own profile (its lines and bottom kinds), laid out as a board card
  const lines = at.length > 6 ? zoomRows(f, phase, profile, at.length) : [...cardLines(f, profile), bottomRow(f, phase, profile)];
  const last = lines.length - 1;
  const runs = at.map(([x, y, n], i) => {
    const { kind, text: full } = lines[i];
    // the board's bottom row is coloured by kind; its lines above by role
    // an alert colours the message line: red for an emergency, amber for a diversion
    const colour = lineColour(kind, f, i, last, zoom);
    // `full`: the whole text, uncut; `over`: it doesn't fit its n chars, so it scrolls
    return { text: cut(full, n), full, n, over: full.length > n, x, y, colour };
  });
  const [W] = PANEL[size];
  return {
    logo: (profile.logo && f.logo) || null,
    // No logo: the dotted ring shows the model's ringText (logo off: nothing there).
    ring: profile.logo && !f.logo ? cut(f.ringText, 3) : null,
    runs,
    frame: f.alert || null,   // the panel's frame colour: the model's alert
    bar: profile.bar && typeof f.progress === 'number' ? { x0: profile.logo ? LOGO_X : 1, x1: W - 2, y: 31, p: f.progress } : null,
  };
}
