# Nordl Live · B01 pilot

A 1920×1080 broadcast page (`/live/`) that rotates four scenes over data Nordl already publishes. Every number is
read at page load (and every 5 minutes) from public JSON: energy.nordl.dev, stocks.nordl.dev and, since the Nordl
Live feeds (approved 13 Dec 2026), `nordl.dev/data/live/` (USGS, NOAA SWPC, NASA EONET, CelesTrak; no keys;
`docs/NORDL-LIVE-FEEDS.md`).

Rebuilt in this repository from the B01 description on stockwatch#534 (the original offline zip was not
available). It continues B01 rather than replacing it, and keeps its URL controls.

| Scene | Data (published file) | Cadence and label |
|---|---|---|
| Earth now | Sun position from the clock; exchange moves from `stocks.nordl.dev/data/signals.json`; `layers.js`: earthquakes (USGS), open natural events (NASA EONET), space weather panel (NOAA SWPC: Kp, solar wind, X-ray), ISS/Tiangong orbits and brightest satellites computed in the browser from CelesTrak elements (satellite.js 7.2.0, `vendor/`) | Day/night is computed live; imagery is historical. "Live" only within 60 min (USGS feed) or 30 min (SWPC 1-minute values); 3-hour Kp and daily EONET events are labelled as such; a last-good copy says so |
| Nordic power system | `energy.nordl.dev/data/energy.json` (Statnett driftsdata, NVE reservoirs, Hva koster strømmen NO1 day-ahead), `fingrid-v2.json` (Fingrid eight-feed projection, CC BY 4.0; falls back to `fingrid-v1.json`) | "Live" only for sub-90-minute operational data; weekly and day-ahead are labelled as such |
| European companies | `signals.json` (Stockwatch daily scan) | Daily, close-to-close, dated session |
| Oil, gas and fuels | `stocks.nordl.dev/data/economic-feeds.json` (U.S. EIA, public domain) | Daily, dated trading day; EIA publishes with a delay |

## URL options

- `?scene=earth|energy|markets|commodities` pins one scene (rotation paused)
- `?dwell=20` seconds per scene (8–300)
- `?obs=1` clean output for OBS Browser Source (no controls)
- `?motion=0` no globe rotation, crawl or pulsing (also follows the system reduced-motion setting)

Keyboard: ← → change scene, space pauses.

## Rules kept

- A feed that fails keeps its last good values; a card with no data says "Unavailable" and shows nothing in its place.
- Daily, weekly and day-ahead values are never labelled live.
- Night lights are a 2016 composite and are labelled as historical imagery.

## Not yet accepted

- Real GPU browser and OBS recording on the owner's machine (headless checks only so far: 61 fps in software
  rendering, four scenes rotate, no console errors, release gate passes).
- 24-hour endurance and recovery run.
- Video/broadcast redistribution rights per source (web display only so far). Nordic day-ahead prices and Statnett
  data are cleared for the Energy site's own display; YouTube or other monetised video needs a separate check.
- Launches (Launch Library 2) stay held; see the terms table in `docs/NORDL-LIVE-FEEDS.md`. The four live feeds
  are public domain except CelesTrak (freely available, no formal licence; owner to confirm before video).
