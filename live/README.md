# Nordl Live

## WEB3 · 4C.4 candidate checks

The interactive web player and the TV rehearsal (`/live/?tv=1`) use the same public inputs. The B01 notes below describe the earlier pilot. This candidate leaves the fixed OBS outputs and the desk Worker alone.

### What the clocks measure

Open the Brief in the same tab and expand **On-screen timing and sources**. The counters cover up to 20 recent complete reports with a direct newsroom post published after the tab opened and a matching fast desk receipt. The elapsed time includes waiting for the desk, delivery to this tab, and presentation. It starts at the first cited post. It cannot measure time from the incident itself or prove that nobody reported it sooner.

- A headline alone, an index timestamp or a publisher alert cannot pass. The explanation must be visible with the headline.
- The map counter additionally requires a matching visible regional map. The log distinguishes insets, larger regional maps, automatic globe zooms and static globe focus with reduced motion. A regional locator does not establish an exact incident location.
- Confirmation can permit an automatic interruption. It does not restart the publication clock. A site with zero eligible reports has no latency result. The current tab includes time spent paused or away.
- `python -B scripts/live_browser_3a.py --public-inputs` exercises the browser using replayed inputs and synthetic events. Keep those results separate from a real open-tab observation. `node --test scripts/live_delivery.test.cjs` covers the time boundary, exclusions and hour changes offline.

### Read-only observations on 20 December 2026 UTC

| Check | Observation |
|---|---|
| Web player | All 14 scenes opened at 390 and 1440 pixels. Previous, next, pause and resume worked. No empty active scene or horizontal overflow in this pass. |
| Finland | At the observation time the production and consumption pair was 23:18 UTC. Reserve data reached 23:21. Date the chart from plotted series and self-supply from the actual pair. A failed refresh still marks retained data. |
| Oslo | The first local hour started at 23:00 UTC. The public file no longer included yesterday. Show the prior value only when available in the file or as a matching adjacent NO1 interval already seen in this tab. A new tab can show n/a. |
| Stocks | 288 of 312 Cboe Europe closes had comparable previous closes for the 18 December session. The file was generated on 20 December. Display the session and separate collection time without inventing trade timestamps. |
| Public TV and local rehearsal | 13 successful desk responses in the public run and 21 in a separate candidate run using public feeds. Neither run received a qualifying new report. The live two-minute target remains unverified. |

## B01 pilot history

A 1920×1080 broadcast page (`/live/`) that rotates four data scenes and one editorial space scene. The four data scenes refresh at page load and every five minutes from public JSON on energy.nordl.dev, stocks.nordl.dev and, since the Nordl
Live feeds (approved 13 Dec 2026), `nordl.dev/data/live/` (USGS, NOAA SWPC, NASA EONET, CelesTrak; no keys;
`docs/NORDL-LIVE-FEEDS.md`).

Rebuilt in this repository from the B01 description on stockwatch#534 (the original offline zip was not
available). It continues B01 rather than replacing it, and keeps its URL controls.

| Scene | Data (published file) | Cadence and label |
|---|---|---|
| Earth now | Sun position from the clock; exchange moves from Cboe Europe end-of-day closes (`stocks.nordl.dev/data/cboe-eod-closes-v1.json`, named via `listing-coverage-v1.json`); `layers.js`: earthquakes (USGS), open natural events (NASA EONET), space weather panel (NOAA SWPC: Kp, solar wind, X-ray), ISS/Tiangong orbits and brightest satellites computed in the browser from CelesTrak elements (satellite.js 7.2.0, `vendor/`) | Day/night is computed live; imagery is historical. "Live" only within 60 min (USGS feed) or 30 min (SWPC 1-minute values); 3-hour Kp and daily EONET events are labelled as such; a last-good copy says so |
| Nordic power system | `energy.nordl.dev/data/energy.json` (Statnett driftsdata, NVE reservoirs, Hva koster strømmen NO1 day-ahead), `fingrid-v2.json` (Fingrid eight-feed projection, CC BY 4.0; falls back to `fingrid-v1.json`) | "Live" only for sub-90-minute operational data; weekly and day-ahead are labelled as such |
| European companies | `cboe-eod-closes-v1.json` (Cboe Europe end-of-day closes; broadcast allowed within the EOD conditions) + `listing-coverage-v1.json` (names, venues, sectors) | Daily, close-to-close, dated session |
| Space launches | Reviewed mission facts in `launches.js`, links to official sources, regional locations on the shared globe | Scheduled targets expire at the target time. Approximate dates expire on editorial review. Only verified past launches appear as archived. |
| Oil, gas and fuels | `stocks.nordl.dev/data/economic-feeds.json` (U.S. EIA, public domain) | Daily, dated trading day; EIA publishes with a delay |

## URL options

- `?scene=earth|energy|markets|commodities|launches` pins one scene (rotation paused)
- `?dwell=20` seconds per scene (8–300)
- `?program=markets,energy&dwell=20` rotates a selection of existing scenes in order. Duplicate IDs are collapsed, invalid selections use the complete program, and `?scene=` takes precedence. The shared crawl runs on the four data scenes. Space has its own mission-only crawl.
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

## Part 3C · Live and Space

Try `?scene=launches` for the mission selector or `?obs=1&program=earth,launches&dwell=20` for a rehearsal. Each automatic visit advances one mission. Manually choosing Space opens the earliest reviewed scheduled launch. Only precise future targets get a time remaining label. Space uses the existing globe and keeps its own ticker. New scheduled entries need a UTC target, a source link and a review date. An approximate target needs a separate review deadline. A passed target is removed until a confirmed archive record is supplied. This snapshot cannot detect early delays, cancellations or liftoffs. No player, external launch API or telemetry is loaded.

The music control starts the 48-second original Polar Light loop only on request. It is silent by default, including OBS, and uses local Web Audio synthesis. No preference is stored. Phone charts show the latest available values with individual timestamps in place of wide plots. The regular Earth, Energy, Markets and Commodities sources still load in the main app even if a program excludes them.

## Not yet accepted

- Real GPU browser and OBS recording on the owner's machine (headless checks only so far: 61 fps in software
  rendering, earlier four-scene run, no console errors, release gate passes).
- 24-hour endurance and recovery run.
- Video/broadcast redistribution rights per source (web display only so far). Nordic day-ahead prices and Statnett
  data are cleared for the Energy site's own display; YouTube or other monetised video needs a separate check.
- Automated launch imports (Launch Library 2) stay held, see the terms table in `docs/NORDL-LIVE-FEEDS.md`. The four live feeds
  are public domain except CelesTrak (freely available, no formal licence; owner to confirm before video).

## Part 3D · Shared web data

The interactive website adds `?scene=brief` and the NASA schedule button in Space. Scrolling or choosing a view pauses rotation. The existing fixed and OBS programs stay at five scenes and skip the new feeds entirely. See [the shared catalog and reuse rules](../docs/NORDL-LIVE-FEEDS.md#shared-web-feeds--part-3d). The browser replay now loads the shared projections as well as the original ten inputs.

## Part 3E · Web programme

The headline strip alternates dated Commission and UK foreign affairs updates during playback. These are official statements. A statement, article count or countdown cannot trigger a map report. The programme excludes retained headlines and stops using the news strip when the feed is older than two hours or the update is older than two days. Shared HTTP 429 responses defer normal retries for six hours.

The Earth map can take over the default programme for 18 seconds for a USGS-reviewed earthquake of M6.5 or above within 90 minutes of origin. Both the observation and retrieval must be current within 45 minutes. The programme remembers the previous scene and camera. A change to the reviewed observation or loss of current data ends the report. A revision needs a magnitude change of at least 0.3 and a newer timestamp to repeat. The three-minute cooldown and event memory are local to this page session. Viewers can disable these interruptions, pause, or open a manual map review from Brief. Custom programmes, pinned scenes and fixed output never interrupt automatically.

Space links NASA's calendar with launch services data. Only reviewed combinations of mission, site and vehicle get a globe profile. Additional NASA plans remain in the schedule. Plans older than 12 hours are excluded from automatic profiles. There is no inference of liftoff, global completeness or video rights.

## Part 3F · World in focus

The interactive site opens on News. Brief remains a manually selected reading view and is skipped during automatic playback. Choose a story, inspect its citations or switch to storm tracks. Watch opens a channel chooser. Choosing a channel pauses any active background music. Close the player to remove the iframe. Music can be restarted manually.

The default fixed layout retains its five existing scenes. For an opt-in 1080p map rehearsal, use `?obs=1&program=world,earth,launches&dwell=20`. World in fixed mode draws historical storm tracks from the existing NASA EONET observations. It excludes the new text feed and all video embeds. A globe and daylight caption remain available when recent tracks are missing. This preview does not grant distribution rights for fixed sources, the crawl or any streams.

Run `python scripts/live_browser_3a.py --public-inputs` for public-feed replay after publication. The channel tests intercept player requests. Check actual availability separately. See [Part 3F sources](../docs/NORDL-LIVE-FEEDS.md#part-3f--world-reporting-and-player-permissions).

## Part 3G · News, Grid, Air and Ships

Open the [web programme](https://nordl.dev/live/) for Nordl bulletins. The News globe distinguishes developing stories, corroborated updates, general coverage links and dated community reporting. Follow the publisher links to read the source. The website can interrupt automatic playback for recent matching reports. Manual programmes, pinned scenes, paused readers and fixed output stay outside automatic interruptions.

Try [the three maps](https://nordl.dev/live/?program=grid,air,sea&dwell=20) or choose Grid, Air or Ships from the navigation. Pick a row to focus the map. Flight routes show the Oslo timetable, and shipping shows groups observed around Finland. Grid arrows show the direction of measured power transfer. These interactive scenes stay off the fixed programme. See [source notes](../docs/NORDL-LIVE-FEEDS.md#part-3g--website-bulletins-and-network-maps).

## Part 3H · Player and television rehearsal

The four subjects are World, Markets, Energy and Space. Watch TV opens the [rehearsal](https://nordl.dev/live/?tv=1). The World section includes Earth, News, Air, Ships and Brief. Energy includes Power, Fuels and Grid. Direct scene links and custom playlists are preserved. The Earth overview links to markets, grid flows, shipping and the launch calendar. Its seven-market sample reports comparable and available Cboe venue closes separately. The market count follows the data.

TV uses the web player, animated camera, original opt-in theme and on-screen captions. It keeps Brief outside rotation and never relays external video. Exit returns to interactive mode. This is a website preview. The existing fixed OBS mode remains separate. Narration and continuous external video encoding are still pending.

The [source and operation notes](../docs/NORDL-LIVE-FEEDS.md#part-3h--live-desk-and-traffic) describe current limitations. Run `node --test ops/live-desk/source.test.mjs`, Python unittest discovery under scripts and `python scripts/live_browser_3a.py --public-inputs`. The latter replays the public files in Chromium. Test the minute trigger separately with Wrangler before changing a production schedule.
