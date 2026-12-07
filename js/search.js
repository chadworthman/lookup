// Airport search for the header box: by IATA code, city or airport name,
// accent- and punctuation-insensitive. Pure. airports.json gives code ->
// [lat, lon, city]; the airport's name is our short name in places.json.

const MAX = 8;
// "St. John's" -> "st johns", "Montréal" -> "montreal"
export const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const index = new WeakMap();   // airports -> [{code, city, name, c, n}]
function entries(airports, places) {
  let e = index.get(airports);
  if (!e) {
    e = Object.entries(airports).map(([code, a]) => {
      const city = a[2] || '', name = places[code] || '';
      return { code, city, name, c: fold(city), n: fold(name) };
    });
    index.set(airports, e);
  }
  return e;
}

// Up to 8 matches, best first: exact code, city prefix, name prefix, code
// prefix, then anywhere in the city or name. Ties: airports we have a name
// for (the bigger ones) first, then by code. {code, label: "YYT · St. John's"}.
export function searchAirports(q, airports, places = {}) {
  const f = fold(q), up = f.replace(/ /g, '').toUpperCase();
  if (!f || !airports) return [];
  const hits = [];
  for (const e of entries(airports, places)) {
    const rank = e.code === up ? 0 : e.c.startsWith(f) ? 1 : e.n.startsWith(f) ? 2
      : up.length < 3 && e.code.startsWith(up) ? 3 : e.c.includes(f) || e.n.includes(f) ? 4 : -1;
    if (rank >= 0) hits.push([rank, e.name ? 0 : 1, e]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || (a[2].code < b[2].code ? -1 : 1));
  return hits.slice(0, MAX).map(([, , e]) => ({ code: e.code, label: `${e.code} · ${e.name || e.city}` }));
}
