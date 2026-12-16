"""Keep every published Nordl Intelligence edition: daily, and weekly per completed week.

Reads the briefing exactly as published (https://nordl.dev/intelligence/), and writes
intelligence/archive/<date>/index.html and, for a newly completed week,
intelligence/archive/week-<monday>/index.html. Editions are immutable: an existing file is
never overwritten. intelligence/archive/index.html lists all editions, newest first.
"""
import argparse
import html
import json
import re
import sys
import urllib.request
from datetime import date, timedelta
from pathlib import Path

import apply_site_menu as menu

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


def editions(archive):
    """(daily, weekly) edition names on disk, newest first; only folders holding an edition page."""
    names = [p.name for p in archive.iterdir()
             if p.is_dir() and EDITION_DIR.match(p.name) and (p / "index.html").is_file()]
    days = sorted((n for n in names if not n.startswith("week-")), reverse=True)
    weeks = sorted((n for n in names if n.startswith("week-")), reverse=True)
    return days, weeks


def has_pdf(archive, name):
    pdf = archive / name / "briefing.pdf"
    return pdf.is_file() and not pdf.is_symlink() and pdf.stat().st_size > 0


def index(archive):
    days, weeks = editions(archive)

    def item(name, text):
        # Same markup the PDF exporter adds, so rebuilding the index keeps every Download PDF link.
        pdf = (f' · <a href="/intelligence/archive/{name}/briefing.pdf" download="nordl-{name}.pdf">Download PDF</a>'
               if has_pdf(archive, name) else "")
        return f'<li><a href="/intelligence/archive/{name}/">{html.escape(text)}</a>{pdf}</li>'
    week_items = "".join(item(w, "Week starting " + w[5:]) for w in weeks) or "<li>No weekly editions yet.</li>"
    day_items = "".join(item(d, d) for d in days) or "<li>No daily editions yet.</li>"
    page = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<meta name="robots" content="noindex"><title>Nordl Intelligence archive</title>'
            '<link rel="stylesheet" href="/kit/v1/nordl-kit.css?v=1.0"><style>body{margin:0;background:#0a101b;color:#cfd9e7;font:16px/1.6 system-ui}'
            'main{max-width:920px;margin:0 auto;padding:40px 20px}h1,h2{font-family:Sora,system-ui;color:#eef3fa}a{color:#3ee0c5}'
            'ul{list-style:none;padding:0;columns:2;column-gap:32px}li{padding:6px 0}li a{display:inline-flex;min-height:44px;align-items:center}</style></head>'
            '<body><main><p class="nk-label">Nordl Intelligence</p><h1>Briefing archive</h1>'
            '<p>Every published edition, kept unchanged. Weekly editions cover a completed Monday–Sunday week. '
            '<a href="/intelligence/">Today\'s briefing</a> · <a href="/">Nordl home</a></p>'
            f'<h2>Weekly editions</h2><ul>{week_items}</ul><h2>Daily editions</h2><ul>{day_items}</ul></main></body></html>\n')
    # Both the daily archive and the post-PDF refresh commit this index before Pages runs.
    logo, nav = menu.source_menu((ROOT / "index.html").read_text(encoding="utf-8"))
    return menu.apply_page(page, "intelligence/archive/index.html", logo, nav)


SITE = "https://nordl.dev"


def catalog(archive):
    """Machine-readable edition list (editions.json) for other Nordl sites, e.g. Stockwatch."""
    days, weeks = editions(archive)

    def row(name, kind):
        start = name[5:] if kind == "weekly" else name
        out = {"edition": name, "kind": kind, "date": start,
               "html": f"{SITE}/intelligence/archive/{name}/",
               "pdf": f"{SITE}/intelligence/archive/{name}/briefing.pdf" if has_pdf(archive, name) else None}
        if kind == "weekly":
            out["weekEnd"] = str(date.fromisoformat(start) + timedelta(days=6))
        return out

    data = {"schema": "nordl-intelligence-editions/v1", "latest": f"{SITE}/intelligence/",
            "archive": f"{SITE}/intelligence/archive/",
            "daily": [row(d, "daily") for d in days], "weekly": [row(w, "weekly") for w in weeks]}
    return json.dumps(data, indent=1, ensure_ascii=False) + "\n"


def write_if_changed(path, text):
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.write_text(text, encoding="utf-8", newline="\n")
    return True


def refresh_lists(base):
    """Rebuild index.html and editions.json from the editions (and PDFs) on disk."""
    return {"index": write_if_changed(base / "index.html", index(base)),
            "catalog": write_if_changed(base / "editions.json", catalog(base))}


def without_daily_filings(page, day):
    """A weekly snapshot covers the previous week. Today's filings belong only to the daily copy."""
    if 'id="daily-filings"' not in page:
        return page
    start = f'<section class="ic-intro" id="daily-filings" data-edition="{day}">'
    before, marker, rest = page.partition(start)
    body, end, after = rest.partition("</section>")
    if (not marker or not end or "<section" in body or page.count('id="daily-filings"') != 1):
        raise ValueError("invalid daily filing section")
    return before + after


def archive(page, root=ROOT):
    day, week = parse(page)
    weekly = without_daily_filings(page, day)
    base = root / "intelligence" / "archive"
    wrote = {"daily": write_once(base / day / "index.html", edition(page, "daily · " + day))}
    if week:
        wrote["weekly"] = write_once(base / f"week-{week[0]}" / "index.html",
                                     edition(weekly, f"weekly · {week[0]} to {week[1]} (published {day})"))
    wrote.update(refresh_lists(base))
    return {"date": day, "week": week[0] if week else None, **wrote}


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("--root", type=Path, default=ROOT)
    a.add_argument("--lists-only", action="store_true",
                   help="only rebuild index.html and editions.json from disk (no fetch), e.g. after the PDF step")
    args = a.parse_args(argv)
    if args.lists_only:
        print("NORDL_ARCHIVE_LISTS", refresh_lists(args.root / "intelligence" / "archive"))
    else:
        print("NORDL_ARCHIVE", archive(fetch(), args.root))
    return 0


if __name__ == "__main__":
    sys.exit(main())
