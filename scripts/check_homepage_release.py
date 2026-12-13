#!/usr/bin/env python3
"""Release gate: every existing homepage section stays beneath the globe.

Owner requirement (13 Dec 2026), for this and every future map or homepage revision: the homepage keeps all of
its existing sections, in their order, under the globe: today, leads, platforms, datasets, work, research,
projects, partnerships, concepts, then the footer. No section, link, heading or live build slot may be dropped.
Sections may gain content. Removing anything needs the owner's explicit approval and a reviewed update of
scripts/homepage-release-manifest.json (python scripts/check_homepage_release.py --write-manifest).

Checks index.html against the manifest pinned from the pre-globe homepage (blob 8935120b):
  1. the nine section ids exist once each, in order, and the footer follows them;
  2. the globe (intelligence-map/globe.html) sits above the first section;
  3. every link, heading and build slot recorded for the lower homepage is still there;
  4. both menus (desktop side menu and phone menu) link the Intelligence map.
Build slots are compared by name, so the check passes before and after scripts/build_home_pulse.py fills them.

Usage: python scripts/check_homepage_release.py [--site DIR] [--write-manifest]
"""
import argparse
import json
import re
import sys
from pathlib import Path

MANIFEST = Path(__file__).with_name("homepage-release-manifest.json")
SLOT_RE = re.compile(r"<!--P:([a-z-]+)-->.*?<!--/P:\1-->", re.S)
SECTION_RE = re.compile(r'<section id="([a-z-]+)"')
HREF_RE = re.compile(r'<a\b[^>]*\bhref="([^"]+)"')
HEAD_RE = re.compile(r"<h([23])\b[^>]*>(.*?)</h\1>", re.S)
TAG_RE = re.compile(r"<[^>]+>")
GLOBE = 'src="/intelligence-map/globe.html"'
MENU_LINK = '<a href="/intelligence-map/">Intelligence map</a>'


def lower_region(page: str) -> str:
    """From the first existing section to the end of the footer, with build slots emptied."""
    page = SLOT_RE.sub(lambda m: f"<!--P:{m.group(1)}--><!--/P:{m.group(1)}-->", page)
    start = page.index('<section id="today"')
    end = page.index("</footer>", start) + len("</footer>")
    return page[start:end]


def facts(page: str) -> dict:
    low = lower_region(page)
    return {
        "sections": SECTION_RE.findall(low),
        "links": sorted(set(HREF_RE.findall(low))),
        "headings": sorted({" ".join(TAG_RE.sub("", h).split()) for _, h in HEAD_RE.findall(low)}),
        "slots": sorted(set(re.findall(r"<!--P:([a-z-]+)-->", low))),
    }


def check(page: str, manifest: dict) -> list:
    errors = []
    try:
        got = facts(page)
    except ValueError:
        return ["the 'today' section or the footer is missing"]
    if got["sections"] != manifest["sections"]:
        errors.append(f"sections changed: expected {manifest['sections']}, found {got['sections']}")
    for key in ("links", "headings", "slots"):
        missing = sorted(set(manifest[key]) - set(got[key]))
        if missing:
            errors.append(f"{key} removed from the lower homepage: {missing}")
    if page.count('<footer class="hp-foot">') != 1:
        errors.append("homepage footer missing or duplicated")
    g, t = page.find(GLOBE), page.find('<section id="today"')
    if g < 0:
        errors.append("intelligence globe missing from the homepage")
    elif t >= 0 and g > t:
        errors.append("the globe must sit above the existing sections")
    if page.count(MENU_LINK) != 2:
        errors.append("both menus must link the Intelligence map")
    return errors


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default=".")
    ap.add_argument("--write-manifest", action="store_true",
                    help="record the current lower homepage as the approved baseline (owner approval only)")
    a = ap.parse_args(argv)
    page = (Path(a.site) / "index.html").read_text(encoding="utf-8")
    if a.write_manifest:
        data = facts(page)
        data["rule"] = "Every existing homepage section stays beneath the globe; see docs/HOMEPAGE-RELEASE-REQUIREMENTS.md"
        MANIFEST.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"manifest written: {len(data['sections'])} sections, {len(data['links'])} links, "
              f"{len(data['headings'])} headings, {len(data['slots'])} build slots")
        return 0
    errors = check(page, json.loads(MANIFEST.read_text(encoding="utf-8")))
    for e in errors:
        print("HOMEPAGE RELEASE GATE:", e)
    if not errors:
        print("homepage release gate: all existing sections, links, headings and build slots present under the globe")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
