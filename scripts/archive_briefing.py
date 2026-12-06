"""Keep every published Nordl Intelligence edition: daily, and weekly per completed week.

Reads the briefing exactly as published (https://nordl.dev/intelligence/), and writes
intelligence/archive/<date>/index.html and, for a newly completed week,
intelligence/archive/week-<monday>/index.html. Editions are immutable: an existing file is
never overwritten. intelligence/archive/index.html lists all editions, newest first.
"""
import argparse
import html
import re
import sys
import urllib.request
from pathlib import Path

LIVE = "https://nordl.dev/intelligence/"
ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 2_000_000
DATE = re.compile(r"Briefing date (\d{4}-\d{2}-\d{2})")
WEEK = re.compile(r"Completed week[^0-9<]{0,12}(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})")
EDITION_DIR = re.compile(r"^(?:\d{4}-\d{2}-\d{2}|week-\d{4}-\d{2}-\d{2})$")


def fetch(url=LIVE):
    req = urllib.request.Request(url, headers={"User-Agent": "Nordl briefing archive (+https://nordl.dev/intelligence/archive/)",
                                               "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=30) as r:
        if r.status != 200:
            raise ValueError("briefing HTTP status")
        raw = r.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("briefing too large")
    return raw.decode("utf-8")


def parse(page):
    """Edition date and completed week of a published briefing; rejects anything else."""
    if "What the data tells us" not in page or 'name="robots" content="noindex' not in page:
        raise ValueError("not a published Nordl briefing")
    d = DATE.search(page)
    if not d:
        raise ValueError("briefing date missing")
    w = WEEK.search(page)
    return d.group(1), (w.group(1), w.group(2)) if w else None


def edition(page, label):
    """The published page plus a small banner saying which archived edition this is."""
    banner = ('<p style="margin:0;padding:10px 16px;background:#132a2d;color:#eef3fa;font:14px system-ui">'
              f'Archived edition · {html.escape(label)} · <a style="color:#3ee0c5" href="/intelligence/archive/">All editions</a>'
              ' · <a style="color:#3ee0c5" href="/intelligence/">Today\'s briefing</a></p>')
    if re.search(r"<body[^>]*>", page):
        return re.sub(r"(<body[^>]*>)", lambda m: m.group(1) + banner, page, count=1)
    # The published briefing has no <body> tag: put the banner before its first <main>.
    out, n = re.subn(r"(<main[\s>])", lambda m: banner + m.group(1), page, count=1)
    if not n:
        raise ValueError("no place for the archive banner")
    return out


def write_once(path, text):
    if path.exists():
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    return True


def index(archive):
    days = sorted((p.name for p in archive.iterdir() if p.is_dir() and EDITION_DIR.match(p.name) and not p.name.startswith("week-")), reverse=True)
    weeks = sorted((p.name for p in archive.iterdir() if p.is_dir() and p.name.startswith("week-") and EDITION_DIR.match(p.name)), reverse=True)
    item = lambda name, text: f'<li><a href="/intelligence/archive/{name}/">{html.escape(text)}</a></li>'
    week_items = "".join(item(w, "Week starting " + w[5:]) for w in weeks) or "<li>No weekly editions yet.</li>"
    day_items = "".join(item(d, d) for d in days) or "<li>No daily editions yet.</li>"
    return ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="robots" content="noindex"><title>Nordl Intelligence archive</title>'
            '<link rel="stylesheet" href="/kit/v1/nordl-kit.css?v=1.0"><style>body{margin:0;background:#0a101b;color:#cfd9e7;font:16px/1.6 system-ui}'
            'main{max-width:920px;margin:0 auto;padding:40px 20px}h1,h2{font-family:Sora,system-ui;color:#eef3fa}a{color:#3ee0c5}'
            'ul{list-style:none;padding:0;columns:2;column-gap:32px}li{padding:6px 0}li a{display:inline-flex;min-height:44px;align-items:center}</style></head>'
            '<body><main><p class="nk-label">Nordl Intelligence</p><h1>Briefing archive</h1>'
            '<p>Every published edition, kept unchanged. Weekly editions cover a completed Monday–Sunday week. '
            '<a href="/intelligence/">Today\'s briefing</a> · <a href="/">Nordl home</a></p>'
            f'<h2>Weekly editions</h2><ul>{week_items}</ul><h2>Daily editions</h2><ul>{day_items}</ul></main></body></html>\n')


def archive(page, root=ROOT):
    day, week = parse(page)
    base = root / "intelligence" / "archive"
    wrote = {"daily": write_once(base / day / "index.html", edition(page, "daily · " + day))}
    if week:
        wrote["weekly"] = write_once(base / f"week-{week[0]}" / "index.html",
                                     edition(page, f"weekly · {week[0]} to {week[1]} (published {day})"))
    idx = base / "index.html"
    new_index = index(base)
    if not idx.exists() or idx.read_text(encoding="utf-8") != new_index:
        idx.write_text(new_index, encoding="utf-8", newline="\n")
        wrote["index"] = True
    return {"date": day, "week": week[0] if week else None, **wrote}


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--root", type=Path, default=ROOT)
    args = a.parse_args(argv)
    print("NORDL_ARCHIVE", archive(fetch(), args.root))
    return 0


if __name__ == "__main__":
    sys.exit(main())
