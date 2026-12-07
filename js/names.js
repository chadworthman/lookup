// Turns raw codes into the short, board-friendly words the page displays.

const MAX_PLACE = 21;   // widest place name the boards show

// Short airport name: hand-kept override, else municipality (+ " Intl" for
// international airports when it still fits), cut to the board width.
export function shortPlace(iata, name, municipality, places) {
  if (places && places[iata]) return places[iata].slice(0, MAX_PLACE);
  // accents dropped: neither board has "é" ("Montréal" -> "Montreal")
  const base = (municipality || name || iata || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const intl = / International /i.test(` ${name} `) ? `${base} Intl` : base;
  return (intl.length <= MAX_PLACE ? intl : base).slice(0, MAX_PLACE).trim();
}

// Reverse lookup (ICAO -> IATA), built once per airlines table.
const reverse = new WeakMap();
function icaoToIata(airlines) {
  let r = reverse.get(airlines);
  if (!r) {
    r = {};
    for (const [iata, icao] of Object.entries(airlines)) if (!(icao in r)) r[icao] = iata;
    reverse.set(airlines, r);
  }
  return r;
}

// What a person types ("ac 858", "ACA858", "PB1902") -> ICAO callsign
// ("ACA858"), which is what the aircraft actually transmits. null if unknown.
export function toCallsign(input, airlines) {
  const s = String(input || '').toUpperCase().replace(/[\s-]+/g, '');
  if (/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(s)) return s;            // already ICAO form
  const m = s.match(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/);         // IATA form
  if (m && airlines[m[1]]) return airlines[m[1]] + m[2];
  return null;
}

// ICAO callsign -> the flight number people know ("WJA445" -> "WS445").
// Anything that isn't airline+number (private tails, "CGKJW") is left alone.
export function toFlightNo(cs, airlines) {
  const m = String(cs || '').match(/^([A-Z]{3})(\d{1,4}[A-Z]?)$/);
  const iata = m && icaoToIata(airlines)[m[1]];
  return iata ? iata + m[2] : cs;
}

// ICAO type designator -> short name; unknown types show their code.
export function typeName(code, types) {
  return types[code] || code;
}
