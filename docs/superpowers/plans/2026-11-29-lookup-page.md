# lookup (page) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The public lookup page: finds you, shows every nearby aircraft (and followed flights anywhere) as a card drawn as an LED dot-matrix panel or a split-flap board.

**Architecture:** As wxtop ("one forecast, three views; views don't interpret"): **one data model** (`js/model.js`) holds everything the cache sent plus the centre and filters, and derives every flight's facts and words. **Each view is a display model on top of it**: a pure function from a model flight to that view's layout (`js/views/matrix-dm.js`, `js/views/flap-dm.js`, tested in node), plus a renderer that only draws that layout. Only the view on screen is mounted. Static site, no build step: `index.html` + plain ES modules. `docs/mockup.html` is the visual and behavioural reference: port from it, don't reinvent.

**Tech Stack:** HTML/CSS, ES modules, Canvas 2D, WebAudio, Node built-in test runner, headless Chrome for screenshots/timing.

**Spec:** `/Users/chadw/claude-projects/lookup/docs/design.md`. Cache API: `docs/superpowers/plans/2026-11-29-lookup-cache.md`, Task 4 "Produces".

## Global Constraints

- Repo: `/Users/chadw/claude-projects/lookup` (git init; Space `lookup`). Publishing only when Chad asks.
- **Views don't interpret.** Anything that decides what a flight is or how it's worded lives in `model.js`. A display model may only lay out, truncate and change case. A view that needs a new fact gets it added to the model.
- **Only the view on screen runs**: the other has no DOM, timers, animation frames or flips. Switching unmounts the old view and mounts the new one from the model's current state.
- No framework, no build step, no runtime dependencies. Keep `js/` under ~60 KB unminified; `airports.json` loaded only when the airport box is used.
- Never send the exact location: only the 0.5° cell key. **No commas in any query string** (Spacefast's edge rate-limits 5+): cell key `47.75_-52.75`, lists joined with `~`.
- Cache base: `https://lookup-cache.space.fast` when served from `lookup.space.fast`, else `http://localhost:8786` (devcache).
- Refresh 60 s (30 s full-screen; 120 s after 10 min without interaction unless full-screen); paused while the tab is hidden.
- Grid min card width: matrix 340 px, flap 470 px (2 per row on a laptop; 4 was unreadable).
- Matrix: 128×64 dots, 5×7 font from the mockup, canvas at devicePixelRatio. Flap: 22×6 tiles, same 2:1 shape as the matrix, ~100 ms per flip step, 6–10 steps, columns ~20 ms apart.
- Copy: terse; Canadian spelling ("favourite"); times `~2h31`; FL above 10,000 ft.
- Colours: page `#353b45` soft mid-tone dark, accent `#ff9b3d`; light theme option; displays always dark. Stats cyan, route/times amber.
- `prefers-reduced-motion`: no type-in, flips or fades.
- Ports: page 8785, devcache 8786, cache sf dev 4193.

## Review Focus

1. **Geolocation denied or slow on first visit** → label "Location blocked · enter an airport", airport box focused; nothing spins forever (Task 6 tests `locate: denied`, `locate: 10 s timeout`).
2. **The cache is down, capped or stale** → flights stay, each shows its age ("2 min ago"); never a blank grid (Task 3 `ingest keeps flights when the answer failed`, `ageText`).
3. **A plane crossing the antimeridian or near a pole** → distance and dead-reckoning stay sane (Task 1 tests across ±180°).
4. **Unknown things**: unknown type code, no logo, route `0`, empty callsign → still renders: code as-is, code-in-ring / colour tiles, "Route unknown", hex shown (Task 3 `flight fallbacks`; Tasks 4–5 display-model tests on the same flight).
5. **150+ aircraft over a hub** → stays responsive: cards beyond the first 60 mount lazily as they scroll into view; a switch to flap under 100 ms (Task 5 perf, Task 6 `IntersectionObserver`).

---

### Task 1: Scaffold and geo

**Files:**
- Create: `index.html` (skeleton), `js/geo.js`, `test/geo.test.js`, `package.json` (`{"type":"module","private":true,"scripts":{"test":"node --test test/"}}`), `.gitignore`, `tools/dev.sh`

**Interfaces:**
- Produces in `geo.js`: `km(lat1, lon1, lat2, lon2) -> number` (haversine, R 6371), `cellOf(lat, lon) -> string` (0.5° cell centre, `"47.75_-52.75"`, matching the cache's `parseCell`), `deadReckon({lat,lon,alt,gs,vr,trk}, dtSec) -> {lat, lon, alt}` (gs kt, vr ft/min, alt floored at 0, lon wrapped to ±180).

- [ ] **Step 1:** `git init`; `tools/dev.sh` serves this folder on 8785 (`python3 -m http.server`) and starts `../lookup-cache/tools/dev.sh` if present.
- [ ] **Step 2: Failing tests:**

```js
test('km', () => {
  assert.ok(Math.abs(km(47.62, -52.75, 43.68, -79.63) - 2120) < 15);   // YYT–YYZ
  assert.ok(Math.abs(km(0, 179.9, 0, -179.9) - 22.2) < 0.5);          // antimeridian
});
test('cellOf', () => {
  assert.equal(cellOf(47.62, -52.75), '47.75_-52.75');
  assert.equal(cellOf(47.5, -53.0), '47.75_-52.75');
  assert.equal(cellOf(-33.9, 151.2), '-33.75_151.25');
});
test('deadReckon', () => {
  const p = deadReckon({ lat: 0, lon: 179.99, alt: 1000, gs: 360, vr: -1200, trk: 90 }, 60);
  assert.ok(p.lon < -179.8);
  assert.equal(p.alt, 0);
  assert.ok(Math.abs(km(0, 179.99, p.lat, p.lon) - 11.1) < 0.2);
});
```

- [ ] **Step 3:** `npm test` → FAIL. **Step 4:** Implement. **Step 5:** PASS. Commit `feat: scaffold and geo`.

### Task 2: Reference data and names

**Files:**
- Create: `tools/build-data.mjs`, `data/types.json`, `data/airlines.json`, `data/airports.json`, `data/places.json`, `data/colours.json`, `js/names.js`, `test/names.test.js`

**Interfaces:**
- Data: `types.json` `{"BCS3":"A220-300","B738":"737-800","DH8D":"Dash 8-400",…}` (≤ 12 chars each); `airlines.json` `{"AC":"ACA","WS":"WJA","PB":"PVL",…}` (IATA → ICAO, active); `airports.json` `{"YYT":[47.6186,-52.7519,"St. John's"],…}` (scheduled service); `colours.json` `{"PVL":"g",…}` (hand-kept airline colour for the flap fallback, only airlines with no logo); `places.json` `{"YYZ":"Toronto Pearson","LHR":"London Heathrow","JFK":"New York JFK","CDG":"Paris CDG","YVR":"Vancouver Intl",…}` (hand-kept, ~50 busiest).
- Produces in `names.js`: `shortPlace(iata, name, municipality, places) -> string` (≤ 21 chars), `toCallsign(input, airlines) -> string | null`, `toFlightNo(cs, airlines) -> string`, `typeName(code, types) -> string`.

- [ ] **Step 1:** `tools/build-data.mjs` (run by hand, outputs committed): types from a public ICAO designator list, hand-trimmed to ~300 types with short names; airlines from OpenFlights `airlines.dat` (Active = Y, both codes); airports from OurAirports `airports.csv` (`scheduled_service = yes`, has IATA). Print sizes; `airports.json` under ~200 KB.
- [ ] **Step 2: Failing tests:**

```js
test('shortPlace', () => {
  assert.equal(shortPlace('YYZ', 'Lester B. Pearson International Airport', 'Toronto', places), 'Toronto Pearson');
  assert.equal(shortPlace('YDF', 'Deer Lake Regional Airport', 'Deer Lake', {}), 'Deer Lake');
  assert.equal(shortPlace('YOW', 'Ottawa Macdonald-Cartier International Airport', 'Ottawa', {}), 'Ottawa Intl');
  assert.ok(shortPlace('XXX', 'A'.repeat(40), 'B'.repeat(30), {}).length <= 21);
});
test('flight numbers', () => {
  assert.equal(toCallsign('ac 858', airlines), 'ACA858');
  assert.equal(toCallsign('ACA858', airlines), 'ACA858');
  assert.equal(toCallsign('PB1902', airlines), 'PVL1902');
  assert.equal(toCallsign('??', airlines), null);
  assert.equal(toFlightNo('WJA445', airlines), 'WS445');
  assert.equal(toFlightNo('CGKJW', airlines), 'CGKJW');
});
test('typeName', () => { assert.equal(typeName('BCS3', types), 'A220-300'); assert.equal(typeName('ZZZZ', types), 'ZZZZ'); });
```

`shortPlace` without an override: municipality, plus " Intl" when the name contains "International" and it fits; truncate to 21.
- [ ] **Step 3:** FAIL → **Step 4:** implement → **Step 5:** PASS. Commit `feat: reference data and names`.

### Task 3: The data model

**Files:**
- Create: `js/model.js`, `test/model.test.js`, `test/fixtures/near.json`, `test/fixtures/flight.json` (saved from the local cache once it runs; until then hand-written to the cache plan's shapes)

**Interfaces:**
- Consumes: `geo.js`, `names.js`; cache answers `NearAnswer`, `RouteAnswer`, `FlightAnswer` (cache plan, Task 4).
- Produces `createModel(data: {types, airlines, places, colours}) -> Model` with:
  - Inputs (the only way state changes): `ingestNear(answer, now)`, `ingestRoute(answer)`, `ingestFlights(answer, now)`, `setCentre({lat, lon, label, apt?})`, `setFilter({r, only})`, `follow({kind:'cs'|'hex', id})`, `unfollow(id)`, `tick(now)` (dead-reckons; values ease to fresh data over ~2 s).
  - Outputs: `flights() -> Flight[]` (already filtered and ordered: followed first, then routed by km, then unrouted; leavers kept one refresh with `leaving:true` for the fade); `chips() -> Chip[]`; `cell() -> string`; `routeQueue() -> string[]` (missing callsigns nearest first); `followQuery() -> {cs: string[], hex: string[]}`; `subscribe(fn)` (called after each input).
  - `Flight = {key, hex, cs, flightNo, logo (ICAO|null), colour ('r'|'o'|'y'|'g'|'b'|'v'|'w', from colours.json, default 'w'), airline, route ("YYZ-YYT" | callsign | hex), type, msgKind ('arr'|'dep'|'enr'|'unk'|'landed'|'lost'), msg ("Arriving from" …), place, km, trend ('up'|'down'|'level'), altText ("FL380" | "4200ft"), speedText ("210kt"), kmText ("12km"), times ({up, left} minutes | null), timesText ("Up ~2h31  Left ~0h07" | ""), progress (0–1 | null), ageText ("" | "2 min ago"), followed ('cs'|'hex'|null), leaving}`.
  - `Chip = {icon:'★'|'✈', text:"AC858", sub:"YYZ-LHR" | "not airborne" | "today"}`.
  - Rules (from the spec): message thresholds 150 km; time left = remaining km ÷ ground speed + 8 min (0 when descending < 40 km out); time up = flown km ÷ class speed (km/min: jet 13, turboprop 8, piston 3) + 15; landed = on ground within 20 km of destination or unseen 20+ min within 150 km of it; `hex` follows end 30 min after landed or 3 h after lost; `cs` follows never end; follows persisted in localStorage `lookup-follows`; a plane matched by both kinds is one flight, `followed:'cs'`; `ageText` empty under 2 min.

- [ ] **Step 1: Failing tests** in `test/model.test.js`, driving only inputs and reading only outputs:
  - ingest `near.json` with centre YYT → flights ordered by km, each with `msg`/`place`/`kmText` set.
  - `message` kinds with real coordinates (an A220 12 km from YYT inbound from YYZ → `arr`, "Arriving from", "Toronto Pearson"; a 777 mid-Atlantic → `enr`).
  - estimates: the A220 above → `times.left <= 3`; the 777 → `up > 60 && left > 60`.
  - `flight fallbacks`: unknown type stays its code, no logo → `logo:null`, route `0` → `msgKind:'unk'`, empty cs → `route` is the hex.
  - `ingest keeps flights when the answer failed`: second `ingestNear({err:'x'})` leaves flights unchanged and `ageText` grows to "2 min ago" after `tick(now+150e3)`.
  - filter: `setFilter({r:20})` hides a 30 km flight without refetching; `only` with `apt:'YYT'` keeps only YYT routes.
  - follows: a followed far plane sorts first; `hex` follow ends 30 min after landed and disappears from `chips()`; `cs` follow shows chip sub "not airborne" when absent; duplicate follow ignored.
  - `routeQueue` nearest first; `followQuery` splits kinds.
  - `tick`: km changes smoothly (no step > 1 km between 1 s ticks for a 500 kt plane).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS. Commit `feat: data model`.

### Task 4: Matrix view (display model + renderer)

**Files:**
- Create: `js/font.js` (the mockup's 5×7 table + ↑↓→·~), `js/logo.js`, `js/views/matrix-dm.js`, `js/views/matrix.js`, `test/matrix-dm.test.js`, `js/demo.js` (the mockup's sample flights fed through the model, used with `?demo=1`), `tools/shot.sh`

**Interfaces:**
- Consumes: `Flight` from Task 3.
- Produces: `matrixLayout(flight, phase: 0|1) -> {logo: icao|null, ring: string|null, runs: [{text, x, y, colour:'white'|'amber'|'cyan'}], bar: {x0:35, x1:126, y:31, p} | null}` (pure); `logoDots(icao) -> Promise<dots|null>` in `logo.js` (sampling rules from the mockup's `loadLogo`; source `https://raw.githubusercontent.com/Jxck-S/airline-logos/main/flightaware_logos/<ICAO>.png`); `mountMatrix(container) -> {update(flights), unmount()}` (unmount cancels every animation frame and timer and removes the DOM).
- Layout (from the mockup): logo (1,2) 30×30; airline/route/type at x=35, y=2/12/22, max 15 chars; message y=34, place y=44, max 21; bottom row y=55: phase 0 `kmText trend altText speedText` cyan, phase 1 `timesText` amber; phase 1 only when `timesText`.

- [ ] **Step 1: Failing tests** in `test/matrix-dm.test.js` using Task 3 fixtures: run positions and colours for a routed flight; a 30-char airline truncated to 15; phase 1 with no times falls back to phase 0; `ring` set (airline code) when `logo` is null; bar `p` equals `flight.progress`. No run contains text that isn't from the flight (views don't interpret).
- [ ] **Step 2:** FAIL → **Step 3:** implement `matrixLayout` → **Step 4:** PASS.
- [ ] **Step 5:** Port the renderer from `docs/mockup.html`: draws a layout; first-mount type-in draws **incrementally** (only newly lit dots each frame), ~14 ms a letter, logo wipe first, bar after text, cards ~120 ms apart; the phase change (every 6 s) scrolls the bottom row over ~300 ms; updates redraw only what changed.
- [ ] **Step 6:** `tools/shot.sh <url> <out.png> [ms]` (headless Chrome at 2×); screenshot `?demo=1` at 4 s and compare with the mockup by eye. Commit `feat: matrix view`.

### Task 5: Flap view (display model + renderer) and sound

**Files:**
- Create: `js/views/flap-dm.js`, `js/views/flap.js`, `js/sound.js`, `test/flap-dm.test.js`, `tools/perf.mjs` (the CDP timing probe from the mockup work)

**Interfaces:**
- Consumes: `Flight`; the logo URL rule from Task 4's `logo.js`.
- Produces: `flapLayout(flight, phase) -> {logo: icao|null, colour: 'r'|…|'w', rows: string[6]}` (pure; every row exactly 22 chars, upper case, only characters in the drum `" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-.↑↓→/~"`, anything else → space; rows 0–2 are 4 logo columns + text in cols 5–21); `mountFlap(container) -> {update(flights), unmount()}`; `sound.setOn(bool)`, `sound.click()` (≤ one per 14 ms).

- [ ] **Step 1: Failing tests:** rows are 22 chars and upper case; "Lester B. Pearson" style punctuation becomes drum-safe; phase 1 row 5 is `timesText` upper-cased; no logo → `logo:null` with `colour` copied from `flight.colour` (never computed here).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Port the **canvas** renderer from `docs/mockup.html` (`createBoard`, `queue`, `spin`, `loop`, `half`, `drawTile`, `reflipBoard`, click synth). One canvas per board at devicePixelRatio; one shared rAF loop (`performance.now()` as its only clock) that steps due tiles every ~100 ms and redraws **only moving tiles**; the fold = each half squashed toward the hinge with shading (old top darkening down, new bottom lightening in); logo drawn across the 4×3 block, clipped per half; tiles start blank; updates flip only tiles whose character changed. **No DOM tiles** (the DOM version stalled: 30–45 frames in 2.5 s with 8 boards). `unmount()` empties the loop's queue and cancels its frame.
- [ ] **Step 6:** `node tools/perf.mjs 'http://localhost:8785/?demo=1'` (real time via the DevTools protocol, not `--virtual-time-budget`, which doesn't render canvas animation faithfully): with 8 boards flipping, ≥ 140 frames in 2.5 s and no frame over 34 ms; switch to flap under 100 ms. Switch back to matrix and assert **nothing of the flap view remains** (no `.flapc` canvases, the flap loop's queue size exported by `flap.js` is 0, no frame requested). Real-time screenshots mid-flip (750 ms) and settled (3.5 s). Commit `feat: flap view and sound`.

### Task 6: App wiring: data flow, controls, location

**Files:**
- Create: `js/api.js`, `js/app.js`, `js/locate.js`, `test/locate.test.js`, `test/url.test.js`; Modify: `index.html` (header, grid, styles from the mockup)

**Interfaces:**
- Consumes: the model (Task 3) and both views (Tasks 4–5).
- Produces: `api.near(cell, fs)`, `api.route(cs)`, `api.flights({cs, hex})` (lists joined with `~`; a failed fetch resolves `{err}`); `locate(timeoutMs = 10000) -> Promise<{lat,lon} | {err:'denied'|'timeout'|'unavailable'}>`; `fromUrl(search) -> {apt, r, mode, only}` (defaults r 80, mode matrix), `toUrl(state) -> string`; `pollMs({fullscreen, idleMs}) -> number` (30e3 / 120e3 when idle ≥ 10 min / 60e3).

- [ ] **Step 1: Failing tests:** URL round-trip and defaults; `pollMs` three cases; `locate: denied` and `locate: 10 s timeout` with a stubbed `navigator.geolocation`; `api` builds `cs=ACA858~WJA445` (no commas).
- [ ] **Step 2:** FAIL → **Step 3:** implement → **Step 4:** PASS.
- [ ] **Step 5:** Wire `app.js`. App code only feeds model inputs and mounts views; it never formats flight data:
  - Load: centre from URL airport, else `locate()`; mount the view from the URL/localStorage.
  - Poll `/api/near` on `pollMs` (paused while hidden), then `/api/routes` one at a time through `model.routeQueue()`, then `/api/flight` with `model.followQuery()` (ask again while `stale` is non-empty).
  - 1 s `model.tick`. Views subscribe to the model and receive `model.flights()`.
  - Controls: range slider → `setFilter`; airport box (loads `airports.json` on first focus) → `setCentre` + to/from toggle; Matrix/Flap → unmount current view, mount the other; sound toggle (flap only, remembered).
  - **Find me** button: clears airport and to/from, re-runs `locate`, label pulses while waiting, "Location blocked · enter an airport" on denial.
  - Grid: stable order with re-sort at most every 30 s; fade in/out on `leaving`; lazy-mount cards beyond the first 60 (`IntersectionObserver`); "SKIES CLEAR" + time when empty. State in the URL, prefs in localStorage.
- [ ] **Step 6:** With the cache running locally, open `http://localhost:8785/?apt=YYT`: real planes appear, routes fill in card by card, devcache log shows one `/api/near` a minute. Commit `feat: live data, controls and location`.

### Task 7: Following flights and full-screen

**Files:**
- Modify: `js/app.js`, `index.html`

**Interfaces:**
- Consumes: `model.follow/unfollow/chips`, `Flight.followed`, `msgKind 'landed'|'lost'`.

- [ ] **Step 1:** Card menu (hover or long-press ★): "Follow this flight" → `follow({kind:'hex'})` (not offered when the hex starts with `~`, a non-ICAO address: `~` is the cache's list separator; "Every <flightNo>" still works), "Every <flightNo>" → `follow({kind:'cs'})`; flight-number box → `toCallsign` → `follow({kind:'cs'})`; chips row from `model.chips()` with ✕ → `unfollow`.
- [ ] **Step 2:** Full-screen uses the **Zoomed** profile and a bigger display (matrix 192×96 dots / 9 text lines; flap 32×10 tiles): display models take a `size` ('board'|'zoom'); zoom stacks all chosen bottom kinds at once (rotates only the overflow). Tests for the zoom layouts. Then: click a card → one large instance of the active view showing that flight (refresh 30 s while open; Esc or click closes). It's the same view at a bigger size, not a third view.
- [ ] **Step 2b: Settings screen.** `js/prefs.js` (pure, tested): `DEFAULT_PREFS = {units:{dist:'mi', alt:'ft', speed:'kt'}, lines:{airline:true, route:true, type:true, message:true, flightNo:false, reg:false}, bottom:['position','distance'], logo:true, bar:true, rotateS:6}`, `normalizePrefs(x)` (fills defaults, rejects unknown values), stored in localStorage `lookup-prefs`. Model gains `setPrefs(prefs)`: words km/mi/nm, ft/m (FL stays FL above transition when ft), kt/mph/km-h, and new Flight fields `distText` ("Flown 1,240mi  Left 860mi"), `idText` (flight no + registration), with tests per unit. Display models take `(flight, phase, prefs)`: shown lines close up in order; the bottom row cycles only `prefs.bottom` kinds (position/distance/times/id) every `rotateS`; logo/bar toggles; stale `ageText` still replaces the position kind. Tests for each toggle in both display models. UI: ⚙ button → side panel with grouped controls (radio/checkbox), applied live; at least one bottom kind must stay selected.
- [ ] **Step 2c: Single layout.** Header toggle Board | Single; `prefs.single = {delayS: 10}` (5/10/20/30/60) in prefs + panel; pure `nextIndex(order, current, dir)` + rotation timer in a small module (tested: wraps, follows grid order, survives the current flight leaving); renders one zoom-size card in the active view, re-mounting content per step with type-in/flip; pause on tap/click (⏸), ←/→ and swipe; pollMs treats single like full-screen (30 s); `layout=single` in the URL and exported settings.
- [ ] **Step 3: Export / import.** Pure module `js/settings.js` (tested in node): `exportSettings(state, follows, prefs) -> {v:1, follows, mode, layout, sound, r, apt, only, theme, prefs}` (never location; prefs validated with `normalizePrefs` on import); `toLink(obj) -> '#s=' + base64url(JSON)` (no commas needed, URL-safe); `fromLink(hash)` / `parseSettings(json) -> {ok, data} | {ok:false, reason}` (refuses bad shape, unknown/newer `v`, oversize > 8 KB, follows failing the model's id rules incl. `~` hexes); `mergeFollows(current, incoming, 'merge'|'replace')`. Tests: round-trip, merge dedupes, replace, each refusal reason. UI: settings menu with Export (download + copy link) and Import (file picker or paste link; also auto-detect `#s=` on load), a one-line preview of what changes ("3 follows, flap, 80 km, YYT") with Merge / Replace / Cancel; after applying, clear the hash.
- [ ] **Step 3b: Share.** Pure `shareUrl(state, {flight})` in `js/share.js` (tested): view link = origin + `?apt&r&mode&only` (no centre when centred on the visitor); flight link = `?f=<cs>` for airline callsigns else `?h=<hex>` (not `~` hexes). App: header "Share" and card-menu/full-screen "Share this flight" use `navigator.share` when present, else clipboard + "Link copied"; on load `?f=`/`?h=` opens full-screen on that flight (polled via /api/flight; "Not airborne" card when absent). Tests for both link kinds and the no-location rule.
- [ ] **Step 4:** Manual: follow a real plane leaving range → its card stays first with km growing; after it lands, "Landed <place>" then the ✈ chip disappears after 30 min (check with a shortened timer via `?debugFollow=1`). Commit `feat: following flights and full-screen`.

### Task 7b: Dynamic sizing, scrolling text, map links

**Files:** Modify `js/views/matrix-dm.js`, `js/views/matrix.js`, `js/views/flap-dm.js`, `js/views/flap.js`, `js/grid.js`, `js/app.js`, `index.html`; tests beside them.

- [ ] **Step 1: Grid fills the space.** Pure `columnsFor(count, width, height, mode) -> {cols, cardW}` in grid.js (tested): matrix min card ~340 px, flap ~470 px, max visible rows 4 (matrix) / 3 (flap); with fewer cards than fit, columns = count so cards fill the width (1 → full width, 2 → halves, 3 → thirds), keeping 2:1 and not exceeding the viewport height for the visible rows; recompute on resize (debounced), no reflow jitter. Phones: 1 column.
- [ ] **Step 2: Scrolling text.** Layouts mark runs/rows whose full text exceeds the slot (`scroll: {full, width}`); renderers scroll those slowly (≈ 1 char per 250 ms matrix / one tile step per ~400 ms flap), pause ~2 s at each end, loop; only on-screen cards animate; reduced motion → truncate. Tests: layouts flag overflow and keep the full text.
- [ ] **Step 3: Map / flight-plan links.** Card menu (with the follow actions) and full-screen get "Map" (`https://globe.adsb.lol/?icao=<hex>`) and "Flight plan" (`https://www.flightaware.com/live/flight/<cs>`, only when the callsign is an airline callsign), `target=_blank rel=noopener`. Test the link builder.
- [ ] **Step 3b: Aircraft pop-over.** `api.aircraft(hex)`; model `ingestAircraft(answer)` → `Flight.aircraft = {reg, typeText, maker, owner, photo, thumb} | 0 | null` (worded in the model); a hover/tap target on the type line (matrix: canvas hit-test of the type run; flap: rows 0–2 text area) opens a pop-over (thumbnail lazy-loaded with width/height set, alt text, credit "Photo: airport-data.com", click → full image in a new tab; Esc/blur closes); no fetch until hover; tests for the model fields and the api URL (no commas).
- [ ] **Step 4:** Live check (real-time screenshots) at 1, 2, 3, 8, 20 cards, both modes, desktop + phone; a long airline name scrolls. Commit `feat: cards fill the screen, long lines scroll, map links`.

### Task 7F: Real-world filtering (LHR feedback)

- [ ] Model reads `cat` (Ac[15], absent → ''). Excluded by default: surface vehicles/obstacles (`cat` C1–C7, type TWR/GND/SQB
  or no type + on ground + non-airline callsign). `prefs.show = {vehicles:false, parked:false}` in Settings: "Show ground
  vehicles", "Include aircraft on the ground" (parked = on ground and gs < 30 kt; taxiing/rolling still shown). Model output
  filtered accordingly (count excludes hidden). `headingText` '' when gs < 30 kt or no track. Tests with a real LHR fixture.
- [ ] Airport search (Chad): the airport box autocompletes from airports.json (lazy, already loaded on focus) by IATA code,
  city or airport name — accent-insensitive; ranking exact code > city prefix > name prefix > substring; dropdown up to 8
  ("YYT · St. John's"), ↑/↓/Enter/Esc, tap on touch, ARIA combobox/listbox. Pure `searchAirports(q, airports)` tested.
  Commit `feat: hide ground vehicles and parked aircraft by default`.

### Task 7D: Emergencies and diversions

- [ ] Model: read `sq`, `em`, `navAlt` (indexes 12–14 of Ac; absent → none); `alert` + `msgLine` wording per design; nearby
  airports from airports.json (load at start if a diverting check needs it; cache per cell); pure `divertCheck(ac, route,
  airports)` in rules.js with tests (true diversion, overflight not diverting, departing not diverting, weak evidence → maybe,
  emergency squawks/fields). Order: emergency, diverting, then the rest. Views: frame + message colour by `alert` (matrix red
  #ff4a3d / amber #ffb02e dots; flap red/amber message tiles + frame), badge in single/zoom. Test mode `?demo=divert` (Chad wants a URL to test): crafted flights — one diverting into the centre airport, one 'maybe', one 7700 emergency, one normal — in either mode. Live check with a crafted demo Commit `feat: emergencies and diversions`.

### Task 7T: Ticker

- [ ] Model `tickerItems(prefs) -> [{kind, text, alert}]` (tested: each kind's wording in each unit; alerts first; empty kinds
  skipped). `prefs.ticker = {on:true, kinds:['alerts','followed','airport','records'], speed:'medium'}` + panel section +
  normalize/tests. Renderers: matrix LED strip (smooth pixel scroll, one canvas, reuses the 5×7 font, alert colours) and flap
  row (32 tiles, flips to the next item every ~5 s, reuses the canvas flap engine); only the active mode's strip runs; pause
  on hover; reduced motion → step. Live check with screenshots. Commit `feat: ticker`.

### Task 8: Finish: theme, credits, report page, devices

**Files:**
- Create: `report/index.html`, `credits/index.html`, `README.md`; Modify: `index.html`

- [ ] **Step 1:** Favicon: the brand's accent ↑ (inline SVG). Light page theme toggle (displays stay dark), applied before first paint from localStorage (no flash). Reduced-motion pass. Footer on every page (main, credits, report): a "by chadworthman.com" link (`https://chadworthman.com`) plus a link to Credits: adsb.lol (ODbL), adsb.fi, adsbdb, OpenFlights, OurAirports, Jxck-S/airline-logos; one line that it isn't affiliated with any display maker.
- [ ] **Step 2:** `report/` page: reads `/api/report`, dense btop-ish table (trips vs cap this hour, hit ratio, upstream errors, ms avg, active cells); same theme.
- [ ] **Step 3:** `tools/shot.sh` at 390×844 (phone, 1 column), 820×1180 (iPad, 2 matrix / 1 flap), 1440×900 (desktop, 3–4 matrix / 2 flap), both views: no sideways scroll, header wraps cleanly, tap targets ≥ 40 px. Fix what shows.
- [ ] **Step 4:** `README.md`: what it is, the model/views rule ("views don't interpret"), running locally, publishing is Chad's call. Commit `feat: theme, credits, report page`.
