// Run by hand: node tools/runways.mjs   (its output, data/runways/, is committed)
// Every open runway at the airports in data/airports.json, from OurAirports (public domain), for the Sky model's Follow.
// Also data/icao/, their four-letter codes (YYT -> CYYT), for LiveATC's pages.
// A file per first letter, so a landing costs a few KB: {"YYT": [[lat, lon, lat, lon, width ft, "10", "28", feet at each end], ...]}
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const OUT = new URL(process.argv[2] ? `file://${process.argv[2]}/` : '../data/runways/', import.meta.url), SRC = 'https://davidmegginson.github.io/ourairports-data/';
const airports = JSON.parse(readFileSync(new URL('../data/airports.json', import.meta.url)));
const rows = (text) => {
  const all = text.split('\n').filter((l) => l.trim()).map((l) => [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"'))), head = all.shift();
  return all.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};
const get = async (f) => { const r = await fetch(SRC + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return rows(await r.text()); };
const [apts, runs] = await Promise.all([get('airports.csv'), get('runways.csv')]);
const code = new Map(apts.filter((a) => airports[a.iata_code] && a.scheduled_service === 'yes').map((a) => [a.ident, a.iata_code])), out = {};
let n = 0;
for (const r of runs) {
  const iata = code.get(r.airport_ident), at = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg];
  if (!iata || r.closed === '1' || at.some((v) => v === '' || !Number.isFinite(+v)) || !/^\d/.test(r.le_ident)) continue;
  ((out[iata[0]] ||= {})[iata] ||= []).push([...at.map((v) => +(+v).toFixed(5)), +r.width_ft > 20 && +r.width_ft <= 400 ? Math.round(+r.width_ft) : 150, r.le_ident, r.he_ident, r.le_elevation_ft === '' ? null : +r.le_elevation_ft, r.he_elevation_ft === '' ? null : +r.he_elevation_ft]); n++;
}
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [k, v] of Object.entries(out)) { const t = JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))); bytes += t.length; writeFileSync(new URL(`${k}.json`, OUT), t); }
if (!process.argv[2]) {   // the airports' ICAO codes
  const ids = {}, dir = new URL('../data/icao/', import.meta.url);
  for (const a of apts) { const c = a.iata_code, id = [a.icao_code, a.gps_code, a.ident].find((v) => /^[A-Z]{4}$/.test(v || '')); if (airports[c] && id && (a.scheduled_service === 'yes' || !ids[c[0]]?.[c])) (ids[c[0]] ||= {})[c] = id; }
  mkdirSync(dir, { recursive: true });
  for (const [k, v] of Object.entries(ids)) writeFileSync(new URL(`${k}.json`, dir), JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))));
}
console.log(`${n} runways, ${Object.values(out).reduce((a, v) => a + Object.keys(v).length, 0)} of ${Object.keys(airports).length} airports, ${Object.keys(out).length} files, ${Math.round(bytes / 1024)} KB`);
