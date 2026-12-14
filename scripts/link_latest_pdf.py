"""Add a "Download PDF" link for the newest archived edition to the built briefing page's navigation.

Runs on the staged site at deploy time. The archive workflow redeploys after each new edition, so the link
moves to the new PDF as soon as it exists. If no PDF exists, the page is left unchanged.
Usage: python scripts/link_latest_pdf.py --site <staged site>
"""
import argparse
import re
from pathlib import Path

ANCHOR = '<a href="/intelligence/archive/">Archive</a>'
EDITION = re.compile(r"^(\d{4}-\d{2}-\d{2})$")


def newest_pdf(archive: Path):
    days = sorted((p.name for p in archive.iterdir() if p.is_dir() and EDITION.match(p.name)
                   and (p / "briefing.pdf").is_file()), reverse=True)
    return days[0] if days else None


def link(page: str, day: str) -> str:
    if ANCHOR not in page or "briefing.pdf" in page.split(ANCHOR, 1)[1][:300]:
        return page
    a = (f'<a href="/intelligence/archive/{day}/briefing.pdf" download="nordl-{day}.pdf" '
         f'title="PDF of the {day} edition">Download PDF ({day})</a>')
    return page.replace(ANCHOR, ANCHOR + a, 1)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--site", type=Path, required=True)
    a = ap.parse_args(argv)
    page_path = a.site / "intelligence" / "index.html"
    day = newest_pdf(a.site / "intelligence" / "archive")
    if not day or not page_path.is_file():
        print("No archived PDF or briefing page; unchanged")
        return 0
    page = page_path.read_text(encoding="utf-8")
    new = link(page, day)
    page_path.write_text(new, encoding="utf-8")
    print("Linked PDF", day if new != page else "(already linked or no archive link)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
