"""Bounded public release verification. No D1 archives, write endpoints or collectors."""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

SITES = {
    "crypto": ("https://crypto.nordl.dev", (
        "index.html", "app.js", "style.css", "research-chart.js",
        "research-comparison.js", "world-atlas.html", "world-atlas.css", "world-atlas.mjs",
    )),
    "sentinel": ("https://sentinel.nordl.dev", (
        "index.html", "app.js", "style.css", "research-chart.js",
        "research-comparison.js", "gpu-atlas.html", "gpu-atlas.css", "gpu-atlas.mjs",
    )),
}
MAX_BYTES = 2 * 1024 * 1024

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def fetch(url):
    request = Request(url, headers={"Accept-Encoding": "identity", "Cache-Control": "no-cache",
                                     "User-Agent": "Nordl-bounded-release-check/1"})
    with urlopen(request, timeout=10) as response:
        if response.status != 200 or response.geturl().split("?")[0] != url.split("?")[0]:
            raise ValueError("unexpected status or redirect")
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("response exceeds bound")
        return raw

def verify(site, public_dir, get=fetch):
    base, assets = SITES[site]
    expected = {name: digest((public_dir / name).read_bytes()) for name in assets}
    result = {"site": site, "scope": "exact public design assets and one read-only D1 probe",
              "checkedAt": datetime.now(timezone.utc).isoformat(), "assets": {}}
    for name, sha in expected.items():
        try:
            actual = digest(get(base + "/" + name + "?release-check=" + sha))
            result["assets"][name] = {"match": actual == sha, "expected": sha, "observed": actual}
        except Exception as exc:
            result["assets"][name] = {"match": False, "errorType": type(exc).__name__}
    try:
        health = json.loads(get(base + "/api/database-health"))
        result["databaseRead"] = (health.get("probe") == "d1-read-v1" and
                                  health.get("status") == "ok" and health.get("scope") == "read-only")
    except Exception:
        result["databaseRead"] = False
    result["passed"] = result["databaseRead"] and all(v["match"] for v in result["assets"].values())
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", choices=SITES)
    parser.add_argument("--public-dir", type=Path, required=True, help="Local exact release checkout public directory")
    args = parser.parse_args()
    result = verify(args.site, args.public_dir)
    print(json.dumps(result, indent=2))
    return 0 if result["passed"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
