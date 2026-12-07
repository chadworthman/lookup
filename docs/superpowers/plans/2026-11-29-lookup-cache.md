# lookup-cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Spacefast Zero capsule that fetches nearby aircraft, routes and followed flights from open ADS-B sources once for everyone and answers the lookup page with small trimmed JSON.

**Architecture:** Same shape as `~/claude-projects/ixtop-cache`: pure rules and parsers as plain ES modules in `server/lib/` (tested with `node --test`), wired into tables and endpoints in `server/index.ts`. Every request makes **at most one** upstream fetch. Answers carry their age and are never blank: at the cap or on upstream failure, the last stored answer is served.

**Tech Stack:** `@spacefast/zero` 0.5.0 (as ixtop-cache), TypeScript entry only, ES modules, Node built-in test runner, `sf` CLI 0.10.

**Spec:** `/Users/chadw/claude-projects/lookup/docs/design.md` (section "The cache Space"). The page plan (`2026-11-29-lookup-page.md`) consumes this API.

## Global Constraints

- Repo: `/Users/chadw/claude-projects/lookup-cache` (new git repo, beside ixtop-cache). Space name `lookup-cache`. Publishing only when Chad asks.
- Allowed Origins: `https://lookup.space.fast`, plus a localhost Origin only for a request to a local address (ixtop-cache's `okOrigin` rule, copied).
- Upstream allowlist only: `api.adsb.lol`, `opendata.adsb.fi`, `api.adsbdb.com`. User-Agent: `lookup-cache (+https://lookup.space.fast/)`. Nothing about the visitor is sent upstream or stored.
- **One upstream fetch per request**, at most (wxtop-cache saw silent 504s at ~1.5–2 s with several).
- No commas in any query string the page sends (cell key uses `_`: `47.75_-52.75`; lists use `~`).
- Cells: 0.5° grid, cell centre at `.25`/`.75`; upstream radius **110 nm** (covers 150 km from anywhere in the cell).
- Lifetimes: cell 60 s (30 s when `fs=1`), stretched by load (Task 3); followed flight 60 s; route 7 days; unknown route 1 day.
- Upstream cap: **3,000 trips per UTC hour** (`meter`), counting every source.
- Upstream timeout 4 s. Answers with `cache-control: public, max-age=<seconds until exp, min 5>`.
- Tables can't be removed once published: only the tables listed in Task 4.
- adsb.fi: fallback only, never more than 1 request/s (module-memory gate).

## Review Focus

1. **A cell nobody has asked for yet, while upstream is down** → `/api/near` answers `{a:[], err:"…", age:null}` with 200, not a 500 (Task 4 test `near: cold cell + upstream failure`).
2. **Malformed or hostile `cell`/`cs`/`hex` params** (`cell=999,1`, `cell=47.6_-52.7`, `cs=<script>`, 50 callsigns) → 400, and nothing fetched upstream (Task 1 `parseCell`, Task 2 `cleanCs`/`cleanHex` tests).
3. **The cap is reached mid-hour** → stale answers served with their age, no upstream trip, `capped:true` in the answer (Task 3 `capReached`, Task 4 `near: capped serves stale`).
4. **adsb.lol answers 429 or garbage** → that request serves stale; the next stale request goes to adsb.fi; adsb.lol retried after 5 min (Task 3 `pickSource` tests).
5. **A busy cell's answer exceeds one row** (~250 aircraft over a hub) → stored in 24,000-char parts and reassembled (Task 4 uses ixtop's `chunk`/`assemble`; Task 2 test `trimAircraft: 300 aircraft round-trip`).

---

### Task 1: Repo scaffold, Origin rule and cells

**Files:**
- Create: `package.json`, `sf.jsonc`, `tsconfig.json`, `.gitignore`, `client/index.tsx`, `server/lib/geo.js`, `server/lib/store.js`, `test/geo.test.js`, `test/store.test.js`
- Copy from ixtop-cache and adapt: `package.json` (name `lookup-cache`), `tsconfig.json`, `client/index.tsx` (empty stub), `.github/workflows/check.yml` (tests + type-check, deploys nothing), `server/lib/store.js` (keep `okOrigin` with `ORIGINS=['https://lookup.space.fast']`, `chunk`, `PART`, `assemble`; drop the rest)

**Interfaces:**
- Produces: `parseCell(s: string) -> {lat:number, lon:number, key:string} | null`, `RADIUS_NM = 110`, `CELL = 0.5` in `geo.js`; `okOrigin(o, host) -> boolean`, `chunk(body) -> string[]`, `assemble(rows) -> object` in `store.js`.

- [ ] **Step 1:** `git init` in `/Users/chadw/claude-projects/lookup-cache`, copy the files above, `npm install`. `sf.jsonc`: `{ "name": "lookup-cache", "runtime": { "kind": "zero", "server": "server/index.ts", "client": "client/index.tsx" } }` (no crons).
- [ ] **Step 2: Write failing tests** in `test/geo.test.js`:

```js
test('parseCell accepts cell centres only', () => {
  assert.deepEqual(parseCell('47.75_-52.75'), { lat: 47.75, lon: -52.75, key: '47.75_-52.75' });
  assert.deepEqual(parseCell('-33.25_151.25'), { lat: -33.25, lon: 151.25, key: '-33.25_151.25' });
  for (const bad of ['47.6_-52.7', '999.25_1.25', '47.75', '', 'a_b', '47.75_-180.75', '90.25_0.25']) assert.equal(parseCell(bad), null);
});
test('radius covers 150 km from any point in the cell', () => {
  // worst case: cell corner at the equator, ~39.3 km from centre
  assert.ok(RADIUS_NM * 1.852 >= 150 + 39.3);
});
```

and in `test/store.test.js`: `okOrigin('https://lookup.space.fast','x') === true`, `okOrigin('https://evil.example','x') === false`, `okOrigin('http://localhost:8785','127.0.0.1:4193') === true`, `okOrigin('http://localhost:8785','lookup-cache.space.fast') === false`; plus ixtop's existing `chunk` test.
- [ ] **Step 3:** Run `node --test 'test/**/*.test.js'` → FAIL (parseCell not defined).
- [ ] **Step 4:** Implement `parseCell` in `server/lib/geo.js`: split on `_`, two finite numbers, `|lat| < 90`, `|lon| < 180`, each `(x*4) mod 2 === 1` (i.e. ends in .25/.75), key re-printed from the numbers.
- [ ] **Step 5:** Run tests → PASS. Commit `feat: scaffold, origin rule, cells`.

### Task 2: Parsers (aircraft, routes, params) with real fixtures

**Files:**
- Create: `server/lib/parse.js`, `test/parse.test.js`, `test/fixtures/adsblol-point.json`, `test/fixtures/adsbfi-point.json`, `test/fixtures/adsblol-callsign.json`, `test/fixtures/adsbdb-route.json`, `test/fixtures/adsbdb-unknown.json`

**Interfaces:**
- Produces in `parse.js`:
  - `trimAircraft(json) -> Ac[]` where `Ac = [hex, cs, lat, lon, alt, gs, vr, trk, type, reg, gnd, seen]` (arrays, not objects, to keep answers small). Accepts `json.ac` (adsb.lol, adsb.fi callsign/hex) or `json.aircraft` (adsb.fi point). `cs` trimmed (`"PVL7681 "` → `"PVL7681"`), `alt` = `alt_baro` (number) with `"ground"` → `0` and `gnd=1`, `vr` = `baro_rate ?? geom_rate ?? 0`, `lat/lon` rounded to 4 dp, `gs`/`trk` to integers, `seen` = `seen_pos ?? seen` rounded to 1 dp. Aircraft without `lat`/`lon` dropped.
  - `parseRoute(json) -> Route | null | 'unknown'` where `Route = { al:[name, icao, iata], o:[iata, name, municipality, lat, lon], d:[iata, name, municipality, lat, lon] }`; `{"response":"unknown callsign"}` → `'unknown'`; anything unrecognised → `null` (a failure, not an unknown).
  - `cleanCs(s) -> string | null` (`/^[A-Z0-9]{2,8}$/` after upper-casing and trimming), `cleanHex(s) -> string | null` (`/^~?[0-9a-f]{6}$/`), `cleanList(s, fn, max=10) -> string[] | null` (a `~`-separated list, each cleaned, null if any bad or more than max). **`~`, not commas:** Spacefast's edge rate-limits query strings with 5+ commas to ~1 req/s (wxtop's docs/cache-investigation-2026-11-18.md).

- [ ] **Step 1:** Save fixtures from real answers (read-only GETs): `curl -s 'https://api.adsb.lol/v2/point/47.75/-52.75/110'`, `curl -s 'https://opendata.adsb.fi/api/v2/lat/47.75/lon/-52.75/dist/110'`, `curl -s 'https://api.adsb.lol/v2/callsign/<a callsign from the point fixture>'`, `curl -s 'https://api.adsbdb.com/v0/callsign/ACA858'`, `curl -s 'https://api.adsbdb.com/v0/callsign/ZZZ9999'`.
- [ ] **Step 2: Write failing tests:**

```js
test('trimAircraft: both sources, arrays, cleaned', () => {
  const a = trimAircraft(lol), b = trimAircraft(fi);
  assert.ok(a.length > 0 && b.length > 0);
  for (const x of [...a, ...b]) { assert.equal(x.length, 12); assert.match(x[0], /^~?[0-9a-f]{6}$/); assert.equal(x[1], x[1].trim()); }
  assert.deepEqual(trimAircraft({ ac: [{ hex: 'abc123', alt_baro: 'ground', lat: 1, lon: 2 }] })[0].slice(0, 5), ['abc123', '', 1, 2, 0]);
  assert.equal(trimAircraft({ ac: [{ hex: 'abc123' }] }).length, 0);
});
test('trimAircraft: 300 aircraft round-trip through chunk/assemble', () => { /* build 300 synthetic, JSON → chunk → rows → assemble, deepEqual */ });
test('parseRoute: known, unknown, garbage', () => {
  const r = parseRoute(route);
  assert.deepEqual(r.al, ['Air Canada', 'ACA', 'AC']);
  assert.deepEqual(r.o.slice(0, 3), ['YYZ', 'Lester B. Pearson International Airport', 'Toronto']);
  assert.equal(r.d[0], 'LHR');
  assert.equal(parseRoute(unknown), 'unknown');
  assert.equal(parseRoute({ x: 1 }), null);
});
test('param cleaning', () => {
  assert.equal(cleanCs(' aca858 '), 'ACA858'); assert.equal(cleanCs('<script>'), null);
  assert.equal(cleanHex('C06CE8'), 'c06ce8'); assert.equal(cleanHex('zz'), null);
  assert.deepEqual(cleanList('ACA858~WJA445', cleanCs), ['ACA858', 'WJA445']);
  assert.equal(cleanList(Array(11).fill('ACA1').join('~'), cleanCs), null);
});
```

- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement. **Step 5:** Run → PASS. Commit `feat: aircraft and route parsers`.

### Task 3: Rules (lifetimes, cap, source choice, what to refresh)

**Files:**
- Create: `server/lib/rules.js`, `test/rules.test.js`

**Interfaces:**
- Produces in `rules.js`:
  - `CAP = 3000`, `ROUTE_TTL = 7*86400e3`, `UNKNOWN_TTL = 86400e3`, `FLIGHT_TTL = 60e3`, `DOWN_FOR = 300e3`.
  - `cellTtl(activeCells: number, fs: boolean) -> ms` = `max(fs ? 30e3 : 60e3, ceil(activeCells * 3600 / (0.8 * CAP)) * 1000)`.
  - `capReached(used: number) -> boolean` (`used >= CAP`).
  - `pickSource(now, down: {lol?:number, fi?:number}, fiLast: number) -> 'lol' | 'fi' | null`: `'lol'` unless `down.lol > now - DOWN_FOR`; then `'fi'` if not down and `now - fiLast >= 1000`; else `null` (serve stale).
  - `isBad(status, body) -> boolean`: status ≥ 400, or 200 with a body `trimAircraft`/`parseRoute` can't read.
  - `ageOf(at, now) -> number | null` (seconds, null when never fetched).
  - `oneStale(keys: string[], rows: {k, exp}[], now) -> string | null`: the first key (in the page's order) with no row or `exp <= now`.

- [ ] **Step 1: Write failing tests:**

```js
test('cellTtl', () => {
  assert.equal(cellTtl(1, false), 60e3); assert.equal(cellTtl(1, true), 30e3);
  assert.equal(cellTtl(40, false), 60e3); assert.equal(cellTtl(100, false), 150e3); assert.equal(cellTtl(100, true), 150e3);
});
test('at the cap no trip', () => { assert.equal(capReached(2999), false); assert.equal(capReached(3000), true); });
test('pickSource falls back and rate-gates adsb.fi', () => {
  const now = 1e12;
  assert.equal(pickSource(now, {}, 0), 'lol');
  assert.equal(pickSource(now, { lol: now - 1000 }, now - 2000), 'fi');
  assert.equal(pickSource(now, { lol: now - 1000 }, now - 500), null);
  assert.equal(pickSource(now, { lol: now - 1000, fi: now - 1000 }, 0), null);
  assert.equal(pickSource(now, { lol: now - 301e3 }, 0), 'lol');
});
test('oneStale keeps the page order', () => {
  assert.equal(oneStale(['a', 'b', 'c'], [{ k: 'a', exp: 9 }, { k: 'b', exp: 1 }], 5), 'b');
  assert.equal(oneStale(['a'], [{ k: 'a', exp: 9 }], 5), null);
});
```

- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. Commit `feat: lifetimes, cap and source rules`.

### Task 4: The capsule: tables and endpoints

**Files:**
- Create: `server/index.ts`, `server/lib/fetch.js` (one guarded upstream GET), `test/fetch.test.js`, `tools/dev.sh`, `tools/devcache.js` (copy ixtop's, ports below)

**Interfaces:**
- Consumes: everything from Tasks 1–3.
- Produces (the page plan depends on these exact shapes; all JSON, all Origin-locked, CORS for the allowed Origin):
  - `GET /api/near?cell=<key>[&fs=1]` → `{v:1, at, age, capped, err, a: Ac[], r: {<cs>: Route|0}, miss: string[]}`. `r` holds stored routes for this cell's callsigns (`0` = known unknown); `miss` lists callsigns with no stored route. 400 on a bad cell.
  - `GET /api/routes?cs=<cs>` → `{v:1, cs, r: Route|0|null}` (null = lookup failed, try later). Fetches adsbdb only if not stored and the cap allows.
  - `GET /api/flight?cs=A~B&hex=h1~h2` → `{v:1, f: {"cs:ACA858": {at, age, ac: Ac|null, r: Route|0|null}, "hex:c06ce8": {...}}, stale: string[]}`; refreshes at most one stale key (`oneStale`, callsigns first then hexes) via adsb.lol `/v2/callsign/` or `/v2/hex/`; when several aircraft match a callsign, the most recently seen.
  - `GET /api/report` → `{v:1, at, hour:{trips, hits, misses, upErr, msAvg}, cells:{active, top:[[key,hits]]}, errs:[{t,src,st,msg}]}` (last 50 errors).
  - `GET /api/stats` → `{v:1}` for anyone (version check after publish).
- Tables (string columns, ixtop conventions; **only these**):
  - `cells {k, i, n, body, at, exp, err}` index `by_k`, `by_at`
  - `routes {cs, body, exp}` index `by_cs`, `by_exp`
  - `flights {k, body, at, exp}` index `by_k`
  - `meter {k, n, exp}` index `by_k`, `by_exp` (keys `all:<hour>`, `hit:<hour>`, `miss:<hour>`, `err:<hour>`, `ms:<hour>`)
  - `errs {t, src, st, msg, exp}` index `by_exp` (2 days, 200 max)
- Module memory (not the database; a rollback can't undo it): `DOWN = {lol?, fi?}`, `FI_LAST = 0`, `TRIED = {}` (key → ms, skip a key tried < 60 s ago).
- `fetchUp(url, now) -> {ok, status, json, ms}` in `fetch.js`: 4 s abort, allowlisted host check (throws on any other host), the User-Agent, 2 MB body cap.

- [ ] **Step 1: Failing tests** in `test/fetch.test.js`: `fetchUp('https://example.com/x')` rejects with `not allowed`; with a stubbed global `fetch` returning 429, `{ok:false, status:429}`; a stub that never resolves gives `{ok:false, status:0}` after the timeout (use a 50 ms timeout parameter for the test).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `fetch.js`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Write `server/index.ts`. `/api/near` order: validate → read cell rows → if fresh, answer (count `hit`) → else if `capReached` or `pickSource` is null or `TRIED` blocks, answer stale with `capped`/`err` (count `miss`) → else set `TRIED`, fetch one source, on success replace rows (`chunk`) with `exp = now + cellTtl(active, fs)` where `active` = cells rows with `at` in the last hour, count `all`; on failure set `DOWN[src]`, log to `errs`, answer stale. Attach stored routes for the answer's callsigns (one `routes` read per callsign, `by_cs`). Same pattern for `/api/routes` and `/api/flight`. Housekeeping per request: delete ≤ 10 expired `meter`/`errs`/`routes` rows (ixtop style).
- [ ] **Step 6:** `tools/dev.sh`: `sf dev --no-json --port 4193 --watch --state-backend sqlite`, devcache on `8786` (ports off ixtop's and wxtop's). Run it, then verify against the live sources:
  - `curl -s -H 'Origin: http://localhost:8785' 'localhost:8786/api/near?cell=47.75_-52.75'` → `a` non-empty, `age` 0, `miss` lists callsigns.
  - Same again within 60 s → `age` > 0, report `hits` +1, no new trip.
  - `curl … '/api/near?cell=47.6_-52.7'` → 400. `curl -H 'Origin: https://evil.example' …` → 403.
  - `curl … '/api/routes?cs=<a miss>'` → `r` an object or `0`; second call answers from the table (no trip in report).
  - `curl … '/api/flight?cs=<a callsign seen>'` → `f["cs:…"].ac` set.
  - Each request under 2 s in `devcache.log`.
- [ ] **Step 7:** Review-focus tests as a script `test/live.sh` (documented, run by hand, not CI): cold cell with adsb.lol blocked (temporarily point `lol` at an unroutable host via env `LOOKUP_LOL_BASE`) → 200 `{a:[], err}`; set `CAP` override env `LOOKUP_CAP=1` → second cell answers `capped:true` with no trip.
- [ ] **Step 8:** `npx tsc --noEmit -p .` clean, `node --test 'test/**/*.test.js'` PASS. Commit `feat: capsule endpoints and tables`.

### Task 5: README and publish checklist

**Files:**
- Create: `README.md`

- [ ] **Step 1:** Write the README in ixtop-cache's style: what it fetches (table of sources, lifetimes), endpoints (exact shapes from Task 4), tables (and that they can't be removed), one-fetch-per-request rule and why, running it (`tools/dev.sh`), credits (adsb.lol ODbL, adsb.fi, adsbdb).
- [ ] **Step 2:** Add the **publish checklist** (Chad publishes): (1) module memory kept between requests? Hit `/api/near` for a cell with adsb.lol forced down and confirm in the runtime log that it isn't fetched again within 5 min; (2) `/api/report` after an hour: trips vs cap, hit ratio; (3) does Spacefast's edge honour `cache-control: public` on capsule answers (two quick identical requests, compare `x-spacefast-*` headers / logs); (4) set a usage budget on the Space before announcing.
- [ ] **Step 3:** Commit `docs: README and publish checklist`.

### Task 6: Aircraft records (`/api/aircraft`)  — added 2026-11-29 (Chad: aircraft photo pop-over)

**Files:** Modify `server/index.ts`, `server/lib/parse.js` (+ `parseAircraft`), `server/lib/rules.js` (`AIRCRAFT_TTL = 30 days`, unknown 7 days), tests, README.

- [ ] `parseAircraft(json) -> {reg, type, icaoType, maker, owner, photo, thumb} | 'unknown' | null` from adsbdb `/v0/aircraft/<hex>` (`{"response":"unknown aircraft"}` → 'unknown'); fixtures saved from real answers (e.g. 4ca7b5, C-FTJP) and an unknown.
- [ ] New table `aircraft {hex, body, at, exp}` index `by_hex`, `by_exp` (adding a table to the published capsule is allowed; never remove one). `GET /api/aircraft?hex=<hex>` → `{v:1, hex, a: Aircraft|0|null}`: stored → answer; else at most one adsbdb fetch (adsbdb back-off and the cold 60% cap share apply), store, answer; `cache-control: public, max-age` until exp; Origin rule as the others. Housekeeping deletes ≤10 expired rows on misses.
- [ ] Only https photo URLs on `airport-data.com` hosts are passed through (anything else → null) so the page never loads arbitrary hosts.
- [ ] Tests, `tsc`, live check through devcache, README endpoint + table. Commit `feat: aircraft records for the photo pop-over`.

### Task 7: Emergency and diversion fields — added 2026-11-29 (Chad)

- [ ] Append to the `Ac` array (at the END, so existing clients keep working): `sq` (squawk string or ''), `em` (ADS-B
  `emergency` value or '' when 'none'/absent), `navAlt` (nav_altitude_mcp ?? nav_altitude_fms, number or null). Update
  `trimAircraft` + tests (real fixtures include these fields), README shape. No other change. Commit `feat: squawk, emergency and selected altitude`.

### Task 8: Clean callsigns + emitter category — added 2026-11-29 (Chad, LHR board full of vehicles)

- [ ] `trimAircraft`: a callsign made only of `@`, `0` or spaces is '' (transponders send `@@@@@@@@` / `00000000` for unset).
- [ ] Append `cat` at index 15: readsb `category` ("A0".."C7", validated `/^[A-C][0-7]$/`, else ''). Append-only; README shape.
- [ ] Tests (real LHR fixture with TWR/LEADER/@@@@ entries saved from `/v2/point/51.25/-0.25/110`). Commit `feat: clean unset callsigns; emitter category`.

### Task 9: Lock down — added 2026-11-30 (Chad: "add the rate limit, lock it down")

Spacefast has no configurable rate-limit rule (traffic rules only block/challenge), so: edge firewall rules in `sf.jsonc` + a per-client upstream budget in the capsule.
- [ ] **Edge firewall** (`sf.jsonc` `firewall`, validated with `validateSpaceTrafficRules` / `sf rules validate` before commit): (1) block 403 any `/api/*` path except `/api/stats` when the `origin` header doesn't exist; (2) block 403 `/api/*` (except `/api/stats`) when the user-agent is missing or starts with curl, Wget, python-requests, Python-urllib, aiohttp, Go-http-client, okhttp, axios, node-fetch, undici, Java, libwww-perl, Scrapy, PostmanRuntime, HTTPie. Document both in the README; `test/live.sh` and any local probes send a browser UA and Origin (local dev has no edge, but keep them realistic).
- [ ] **Per-client budget**: find which request header carries the client IP in production (check `x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`, `true-client-ip`, `forwarded` — verify in production via a TEMPORARY `/api/stats` field listing only the header NAMES present (never values), deploy, read, then remove it in the same task). Key = `ctx.crypto.sha256(ip + daily salt)` truncated (never store raw IPs). Count only requests that would make an upstream trip (cold/refresh cell fetch, /api/routes miss, /api/flight miss, /api/aircraft miss): budget 20 per client per 10 minutes (meter row `ipb:<hash>:<10-min bucket>`, pruned by housekeep). Over budget: no upstream trip — serve what's cached (stale cell / r:null) with `limited: true` and a `retry-after`-like `retryIn` seconds; never a hard error for cached data. If no IP header exists, skip the budget and say so in the README (firewall + hourly cap remain). Pure rules in `server/lib/rules.js` (`budgetKey`, `overBudget`) with tests. `/api/report` gains `hour.limited` (count of refused trips).
- [ ] Commit `feat: edge firewall and per-client upstream budget`.

### Task 10: Position-checked routes from adsb.lol — added 2026-11-30 (Chad: ROU1994 shown YYZ-GCM, really YUL-YYT)

adsbdb returns stale routes for reused flight numbers. adsb.lol's routeset (`POST https://api.adsb.lol/api/0/routeset`, body `{"planes":[{"callsign":"ROU1994","lat":47.6,"lng":-52.7}]}`) answers from the VRS standing-data route DB with a `plausible` flag against the position. Verify the live shape first (save a real fixture).
- [ ] `/api/routes?cs=` gains optional `lat`/`lon` (rounded to 1 decimal; the aircraft's position, not the visitor's). With a position: ask adsb.lol routeset first (counted against the cap, one trip per request as now); use it when `plausible`; else adsbdb as today. Store the source and `plausible` with the route.
- [ ] Routes flagged by the page as not fitting (`/api/routes?cs=&stale=1`) are re-asked if older than 1 day (not 7). Cell refresh keeps reading stored routes (no new trips there).
- [ ] Page: model asks `/api/routes` with the plane's position for routes it lacks or that `fitRoute` marks misfit (once per callsign per hour). Tests both sides. Commit `feat: position-checked routes from adsb.lol`.
