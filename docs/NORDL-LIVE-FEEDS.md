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

## Shared web feeds · Part 3D

The existing Live collector, live-data branch and Pages copy step now support additional web projections. No new timer, credential, paid provider or archive job. The existing four feeds retain their previous scope and format. No match results, partner video, external broadcast or automatic interruption.

For a Nordl website or report renderer, read [the public catalog](https://nordl.dev/data/live/index.json). Resolve each file relative to that directory. Require the expected schema, feed, web permission, source and section status. Use the records in `sections.records.data.items`. Display original attribution, times, units and a source link. Treat titles and URL fields as untrusted. Render as text, with HTTPS links limited to the listed domains. The catalog advertises the new feeds even when first collection fails. A missing file means no accepted observations. The latest attempt is not a freshness stamp.

| Feed | Minimum interval in minutes | Output and limits |
|---|---:|---|
| uk-diplomacy | 25 | [FCDO](https://www.gov.uk/government/organisations/foreign-commonwealth-development-office) via GOV.UK Atom. Titles, direct links and update times under [OGL v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). These timestamps can represent amendments. |
| eu-releases | 25 | [Commission Press Corner RSS](https://ec.europa.eu/commission/presscorner/api/rss?language=en). Original titles, UTC dates and links credited to the European Union under [CC BY 4.0](https://commission.europa.eu/legal-notice_en). |
| launch-plans | 345 | [NASA Launch Services](https://public.ksc.nasa.gov/lspeducation/upcoming-missions/) mission, site, vehicle and published planning window. Informational facts with a source link. |
| launch-schedule | 345 | [NASA schedule](https://www.nasa.gov/event-type/launch-schedule/) with visible windows and source links. Hidden timestamps are often placeholders. No inferred launch time or outcome. |
| space-releases | 115 | [NASA](https://www.nasa.gov/feed/) official release links and titles only, as available in the general feed. |
| ecb-releases | 55 | [ECB](https://www.ecb.europa.eu/rss/press.html) release titles and links. |
| fed-releases | 55 | [Federal Reserve Board](https://www.federalreserve.gov/feeds/press_all.xml) monetary releases only. |
| norway-releases | 55 | [Norges Bank](https://www.norges-bank.no/en/rss-feeds/Press-releases---Norges-Bank/) release titles and direct links. |
| euro-rates | 115 | [ECB reference rates](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml) per euro. Two source dates, no fabricated session or intraday timestamp. |
| euro-inflation | 690 | [Eurostat prc_hicp_minr](https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=en), EA21, all items, annual percent change. Preserve source status including estimates. |
| us-weather | 25 | [US NWS](https://www.weather.gov/) severe and extreme actual message counts grouped by event and severity, as of the snapshot. No safety advice, media or predictions. Counts can include several messages per incident. |
| news-volume | 55 | [GDELT Project](https://www.gdeltproject.org/) DOC 2.0 raw counts for earthquake OR flooding OR wildfire. Intervals can be absent or old. They measure coverage, never confirmation. No article bodies, headlines or pictures. |

The half-hour GitHub workflow checks minimum ages. A failed refresh keeps a validated copy marked carried, with original retrieval and observation times. The website checks snapshots every five minutes. Calendar observation time denotes a check of the schedule. Rates use the actual reference dates in each row. Display the original publication time of any headline. The existing permanent archive approvals do not expand to these feeds.

These projections are approved for the free website only. Read the per-file notice and source terms before additional uses, including [NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/), [ECB](https://www.ecb.europa.eu/home/disclaimer/html/index.en.html), [Fed](https://www.federalreserve.gov/disclaimer.htm), [Norges Bank](https://www.norges-bank.no/en/disclaimer/), [Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice), [NWS](https://www.weather.gov/index.php/disclaimer) and [GDELT](https://www.gdeltproject.org/about.html). Do not enable paid redistribution, archival writes or broadcast from a successful HTTP response. No approved commercial republication of global launch API data was established.

To add a provider, extend `SOURCES` and its strict row validator in `scripts/live_shared.py`, provide a small non-network fixture and tests in `scripts/test_live_feeds.py`, and check availability and permissions separately per consumer. Only enable after owner approval. Run the existing Live unit tests before using `live_feeds.py --check`. If a provider has to be withdrawn, stop consuming it, remove its projection from publication and the catalog and verify withdrawal. Do not treat a source outage as a rights change.

## Part 3F · World reporting and player permissions

Reviewed 16 December 2026 for the public website only. The existing due check for `world-reports` is 25 minutes. Collection depends on the current GitHub schedule and upstream availability. This is a community-curated digest, separate from direct publisher wires and independent confirmation.

- [Wikipedia Current events](https://en.wikipedia.org/wiki/Portal:Current_events) supplies dated community summaries. Follow the [reuse terms](https://foundation.wikimedia.org/wiki/Policy:Terms_of_Use/en) and [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Attribute the contributors through each linked daily page. The text is adapted by removing markup, normalising spacing and separating citations. Keep the adapted summaries under the same licence. Publishers are outbound citations only. No fetching publisher content, imagery or article excerpts.
- Select dated leaf entries with at least one identifiable news link. Do not infer a publication time. A new-report label requires a new source URL, a same-day entry and a previous observation within one hour. Display it for up to one hour from first detection. No news interrupts, no claim of independent verification. Region labels describe context, not confirmed coordinates.
- The existing website licence flags stay separate from the licence on the source material. No paid distribution, private archive writes or external broadcasts authorised here.
- [YouTube terms](https://www.youtube.com/t/terms) and [embedding guidance](https://support.google.com/youtube/answer/171780?hl=en) support website playback through the unmodified player when enabled by the publisher. The website requests an iframe only after the viewer selects a channel. No autoplay, video copying, audio extraction, restreaming or fixed-output players. YouTube may process connection details. Channel availability and geographic restrictions can change. Check the actual player when replacing a stream. Metadata alone gave false positives for two expired NASA streams.
- Official players checked for [France 24](https://www.youtube.com/watch?v=HvZt-nh9sGg), [Sky News](https://www.youtube.com/watch?v=53SxFKpbKDE), [NASA Earth](https://www.youtube.com/watch?v=1NnJYU17ulc) and [NASA station](https://www.youtube.com/watch?v=zY-ep8L9KGQ). SpaceX and ESA coverage stays on the operator's own pages. No general webcast or launch database redistribution grant assumed.
- New site and vehicle checks use [SpaceX's launch board](https://www.spacex.com/launches/), [NASA's Starliner update](https://www.nasa.gov/blogs/commercialcrew/2026/12/14/ula-team-begins-early-atlas-v-preps-for-nasas-boeing-starliner-1/), [Artemis III](https://www.nasa.gov/mission/artemis-III/), [Blue Moon](https://www.nasa.gov/event/clps-flight-blue-origins-blue-moon-mark-1/), [New Glenn](https://www.blueorigin.com/news/the-road-to-deep-space-starts-with-the-moon) and [Cape Canaveral](https://www.blueorigin.com/news/returning-launch-complex-36-to-two-pads). The date-only Starlink card expires at the start of the advertised UTC date. There is no automated SpaceX scrape.

## Part 3G · Website bulletins and network maps

Reviewed 16 December 2026. The existing Live refresh checks three additional shared sources when due after 25 minutes. The half-hour workflow can miss updates, especially between GDELT samples. Show the check time and distinguish retained data. Website use only. This change adds no archives, video feeds, external broadcast, accounts or schedules.

- [GDELT Article List](https://blog.gdeltproject.org/announcing-the-gdelt-article-list-rss-feed/amp/) supplies a rolling sample of coverage. Credit and link the [GDELT Project](https://www.gdeltproject.org/about.html). Compare titles in memory, remove duplicate URLs and normalised titles, keep publisher links, index times and topic codes. Generate short event sentences from a finite set of explicit actions. Do not republish publisher text, images or videos. Do not fetch linked articles. Index time gives no guarantee of event time, publication time or independent reporting.
- General topics can appear as links. A single supported event may appear in News as developing. To interrupt the default web programme, two distinct approved publishers in the current batch must match the same event sentence, area and topic within 30 minutes, with fresh feed and check times. Disagreement suppresses that topic for the area. Distribution of the same wire report by multiple publishers remains possible. End the interruption when evidence expires or changes. Respect pause, manual mode and map opt-out. No community digest, government press release, keyword count or old news pointer can trigger a news interruption.
- [Flight data from Avinor](https://partner.avinor.no/en/services/flight-data/). Keep the linked credit next to the Oslo timetable. Aggregate passenger movement counts by route, remove cancellations and skip unknown map endpoints. Lines are schematic. No tracking, estimates of airborne positions, aircraft identifiers or passenger information.
- [Fintraffic / Digitraffic](https://www.digitraffic.fi/en/marine-traffic/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [service terms](https://www.digitraffic.fi/en/terms-of-service/). Identify the client. Deduplicate vessel observations in memory and aggregate to half-degree latitude by one-degree longitude cells with at least three vessels. Keep the credit, transformation and as-provided notice. Figures exclude sparse cells and reflect receiver coverage. Unsuitable for navigation.
- The Grid map uses existing Nordl Energy Statnett observations. Draw arrows between representative zones, not physical transmission lines. Distinguish observed flows from generation and demand.
- Map outlines use [public domain Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) v5.1.2, the 50m coastline and the existing Energy atlas 110m borders. Clip to the northern European view and simplify for the canvas. The source coastline SHA-256 is `271f1c4c1908312bac6b29d158ea1356544beafc129f260005300913aa5ea283`.

## Part 3H · Live desk and traffic

The [website desk](https://nordl-live-desk.gauchovidar.workers.dev/v1/live) refreshes on a one-minute Cloudflare Cron Trigger. A visible Live player checks it every 20 seconds. Edge responses can be reused for ten seconds. These intervals target delivery within one to two minutes of a report becoming visible to Nordl. Publication, indexing, corroboration and network delay can all be longer. The [GDELT article list](https://blog.gdeltproject.org/announcing-the-gdelt-article-list-rss-feed/) has shown batched updates and unavailable minute files in our tests. Show the source clock. Never derive publication time from the check.

- One Durable Object per deployment performs the checks. The public GET cannot trigger collection. There are no API keys. One key replaces the previous snapshot, with no historical API, tracks or archive writes. Cloudflare service recovery can retain older states according to the platform's policy.
- The shared desktop and mobile player rejects regressing samples and failed checks. Only a fresh fast response or the ordinary eligible Pages projection can drive web alerts. The 3G corroboration conditions still apply. Multilingual subject links are discovery only. A pair of publications can still originate from one wire story. First indexed time cannot verify occurrence time. Replays and fixtures never enter the public feed.
- Each finite news template and its citation must agree on the place and action. Suppress conflicting reports. Stop the map when matching evidence is withdrawn. The title and context are Nordl text. Credit and link GDELT. Other publisher text, articles, pictures and videos stay with their owners.
- [Fintraffic / digitraffic.fi](https://www.digitraffic.fi/en/marine-traffic/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Join current civil passenger, cargo and tanker reports in memory, then remove names, identifiers and routes. Each result contains two coordinates rounded to three decimals, the observation time and broad vessel class. Only positions newer than five minutes qualify. Older grouped fallback data uses its own timestamp and legend. Coverage is partial and unsuitable for navigation.
- [ADS-B.lol](https://www.adsb.lol/docs/open-data/api) returned rate limits. Keep the Avinor schedule layer distinct. [Kystverket](https://www.kystverket.no/en/sea-transport-and-ports/ais/access-to-ais-data/) supplied a raw stream during a short check. Its position and ship-type messages arrive separately. Continuous ingestion, identity matching and cost need assessment before enabling that source. Neither source is scheduled.
- Monthly budgets and [Cloudflare Worker limits](https://developers.cloudflare.com/workers/platform/limits/) matter before wider distribution. Budget 1,440 scheduled runs and at most 4,320 regular polls per uninterrupted visible viewer per day before visibility changes and reloads. Browser clients stop polling while hidden. A wider rollout requires reassessing concurrent usage, delivery costs and upstream rights. No external video distribution.

## Part 3I · Global web coverage

The same Worker reads the [public author feed](https://docs.bsky.app/docs/api/app-bsky-feed-get-author-feed) of 16 newsrooms every minute. Match the publisher domain and decentralized ID together. Skip reposts, replies, labelled posts and old records. Use metadata and links only. Neither post text nor media enters the snapshot. A direct timestamp means posted. An index timestamp means indexed. The newsroom count measures successful checks. A topic link is discovery only. Matching fresh structured decisions from different newsrooms remain necessary for camera interruptions. Two editorial brands may share reporting. No deadline applies to independent confirmation. If a direct post disappears it drops from the next successful snapshot. On loss of the fast desk the regular shared projection remains available.

The same scheduled refresh checks [TWSE dataset 11549](https://data.gov.tw/en/datasets/11549) every six hours after a valid session and preserves the complete last valid selection. ROC dates become ISO trading dates in the display. Six TWD closes, no index. Credit the Securities and Futures Bureau, FSC and TWSE under the [Open Government Data License](https://data.gov.tw/en/license). City clocks express local time only. The ranking is a dated adaptation of [Wikipedia contributors' PwC Global Top 100 table](https://de.wikipedia.org/wiki/Liste_der_gr%C3%B6%C3%9Ften_Unternehmen_der_Welt), CC BY-SA 4.0, with normalized names and USD billions.

The following hosted widgets only load on request in the interactive player. They receive the viewer's connection information and serve their own data and attribution. Closing the dialog removes the frame. They provide no API, archive, streaming or redistribution grant to Nordl.

- [TradingView market quotes](https://www.tradingview.com/widget-docs/getting-started/) with original attribution and [provider terms](https://www.tradingview.com/policies/). Delays and exchange availability vary. Japan is represented through a US receipt, a fund and a FOREX.com product.
- [AvioADSB](https://avioadsb.org/flight-tracker-widget) for worldwide aircraft within receiver coverage.
- [Shyppy](https://shyppy.cy/vessel-widget) for a sample of 16 container ships. Coverage gaps leave last reported locations. [CruiseShipTracking](https://www.cruiseshiptracking.com/tools/embed-tracker) updates every 30 minutes. Baltic AIS remains separate. No continuous global fleet coverage or saved tracks.

## Part 3J · Globe positions and event reporting

The existing minute desk now includes an anonymous ferry sample from [Entur SIRI Lite](https://developer.entur.no/open-data/realtime) under [NLOD](https://developer.entur.no/terms-of-service). Inneholder data under Norsk lisens for offentlige data (NLOD) tilgjengeliggjort av Entur AS. Use monitored ferry journeys with a valid observation and expiry. Treat the first delivery as a sample. Deduplicate and round coordinates. The Norwegian service and Baltic AIS are separate samples, without cross-provider identity matching. Both expire at five minutes. Dense points share markers on the overview. The detailed view uses separate colours for vessel categories. No identities, inferred motion, journey history or navigational use.

The [ADS-B.lol API](https://www.adsb.lol/docs/open-data/api) supplies a sample of one airliner type per request. Rotate types and require airline-coded, recent airborne observations. Exclude flagged, unrecognized and ground records. The aircraft portion of the [public snapshot](https://nordl-live-desk.gauchovidar.workers.dev/v1/live) contains information from ADS-B.lol. The rounded and filtered aircraft data is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Respect the keyless quota, back off on throttling, and expire observations at five minutes. Without a fresh sample show the explicitly labelled Avinor timetable in Air. Keep the hosted views separate. The first cloud checks returned no usable aircraft. Do not advertise full global position coverage.

Direct and indexed reports use finite fact templates. A reported local incident carries a separate summary field and cannot create a two-source alert. In particular, the same country and topic do not establish a common incident. A qualifying interruption still needs separate trusted publishers, a matching action and region, freshness, and no conflicting event. The reading panel retains discovery links. The rotating programme shows actual reports with source and timing. Local tests include expiry, conflicting reports, anonymous markers, a simulated confirmation, withdrawal and the return to the previous programme. The TV rehearsal remains a website feature. No third-party widgets are opened automatically.

## Part 3K · Regional traffic candidate

The minute Worker can use a [FlyItalyADSB Free key](https://flyitalyadsb.com/data/api/). In Workers & Pages, select nordl-live-desk, then Settings, Variables and Secrets, Add, Secret. Set the name to FLYITALY_API_KEY and deploy. Keep the value out of Git, logs, browser code and chat. The secret only goes to the FlyItalyADSB API as an X-Api-Key header with redirects disabled. Preserve Worker variables during a code deployment. The previous player ignores this optional data.

Each successful tick samples six regions, up to 500 km each. Four groups cover 24 areas. A 31-day month at the planned rate uses up to 267,840 of the [300,000 free requests](https://flyitalyadsb.com/data/api/). Use a dedicated key and check usage before extending coverage. Retain only the most recent frame per area. Suppress ground, unrecognized, flagged and stale reports, round coordinates and limit output to 140 recent reports per area. The filtered regional aircraft data is adapted from [FlyItalyADSB](https://flyitalyadsb.com/) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [product terms](https://flyitalyadsb.com/data/products/using-the-data/). This is a sample for Nordl viewers. No live data resale or navigational use.

The Brisbane candidate reads Translink's ferry-only GTFS-RT feed under [CC BY 4.0](https://app.translink.com.au/about-translink/open-data). Apply geographic bounds and a five-minute freshness limit to timestamped vehicle positions. Keep source-specific credits and distinguish public ferries from maritime AIS. Without any fresh position, keep the separately labelled timetable or grouped fallback. Test using synthetic positions with no credentials before connecting production sources. No paid access, new schedules, tracks or external broadcast.

## Part 3L · Shared electricity, traffic and reporting

Use the existing public Live desk snapshot. The player reads the optional fields below and still accepts the prior version. Reuse these observations through approved shared views with the same timestamps, caveats and credits. Publication on other sites or in an external broadcast requires a separate check.

- The [Réseau Mistral feed and timetable](https://transport.data.gouv.fr/datasets/reseau-de-transport-urbain-de-la-metropole-toulon-provence-mediterranee) from Métropole Toulon Provence Méditerranée are under Licence Ouverte 2.0. Match the three maritime lines 8M, 18M and 28M (route type 4) and scheduled trips within the bay. Recheck the line codes against timetable changes. The optional provence array holds rounded, anonymous, timestamped ferry points with kind 11. Never publish bus records. These are service observations with partial coverage, unsuitable for navigation.
- The [NESO Carbon Intensity API](https://api.carbonintensity.org.uk/) provides Great Britain generation mix and estimated and forecast emissions intensity under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The britain object pairs the generation and intensity endpoints by identical completed UTC half hours. Keep the nine original percentages, including imports. Combine biomass, coal, hydro and other for display. Intensity is in gCO₂/kWh. Preserve a matching pair during a gap, marking it retained after 60 minutes. The estimate can be revised. No price inference. Use the existing minute trigger with a separate due time for this half-hour reading.
- The international object combines 22 pinned original newsroom accounts. The previous press field stays at 16 for older players. AFP, The Hindu, ABC Australia, The Journal, The Globe and Mail and POLITICO Europe supply additional discovery links through the [public author feed](https://docs.bsky.app/docs/api/app-bsky-feed-get-author-feed). Only a narrow set of Nordl fact templates can appear as reports. Keep local events outside the automatic interruption path. Never republish post text, images or recordings. On a rotating World scene the newest qualifying lead takes priority. Publication and source indexing can take longer than a minute. Visible players still poll every 20 seconds. Edge cache lifetime varies from 3 to 10 seconds around the minute boundary.
- TV mode uses the same globe and sampled region counts. A regional zoom highlights only the reported sample, with no interpolation or historical tracks. Brief and the independent fixed OBS preview keep their previous roles. No extra schedules or new secrets.

## Part 3M · World shipping and energy layers

- The existing minute Worker reads the [NOAA NDBC ship observations report](https://www.ndbc.noaa.gov/ship_obs.php?time=3) at intervals of at least 15 minutes. [NWS terms](https://www.weather.gov/disclaimer) apply. The counts are a Nordl analysis. The current incomplete UTC hour and three earlier hours are grouped into two-degree cells in memory. Cell labels show count and latest report hour. Only the aggregate replaces the previous frame. Regressions, invalid coordinates and count discrepancies fail closed. The player labels retained samples after 45 minutes and hides them after two hours. Repeated reports from one ship are possible. This is separate from the under-five-minute regional vessel layer. Neither view is for navigation.
- Rebuild reference layers offline with scripts/live_map_extract.py and reviewed inputs. Use [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 1:10m ports and coastline GeoJSON, [OurAirports](https://ourairports.com/data/) airports.csv and [Nordl Energy’s plant inventory](https://energy.nordl.dev/data/europe-plants-v1.json) as ports.json, coast.json, air.csv and plants.json. Plant coordinates are rounded and filtered to 1 GW or larger. Global Energy Observatory, Google, KTH Royal Institute of Technology in Stockholm, Enipedia, World Resources Institute (2021), Global Power Plant Database v1.3.0, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Capacity is historical.
- The separate [harbour database](https://nordl.dev/live/harbours.js) is adapted from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Inputs are Toulon.json and Brisbane.json, Overpass JSON geometry exports for coastlines, waterways, piers and ferry stops, with extraction timestamps embedded. The JS wrapper exposes JSON containing latitude and longitude pairs in degrees.
- Web Grid reuses Statnett generation, NVE reservoir levels and GIE AGSI storage already on Nordl Energy. Seven selected [US EIA-930 areas](https://energy.nordl.dev/data/us-grid-v1.json) require a complete preliminary UTC day. Regional maxima need not coincide. No new energy collector. Deep links use scene=grid with layer=mix, gas, hydro, usa or plants, scene=air with layer=airports, and scene=sea with layer=ports or ocean.
- Brief shows first visible paint estimates using two animation frames, only for direct newsroom post timestamps. The measurement includes editorial delays and the selected programme. Older posts are separated from in-session results and index times are excluded. The last 100 items stay in tab memory. It does not measure when an event happened. Rail, port, energy facility and flood reports are single-source reports only.
- TV uses the alternate maps in the latter half of its standard network segments. Rehearsal narration is off by default, uses only local English speech voices and lowers the original music under speech. No remote speech fallback, fixed OBS change or relay.

## Part 3N · Ship observations, Boston and narrated regional views

- **Recent positions** include the [MassDOT ferry vehicle feed](https://api-v3.mbta.com/vehicles?filter%5Broute_type%5D=4) for Boston. The owner accepted the [developer agreement](https://www.mass.gov/doc/developers-license-agreement-11132009/download). Credit MassDOT in the Earth and Ships views. No logos, endorsement, warranties or navigation use. Filter the [eight approved ferry routes](https://api-v3.mbta.com/routes?filter%5Btype%5D=4), require trip linkage and valid harbour coordinates, and remove vehicle identifiers after selecting the freshest reports in memory. Drop positions at five minutes. After errors, wait at least 15 minutes or respect a longer Retry-After. Boston.json adds a third separately licensed ODbL harbour extract to the map build.
- **Global reports** uses the last completed UTC observation hour in the same NOAA response as the multi-hour cell counts. Keep only the location of anonymous SHIP reports at 0.1 degree precision and collapse identical coordinates. Replace the previous hour without building tracks. Never add these observations to vessel counts. Camera regions can overlap. Their totals cover rectangular windows, with longitude wrapped across the date line. Hide the hour after 150 minutes from its start. Coverage is voluntary and incomplete.
- **Reporting** adds six pinned public newsroom accounts via the [existing author feed API](https://docs.bsky.app/docs/api/app-bsky-feed-get-author-feed). The public globalPress field covers 28 desks. Keep the 16 and 22 desk projections for existing clients. Count POLITICO and POLITICO Europe as a single publisher for corroboration. Reports on ship incidents, weather, evacuations and local transport interruptions stay outside automatic breaking-news escalation. Never publish raw posts, media, private details or an unsourced interpretation.
- **TV rehearsal** keeps the existing programme. A regional camera move and an optional on-device voice follow the displayed story. Newsroom stories show the event first, then context. Wider maritime coverage shows the report hour before zooming to the highest-count sample region. Reduced motion keeps static views. The fixed OBS output remains isolated. No new schedule, paid feed or external stream.

## Part 3O · Fast news and regional coverage

- The existing one-minute Worker starts the 28 pinned newsroom checks first. While the remaining feeds finish, a transient pulse can carry newly classified stories with its own pressAt time. The previous stored frame keeps its original timestamp. Only the completed snapshot replaces the previous cache. No new schedule, paid feed or storage.
- Visible players check every 15 seconds. The target is 120 seconds from an eligible direct publisher post to visible text. Measure this in Brief with a foreground tab already open. Discovery, publisher latency, background tabs, network failures, editorial checks and the second independent report can all affect timing. Index timestamps are excluded. Local fixture timings cover player delivery only.
- An explicit newsroom alert without an extracted fact can produce a pending source link on the website. One-source facts use a reported label. A map interruption still requires independent matching reports and is subject to pause, opt-out, freshness, disagreement and withdrawal checks. Only the web rehearsal uses the new cues. No fixed output or external broadcast.
- Regional links give dated context from EU gas storage, US electricity demand or Taiwan closing data. They establish no causal relationship to a story.
- [Bordeaux Metropole TBM](https://transport.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite) publishes its [open timetable and vehicle positions](https://www.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite) under Licence Ouverte. Its public opendata parameter is the catalogue URL. Only GTFS type 4 routes 951, 952 and 953 qualify. Check route IDs on timetable changes. The 16 December 2026 reference in tbm.js uses the nine stops and six shapes linked by trips and stop_times. Lines are timetable routes. Dots are rounded vehicle reports from the last five minutes. No bus, trip identifiers or tracks are published.
- The six regional sources vary by service hours and reception. NOAA hourly reports remain separate. Worldwide AIS is outside this release. Open Waters commercial use requires eligible contribution or payment, and [source licences](https://openwaters.io/ais/faq/license/) govern each record. No account or trial was started.

## Part 3P · International newsroom

- Ten public accounts join the 28 existing desks. Axios, Semafor, The Independent, Business Insider, Toronto Star, Los Angeles Times, The Wall Street Journal, Le Monde, El Pais and franceinfo each require the pinned publication domain and DID. The existing minute handler checks the additions with a 3.5 second timeout. The Durable Object checks the established group and merges in memory. Previous 16, 22 and 28 account views remain available.
- Use the [public author feed](https://docs.bsky.app/docs/api/app-bsky-feed-get-author-feed) to identify current events. Link to the publisher post, attribute the source and use only fixed Nordl wording for facts and context. This grants no general republication rights for text, images, articles, audio or broadcast. No new API key, article archive or external output.
- The player accepts the worldPress frame and early pulse. Single-source reports have an explanation where available. Publisher flags without a classified event stay out of narration, interruptions and measured delivery times. For direct reports a new interruption needs a corroborated decision and an original post within two minutes. Older matches remain readable as corroborated. The separate index fallback retains its discovery clock.
- The 120 second objective starts at the earliest cited direct post and ends at visible text in an active tab. It includes upstream discovery and any wait for independent evidence. The time the underlying event happened may be unknown. Validate with the Worker tests and the local browser replay, then observe real production cycles. Never present an injected test event as a real news item.

## Part 3Q · TV verification and civilian space

The scheduled Worker queries 48 pinned public newsroom accounts via the [public author feed](https://docs.bsky.app/docs/api/app-bsky-feed-get-author-feed). Ten added handles cover technology, space, French, German and Spanish reporting. The upstream group handles 20 requests and the Durable Object retains the previous 28. No new schedule, keys, article archive or external broadcast. Only Nordl fact templates, attribution and links are eligible. No copying post text or media. X is outbound links only.

The regional map marks broad context. For products and launches, country refers to the brand or operator. No event point, inferred damage, reported casualty counts or military movements. Civilian impacts, aid, product news and launches remain report-only. Only a narrowly matched, corroborated development can get a breaking cut-in. Absence of a template means a post may remain a source link or be skipped.

Open /live/?tv=1 before publication. Verify a new direct post against the on-screen line and /live/ Brief timing list in that same tab. Report separate results for Reported, Breaking and older Corroborated items. The last 100 measurements live in memory. An open dialog, a hidden tab or an obscured line cannot count as a visible result. A new status is measured separately from the original single-source report. A good result measures original cited social post to first visible headline, including time away. It cannot prove time from the underlying event or first article publication. Never include a test fixture or an already-published item as proof. Coverage is selective, so record misses as well as successes.

The optional English voice uses local browser speech only. AI voice is indicated during rehearsal. Space uses satellite.js and existing CelesTrak elements for ISS, Tiangong and Hubble. The calculated path spans 45 minutes each side of the current time. Reject invalid or 72-hour-old elements. Launch pins represent sites, never a forecast flight trajectory. No new satellite source.

## Part 3R · Complete on-screen reporting

The existing minute handler now checks 60 domain and DID pairs through the public Bluesky AppView. The 12 additions are The Hill, MarketWatch, Financial Times, Kyiv Post, ABC Spain, 20minutos, EFE, DIE ZEIT, The Information, NV, The Moscow Times, The Irish Times. The upstream group handles 32 and the Durable Object still handles 28. No new schedule, paid feed or storage. Existing cohorts and older response sizes remain readable. The added rules publish attributed facts and original contextual sentences only. A single-source statement or a topic match cannot cause a breaking cut-in. An unmatched notice stays outside the delivery metrics.

The measurement starts at the earliest available matching original post and requires both the headline and its explanation to be visible after two animation frames. A newer repeat of the same summary must not restart the clock. Keep test fixtures separate. Check the original social timestamp, visible source credit, active status, first complete frame, and the number of qualifying stories. Timing from the underlying event or first article is unknown.

The commercial shipping layer at /live/?scene=sea&layer=lanes uses original schematic paths based on [EIA route descriptions](https://www.eia.gov/international/analysis/special-topics/World_Oil_Transit_Chokepoints). It contains no traffic separation scheme, track, navigational advice or estimated passage time. A matched current maritime report adds a region and an attributed link, never a vessel identity or a conflict position. MARAD and IMO are links only. Missing reports cannot establish safe passage. The civil aircraft layer stays separate. The [Artemis IV mission](https://www.nasa.gov/mission/artemis-iv/) is matched to the existing public NASA calendar and uses its target window.

## Part 3S · Narration and regional reporting

TV uses one local English utterance for the attributed fact and its context. An in-tab playback history remembers up to 200 completed cues. The same report can appear on other screens without another reading for 30 minutes. Different facts still qualify. A later corroboration can prompt one short confirmation with source names. Pending alerts are silent. No recurring old headline overlay, remote speech, stored voice data, new schedule or OBS changes.

In the on-screen timing panel the publication, desk and visible frame times refer to one post. Index-only links, notices and previously open reports do not count as successful new stories. Only independent corroboration can cause a newsroom map cut-in. Keep coverage and delivery time separate.

The UK Marine Accident Investigation Branch [Atom updates](https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=marine-accident-investigation-branch&order=updated-newest) are public-sector information under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Check every six hours on the existing minute trigger in a free UK request slot. Up to three official publication links, types and update times appear only in the interactive shipping view, with a 24-hour retrieval limit. They are historical investigation publications. They cannot trigger an incident, location, voice or route closure. The separate MCA news feed mixes announcements and campaigns, so it remains disconnected.

The existing [NASA launch calendar](https://www.nasa.gov/event-type/launch-schedule/) can activate four more lunar profiles for Griffin-1, IM-3, IM-4 and Blue Ghost 2. Illustrations show destinations without implying a launch site, vehicle telemetry or confirmed liftoff. Each card links directly to the matched NASA event and uses its target window.

## Part 3T - TV narration and story timing

The opt-in local voice in `/live/?tv=1` uses installed English voices only.
An utterance holds the active caption, world story, automatic scene rotation,
regional tour and automatic map timeout through its end event plus 650 ms.
Manual pause, a withdrawn bulletin or corrected map data can still stop it.
A missing start callback times out after 18 seconds. After speech starts,
a separate stall timer renews at word boundaries. A failure offers a retry
and leaves the visual programme running.

The dated World briefing uses complete sentences or bounded extractions
from the attributed report. It stays outside the direct newsroom timer and
cannot initiate an automatic news interruption. Unmatched long items stay
visual. Routine statistics have a longer quiet period than the World slot.
Market breadth counts the matched Cboe Europe listings equally.
The existing fixed output, sources and schedules are unchanged.

To check timing, use `?tv=1&dwell=8` with AI voice on. Observe a whole rotation
and compare speech start and end against scene and lower third. Record
publication latency separately, only for a newly posted, complete report.

## Part 3U - Incoming reports and the presenter

Use the existing public desk projection. A complete report and its explanation
rank above a topic link in the combined player feed. Incoming single-source
stories can use the desktop ticker while the TV voice finishes. The strip
checks that the text fits and uses the same visibility test as the main
caption. It never advances the map or consumes a story's main turn.
The 15-second browser check aligns once with the arrival time of an observed
press frame. The Worker still runs once a minute with the same newsrooms.

New legislative, local government, court, trade and inflation forms produce
single-source reports only. A procedural vote is distinct from enactment.
The clock starts with the original newsroom post, never with the next
collection. Feed availability and dated stories do not prove delivery latency.

On the TV page, Presenter lists installed English voices and lets viewers
choose a pace. Only an explicit Remember selection saves the voice identifier
and pace on that device. Voice playback remains opt-in for each visit.
Fixed OBS does not enable these controls or receive the TV news feed.

The private Stockwatch company maps and signed-in dashboards are separate.
Do not infer a supplier relationship or financial exposure from sector
similarity. No dependency on unreleased company, widget or account data.

## Part 3V - Shared data and delivery timing

The web player reads existing public projections. Compare observation times
as well as collection times. Keep dated, last valid observations on failures.
EIA readings older than 72 hours carry a last available label. The Brent
chart must end on the same date and value as the reported observation.

Use an explicit company mention in eligible topics and a unique public
directory match. A Cboe Europe price pair is market context only. If the
pair is missing, show the listing venue alone. No geographic exposure,
supplier, or causation inference. The TV strips reuse the grid and Cboe
samples already in the player. No private dashboard dependency.

Time a report from its original publication to visible fact and explanation
in the current tab. Where the first matching feed receipt is known, split
that interval into desk check, delivery to the tab, and presentation delay.
Keep up to 256 arrival records in memory for 30 minutes. A publisher link
alone does not qualify. Civil transport and outage explanations in the
dated briefing cannot trigger a breaking interruption.

## 3W.1 and 3W.2 · Feed recovery and industry

For identical FCDO sets the collector preserves the previously observed
seconds if the first entry is rounded back to its own minute. A missing
entry, changed title or different minute still fails the regression check.
NASA's ten-item RSS window can consist entirely of other content. When that
happens the same collector checks the official release index and the first
release's canonical URL, title and publication time. It never uses an edit
time or a relative date. No article bodies or media are stored.

The web player reconciles the five EIA series from the Energy and Stockwatch
public exports by source identifier, observation date and unit. Price and
history move together. The original fixed preset keeps its existing inputs.
Use Energy → Industry, ?scene=industry or the TV rehearsal for benchmark
context. Wait for a complete price pair and matching history. Company links
require an exact ID, name, model, sector segment and unit across the two
public registries. A link makes no claim about exposure size or earnings.

Scope is public web use. The initial allowlist covers EIA refining and jet
fuel, plus attributed World Bank Pink Sheet models for production, fertiliser
and metals. Display dates and distinguish estimates. Do not infer price
rights from the open licence for Danish production data. Day-ahead and
Elspot prices have separate conditions. No fixed output or external relay.

- [EIA reuse](https://www.eia.gov/about/copyrights_reuse.php)
- [World Bank data licences](https://datacatalog.worldbank.org/public-licenses)
- [Energinet exclusions](https://energidataservice.dk/terms-and-conditions)
- [NASA release index](https://www.nasa.gov/news-release/)

Run python -m unittest discover -s scripts, node --test scripts/live_industry.test.mjs
and the existing opt-in browser checks. Inspect the records' observedAt,
retrievedAt and source on the next due collection.

## 3W.3–4 · Weather watch, company selection and orbital views

On the website and TV rehearsal, World → Weather summarises the US National
Weather Service severe and extreme message snapshot. Sort extreme first,
then by message count. The six displayed rows need not sum to the total.
Multiple messages can concern a single event. A retained or hour-old
snapshot gets an earlier label and no voice cue. These counts establish
neither a specific location nor a new breaking event. Delayed grid statistics,
route schedules and receiver counts also remain outside automatic alerts.

Markets → Companies cycles through four editorial selections, six names at
a time. The European panel highlights the largest absolute move among
available pairs in that group. Match the directory name, listing, currency,
date and previous close against the established Cboe Europe end-of-day
selection. The Taiwan panel uses the existing minute desk's TWSE daily
snapshot with exact name and code and the same dataset 11549 credit.
The US and global panels are company profiles without quotes. The groups
are independent of the historical market capitalisation table. Sector
context does not attribute any price move to a particular cause.

Orbit graphics use the current station or Hubble elements, propagated by
the existing satellite.js path. The icon is schematic. The brighter limb
uses the existing subsolar vector and historical NASA textures. No new
provider, track archive, external broadcast, fixed scene or presenter asset.
Run node --test scripts/live_desk_views.test.mjs and python scripts/live_browser_3a.py --public-inputs
with the existing browser test setup.

## Part 3X · TV presenters, city forecasts and optional coverage

Open /live/?tv=1 and select AI voice. The TV rehearsal uses fictional AI
presenters Ingrid (World) and Elias (weather). The two original portraits
are a texture atlas for WebGL busts. The presenter control can hide them.
WebGL failure leaves the data presentation intact. Voices are local English
voices installed on the viewer's device. Word events guide approximate
mouth movement. Without them the client estimates timing. No voice clones,
cloud inference or audio uploads. Keep the existing hold from speech
request through completion and the short quiet tail. Manual controls,
withdrawals, corrections and broken speech engines can still stop a reading.
Ordinary TV camera moves respect reduced motion. Fixed scenes are unchanged.

The city-forecast file uses the existing Live data job. Eight MET Norway
Locationforecast 2.0 points are requested serially at most once per 175
minutes on the normal schedule. Use the identifying Nordl user agent, exact
coordinates and matching units. Publish only a complete forecast with the
same UTC target hour (collection hour plus six), individual model issue
times and CC BY 4.0 credit. A forecast is neither an observation nor an
alert. Retain the last valid frame and label older data. After the target
hour use recent Nordic point forecasts from Energy if available.
[MET Norway terms](https://api.met.no/doc/TermsOfService) and
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The 36 companies are an editorial selection. Eighteen Cboe Europe venue
pairs and six Taiwan daily prices are eligible if dates and identity match.
US and other profiles have an optional link to the existing isolated
[TradingView widget](https://www.tradingview.com/widget/). No value is
extracted from the widget, recorded or placed into the TV programme.

### Video and distribution

- A website visitor can choose an existing official YouTube player. After
  choosing a news channel, the viewer can opt in to load it once on the
  next automatic corroborated news map. The channel chooses its coverage.
  It may be unrelated to the map. No playback is forced. No opt-in carries
  over to a new page. Automated test requests to video hosts are intercepted.
- Check [NASA Live](https://www.nasa.gov/live/) and
  [SpaceX missions](https://www.spacex.com/launches/) for the actual event.
  A scheduled launch alone does not establish a stream ID or permission.
  Station cameras are explicitly separate. Do not scrape, mirror, download
  or repackage video. Keep the native player controls and attribution visible.
  See [YouTube terms](https://www.youtube.com/static?template=terms) and
  [player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).
- An embed is no evidence of rebroadcast permission. For a future external
  stream, clear each source, audio track, on-screen asset and platform first.
  Ask licensed content partners about [YouTube Content ID allowlisting](https://support.google.com/youtube/answer/3367684?hl=en).
  Check [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/)
  for third-party material, identifiable people, credits and marks.
  [Kick terms](https://kick.com/terms-of-service) also require rights to the content.
- Keep visible AI disclosure. See [Kick community guidelines](https://kick.com/community-guidelines)
  and [YouTube synthetic content disclosure](https://support.google.com/youtube/answer/14328491?hl=en).
  Neither site has been connected for streaming. The web rehearsal may contain
  web-only data. Do not capture it for external distribution.

## 3Y · Seated studio, dated weather and space coverage

The TV rehearsal uses an original pair of fictional AI presenters. The 1774 × 887
atlas in `live/studio-cast.png` is the source texture for both articulated meshes.
The source is keyed during rendering. The presenters are labelled, optional and
absent when WebGL is unavailable. Their speech remains on the viewer's device.
The voice picker takes precedence. Enhanced voices are preferred within a role.
Word events reset the mouth clock. Sounds within words are estimated and engines
without boundaries use a timed approximation. The existing speech end event
and 650 ms hold govern ordinary transitions. Pause and corrections can cancel
a cue, and the existing safety timeout still covers a stalled engine.

### Observations and forecasts

Keep the MET forecast list and valid hour separate from historical observations.
The web player loads a three-frame series from the [NASA GIBS public WMS](https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetCapabilities)
for the selected product in the active scene. Requests use no credentials or
referrer. The viewer connects directly to NASA. No extra collection job or
private image archive is required.

- MODIS Aqua daytime cloud fraction uses three preceding UTC days. The native
  [MODIS legend](https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Cloud_Fraction.xml)
  becomes 16 approximate opacity bands. Daylight and orbital swaths leave gaps.
- GPM IMERG half-hour precipitation rates use three slots ending eight hours
  behind UTC for processing latency. Preserve the [rain and snow scales](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml).
  Transparent areas can indicate low values or missing data.
- Storms show recent [EONET](https://eonet.gsfc.nasa.gov/) track samples only.
  Missing frames are skipped. The dated city map remains the fallback.
- Credit NASA for factual reporting per its [media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/).
  No endorsement, third-party camera relay or additional broadcast licence is implied.

### Space

The launch clock requires a reviewed UTC target and expires at that instant.
Date-only missions keep their planning windows. The separate [NASA Live](https://www.nasa.gov/live/)
listing reviewed 20 December 2026 gives 06:00 EST on 21 December for the
[SpaceX Crew-13 port move](https://plus.nasa.gov/scheduled-video/nasas-spacex-crew-13-dragon-spacecraft-port-relocation/).
The scheduled programme is distinct from liftoff. Its optional player uses the
exact NASA-listed YouTube ID through the [privacy-enhanced embed](https://support.google.com/youtube/answer/171780?hl=en)
only after selection. Remove the offer two hours after the planned start.
Availability and playback remain under the provider's control. Never forward
the player to OBS. The ten-minute markers use the existing propagated orbit
samples and expire with the parent orbit.

## 3Z · PC rehearsal and regional news

The existing minute desk recognises narrow explosion and passenger disruption
reports from its approved original newsroom posts. Only the regional label,
an original short summary, uncertainty, publisher, time and source link reach
the normal single-report path. These rows carry `reportOnly` and cannot promote
one another to automatic map interruptions. A regional marker is an area of
interest. It gives no precise site, causality, military movements or damage
assessment. Reject ambiguous places, old footage, quotes, drills and denials.
The workflow adds no X or Telegram access and republishes no social video.

TV rehearsal uses two WebGL camera framings on the current studio mesh.
The first eligible weather cue in a twelve-minute interval can hand over
from the news presenter to the weather presenter. Both voices must be local
and distinct, with the automatic voice preference and a visible presenter.
The same cue owns the scene until the final speech end and the existing tail
expire. Corrections, user actions and error recovery retain priority.

Storm detail fits the observed track in a regional view, keeping a global
frame at the date line. Spoken direction uses only a recent track with
ordered endpoints. The launch badge steps through the selected mission,
vehicle and objective. These are editorial graphics. They do not establish
a liftoff or provide telemetry.

Use `node --test scripts/live_studio.test.mjs ops/live-desk/source.test.mjs`
for isolated checks. Verify with a real local voice and measure speech end
before changing scenes. Browser callback latency, encoded A/V timing and
physical speaker output are different measurements. This release adds no
external broadcast permission, encoder service or change to the fixed preset.

## Part 4A — international desk and production browser source

The sixty existing newsroom identities run in two concurrent groups of 28 and 32. Each group uses its previous timeout and request budget. A failed group cannot provide evidence. The Desk exposes the new press frame before transport and market requests finish. The edge TTL shortens near the next press frame. The minute trigger and the player's 15-second polling remain unchanged. No new provider, credentials, persisted article or schedule.

Cross-check the same action, topic and region. Known related outlets count once. Reposts, attributed wire headlines and direct posts carrying another domain's link cannot provide the second vote. This heuristic does not establish independent eyewitness verification. A reported disruption is never a confirmed cause. English, French, Spanish and German templates for water, hospital power, fire and flood evacuations and rail closures remain attributed. The country circle shows context only. Source links are for review. Session timing uses the original direct post and a visible explanation. An index timestamp, an alert link or a fixture does not establish publication latency.

The [optional OBS view](https://nordl.dev/live/?obs=1&production=1) uses the existing fixed stage and rotation. In an OBS Browser Source set width 1920, height 1080 and custom frame rate 30 if required. The 96 × 54 px graphics margins are checked on all five scenes. The older [?obs=1](https://nordl.dev/live/?obs=1) remains available. Use a private recording to check motion and readability before any broadcast.

- Earth shows calculated solar position over historical NASA imagery. Space uses editorial NASA mission facts with the plan review date or launch archive date.
- Finland compares simultaneous Fingrid readings. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) applies to the [source](https://data.fingrid.fi/en/). Nordl converts MW to GW and computes generation divided by consumption.
- Markets uses dated Cboe Europe CEUX end-of-day aggregates. Each comparison uses the previous available observation. Oil shows dated public US EIA spot prices independently.
- No external player, web-only newsroom reports, narration, user controls, interactive widgets, position tracks or rolling ticker in this production layer. No streaming destinations are connected. This implementation does not grant downstream rights or authorize transmission.

Design references include [Reuters standards](https://reutersagency.com/about/standards-values/), [AP reporting principles](https://www.ap.org/about/news-values-and-principles/telling-the-story/), [broadcast hierarchy](https://www.newscaststudio.com/2019/07/17/bbc-news-rebrand-broadcast-design-2019/), [EBU R95](https://tech.ebu.ch/publications/r095) and [OBS Browser Source](https://obsproject.com/kb/Browser-Source).

## Part 4B — attributed updates, regional context and optional hourly programme

The existing minute desk checks 63 publisher identities in groups of 28 and 35. France 24 English, La Vanguardia and Diario Público use the existing [public AppView API](https://github.com/bluesky-social/bsky-docs/blob/main/docs/advanced-guides/rate-limits.md) with pinned handles and account IDs. France 24 English, France 24 and RFI count as one editorial family. Treat direct publisher posts as leads. Only narrowly recognised facts and links appear on the website. Attribution, time and uncertainty stay with each report. A second account does not necessarily mean a second source. The new civilian-service templates cannot trigger automatic interruptions. No publication of raw posts, video or live tactical data.

The World view uses generalised [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) v5.1.2 public domain outlines from the Nordl atlas. Borders are for geographic context. A country label locates a report at regional scale and cannot establish the exact site of an incident. The studio camera and presenter gestures follow the spoken segment.

The timing panel follows up to 20 recent eligible reports per tab, including pending and missed displays. Time starts at the direct publisher post. A successful display requires a visible fact and explanation. Network response time, links, archived stories and test fixtures do not establish publication-to-screen performance. Use the tab as a sample only. It cannot count stories the desk never received.

### Private rehearsal

Use the [hourly edition](https://nordl.dev/live/?obs=1&production=1&bulletin=1) at 1920 × 1080. The edition returns to Earth at a natural boundary after the UTC hour changes. Earth can lead with a reviewed USGS event of magnitude 5 or more within 12 hours or a current NOAA solar wind reading within 30 minutes. NASA imagery is historical. A missing or stale report cannot become a fresh bulletin. Other scenes retain the 4A eligibility rules. General website news, third-party media and embeds remain outside this output.

For [optional rehearsal sound](https://nordl.dev/live/?obs=1&production=1&bulletin=1&audio=both), click the picture once in the browser or via OBS Interact and click again to mute. Use audio=voice or audio=music for a single component. Audio uses installed browser voices where available and Nordl’s original music. A browser without an eligible voice can stay silent or play only music. Verify local voice availability, capture routing and transmission rights before any external use. The original fixed and 4A modes remain silent. No encoder, destination, credentials, streaming service or host settings are configured here.

## Part 4C.1 — Conflict monitor

Open [World news](https://nordl.dev/live/?scene=world) and choose [Conflict monitor](https://nordl.dev/live/?scene=world&monitor=conflict). The [TV rehearsal](https://nordl.dev/live/?tv=1&monitor=conflict) favours those reports in World segments and falls back to the regular World view when none qualify. It does not change the fixed or production OBS programmes. No external broadcast is enabled.

- The reader reuses the World globe and existing web projections. A list entry is a report. A report can match multiple categories and several reports can concern the same event. Counts cannot establish frequency of attacks or safety.
- Dated reports cover today and the preceding two UTC dates. Keep the date, source links, Wikipedia attribution, CC BY-SA notice and retained label. The faster desk uses 30 minutes at most. Newly recognised aid, hospital, displacement, ceasefire and negotiation facts always remain attributed to one source. No map interruption is authorised by a new template.
- Civilian and commercial disruption can have many causes. Context labels indicate that a conflict link has not been established. A vessel report does not imply a shipping lane closure. Power station damage does not prove a blackout. [Sentinel](https://sentinel.nordl.dev/) links provide historical maritime statistics and public sanctions material only.
- Green marks the selected region and amber marks other reported regions. These are broad geographic references. Leave the map unassigned when the text does not support a location. Military policy summaries require an explicitly announced decision, a dated public entry and at least one full intervening UTC day. The monitor omits positions and operational details. A plan does not establish movement.
- Checked 16 candidate publisher accounts via the [public API](https://github.com/bluesky-social/bsky-docs/blob/main/docs/advanced-guides/rate-limits.md). No new feed or reuse permission assumed. The 63 existing identities and schedule stay unchanged. No raw article storage or social video.

Verify the reader against a current public snapshot and replay the empty, withdrawn and ambiguous cases before deployment. Tests include scripts/live_conflict.test.cjs, scripts/live_browser_3a.py and ops/live-desk/source.test.mjs.

## Part 4C.2 — Early warnings for the web reader

In [World → News → Signals](https://nordl.dev/live/?scene=world&monitor=signals), the globe, source panel and filters reuse the existing World view. This is a review list. A signal never triggers a programme interruption, enters the newsroom as an additional source, predicts an attack or becomes an on-air script. The fixed, production and TV players cannot select Signals. No new collection, persistence, accounts or schedules.

### Evidence and limitations

- Service disruptions use existing dated newsroom explanations, status and source links. Remove them when the fast desk stops updating or they are 30 minutes old. The regional reporting check compares publisher families mentioning one area in the latest and previous 15 minutes. Require all 63 publishers, an uncapped sample, at least three additional families and at least twice as many as before. Each family counts once per window. This uses a filtered sample of public posts, not all articles a publisher produced. A spike does not establish a common event or independent verification.
- Selected [European Commission](https://ec.europa.eu/commission/presscorner/home/en) and [UK FCDO](https://www.gov.uk/government/organisations/foreign-commonwealth-development-office) releases carry existing headline attribution, the publication or update time and original link. Use releases up to 72 hours old from a current projection checked within two hours. An official statement is evidence of what the issuer published.
- Energy comparisons apply the daily report’s thresholds in scripts/intelligence_findings.py to the current validated public measurements. The daily edition deliberately drops repeats. The reader keeps one entry per qualifying measurement series while it remains eligible. [GIE AGSI](https://agsi.gie.eu/) EU storage requires a decrease of at least 0.30 percentage points. The previous level is approximate because the current level is rounded. [NVE](https://energy.nordl.dev/#hydro) / NLOD weekly reservoirs must be at least ten percentage points below the seasonal median. Show the largest qualifying gap and name the other qualifying zones.
- [Fingrid 193](https://data.fingrid.fi/en/datasets/193) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · Nordl compares six consecutive three-minute consumption readings. A 15-minute change must be at least 500 MW and 8% with 75% of the move already visible at minute 12. This is a proposed review threshold, not an outage detector. The underlying collection can lag and the reading expires after 90 minutes.
- US EIA Brent, WTI and Henry Hub use the same validated units and dates as Fuels. Flag a published change at least two robust standard deviations from the historical median. Use up to 250 preceding changes and exclude the latest move from that baseline. A dated price cannot identify a supply disruption.
- Missing, stale, unsupported or withdrawn data cannot generate a new signal. Existing flight and ship samples have variable receiver coverage, so counts do not establish rerouting, diversions or closures. No tracking history is accumulated.

Test with scripts/live_signals.test.cjs and scripts/live_browser_3a.py. For production verification, compare the public assets, inspect source dates, switch the filters on desktop and phone, and confirm the web list stays outside both TV and OBS.

## Live 4C.3 · Global risk map and delivery evidence

The [risk map](https://nordl.dev/live/?scene=world&monitor=risk) combines the current conflict, official statement, disruption and energy views. Each colour marks a subject. A region can contain several subjects and a report can appear under multiple filters. Counts describe published entries. Missing coverage cannot establish safety. No precise incident location is inferred.

The timeline groups entries only by region and subject and preserves cited post, index, report date and statement update labels. Similar coverage does not establish a shared incident. The map uses general regional centres. Industry examples are a curated set matched by Stockwatch listing ID, name and sector with current accepted Cboe Europe session pairs. Suppress stale or retained prices. A company in that sector may have no connection to the event. Supply chain commentary describes what to verify.

The [TV rehearsal](https://nordl.dev/live/?tv=1&monitor=risk) uses the existing filtered reporting and reviewed scripts. A single-source item can carry a regional locator without interrupting playback. Only the existing corroboration path can trigger a full news map interruption. Signals, unverified company impacts and official release titles stay out of narration.

The Brief timing panel separately records the first simultaneous visible regional inset, headline and explanation for each eligible status since opening the tab. Timing starts at the earliest cited direct newsroom post. Allow two animation frames, require a loaded map image and reject hidden, covered or clipped elements. Links, source alerts, indexed-only stories and older posts cannot demonstrate the two-minute target. Evidence stays in the tab. Verify full automatic takeovers separately. Run scripts/live_risk.test.cjs and scripts/live_browser_3a.py with the existing Live regression tests before release.
