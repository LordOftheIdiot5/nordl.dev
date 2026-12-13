# Nordl Live · B01 pilot

A 1920×1080 broadcast page (`/live/`) that rotates four scenes over data Nordl already publishes. It adds no
collector, schedule, provider or key: every number is read at page load (and every 5 minutes) from the public
JSON of energy.nordl.dev and stocks.nordl.dev.

Rebuilt in this repository from the B01 description on stockwatch#534 (the original offline zip was not
available). It continues B01 rather than replacing it, and keeps its URL controls.

| Scene | Data (published file) | Cadence and label |
|---|---|---|
| Earth now | Sun position from the clock; exchange moves from `stocks.nordl.dev/data/signals.json` | Day/night is computed live; imagery is historical (NASA Blue Marble day, NASA GIBS VIIRS Black Marble 2016 night lights) |
| Nordic power system | `energy.nordl.dev/data/energy.json` (Statnett driftsdata, NVE reservoirs, Hva koster strømmen NO1 day-ahead), `fingrid-v1.json` (Fingrid, CC BY 4.0) | "Live" only for sub-90-minute operational data; weekly and day-ahead are labelled as such |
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
- Space scene (orbits, launches) needs new collectors (CelesTrak, Launch Library 2): held for owner approval.
