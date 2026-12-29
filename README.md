# lookup

Every aircraft near you, live, on a retro display: an LED **dot-matrix** card, a **split-flap** board, or all of them at
once on a dot-matrix **map**. Open the page, it finds you (or pick an airport, a city or a flight), and the planes above
you flip and type into place: airline logo, route, aircraft type, "From / To", distance, altitude, heading, and time in
the air / time left.

Live at **[lookup.space.fast](https://lookup.space.fast)**. Data comes through its own shared cache, lookup-cache (a separate, private project; what it does is described below and in
[docs/design.md](docs/design.md)). Stats: [lookup.space.fast/report/](https://lookup.space.fast/report/).

| Matrix | Flap |
| --- | --- |
| ![LED dot-matrix cards near Toronto Pearson](docs/img/matrix.png) | ![Split-flap cards near Toronto Pearson](docs/img/flap.png) |
| **Map** | **Single** |
| ![Dot-matrix map of flights around Toronto, Lake Ontario in blue](docs/img/map.png) | ![One big LED card: Porter PD2618 Boston to Toronto](docs/img/single.png) |

How to use it: [lookup.space.fast/guide/](https://lookup.space.fast/guide/).

## What it does

- **Three views**: LED dot-matrix cards, split-flap cards (letters in the LED's colours, with an optional flip sound), a dot-matrix Map of every
  flight in range, with coastlines, lakes, borders and water, and each route as a faint line curving through its plane
  (hover or tap a plane for its details and its route lit up, click for its card).
- **Sky** is its own site, [Skyorama](https://skyorama.space.fast/): the button and old Sky links open the airport there.
- **Two layouts for the cards**: Board (a card per flight) or Single (one big card that steps through them).
- **Location**: one button. Search an airport, a city or a flight number (to follow it), use your location, set the range,
  or show only flights to and from the airport. The airport and range are remembered on the device (the home-screen app opens where you left it).
- **Filters** (Settings → Include): arrivals, departures, overflights, ground vehicles, parked aircraft.
- **Ticker**: alerts (emergencies, diversions), followed flights, the airport's next arrival and departure, the nearest
  airport's weather (METAR in plain words), counts and the time, and Slava Ukraini once a round; three speeds and three sizes.
- **No route known?** A plane climbing out of, landing at or standing at a nearby airport still says so ("Departed Pearson",
  "Landing at Toronto City"), and one seen leaving keeps "From Pearson". Time left uses the aircraft's cruise speed until it's
  close in, so a climbing plane isn't timed at its climb speed. Helicopters get a helicopter silhouette and say Helicopter.
  An unknown route is asked again after 30 minutes.
- **Alerts**: emergencies (squawk 7700/7600/7500) in red; a plane descending toward an airport off its route DIVERTING in amber,
  or DIVERTING? when that airport is on the way (a likely fuel stop).
- **Empty sky**: a clock in the view's style, LED dots or flap tiles, with SKIES CLEAR under it, the size of a card.
- **Christmas** (Nov 24 to Jan 6): on the wall, once a rotation or once a minute (whichever is longer), the LED village (northern
  lights, a reindeer, an elf, Merry Christmas across the sky) or the flap greeting takes over for a while; an empty sky takes turns
  between it and the clock. `?xmas=1` forces it, `?xmas=0` turns it off. The village on its own: [/christmasdisplay/](https://lookup.space.fast/christmasdisplay/) (light enough for a Raspberry Pi 4: a steady 10 frames a second with whole-dot moves, one 128×64 image scaled under a pre-drawn dot grille).
- **Follow a flight**: ✈ one trip (ends when it lands), or ★ every day's flight number. The ★ button in the header lists what
  you follow with what each is doing now: add by flight number or aircraft code, Show its card, remove one or all. Share links
  never carry your location.
- **Full screen**: the ⛶ button in the header (iPad and desktop) or F; tap and ✕ (or F, Esc) to leave. In Single, full screen alternates each flight's card with the map, that flight's route and details lit (for the delay, 10 s at most). The screen stays on while it is full screen (or opened from the home screen). On an iPhone, add it to
  the home screen for no browser bars.
- **Hotkeys**: F full screen (display only), V cycles matrix / flap / map, S switches board / single, R refreshes, M flip sound, ↑↓ rotation delay
  (0 stops it), ←→ and Space in Single.

## How it works

- **One data model, many displays.** `js/model.js` and `js/rules.js` work out every fact and every word; the views
  (`js/views/*`) only lay them out and draw. Only the view on screen runs; cards off screen don't animate.
- **Light on memory.** An LED card is drawn at the panel's own 128×64, one pixel a dot, and scaled up under one dot grille
  shared by every card; a flap board draws at 2× at most and only while near the screen. A busy airport's whole board is
  ~1.3 MB of canvas in LED and ~5 MB in flap, so switching views stays quick on a phone.
- **Your location stays yours.** The page only ever sends a 0.5° grid cell (~55 km) to the cache; the nearest airport's
  weather is picked in the browser.
- **Shared cache first.** lookup-cache asks the open sources once per area for everyone, about once a minute; the page
  smooths positions in between. Routes come first from static per-airline files (the standing data, rebuilt weekly), with adsbdb asked only when those don't fit; adsbdb answers are kept a week, aircraft details a month, weather 10 minutes. Each area's fetch radius adapts to how busy it is (about 80 aircraft an answer), so JFK answers
  as fast as a quiet field.
- **Browser caching** (`_headers`): map tiles a year (immutable, versioned folder `geo/v1/`), data and images a day.
  Airline logos come through the site (`sf.jsonc` proxy) so the edge keeps one copy for everyone. Code is revalidated each
  visit so updates show at once.
- **Map tiles**: `tools/geo-tiles.py` cuts Natural Earth 1:10m coast, lakes, borders and land into 5° tiles
  (`geo/v1/<lat>_<lon>.json`, ~500 m steps); a view loads only the few tiles it touches.
- No build step: plain ES modules. Tests: `node --test` (Node's own runner).

## Develop

`tools/dev.sh` serves the page on :8785 and, with lookup-cache checked out alongside, the cache on :8786.

## Credits

Aircraft positions: [adsb.lol](https://adsb.lol) (ODbL) and [adsb.fi](https://adsb.fi). Routes: Virtual Radar Server's
[standing data](https://github.com/vradarserver/standing-data) (CC0; each flight number's whole day of stops, rebuilt into
`data/routes/` by `node tools/routes.mjs`), with [adsbdb](https://www.adsbdb.com) as the second opinion. Aircraft: adsbdb. Weather: [aviationweather.gov](https://aviationweather.gov). Map: [Natural Earth](https://www.naturalearthdata.com)
(public domain). Airline codes: [OpenFlights](https://openflights.org). Airports: [OurAirports](https://ourairports.com) (public domain).
Logos: [Jxck-S/airline-logos](https://github.com/Jxck-S/airline-logos), plus a few kept on the site (`img/logos/`) for operators it lacks. Not affiliated with any display maker.
