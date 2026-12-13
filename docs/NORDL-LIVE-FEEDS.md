# Nordl Live feeds (B01) and terms of the held sources

Owner approval 13 Dec 2026 for four free, no-key feeds (B01 inventory, stockwatch#563). Collected once, stored once,
published as small bounded JSON at `https://nordl.dev/data/live/` for the B01 page (`live/`) and any other Nordl page.

## Feeds

| File | Source | Licence / credit | Sections | Min. age | Bound |
|---|---|---|---|---|---|
| `earthquakes.json` | USGS real-time GeoJSON: `2.5_day`, `significant_week` | Public domain (U.S. Government); credit "U.S. Geological Survey" requested | m25Day, significantWeek | 25 min | 400 events |
| `space-weather.json` | NOAA SWPC JSON: planetary Kp (3-hour), estimated Kp (1-min), RTSW solar wind and IMF (active spacecraft only), GOES X-ray 0.1–0.8 nm, latest flare, NOAA scales, alerts (72 h) | Public domain (NOAA) | kp, kpEstimated, solarWind, magneticField, xray, flare, scales, alerts | 25 min | 24 h at 10 min, 6 h at 5 min, 12 alerts |
| `natural-events.json` | NASA EONET v3 `events?status=open&days=30` | Public domain (NASA); each event lists its own source | events | 55 min | 250 events, 24 track points each |
| `satellites.json` | CelesTrak GP, `GROUP=stations` and `GROUP=visual`, `FORMAT=csv` (stored as OMM JSON) | Freely available under CelesTrak's usage policy; no formal licence stated (see below) | stations, visual | 23 h | 40 + 160 element sets |

`index.json` lists each feed's last attempt, last write, last full success and errors.

Each section keeps its source URL, `retrievedAt`, `observedAt` and units; each file its licence and attribution.
A section that fails keeps the previous good one (`status: "carried"`, with its original retrieval time, never
relabelled) or becomes `unavailable`. A file is only replaced by one that passes the strict schema check
(`validate_document`), and the Pages build copies only files that pass it again.

Not stored: computed satellite positions (the page computes them with satellite.js 7.2.0, vendored in `live/vendor/`).

### Collection and publication

- `.github/workflows/live-feeds.yml` (cron `12,42 * * * *`, started on time by the `nordl-scheduler` Worker:
  `ops/scheduler/jobs.json`). One workflow; each feed's minimum age decides whether it is due, so CelesTrak is asked
  once a day and EONET once an hour. `workflow_dispatch` with `force` collects everything now.
- Output goes to the orphan branch **`live-data`**: one force-pushed commit holding only the latest good files, so
  neither `main` nor the repository grows with every run. The run then starts `pages.yml`, whose new staging step
  copies the validated files into the site. Each collection therefore costs one Pages deploy (about every 30 min).
  The Pages build also regenerates the briefing from Stockwatch `main`, as every push to `main` already does.
- The scheduler's `/status` gains a freshness check on `https://nordl.dev/data/live/index.json` (stale after 2 h).
  The Worker needs a redeploy after merge for the new job and check (owner).
- **Archive: none.** The four sources keep their own history (USGS ComCat, EONET closed events) or are
  short-lived operational values; R2 credentials live only in the Stockwatch repository and nordl.dev has none.
  If wanted later, the Stockwatch private R2 archive pattern (`docs/PRIVATE_R2_ARCHIVE.md`) can take a daily copy of
  `live-data`; no bucket was created.

### CelesTrak rules followed (usage policy, updated 16 Nov 2026)

- `FORMAT=csv` (the policy asks for CSV over JSON, ~3x smaller), gzip requested, once a day (GP updates every 2 h).
- No retry and no redirect: any non-200 answer (301, 403, 404, 5xx) stops all further CelesTrak requests in that run
  and is reported in `index.json`; the previous elements are kept.
- No Starlink sample. The policy asks to download only the data needed and is enforcing limits on the Starlink list;
  a 60-object sample would still mean downloading ~11,000. Stations (ISS, Tiangong) and the ~155 brightest satellites
  are small groups.
- Risk: GitHub-hosted runners share IP addresses with other users; a block on a shared address would show as
  "carried" elements and an error in `index.json`.
- No licence text is published by CelesTrak. It describes its data as "freely available to all users". Nordl
  republishes a small subset of element sets with credit; **owner to confirm** that this is acceptable before the
  page is used on video.

## Terms of the held sources (report only, no collectors)

Checked 13 Dec 2026 from the providers' own pages where reachable. "Video" means recorded or streamed broadcast
(for example YouTube). Items marked *unclear* need a written answer from the provider before use.

| Source | Free? | Key? | Rate limits | Web display | Video / broadcast | Attribution | Link |
|---|---|---|---|---|---|---|---|
| Launch Library 2 (The Space Devs) | Yes ("the whole database is open to everyone, for free") | No for 15 requests/hour; free or paid key for more | 15 req/h without key | Yes, no terms page found (thespacedevs.com/terms is 404) | *Unclear*: no stated terms; third-party listings say Apache-2.0 for the API spec only | Not stated; credit "The Space Devs" is the community norm | https://thespacedevs.com/llapi |
| AEMO (Australia) | Yes | No for NEMweb files; developer portal for APIs | Not stated for NEMweb | Yes: AEMO material may be used for any purpose if accurately attributed to AEMO (copyright permissions); confidential and third-party-commissioned material excluded | Yes under the same permission (any purpose), with attribution | "Source: Australian Energy Market Operator (AEMO)" | https://www.aemo.com.au/privacy-and-legal-notices/copyright-permissions (403 to scripts; read via search) |
| OCCTO (Japan) | Yes (public web data) | No | Not stated | *Unclear*: "Copyright OCCTO. All Rights Reserved."; site policy page gives no reuse licence | *Unclear*: needs permission | Required if allowed | https://www.occto.or.jp/en/ |
| ONS Brazil (Dados Abertos) | Yes | No ("available to all, without registration") | Not stated | Yes: portal states free reuse and redistribution, "livres de licença" (no copyright restriction) | Yes by the same statement | Cite "ONS – Operador Nacional do Sistema Elétrico" (good practice) | https://dados.ons.org.br/ |
| Grid-India | Yes (public reports) | No | Not stated | *Unclear*: site refused scripted access; no copyright page found. Sister bodies (CEA, Ministry of Power) differ: CEA allows free reproduction with acknowledgement, MoP requires authorisation | *Unclear* | Required if allowed | https://grid-india.in/ |
| Copernicus / C3S CDS | Yes | Yes (free ECMWF account + API key; accept each dataset's licence on its page) | Request queue limits per user | Yes: Licence to Use Copernicus Products, worldwide, free, commercial use allowed | Yes, with visible attribution; ERA5 terms say attribution must not be moved to end credits or fade out | "Generated using Copernicus Climate Change Service information [year]" ("Contains modified …" when changed) | https://apps.ecmwf.int/datasets/licences/copernicus/ |
| BGS (UK) | Yes | No for web pages | Not stated | Partly: OpenGeoscience data under OGL with "Contains British Geological Survey materials © UKRI [year]"; site terms forbid commercial use of other content; earthquake catalogue records say "no licence provided" | *Unclear* for the earthquake feed: ask BGS | "Contains British Geological Survey materials © UKRI [year]" | https://www.bgs.ac.uk/bgs-intellectual-property-rights/open-government-licence/ |
| UN Comtrade | Free tier | Yes (free subscription key) | 500 calls/day, 100k records per call (free tier) | Restricted: licence restricts redistribution and publication; help pages allow free public visualisation of small extracts, but answers conflict on whether a premium subscription is needed | No without written permission (redistribution restricted) | "Source: UN Comtrade" | https://comtrade.un.org/licenseagreement.html |

Recommendation: ONS and Copernicus (key needed) are usable for web and video with attribution; AEMO is usable with
attribution; Launch Library 2 is fine for web at low volume but needs a word with The Space Devs before video;
OCCTO, Grid-India, BGS earthquakes and UN Comtrade stay held until the provider answers.
