# Nordl Live · B01 pilot

A 1920×1080 broadcast page (`/live/`) that rotates four scenes over data Nordl already publishes. Every number is
read at page load (and every 5 minutes) from public JSON: energy.nordl.dev, stocks.nordl.dev and, since the Nordl
Live feeds (approved 13 Dec 2026), `nordl.dev/data/live/` (USGS, NOAA SWPC, NASA EONET, CelesTrak; no keys;
`docs/NORDL-LIVE-FEEDS.md`).

Rebuilt in this repository from the B01 description on stockwatch#534 (the original offline zip was not
available). It continues B01 rather than replacing it, and keeps its URL controls.

| Scene | Data (published file) | Cadence and label |
|---|---|---|
| Earth now | Sun position from the clock; exchange moves from Cboe Europe end-of-day closes (`stocks.nordl.dev/data/cboe-eod-closes-v1.json`, named via `listing-coverage-v1.json`); `layers.js`: earthquakes (USGS), open natural events (NASA EONET), space weather panel (NOAA SWPC: Kp, solar wind, X-ray), ISS/Tiangong orbits and brightest satellites computed in the browser from CelesTrak elements (satellite.js 7.2.0, `vendor/`) | Day/night is computed live; imagery is historical. "Live" only within 60 min (USGS feed) or 30 min (SWPC 1-minute values); 3-hour Kp and daily EONET events are labelled as such; a last-good copy says so |
| Nordic power system | `energy.nordl.dev/data/energy.json` (Statnett driftsdata, NVE reservoirs, Hva koster strømmen NO1 day-ahead), `fingrid-v2.json` (Fingrid eight-feed projection, CC BY 4.0; falls back to `fingrid-v1.json`) | "Live" only for sub-90-minute operational data; weekly and day-ahead are labelled as such |
| European companies | `cboe-eod-closes-v1.json` (Cboe Europe end-of-day closes; broadcast allowed within the EOD conditions) + `listing-coverage-v1.json` (names, venues, sectors) | Daily, close-to-close, dated session |
| Oil, gas and fuels | `stocks.nordl.dev/data/economic-feeds.json` (U.S. EIA, public domain) | Daily, dated trading day; EIA publishes with a delay |

## URL options

- `?scene=earth|energy|markets|commodities` pins one scene (rotation paused)
- `?dwell=20` seconds per scene (8–300)
- `?program=markets,energy&dwell=20` rotates a selection of existing scenes in order. Duplicate IDs are collapsed, invalid selections use the complete program, and `?scene=` takes precedence. The shared crawl remains independent of the selected scenes.
- `NordlLive.status()` in browser developer tools lists each selected scene, its card elements and input load states. A loaded file may still contain dated observations. Use the displayed observation times for freshness. This is a read-only view.
- `?obs=1` clean output for OBS Browser Source (no controls): the fixed 1920x1080 stage, scaled to fit, full quality
- `?layout=fixed` the same fixed stage with controls (to preview the broadcast layout in a browser)
- `?motion=0` no globe rotation, crawl or pulsing (also follows the system reduced-motion setting)
- `?quality=high|medium|low` overrides the GPU-aware quality tier; `?globe=2d` forces the light 2D globe

Keyboard: ← → change scene, space pauses. Touch: tap a scene bar, swipe sideways, or use the controls; a manual
change pauses the rotation (ordinary pages only, never in OBS output).

## Layout and performance (14 Dec 2026)

- Ordinary `/live/` is fluid (`html[data-layout=fluid]` in `live.css`): the page scrolls and reflows for phones,
  tablets and desktops in either orientation; wide charts scroll sideways inside their cards on phones.
- Each feed renders as soon as it arrives; a slow or failed feed holds up nothing else and its card says "Loading…"
  until then.
- `earth.js` picks a quality tier from the WebGL renderer, memory, cores and data-saver (software renderers get
  low): pixel ratio, antialiasing, frame rate and satellite recalculation follow it, and an ordinary page steps
  down a tier if frames get slow. No WebGL, a shader that fails, or a lost context that does not come back within
  4 s switches to a light 2D canvas globe with the same projection, so layers and exchange marks still draw.
- The globe stops drawing while the page is hidden or the globe is off screen; feeds refresh only while visible.
- Night lights are one same-origin file (`night.webp`, the same NASA GIBS VIIRS Black Marble 2016 composite as the
  Intelligence map basemap) instead of 15 GIBS tile requests.

## Rules kept

- A feed that fails keeps its last good values; a card with no data says "Unavailable" and shows nothing in its place.
- Daily, weekly and day-ahead values are never labelled live.
- Night lights are a 2016 composite and are labelled as historical imagery.

## Part 3A verification

The market average and breadth count only comparable close pairs. Their denominator is shown against all current CEUX closes. The Finland self-supply card pairs consumption and generation at the same observation time. A failed browser refresh marks retained readings and removes failed operational inputs from the ticker. On a cold start the browser needs a published snapshot. No private archive is queried by the page.

Use `python scripts/live_browser_3a.py --public-inputs` from the checkout root with Playwright Chromium installed for an opt-in browser check. The script requests the existing ten public Nordl projections and replays outages, bad inputs and recovery in memory. It does not contact original providers.

The OBS option previews a fixed layout. External broadcast remains on hold pending source and channel approval, including the shared crawl. Statnett and Norwegian day-ahead prices have unknown broadcast status in the reviewed source register. Public web access alone does not clear video use.

## Not yet accepted

- Real GPU browser and OBS recording on the owner's machine (headless checks only so far: 61 fps in software
  rendering, four scenes rotate, no console errors, release gate passes).
- 24-hour endurance and recovery run.
- Video/broadcast redistribution rights per source (web display only so far). Nordic day-ahead prices and Statnett
  data are cleared for the Energy site's own display; YouTube or other monetised video needs a separate check.
- Launches (Launch Library 2) stay held; see the terms table in `docs/NORDL-LIVE-FEEDS.md`. The four live feeds
  are public domain except CelesTrak (freely available, no formal licence; owner to confirm before video).
