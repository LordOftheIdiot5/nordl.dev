"""Add a "Download PDF" link for the newest archived edition to the built briefing page's navigation.

Runs on the staged site at deploy time. The archive workflow redeploys after each new edition, so the link
moves to the new PDF as soon as it exists. Each staged archive page links only its own PDF. The stored originals are untouched.
Usage: python scripts/link_latest_pdf.py --site <staged site>
"""
import argparse
import re
from pathlib import Path

ANCHOR = '<a href="/intelligence/archive/">Archive</a>'
EDITION = re.compile(r"^(\d{4}-\d{2}-\d{2})$")


ARCHIVED = re.compile(r"(?:week-)?\d{4}-\d{2}-\d{2}")
DOWNLOAD = re.compile(
    r'<a href="/intelligence/archive/(?:week-)?\d{4}-\d{2}-\d{2}/briefing\.pdf"'
    r'[^>]*>Download PDF[^<]*</a>'
)


def has_pdf(folder):
    pdf = folder / "briefing.pdf"
    return not pdf.is_symlink() and pdf.is_file() and pdf.stat().st_size > 0


def fix_archived_links(archive):
    for folder in archive.iterdir():
        if not ARCHIVED.fullmatch(folder.name) or folder.is_symlink():
            continue
        path = folder / "index.html"
        if path.is_symlink() or not path.is_file():
            continue
        old = path.read_text(encoding="utf-8")
        if ANCHOR not in old:
            continue
        # The daily capture can contain yesterday's live navigation link.
        before, after = old.split(ANCHOR, 1)
        page = before + ANCHOR + DOWNLOAD.sub("", after, count=1) if DOWNLOAD.match(after) else old
        if has_pdf(folder):
            page = link(page, folder.name)
        if page != old:
            path.write_text(page, encoding="utf-8")


def newest_pdf(archive: Path):
    days = sorted((p.name for p in archive.iterdir() if p.is_dir() and EDITION.match(p.name)
                   and not p.is_symlink() and has_pdf(p)), reverse=True)
    return days[0] if days else None


def link(page: str, day: str) -> str:
    if ANCHOR not in page or "briefing.pdf" in page.split(ANCHOR, 1)[1][:300]:
        return page
    label = "week of " + day[5:] if day.startswith("week-") else day
    a = (f'<a href="/intelligence/archive/{day}/briefing.pdf" download="nordl-{day}.pdf" '
         f'title="PDF of the {label} edition">Download PDF ({label})</a>')
    return page.replace(ANCHOR, ANCHOR + a, 1)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--site", type=Path, required=True)
    a = ap.parse_args(argv)
    page_path = a.site / "intelligence" / "index.html"
    archive = a.site / "intelligence" / "archive"
    if not archive.is_dir() or archive.is_symlink():
        return 0
    fix_archived_links(archive)
    day = newest_pdf(archive)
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
