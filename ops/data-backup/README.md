# Nordl data backup

A second copy of the public data repositories' `data/` folders, outside GitHub, in Cloudflare R2.

Every night at 02:40 UTC this Worker downloads the current files of each repository below from
GitHub as one archive, keeps every file under its listed folders,
and stores it in the R2 bucket `nordl-data-backup` by its SHA-256. An unchanged file is stored once,
however many nights it appears in. Each night also gets a manifest listing every file, so any night
can be restored. The Worker only reads from GitHub and never deletes anything in R2.

| R2 key | Contents |
|---|---|
| `blobs/<sha256>` | file contents |
| `repos/<repo>/manifests/<YYYY-MM-DD>.json` | `{repo, date, takenAt, commit, files: {path: [sha256, bytes]}}` |
| `repos/<repo>/latest.json` | newest night: files, bytes, new blobs, commit |
| `databases/<name>/manifests/<YYYY-MM-DD>.json` | one night of a database: row count per table and its parts in order |
| `databases/<name>/latest.json` | newest night: tables, rows, bytes, new blobs |
| `status.json` | last run, per repository and database (also served at `GET /status`) |

Measured on 21 Dec 2026 (local run against GitHub): first night 406 files, 272 MB, 6.5 s; a night
with no changes writes 5 small objects. Growth is the size of the files that change each day.

## Setup (owner)

```
npx wrangler@4 r2 bucket create nordl-data-backup
cd ops/data-backup
npx wrangler@4 deploy
```

`/status` is the only path served.

## Restore a file

Find its hash in the night's manifest, then fetch the blob:

```
npx wrangler@4 r2 object get nordl-data-backup/repos/energy/manifests/2026-12-21.json --remote --file manifest.json
npx wrangler@4 r2 object get nordl-data-backup/blobs/<sha256> --remote --file restored.json
```

## Databases

| D1 database | Binding |
|---|---|
| nordl-crypto-research | `CRYPTO_DB` |

The same nightly run copies each database as SQL text (`database.mjs`), in parts stored by hash, so
unchanged parts are stored once. Row counts are compared before and after the copy; if rows were added
or removed meanwhile, it tries once more and then reports a failure. A row edited in place during the
copy is not noticed.

Restore a night to a new local SQLite file (Node 22.13 or newer). Every part is checked against its hash, and the row
counts must match:

```
node ops/data-backup/restore-database.mjs nordl-crypto-research 2026-12-25 restored.sqlite
```

It changes nothing in Cloudflare. Some documents are 1.4 MB, over D1's 100 KB limit for one SQL
statement, so they cannot be put back into D1 with `wrangler d1 execute --file`; send them with bound
parameters. D1's own Time Travel is quicker for a recent mistake.

## Repositories

| Repository | Folders | Access |
|---|---|---|
| energy | `data/` | public |
| stockwatch | `data/` | public |
| nordl-crypto | `archive/`, `public/` | private: needs `GITHUB_READ_TOKEN` |
| nordl-sentinel | five named files, see below | its public website, no token |

Of Sentinel, only `atlas.json`, `atlas-geo.json`, `atlas-context.json`, `national-statistics.json` and
`source-monitor.json` are copied, read from sentinel.nordl.dev like any visitor would. This Worker cannot open
Sentinel's private repository or its database. Left out on purpose: investigations, `sanctions-lists.json`
(names of listed people) and `data.json`. Their night has `commit: null`.

Private repositories are read with a fine-grained GitHub token (owner creates it): repository access
**nordl-crypto only**, permission **Contents: Read-only**. The token goes only to `api.github.com`,
which answers with a short-lived archive link; the archive itself is fetched without it.

```
cd ops/data-backup
npx wrangler@4 secret put GITHUB_READ_TOKEN
```

Until it is set, `/status` shows nordl-crypto as failed with "no GITHUB_READ_TOKEN set"; the other
repositories are unaffected. To add a repository, add it to `REPOS` in `worker.mjs`.
