// Share links: pure (tested). A view link is the page URL with its airport,
// range, mode, to/from only and layout (toUrl), and a 3D view's angle; a flight link opens that
// flight full screen: ?f=<callsign> for an airline callsign, else ?h=<ICAO
// address> (never a "~" one). Neither ever carries the visitor's location:
// centred on the visitor, the view link has no centre at all.
import { AIRLINE_CS, HEX_RE } from './rules.js';
import { toUrl, camUrl } from './url.js';

// state: the page state; flight: a Flight (cs, hex) for a flight link; base: origin + path.
// null when the flight can't be linked.
export function shareUrl(state, { flight = null, base = '', cam = null } = {}) {
  if (!flight) {
    const { apt, r, mode, only, layout } = state;
    return base + toUrl({ apt, r, mode, only: !!apt && only, layout }) + (cam ? camUrl(cam) : '');
  }
  const q = AIRLINE_CS.test(flight.cs || '') ? `f=${flight.cs}` : HEX_RE.test(flight.hex || '') ? `h=${flight.hex}` : null;
  return q && `${base}?${q}&mode=${state.mode}`;
}
