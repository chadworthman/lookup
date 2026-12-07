// Run by hand: node tools/build-data.mjs   (outputs in data/ are committed)
// Fetches airlines (OpenFlights) and airports (OurAirports), and tidies the
// hand-kept tables. The page never calls these sources at runtime.
import { readFileSync, writeFileSync, statSync } from 'node:fs';

const OUT = new URL('../data/', import.meta.url);
const AIRLINES = 'https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat';
const AIRPORTS = 'https://davidmegginson.github.io/ourairports-data/airports.csv';

// Tiny CSV line parser: handles quoted fields with commas and "" escapes.
function parseLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
const fetchText = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.text();
};
// Letters NFD can't split into base + accent, mapped by hand.
const MAP = { 'ø': 'o', 'Ø': 'O', 'ı': 'i', 'İ': 'I', 'ł': 'l', 'Ł': 'L', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'ß': 'ss', 'đ': 'd', 'Đ': 'D', 'ħ': 'h' };
const ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/./gu, (c) => MAP[c] ?? c).replace(/[^\x20-\x7e]/g, '').trim();
const write = (name, text) => writeFileSync(new URL(name, OUT), text);
const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
// One entry per line so diffs of hand-edited tables stay readable.
const lines = (o) => '{\n' + Object.entries(o).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n';

// types.json is a hand-kept table (no public ICAO list has short names that
// fit a flap board); we only validate and sort it.
const types = JSON.parse(readFileSync(new URL('types.json', OUT), 'utf8'));
for (const [k, v] of Object.entries(types)) if (v.length > 12) throw new Error(`types.json ${k}: "${v}" is over 12 chars`);
write('types.json', lines(sortObj(types)));

// airlines.dat: id,name,alias,IATA,ICAO,callsign,country,active
// Active only, both codes present. First entry wins if an IATA code repeats.
const airlines = {};
for (const l of (await fetchText(AIRLINES)).split('\n')) {
  if (!l.trim()) continue;
  const f = parseLine(l);
  if (f[7] !== 'Y' || !/^[A-Z0-9]{2}$/.test(f[3]) || !/^[A-Z]{3}$/.test(f[4])) continue;
  if (!(f[3] in airlines)) airlines[f[3]] = f[4];
}
// OpenFlights lists a few dead or duplicate carriers first; pin the ones we rely on.
// Regionals' current ICAO codes too, so "ROU1889" reads RV1889 and "ENY3575" MQ3575.
Object.assign(airlines, { AC: 'ACA', WS: 'WJA', PB: 'PVL', F8: 'FLE',
  RV: 'ROU', MQ: 'ENY', OH: 'JIA', '9E': 'EDV', YX: 'RPA', PT: 'PDT', WG: 'SWG' });
// A pinned ICAO must map back to its pinned IATA: drop other (stale) codes for it (RW→RPA, PI→PDT).
const pinned = { RV: 'ROU', MQ: 'ENY', OH: 'JIA', '9E': 'EDV', YX: 'RPA', PT: 'PDT', WG: 'SWG', AC: 'ACA', WS: 'WJA', PB: 'PVL', F8: 'FLE' };
for (const [k, v] of Object.entries(airlines)) if (Object.values(pinned).includes(v) && pinned[k] !== v) delete airlines[k];
write('airlines.json', lines(sortObj(airlines)));

// airline-icao.json: ICAO code -> airline name, for the airlines above, so a card whose route isn't
// known still names its airline from the callsign ("UAL510" -> "United Airlines"). Loaded lazily.
const used = new Set(Object.values(airlines)), icaoNames = {};
for (const l of (await fetchText(AIRLINES)).split('\n')) {
  if (!l.trim()) continue;
  const f = parseLine(l);
  if (f[7] === 'Y' && used.has(f[4]) && !(f[4] in icaoNames)) icaoNames[f[4]] = ascii(f[1]);
}
write('airline-icao.json', JSON.stringify(sortObj(icaoNames)) + '\n');

// airports.csv: keep scheduled service with an IATA code. Short name is
// the municipality (see shortPlace in js/names.js), so store [lat, lon, name].
const csv = (await fetchText(AIRPORTS)).split('\n');
const head = parseLine(csv[0]);
const col = (n) => head.indexOf(n);
const airports = {};
for (const l of csv.slice(1)) {
  if (!l.trim()) continue;
  const f = parseLine(l);
  const iata = f[col('iata_code')];
  if (f[col('scheduled_service')] !== 'yes' || !/^[A-Z]{3}$/.test(iata)) continue;
  const type = f[col('type')];
  if (type !== 'large_airport' && type !== 'medium_airport' && type !== 'small_airport') continue;
  // Plain ASCII: flap drums only carry A-Z and 0-9.
  const name = ascii(f[col('municipality')] || f[col('name')]);
  airports[iata] = [+(+f[col('latitude_deg')]).toFixed(4), +(+f[col('longitude_deg')]).toFixed(4), name];
}
write('airports.json', '{\n' + Object.entries(sortObj(airports)).map(([k, v]) => JSON.stringify(k) + ':' + JSON.stringify(v)).join(',\n') + '\n}\n');

for (const f of ['types', 'airlines', 'airports', 'places', 'colours']) {
  console.log(f.padEnd(9), String(statSync(new URL(`${f}.json`, OUT)).size).padStart(8), 'bytes');
}
