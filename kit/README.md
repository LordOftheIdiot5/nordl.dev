# nordl-kit

The shared look for every Nordl site: colours, type, cards, labels, source lines, freshness dots,
status pills, buttons and the sidebar navigation pattern.

**Rule: copy, don't link.** Each site keeps its own copy of `v1/nordl-kit.css` and loads it from
its own domain. A change to the kit never reaches a site until that site copies the new version
and passes its own checks, so one bad update cannot break every platform at once.

Per site, set only the accent:

    :root { --nk-accent: var(--nk-stocks); --nk-accent-ink: #061a33; }

| Piece | Class |
|---|---|
| Card with label, value, meaning, dated source | `nk-card` + `nk-label`, `nk-value`, `nk-meaning`, `nk-source` |
| Platform metric | `nk-big` |
| Evidence state | `nk-chip nk-chip--state` |
| Project or page status | `nk-status` (`data-state="active"` for live) |
| Freshness | `nk-fresh[data-fresh=fresh|old|archive]` with a `nk-dot` inside |
| Buttons | `nk-button`, `nk-button--ghost` |
| Sidebar | `nk-side-group`, `nk-side-title`, `a[aria-current=page]` |

Logo: `../brand/nordl-intelligence.svg` (compass, NORDL, INTELLIGENCE). Platform logos keep
their own product word in the same family.

Versions: `v1` = 6 Dec 2026, first release with the nordl.dev left-menu homepage.

## v2 (15 Dec 2026): data cards

`v2/nordl-kit.css` is v1 unchanged plus the card styles; `v2/nordl-cards.js` renders cards from data.
Same rule: copy both files into a site and load them from its own domain.

    NordlCards.loadSources("/kit/v2/sources.json").then(sources =>
      NordlCards.mount(document.querySelector("#cards"), [
        {type: "spark", label: "Finland electricity production", value: 9556, unit: "MW",
         observedAt: "2026-12-14T23:09:00Z", collectedAt: "2026-12-14T23:17:00Z",
         fresh: {freshHours: 1.5, oldHours: 6}, history: [{t, v}, ...],
         data: {sourceId: "EN-FINGRID", sourceUrl: "...", lineage: ["...", "..."]}}
      ], {sources}));

| Card type | Shows |
|---|---|
| `stat` | value, unit, change (▲/▼ + number), meaning |
| `spark` | stat + history line with hover crosshair and low/high |
| `range` | value on a scale, optional seasonal normal marker |
| `table` | small table (scrolls on phones) |
| `feed` | list of dated items with links |

Every card: freshness chip (Fresh / Delayed / Archive + relative time, exact UTC on hover, refreshed each
minute, paused while the tab is hidden), optional state (icon + word: Normal / Watch / Alert, never colour
alone), and a **Data** button that opens the data card drawer: value, observed vs collected time, source and
terms, the seven permissions from the Nordl rights register, archive and lineage, and the values as a table.

`v2/sources.json` is a safe projection of the private rights register (nordl-platform
`docs/COVERAGE-REGISTER.json`): permission status and conditions, terms page, update rate, archive state and
commercial class only; no internal notes or file paths. Rebuild it with
`python scripts/build_kit_sources.py --register <path> --register-commit <sha> ID ...` when a card uses a new
dataset or the register changes. A card without a register entry shows all permissions as restricted.

Showcase: `/showcase/` ("How Nordl presents data") uses only datasets whose public display is allowed.
