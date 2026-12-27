# Homepage release requirements

**Owner requirement, 13 Dec 2026 — applies to this release and every future map or homepage revision.**

The homepage keeps **every existing section beneath the globe**. A release that drops, hides or reorders any
of them does not ship.

## What must stay

Under the Intelligence map globe, in this order:

| Order | Section id | What it is |
|---|---|---|
| 1 | `today` | Today across Nordl: the numbers that moved (live build slot `kpis`) |
| 2 | `leads` | Research leads (live build slot `leads`) |
| 3 | `platforms` | The five platforms: Stockwatch, Energy, Leivro, Sentinel, Crypto |
| 4 | `datasets` | Datasets (live build slot `datasets`) |
| 5 | `work` | Work with Nordl: the commercial services |
| 6 | `research` | Research directory: the workspace groups |
| 7 | `projects` | Things I built: the engineering portfolio |
| 8 | `partnerships` | Partnerships |
| 9 | `concepts` | Concepts |
| — | `footer.hp-foot` | Footer |

Also kept: every link, heading and live build slot (`<!--P:name-->`) that these sections had on the pre-globe
homepage, the site header and both menus (desktop top menu and phone menu), and the hero (title, lede and
start buttons). Sections may gain content; nothing may be removed.

## Live tiles (added 13 Dec 2026)

Between the globe and `today` sits one live tile per platform or project (`.hp-tiles`, build slots
`tile-stocks`, `tile-energy`, `tile-crypto`, `tile-sentinel`, `tile-leivro`, `tile-map`, `tile-trader`,
`tile-wickerwood`). The tile section has no `id`, so the nine pinned sections and their order are unchanged.

- `scripts/build_home_pulse.py` fills every tile at each deploy (daily 06:45 UTC and on every push) from that
  site's own published file. A source that cannot be read gets an explicit "Unavailable" tile with the build date,
  never an older or guessed figure. `home-pulse.js` moves the Energy tile to the current hour from Nordl Energy's
  public file; if that read fails, the built figure stays.
- `scripts/home-tiles-browser.cjs` checks the tiles at 1440 px and 390 px (committed page in the Q01 workflow,
  built page in the Pages workflow): eight tiles in order between the globe and `today`, a value or an explicit
  unavailable state in each, a freshness dot on every live tile, links that resolve, no horizontal overflow, no
  page or console errors, and no pulsing under reduced motion.

## How it is enforced

- `scripts/homepage-release-manifest.json` pins the lower homepage as it was before the globe (index.html blob
  `8935120bac8f3cee7938205a2fcb313c81c2fd46`): 9 sections, 37 distinct links, 32 headings, 8 build slots.
- `scripts/check_homepage_release.py` fails when a pinned section, link, heading or build slot is missing,
  when the sections change order, when the globe is not above them, or when either menu loses the
  Intelligence map link. Unit tests: `scripts/test_check_homepage_release.py`.
- The Pages workflow runs the gate on the committed page **before** it builds and again on the **built**
  page just before upload, on every pull request, push, schedule and manual run. A failure stops the deploy.
- Pull requests also run `scripts/intelligence-map-browser.cjs` in Chromium at 1440 px and 390 px: the nine
  sections must render below the globe, in order, with no page errors and no horizontal overflow.

## Changing what is pinned

Removing or renaming anything listed above needs the owner's explicit approval, recorded on
stockwatch#534. Then regenerate the manifest from the approved page and review the diff in the PR:

```
python scripts/check_homepage_release.py --write-manifest
```

## Intelligence map

- `/intelligence-map/` — the full workspace, linked from both menus as **Intelligence map**.
- `/intelligence-map/globe.html` — the homepage globe view, embedded under the hero. It is the V13 homepage
  view without its frozen market-close figures and without its copy of the lower homepage (the real homepage
  keeps its own live sections).
- Companies admitted through Stockwatch onboarding reach both at the next deploy (daily 06:45 UTC and on
  every push): `scripts/build_map_registry.py` reads the published registry and writes
  `intelligence-map/registry-live.js`. See `intelligence-map/README.md`.

## BRAND1 and BRAND2

The top navigation and phone menu both include Live and Nordl One alongside
the five specialist sites. The map shares the first screen with the lead story
on wide screens and comes before the figures on phones. Preserve all sections,
source dates, keyboard navigation and the full map link. Dark is the first-visit
default. Light mode is a visitor choice saved locally when storage is available.
