// Builds data/routes/<airline>.json from Virtual Radar Server's standing data (github.com/vradarserver/standing-data, CC0): every
// flight number's whole day of stops, which the page judges leg by leg. Run it now and then (the data changes daily):
//   node tools/routes.mjs            (downloads the repository's zip; needs curl and unzip)
//   node tools/routes.mjs <dir>      (an already unpacked standing-data-main folder)
// Each file: {a: {code: [code, name, city, lat, lon]}, r: {flight number: "code-code-..."}}; code the IATA code, else the ICAO one.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'routes');
let src = process.argv[2];
if (!src) {
  const tmp = mkdtempSync(join(tmpdir(), 'standing-'));
  execFileSync('curl', ['-sSL', '-m', '120', '-o', join(tmp, 'sd.zip'), 'https://github.com/vradarserver/standing-data/archive/refs/heads/main.zip']);
  execFileSync('unzip', ['-q', join(tmp, 'sd.zip'), 'standing-data-main/routes/*', 'standing-data-main/airports/*', '-d', tmp]);
  src = join(tmp, 'standing-data-main');
}
const csv = (f) => readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/).slice(1).filter(Boolean);
// a CSV line's fields (names may be quoted, with commas inside)
const fields = (l) => { const o = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o; };
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.csv') ? [join(d, e.name)] : []));

const AP = new Map();   // ICAO -> [code, name, city, lat, lon]
for (const f of files(join(src, 'airports', 'schema-01'))) for (const l of csv(f)) {
  const [code, name, icao, iata, city, , lat, lon] = fields(l);
  if (Number.isFinite(+lat) && Number.isFinite(+lon) && lat !== '' && lon !== '') AP.set(code || icao, [iata || icao || code, name, city, Math.round(+lat * 1e4) / 1e4, Math.round(+lon * 1e4) / 1e4]);
}
const byAl = new Map();
for (const f of files(join(src, 'routes', 'schema-01'))) for (const l of csv(f)) {
  const [cs, code, , , stops] = fields(l);
  if (!/^[A-Z]{3}$/.test(code) || !cs.startsWith(code) || !stops) continue;
  const pts = stops.split('-').map((c) => AP.get(c));
  if (pts.length < 2 || pts.some((p) => !p)) continue;
  if (!byAl.has(code)) byAl.set(code, { a: {}, r: {} });
  const o = byAl.get(code);
  for (const p of pts) o.a[p[0]] = p;
  o.r[cs.slice(3)] = pts.map((p) => p[0]).join('-');
}
if (existsSync(OUT)) rmSync(OUT, { recursive: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const [code, o] of byAl) { const s = JSON.stringify(o); bytes += s.length; writeFileSync(join(OUT, code + '.json'), s); }
writeFileSync(join(OUT, 'index.json'), JSON.stringify([...byAl.keys()].sort()));
console.log(`${byAl.size} airlines, ${[...byAl.values()].reduce((n, o) => n + Object.keys(o.r).length, 0)} flight numbers, ${(bytes / 1e6).toFixed(1)} MB`);
