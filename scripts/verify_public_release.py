"""Bounded public release verification. No D1 archives, write endpoints or collectors."""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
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

def git_blob_digest(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\x00' + raw).hexdigest()

def public_route(name):
    if name == 'index.html':
        return '/'
    if name.endswith('.html'):
        return '/' + name[:-5]
    return '/' + name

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

class HtmlDiagnostics(HTMLParser):
    """Report only public document structure, not HTML or arbitrary attribute contents."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta_names = set()
        self.scripts = set()
        self.styles = set()
        self.inline_script_count = 0

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta":
            name = values.get("name") or values.get("property")
            if name and len(name) <= 100:
                self.meta_names.add(name)
        if tag == "script":
            src = values.get("src")
            if not src:
                self.inline_script_count += 1
            else:
                u = urlsplit(src)
                if u.scheme in ("", "http", "https"):
                    self.scripts.add((u.hostname or "") + u.path)
        if tag == "link" and "stylesheet" in (values.get("rel") or "").lower().split():
            u = urlsplit(values.get("href") or "")
            if u.scheme in ("", "http", "https"):
                self.styles.add((u.hostname or "") + u.path)

def html_diagnostics(raw):
    parser = HtmlDiagnostics()
    parser.feed(raw.decode("utf-8", errors="replace"))
    return {"bytes": len(raw), "metaNames": sorted(parser.meta_names),
            "scriptPaths": sorted(parser.scripts), "stylesheetPaths": sorted(parser.styles),
            "inlineScriptCount": parser.inline_script_count}

def verify(site, public_dir=None, get=fetch, fingerprints=None):
    base, assets = SITES[site]
    if fingerprints is None:
        expected = {name: digest((public_dir / name).read_bytes()) for name in assets}
        hash_fn = digest
    else:
        expected = fingerprints
        if set(expected) != set(assets) or any(len(v) != 40 for v in expected.values()):
            raise ValueError('Invalid pinned Git blob fingerprints')
        hash_fn = git_blob_digest
    result = {"site": site, "scope": "exact public design assets and one read-only D1 probe",
              "checkedAt": datetime.now(timezone.utc).isoformat(), "assets": {}}
    for name, sha in expected.items():
        try:
            raw = get(base + public_route(name) + "?release-check=" + sha)
            actual = hash_fn(raw)
            result["assets"][name] = {"match": actual == sha, "expected": sha, "observed": actual}
            if name.endswith(".html") and actual != sha:
                result["assets"][name]["observedHtmlStructure"] = html_diagnostics(raw)
                if public_dir is not None:
                    result["assets"][name]["expectedHtmlStructure"] = html_diagnostics((public_dir / name).read_bytes())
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
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--public-dir", type=Path, help="Local exact release checkout public directory")
    source.add_argument("--fingerprints", type=Path, help="Pinned Git blob fingerprints from the release tree")
    args = parser.parse_args()
    fingerprints = json.loads(args.fingerprints.read_text())[args.site]['assets'] if args.fingerprints else None
    result = verify(args.site, args.public_dir, fingerprints=fingerprints)
    print(json.dumps(result, indent=2))
    return 0 if result["passed"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
