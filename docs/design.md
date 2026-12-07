# Lookup: design

*Spaces: `lookup` (the page) and `lookup-cache` (the cache), named by Chad 2026-11-29.*
*2026-11-29 · mockup: `docs/mockup.html` (sample data, both display styles, working controls).*

## Intent

An online take on a desk flight display (the FlightWall product: an LED panel by a window showing the plane going past). Open the page, it
finds where you are, and every aircraft nearby gets its own card: a small display in one of two styles, chosen by the visitor:

- **Matrix**: a 128×64 LED dot-matrix panel, the same 128×64 in every mode (board, Single, full screen: only the dots get
  bigger), like a real HUB75 panel. Airline logo in coloured dots, airline, route, aircraft type, origin → destination city, and a stats row.
- **Flap**: a 22×6 split-flap board (Vestaboard-like). Same content in capitals, the real airline logo spread across a 4×3 block of flaps (each half-flap shows its slice, cut by the gaps and hinges like a real logo flap; no logo → a 3×3 block of airline-colour tiles), letters
  flipping into place, optional click sound.

It's a hobby/portfolio piece for Chad, published on Spacefast. Success: it looks like a real object (tack-sharp dots, believable flaps), it's
fast and calm (slow, smooth changes, nothing jumpy), and it's fun to leave open on a tablet or show someone.

## Goals

- Locate the visitor (browser geolocation) and show every aircraft within a chosen range as a card, nearest first.
- Range slider, 5–150 km, filtering instantly.
- Airport code box: the code sets the centre instead of the visitor's location, plus a **"to/from only"** toggle that keeps only flights whose
  route includes that airport (option C, chosen by Chad).
- **Following flights**, two kinds (Chad, 2026-11-29), both kept in the browser and shown first in the grid wherever the plane is:
  - **This flight** (✈ on a card): follows that one trip. Keyed by the aircraft's ICAO hex (so it holds even if the callsign changes
    mid-flight), tracked worldwide via adsb.lol `/v2/hex/`. It keeps its card after leaving the local range. When it lands (on the ground
    near its destination, or unseen 20+ min near it) the card reads "Landed <place>" for ~30 min, then the follow ends and is removed on
    its own. Lost elsewhere → "Last seen <time> over <area>", ended after a few hours.
  - **Every <flight number>** (★, or typing a flight number in the box): follows the callsign whenever it flies (every day's AC858).
    Tracked via adsb.lol `/v2/callsign/`. Stays until removed; between flights its chip reads "not airborne" and no card shows.
  - A card's menu offers both ("Follow this flight" / "Every AC858"). Chips differ: ✈ AC858 · today (ends by itself) vs ★ AC858 (standing).
    If both apply to the same plane, one card, marked ★.
- **Flight times** on every card with a route: time in the air and time remaining (estimates, marked "~"), plus a progress bar in Matrix.
- Click a card → it fills the screen (the big display from the product photo).
- Matrix/Flap toggle; flap sound toggle (off by default).
- Works on phone, iPad and desktop.

## Non-goals (v1)

- Exact scheduled/actual departure and arrival times (needs a keyed/paid source; estimates instead, maybe later via AeroDataBox).
- Maps, flight history, alerts/notifications, accounts, server-side favourites.
- Other display styles.

## Anti-goals

- Anything that looks like FlightWall's or Vestaboard's branding, name or product photos. Their display *styles* are fine; their identity
  isn't. (Airline logos are used to identify airlines, as every flight tracker does.)
- Jumpy UI: cards popping in, the grid reshuffling every refresh, values snapping. Changes fade, flip or scroll slowly.
- Fake-looking rendering (blurry dots, cartoon flaps), FOUC / wrong theme on load.
- Heavy stack: no framework, no build step for the page.
- Sending the visitor's exact location anywhere.

## Audience

**Public** (Chad, 2026-11-29). Anyone can open it, and a post about it could bring a spike, so the cache is built to share work between
visitors and to degrade gracefully rather than run up upstream trips or Spacefast usage.

## Constraints

- The flight sources (adsb.lol, adsb.fi) send no CORS headers, so the browser can't call them; a cache server is required. adsbdb (routes)
  does allow CORS but goes through the cache too, for sharing.
- Chad's rule: *each query as fast as possible with as little data as possible, using as much cache as possible.*
- Spacefast Zero runtime, as in `~/claude-projects/ixtop-cache` (the model for the cache): string-column tables, `sf dev` interrupts requests
  at 5 s, an interrupted request rolls back all its writes, `globalThis` refused in server code, tables can't be removed once published.
- Publishing only when Chad asks.

## Approaches

- **A. One Space** (page + cache endpoints together). Simplest to deploy and measure.
- **B. Two Spaces: the page, and a separate `lookup-cache` Space** (the wxtop-cache / ixtop-cache pattern). Reusable by other projects later;
  two things to deploy. **Chosen by Chad.**
- Rejected: browser calls the sources directly through a public CORS relay (fragile, no shared cache, some sources block it).

## The cache Space (`lookup-cache`)

A Zero capsule modelled on ixtop-cache: rules and parsers as plain ES modules in `server/lib/`, tested with `node --test`; `server/index.ts`
wires endpoints and tables. Fetches only from a fixed allowlist of upstream hosts; sends a generic User-Agent naming the page, nothing about
the visitor; stores nothing about visitors.

**Endpoints** (Origin-locked to the page, plus localhost, as ixtop-cache's `okOrigin`):

- `GET /api/near?cell=<lat>_<lon>`: aircraft around a **grid cell**, not a position. The page rounds its centre to a **0.5° cell** (~55 km)
  before asking, so the cache never learns an exact location and everyone in a metro area shares one entry. The cache asks adsb.lol
  `/v2/point/<cell centre>/<radius>`, up to 110 nm (150 km from anywhere in the cell); each cell learns its radius from its last answer
  (about 80 aircraft, 20–110 nm) so a busy area (JFK) comes back inside the gateway's time limit. Then it answers a trimmed list:
  `hex, cs, lat, lon, alt, gs, vrate, track, type, reg, onGround, seen` plus the route fields below when known. Entry good for ~60 s.
  adsb.fi is the fallback when adsb.lol fails or rate-limits (it allows about 1 req/s).
- Routes (Chad, 2026-11-30): two sources, because one flight number is often several legs a day and adsbdb keeps only one of them
  (a live sample: a third of adsbdb's routes didn't fit where the plane was; most US carriers 40–70%, NetJets nearly all).
  - **First: the standing data** ([vradarserver/standing-data](https://github.com/vradarserver/standing-data), CC0, updated
    daily): every flight number's whole day of stops ("DEN-DAL-SAT-LAS-ONT-SJC"). `tools/routes.mjs` builds it into one static
    file per airline, `data/routes/<ICAO>.json` (`{a: {code: [code, name, city, lat, lon]}, r: {number: "code-code-…"}}`, code
    the IATA code else the ICAO one; `index.json` lists the airlines). 1,530 airlines, 14.7 MB in all; the page loads an airline's
    file the first time one of its planes is near (Southwest ~38 KB gzipped). Served by the site itself: nothing about the visitor
    is sent. A GitHub Action (`.github/workflows/routes.yml`) rebuilds it Mondays and commits to `main` when it changed.
  - **Second opinion: adsbdb** `/v0/callsign/<cs>` through the cache: airline (name, IATA, ICAO), origin, destination and, for a few
    flight numbers, a midpoint (kept as `m`). Stored per callsign for 7 days; "unknown" for 1 day; the page asks an unknown again
    after 30 min. A `/api/near` answer fills routes from the table; missing ones come one per request through `/api/routes`
    (below). The page doesn't ask adsbdb about a flight whose standing-data route already fits.
  - **Which leg** (`rules.js` `fitRoute`): of a day of stops, the leg whose line the plane is nearest; that leg must fit (the plane
    within 1.3 × the leg's length + 150 km of its two ends), else the second opinion is tried, else no route. A plane low and
    descending near the leg's origin is on the return leg: flipped. Measured on 296 live flights: the standing data fits 79%,
    adsbdb 56%, one or the other 84%; stale routes 5% instead of 33%.
- `GET /api/flight?cs=ACA858~WJA445&hex=c06ce8`: followed flights, by callsign (★) and by aircraft hex (✈), up to ~10 together, via adsb.lol `/v2/callsign/` and `/v2/hex/`. Each good ~60 s; like routes, one request answers every stored favourite and refreshes at most **one** stale one upstream (the page asks again while any are stale). Same trimmed
  shape plus route.
- `GET /api/report` + a `/cachereport/` page: hit ratio, upstream trips per hour, upstream errors and response times, rate-limits seen, cells
  active. Chad asks for these.
- **Built for public load:**
  - Cell entries good for ~60 s (30 s while a full-screen view asks); the lifetime **stretches automatically** as more cells are active in the hour (so total upstream trips
    stay under the cap instead of hitting it), and every answer carries its age.
  - A global per-hour upstream cap (ixtop-cache's `meter`), sized to stay well inside adsb.lol's and adsb.fi's limits (starting value
    ~3,000/h, tuned from `/api/report`). At the cap, or when upstream rate-limits, answers are served stale with their age; the page shows
    the age on the cards ("2 min ago") and keeps polling slower. Never blank.
  - Answers sent with short public `Cache-Control` so any edge cache in front of the Space can absorb repeats (whether Spacefast's edge
    caches capsule responses is to be checked).
  - Page side: polls only while visible; backs off to 120 s after 10 minutes without interaction, except in full-screen (the "on the wall"
    case); favourites lookups batched into one request.
  - A Spacefast usage budget set on both Spaces before announcing it (Chad's call on the amount).
  - Credits/attribution on the page for adsb.lol (ODbL), adsb.fi, adsbdb, OpenFlights, OurAirports and the logo collection.

**One upstream fetch per request** (*builder's call, from wxtop-cache's measurements*): wxtop-cache saw the Spacefast gateway end a
request with a silent 504 at ~1.5–2 s when it made several cold upstream fetches, while one cold fetch per request works. So:
- `/api/near` makes at most **one** upstream call (positions for its cell, when stale) and answers with whatever routes are already stored.
- Missing routes come through a separate `GET /api/routes?cs=…` that the page calls after `/api/near`, fetching **one** missing callsign
  from adsbdb per request (the page loops while some are missing, nearest first). Routes then appear a card at a time, flipping or
  scrolling in, which suits the displays.
- Whether production Zero keeps module memory between requests (ixtop-cache's `TRIED`) is still unverified; it's a **publish check**
  here as there: after first publish, confirm a failing source isn't hammered. Until then the hourly `meter` cap is the guard.

**Keys:** none needed. adsb.lol answered without a key on 2026-11-29 (and adsb.fi, ~0.36 s); adsb.fi's open API is for non-commercial
use at ~1 req/s, which fits a fallback. If adsb.lol starts requiring a key, it goes in a secret Space variable the way ixtop-cache handles
`RADAR_TOKEN`.

## The page Space

**One data model, two display models** (Chad, 2026-11-29: "just like wxtop"). `js/model.js` is the only place flight data is worked
out: it holds what the cache sent (aircraft, routes, follows), the centre and filters, and derives every flight's facts *and words*
(distance, message, place, times, progress, follow status, age, order). The Matrix and Flap views are display models on top of it: each
turns a model flight into its own layout (Matrix: text runs and dots on 128×64; Flap: 6 rows × 22 characters plus a logo block) and
draws it. **Views don't interpret:** anything deciding what a flight is, or how it's worded, goes in the model; a view may only lay out
and case-convert. A new view (e.g. a list, a TV mode) is another display model on the same data. **Only the view on screen runs** (Chad, 2026-11-29): the other has no DOM, timers or animation in the background;
switching mounts the new view from the model's current state and unmounts the old one. **Canvas memory is kept to a minimum** (iPhone Safari caps it; a busy airport's cards at 3x were ~100 MB a view, and switching LED and flap a few times froze the page, 2026-12-01). An LED card's canvas is the panel itself, one pixel a dot (128x64, 32 KB), scaled up unsmoothed under a dot-grille image shared by every card of that size. A flap board draws at 2x at most, gets its pixels only within 200 px of the screen, and gives them back when it scrolls away. Every canvas is zeroed when its view unmounts. At JFK: ~1.3 MB of canvas for LED, ~5 MB for flap. No query string the page sends contains
commas (Spacefast's edge rate-limits 5+ commas; wxtop learned this): cell keys use `_`, lists use `~`.

One `index.html` (inline CSS/JS) plus small static data files, no build step.

**Data on the page:**
- **Refresh every 60 s** (Chad, 2026-11-29): `/api/near` and the favourites' `/api/flight`, while visible; **30 s in full-screen**.
  A minute suits the display: airline/route/type don't change while a plane is in view, and planes move ~4–15 km a minute. It cuts
  upstream trips 6× versus 10 s (one busy cell ~60/h).
- **Smooth between refreshes:** the page dead-reckons each aircraft from its last position, ground speed, track and vertical rate, so
  distance, altitude and time left tick along gradually; when fresh data arrives, values ease to it (no jumps). A plane whose estimate
  leaves the range fades out at the next refresh, not mid-estimate.
- Distance, range filtering and sorting are done in the browser from raw positions, so moving the slider never refetches.
- `types.json`: ICAO type code → friendly name (BCS3 → A220-300, B738 → 737-800). Built once from a public list; small.
- `airlines.json`: IATA ↔ ICAO airline codes, for turning flight numbers into callsigns (AC858 → ACA858). From OpenFlights, trimmed to
  active airlines.
- `airports.json`: IATA code → name, short name, lat/lon, for the airport box. From OurAirports (public domain), trimmed to airports with
  scheduled service, loaded only when the box is used.
- Short place names: adsbdb names ("Toronto Pearson International Airport") are shortened by rules plus a small override list
  ("Toronto Pearson", "Vancouver Intl").
- Logos: from the open `Jxck-S/airline-logos` collection (90×90 PNG by ICAO code; it allows CORS), sampled in the browser to a 30×30 dot
  grid with transparent/near-white pixels dropped and colours lifted. Missing logo → airline code in a dotted ring.

**Card content and rules:**
- Every use of a route (the card, landed, the arrivals/departures filter, the airport board, ★ chips, diversions) takes the fitted
  leg; a route that doesn't fit counts as none.
- Message (Chad, 2026-11-30): a route in progress names both cities, origin first: "Toronto → St. John's" (the airport's city,
  else its short name; accents fold to plain letters on both displays). Landed and last seen keep their words ("Landed St. John's").
  Where it is along the way shows in the progress bar and the times row. No route → what nearby airports say ("Departed Pearson", "Landing at …", "From …"), else
  "Route unknown" ("Helicopter" for rotorcraft: ADS-B category A7 or a helicopter type, drawn with a helicopter silhouette instead of a
  logo); sorted after routed flights. A report with a blank callsign keeps the last known callsign, type and registration.
- Stats row (cyan): distance, ↑/↓/→ by vertical rate, altitude (FL above 10,000 ft), ground speed.
- Times row (amber), alternating with stats every 6 s (matrix: slow scroll; flap: the row flips): "Up ~2h31 Left ~0h07".
  - Time left = remaining great-circle distance ÷ current ground speed + an approach allowance (~8 min unless already descending close in).
  - Time up = distance from origin ÷ typical average speed for the type class, + a taxi/climb allowance. Rougher; both marked "~".
- Progress bar (matrix only): a 1-dot amber line under the route block with a bright marker at up/(up+left).
- Favourites first, then routed flights nearest first, then unrouted.

**First load (matrix):** each display fills a letter at a time, quickly (~14 ms per letter): the logo wipes in left to right, then
the text types out, with the progress bar drawing along after it. Cards start ~120 ms apart. Only on first load, not on updates.
Draw lit dots incrementally rather than repainting the whole 128×64 grid every frame.
**Flap realism:** each tile has a top and bottom half with a hinge line; a step folds the old top half down (darkening) and the new
bottom half drops into place; letters advance through the drum in order to their target, at a watchable pace: ~100 ms a step, 6–10 steps, columns ~20 ms apart, so a board settles in ~1.5 s (2.5 s felt slow, under 1 s too fast to see); bezel around the board.
**Flap boards are drawn on canvas** (one canvas per board, like the matrix), not as DOM tiles. With 8 boards flipping (~1,050 DOM
tiles), the DOM version managed only 30–45 frames in 2.5 s with stalls up to 300 ms; the time went to painting and compositing hundreds
of 3D-animated layers, not script. On canvas: 151 frames in 2.5 s, worst frame 17 ms. The fold is drawn by squashing each half-flap toward
the hinge with shading; **one animation loop** drives every board on screen and redraws only tiles that are moving.
**Switching styles:** both displays are the same 2:1 shape so the grid never reflows; flap tiles start blank and flip from there.
**Motion:** cards fade in/out as planes enter/leave; existing cards update in place; the grid re-sorts at most every 30 s with a gentle
transition. Flap letters cycle through characters to their target, column-staggered. `prefers-reduced-motion` turns animation off.

**Sound:** WebAudio, generated (filtered noise burst per flip, random pitch/volume, rate-limited so a full board is a rattle not a roar).
Off by default; the choice is remembered.

**Settings screen** (Chad, 2026-11-29): a ⚙ in the header opens a panel (applied live, remembered):
- Units: distance km / mi / nm, altitude ft / m, speed kt / mph / km/h. Default **mi, ft, kt**.
- Card lines (toggle each): airline, route codes, aircraft type, "Arriving from …" + place, flight number, registration. Default:
  the first four.
- Bottom row rotates through (pick any): position (distance · altitude · speed), distance (flown / left), times (up / left),
  flight number + registration. Default **position + distance** ("use miles instead of time").
- Position row shows (Chad: "altitude and heading"): distance, altitude (with climb/descend arrow), heading ("274°"), speed —
  default all on: "8mi ↓FL380 274° 508kt" (scrolls if it doesn't fit).
- Extras: logo, progress bar, rotate every 4 / 6 / 10 s. Default logo on, bar on, 6 s.
**Single layout** (Chad, 2026-11-29): header toggle Board | Single. Single = one large card (Zoomed profile and display) that
rotates through the nearby flights in grid order (followed first, then nearest) every N s (Settings → Single: 5/10/20/30/60,
default 10); each change plays the type-in (matrix) / flip (flap); tap/click pauses (⏸ shown), ←/→ or swipe step; one flight →
stays; none → SKIES CLEAR. Polls at 30 s like full-screen. In the URL (`layout=single`) and export/import.
**Card layout v2** (Chad, 2026-11-29): board card lines, both views —
1 (beside logo) airline · 2 (beside logo) flight no. + route ("AC694 YYZ-YYT") · 3 (beside logo) aircraft type ·
4 (full) message + place in one line ("From Toronto Pearson", "To Ottawa Intl", "→ Amsterdam", "Landed Gander",
"Route unknown") · 5 (full) position, always shown ("45km ↓FL370 076°") · 6 (full) rotating row (distance / times / reg /
speed …). Airline and type stay separate (each needs the 15 columns beside the logo); registration lives in the rotating row
and the zoomed card. The model words the merged lines (`routeLine`, `msgLine`); settings' line toggles map onto these lines.
**Flap letters** (Chad): thin condensed, weight 500, full tile height, one horizontal squeeze for every letter (set by M and H) so strokes
match. Letters take the LED display's colours (one rule, `lineColour`, for both): route and times amber, position cyan, alerts red/amber.
**Emergencies and diversions** (Chad, 2026-11-29): the cache passes squawk, the ADS-B `emergency` field and the selected
(autopilot) altitude. The model flags: **emergency** when squawk is 7700/7600/7500 or emergency ≠ none ("EMERGENCY - 7700",
"RADIO FAILURE · 7600", "HIJACK · 7500", "MEDICAL", "MIN FUEL"…); **diverting** when the route's destination is > 500 km away
but the plane is within 150 km of a nearby scheduled airport not on its route, descending (vr < −500 fpm or selected altitude
< 10,000 ft) and its track is within 30° of the bearing to that airport → "Diverting to <place>"; weaker evidence (descending
but not yet pointed at the airport, or > 80 km out), or an airport on the way (the detour under 10%: a likely fuel stop) → "Diverting?". Diverting cards get an amber frame + amber message line;
emergencies a red frame + red line; both sort to the top. Only a fitted route can raise a diversion (2026-11-30): a stale route plus
a normal descent into the nearest airport was most of the false "Diverting" alerts (RV2054, stored as Toronto–Halifax, landing at St. John's). The model decides and words it; views only colour by `alert`
('emergency'|'diverting'|'maybe'|null).
**Ticker** (Chad, 2026-11-29): a one-line strip at the bottom. Matrix mode: LED marquee scrolling right→left; flap mode: a
32-tile flap row flipping to the next item every few seconds. Items (Settings → Ticker, pick any): **alerts** (emergencies,
diversions — always first, red/amber), **followed flights** status, **your airport** next arrival/departure, **nearby
records** (highest, fastest, closest, lowest), counts (aircraft, airlines), time / data age, and Slava Ukraini once a round (a dot flag, letters in blue and gold, as on wxtop; LED only). Defaults: alerts, followed,
airport, records. Speed slow/medium/fast, pause on hover, off switch; reduced motion → step instead of scroll. The model
words every item (`tickerItems()`); the strip only draws. In prefs and export/import.
**Two profiles** (Chad): the settings panel has **Board** and **Zoomed** tabs (units shared). Each profile has its own card lines,
bottom-row kinds, position fields, logo, bar, rotate interval. Defaults — Board: airline, route, type, message; one rotating
bottom row (position + distance). Zoomed: all lines (+ flight no., registration) and all bottom kinds shown **stacked at once**
(position, distance, times, id; rotates only if more are chosen than fit). The zoomed card uses a bigger display: matrix
the same 128×64 panel as the board, drawn bigger (the zoom profile's lines in the board's six rows; Chad, 2026-11-30), flap 24×8 tiles (32×10 left a third of its tiles blank; a flight fills about 22×8) — same look, larger panel.
Units are a model input (`setPrefs`): the model words everything in the chosen units ("8mi", "FL380", "508kt", "Flown 1,240mi
Left 860mi"). Line and row choices are display-model inputs: hidden lines close up; the bottom row cycles only the chosen kinds.
**Export / import** (Chad, 2026-11-29): a small settings menu. Export = download `lookup-settings.json` and a copyable link
whose `#` part carries the same data (opens on a phone/TV and applies in one tap). Contents: follows (both kinds), mode, sound,
range, airport, to/from, theme, and every Settings-screen choice, with a version field — never the location. Import = file or link: show what will change, then
merge follows (default) or replace; invalid or newer-version data is refused with a one-line reason.
**Controls & state:** header bar with location, range, airport, the ★ Following button, to/from toggle, aircraft count, sound (flap only),
view buttons, ⛶ full screen, ⚙.
**Following panel** (Chad, 2026-11-30, replaces the chips row): the ★ button (with a count) lists what you follow and what each is doing;
add by flight number or aircraft code (a code a live plane has is followed as that aircraft), Show its card, ✕ one, Remove all. Single and
the full-screen card carry a ★ too, lit when followed. The search boxes are search fields with password-manager ignore hints (no autofill).
**Full screen** (Chad, 2026-11-30): F, or the ⛶ button for iPad (no F key); the prefixed Fullscreen API for Safari. A ✕ top right
leaves on touch, fading when idle and back on a tap. Hidden on phones (iPhone Safari has no Fullscreen API; Add to Home Screen instead). State in the URL (`?apt=YYT&r=80&mode=flap&only=1`) so a view can be bookmarked; preferences and favourites in localStorage.

**Location:** geolocation on load. Denied or unavailable → prompt for an airport code; the airport becomes the centre.
**Airport search** (Chad): the airport box searches code, city or airport name ("st john", "heath", "YYT"), dropdown of up to 8.
**Find me** (Chad, 2026-11-29): a ◉ button by the location in the header. It clears any airport code (and "to/from only"), asks for the
current position again and re-centres; the location label pulses while it waits. If permission is denied it says so in the label
("Location blocked · enter an airport") rather than a dialog.
No planes in range → a clock in the view's style (`js/views/clock.js`): LED amber digits with a blinking colon and SKIES CLEAR in the
5×7 font, or flap tiles (only changed tiles flip); NO SIGNAL when the data is down, BLOCKED when the edge refuses the device (403). The map keeps plain text.

**Dynamic sizing** (Chad, 2026-11-29): cards size to fill the space: the grid picks the column count so cards fill the
viewport width (1 card = full width, 2 = halves, 3 = thirds …), keeping 2:1, and limits visible rows to **3 for flap, 4 for
matrix** (more scroll). Card size follows the window.
**Scrolling text** (Chad): a line that doesn't fit its display (e.g. "American Airlin") scrolls slowly to show the whole text,
pauses, returns; on both views; reduced motion → truncate. The model supplies the full text; truncation/scroll is layout.
**Map / flight-plan links** (Chad): per flight, in the card menu and full-screen: "Map" → `https://globe.adsb.lol/?icao=<hex>`
(current position + track, same data source), "Flight plan" → `https://www.flightaware.com/live/flight/<callsign>` (filed route).
Links open in a new tab; the model supplies the hex/callsign, the app builds the links.
**Share** (Chad, 2026-11-29): Web Share API where available, else copy link (with a brief "Link copied"). "Share this view"
in the header: URL with apt, r, mode, only — never the visitor's position (centred on "me" → no centre in the link; the
recipient gets locate/Find me). "Share this flight" in the card menu and full-screen: `?f=<callsign>` (or `?h=<hex>` for
non-airline callsigns) opens lookup full-screen on that flight, tracked via /api/flight wherever it is.
**Aircraft pop-over** (Chad, 2026-11-29): hovering (desktop) or tapping (touch) the aircraft-type line opens a small pop-over:
photo (adsbdb → airport-data.com thumbnail; click → full image), registration, type, manufacturer, owner; credit
"Photo: airport-data.com". Fetched only on hover via the cache's `/api/aircraft?hex=` (one upstream fetch per request,
stored 30 days; `0` = no record → pop-over without photo). The model holds aircraft records and words the pop-over text.
**Footer** (Chad): every page credits "by chadworthman.com" (linked) next to the Credits link.
**Look:** page in a soft mid-tone dark (not near-black), orange accent, with a light page theme option; the displays themselves stay dark.
Matrix drawn one pixel a dot (a 128×64 canvas, 32 KB) and scaled up unsmoothed under a shared dot-grille image: sharp at any size. Flap boards at 2× at most. Grid: matrix cards min ~340 px (3–4 across desktop), **flap cards min ~470 px** (2 across a laptop, 3 on a wide screen: 4 per row was too small to read, Chad 2026-11-29); 1 across on a phone; no sideways scrolling.

## Testing

- `node --test` for the pure modules: cell rounding, distance, arriving/departing rule, time estimates, upstream parsers (fixtures saved
  from real answers), route-cache rules, flight-number conversion, place-name shortening.
- Manual on phone, iPad and desktop: both styles, full-screen, sound, reduced motion.

## Left to the builder

- Exact cell size/radius/TTL tuning once real hit ratios are seen.
- Table layout in the cache, within ixtop-cache's conventions.
- Where the type/airline/airport lists come from exactly and how they're trimmed.
- Average-speed table for "time up".
