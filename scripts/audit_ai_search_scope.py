"""Offline audit of the approved Nordl AI Search crawl scope."""
import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

ORIGIN = "https://nordl.dev"
APPROVED = {"/", "/worldpulse.html", "/navprofit.html", "/aether-codex.html",
            "/cipherpost.html", "/pc-control-center.html", "/privacy.html"}
PREVIEW = {"/intelligence/", "/intelligence/index.html", "/intelligence"}
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}

class Metadata(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.robots = []
        self.description = ""
        self.title = ""
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "title":
            self.in_title = True
        if tag == "meta":
            name = fields.get("name", "").lower()
            content = fields.get("content", "")
            if name in {"robots", "googlebot"}:
                self.robots += content.lower().replace(",", " ").split()
            if name == "description":
                self.description = content

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data

def metadata(path):
    parser = Metadata()
    parser.feed(path.read_text(encoding="utf-8"))
    return parser

def audit(root):
    errors = []
    items = []
    locations = [x.text or "" for x in ElementTree.parse(root / "sitemap.xml").findall("s:url/s:loc", NS)]
    if len(set(locations)) != len(locations):
        errors.append("Duplicate sitemap URLs")
    seen = set()
    for url in locations:
        u = urlsplit(url)
        if u.scheme != "https" or u.netloc != "nordl.dev" or u.query or u.fragment or u.path not in APPROVED:
            errors.append("Unapproved sitemap URL: " + url)
            continue
        seen.add(u.path)
        file = root / ("index.html" if u.path == "/" else u.path.lstrip("/"))
        if not file.is_file():
            errors.append("Missing sitemap file: " + u.path)
            continue
        m = metadata(file)
        if "noindex" in m.robots or "none" in m.robots:
            errors.append("Noindex page in sitemap: " + u.path)
        if not m.title.strip():
            errors.append("Missing title: " + u.path)
        items.append({"path": u.path, "title": m.title.strip(), "descriptionPresent": bool(m.description.strip())})
    if seen != APPROVED:
        errors.append("Approved page set mismatch")
    preview = root / "intelligence/index.html"
    if not preview.is_file() or "noindex" not in metadata(preview).robots:
        errors.append("Intelligence preview must retain noindex pending publication approval")
    robots = (root / "robots.txt").read_text(encoding="utf-8").splitlines()
    if "Sitemap: " + ORIGIN + "/sitemap.xml" not in robots:
        errors.append("Missing canonical sitemap declaration")
    return {"scope": "repository sitemap and metadata only; not live crawler or access verification",
            "approvedPages": len(APPROVED), "items": items, "excludedPreviewPaths": sorted(PREVIEW),
            "errors": errors, "passed": not errors}

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=Path("."))
    args = p.parse_args()
    result = audit(args.root)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["passed"] else 1)
