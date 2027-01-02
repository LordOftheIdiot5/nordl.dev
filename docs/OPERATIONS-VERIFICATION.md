# Lightweight release verification

This local tool compares exact public design assets from a checked-out release against the deployed site and performs one minimal read-only database probe. Eight static files plus one probe per site, no retries, archive queries, data collectors, credentials or write requests. It does not prove complete archives, write capacity, rendered browser layout or quota headroom.

Run from the Nordl repository:

```sh
python scripts/verify_public_release.py crypto --public-dir ../nordl-crypto/public
python scripts/verify_public_release.py sentinel --public-dir ../nordl-sentinel/public
python -m unittest discover -s scripts -p test_verify_public_release.py
```

Check out the intended release first. Save operational output privately if needed; do not commit traffic, quota or account analytics. No automatic schedule, additional paid service or public analytics publishing is introduced.

The candidate CI uses `--fingerprints scripts/design-release-fingerprints.json`: Git blob object IDs from the exact release trees, for already-public design assets only. This avoids checkout permissions or cross-repository credentials. Local checkout mode uses SHA-256; pinned mode verifies Git's blob hash format. Update the fingerprints from the intended release trees before accepting a new release.

Cloudflare serves HTML at canonical extensionless routes (`/`, `/world-atlas`, `/gpu-atlas`). Fetch those exact routes rather than following HTML redirects; hash the returned bytes against the original HTML blobs.

When HTML bytes differ, the verifier now reports structural diagnostics: metadata names, script and stylesheet paths without query strings, inline script count and response byte length. It never writes raw page HTML to the report. Cloudflare response transformations are a hypothesis, not a confirmed cause. Exact hash failures still fail acceptance; do not silently normalize unknown changes.
