# Intelligence map

Production copy of the V13 Nordl intelligence map (review package `Nordl-Map-V13-Preview.zip`,
SHA256 `43144bb77a320b8add4f7959c3f26d549cf8ba32fc6c6ee3fea7f6948c7a665e`; checkpoint stockwatch#534
comment 7666253857, 34/34 unit tests and 14/14 offline browser contexts in the package).

| File | Origin |
|---|---|
| `globe.js`, `map.css`, `activity-data.js`, `facility-data.js`, `facility-directory.js`, `earth.webp`, `relief.webp`, `globe-texture.webp`, `BASEMAP-LICENSE.txt` | byte-identical to the package (SHA256SUMS) |
| `globe.js`, `map.css` (V2 Earth, 13 Dec 2026) | package files plus `scripts/patch_globe_v2.py` (idempotent, marker `NORDL-V2-EARTH`): premultiplied-alpha fix for the bright-blue panel some GPUs showed, day/night lit by the real sun position (UTC), NASA night lights, space backdrop, quieter controls, two mobile layout fixes. Same patch in Stockwatch |
| `night.webp` | NASA GIBS VIIRS Black Marble 2016 composite (level 2, 2048x1024), NASA imagery, no copyright; credit shown under the map |
| `map.js` | package file plus the documented "Nordl production hooks" (admitted companies, live dated closes) and three wording fixes (quote dates, "No published price"); same as Stockwatch's |
| `index.html`, `globe.html` | built from the package by `scripts/prepare_intelligence_map.py` |
| `registry-live.js` | written at each deploy by `scripts/build_map_registry.py`; the committed copy is the fallback |
| `live.js` | same file as Stockwatch's: at page load reads `https://stocks.nordl.dev/data/signals.json` (dated closes from the hourly scan) and `onboarding-registry.json`, then starts the renderer; `NORDL_PRICE_RECORD` matches a scan ticker (`NVDA`) to its listing (`listing:XNAS:NVDA`) only when exchange, ticker ending and currency agree; if a read fails, the snapshot / `registry-live.js` stays and the source notes say so |

## How new companies appear

1. The owner admits a company in the Stockwatch onboarding admin (canonical D1 registry; admission controls
   unchanged). The daily suggestion finder only proposes companies; nothing is admitted automatically.
2. The hourly Stockwatch scan publishes `https://stocks.nordl.dev/data/onboarding-registry.json`.
3. The nordl.dev deploy (daily 06:45 UTC, after the briefing, and on every push) runs
   `scripts/build_map_registry.py`, which adds every enabled company missing from the map snapshot.
4. The globe, the company directory and search pick it up. Listed companies sit at their exchange's existing
   map point; unlisted companies are listed as "Unlocated". No coordinates, relationships, prices or
   activity are invented for them.

If the registry cannot be read or fails validation, the committed `registry-live.js` stays and the deploy
continues.

## Retained snapshot (unchanged from V13)

552 company records, 137 price matches, 34 documented relationships, 275 historical mineral features, 27
facility records / 24 IDs. These are the review snapshot and are labelled as such in the page's source notes.
Prices are now read live (Stockwatch hourly scan, then Cboe Europe and Marketstack closes). Every price shows its
date; a saved close from an earlier session, or any close five or more days old, reads "Last saved price" and has no
change. `scripts/map-prices.test.mjs` fails, with the names, when a published price reaches no company. Relationships, facilities and
briefing activity are still the snapshot; connecting them to the existing authorised interfaces is follow-up work.
