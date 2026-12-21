# Nordl data backup

A second copy of the public data repositories' `data/` folders, outside GitHub, in Cloudflare R2.

Every night at 02:40 UTC this Worker downloads the current files of `energy` and `stockwatch` from
GitHub as one archive (public repositories: no token, no API calls), keeps every file under `data/`,
and stores it in the R2 bucket `nordl-data-backup` by its SHA-256. An unchanged file is stored once,
however many nights it appears in. Each night also gets a manifest listing every file, so any night
can be restored. The Worker only reads from GitHub and never deletes anything in R2.

| R2 key | Contents |
|---|---|
| `blobs/<sha256>` | file contents |
| `repos/<repo>/manifests/<YYYY-MM-DD>.json` | `{repo, date, takenAt, commit, files: {path: [sha256, bytes]}}` |
| `repos/<repo>/latest.json` | newest night: files, bytes, new blobs, commit |
| `status.json` | last run, per repository (also served at `GET /status`) |

Measured on 21 Dec 2026 (local run against GitHub): first night 406 files, 272 MB, 6.5 s; a night
with no changes writes 5 small objects. Growth is the size of the files that change each day.

## Setup (owner)

```
npx wrangler@4 r2 bucket create nordl-data-backup
cd ops/data-backup
npx wrangler@4 deploy
```

No secrets. `/status` is the only path served.

## Restore a file

Find its hash in the night's manifest, then fetch the blob:

```
npx wrangler@4 r2 object get nordl-data-backup/repos/energy/manifests/2026-12-21.json --remote --file manifest.json
npx wrangler@4 r2 object get nordl-data-backup/blobs/<sha256> --remote --file restored.json
```

## Adding a repository

Add its name to `REPOS` in `worker.mjs`. Private repositories (for example `nordl-crypto`) need a
read-only token and are not covered yet. Sentinel is deliberately not backed up here.
