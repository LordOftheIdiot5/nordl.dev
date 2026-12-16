"""Add a "Download PDF" link for the newest archived edition to the built briefing page's navigation.

Runs on the staged site at deploy time. The archive workflow redeploys after each new edition, so the link
moves to the new PDF as soon as it exists. Each staged archive page links only its own PDF. The stored originals are untouched.
Usage: python scripts/link_latest_pdf.py --site <staged site>
"""
import argparse
from hashlib import sha256
import re
from pathlib import Path

from archive_briefing import DATE, parse, without_daily_filings

ANCHOR = '<a href="/intelligence/archive/">Archive</a>'
EDITION = re.compile(r"^(\d{4}-\d{2}-\d{2})$")


ARCHIVED = re.compile(r"(?:week-)?\d{4}-\d{2}-\d{2}")
DOWNLOAD = re.compile(
    r'<a href="/intelligence/(?:archive|updates)/(?:week-)?\d{4}-\d{2}-\d{2}/briefing\.pdf"'
    r'[^>]*>Download PDF[^<]*</a>'
)


# Dated public releases only. Each pair pins the reviewed HTML and its PDF.
# No source files, permissions, private history or live feed enter the build.
REVIEWED = {
    "2026-12-16": (
        "13495705ccc5e2b4dca5ba6015c30e96397d8056954c0a9e2c36ba7a2fadf95c",
        "d48f8839b4a4a52127f33fb9573d3e9ebb1507a22fbdf215825319d1f7177ae2",
    ),
}
LEADS = '<section class="ic-intro" id="research-leads">'


def update_pdf(day):
    return (f'<a href="/intelligence/updates/{day}/briefing.pdf" download="nordl-{day}-updated.pdf" '
            f'title="Daily report with SEC filing coverage">Download PDF ({day} update)</a>')


def reviewed_sections(site):
    sections = {}
    for day, pins in REVIEWED.items():
        folder = site / "updates" / day
        if folder.parent.is_symlink() or folder.is_symlink() or not EDITION.fullmatch(day):
            raise ValueError("invalid update path")
        for filename, pin in zip(("index.html", "briefing.pdf"), pins, strict=True):
            path = folder / filename
            if path.is_symlink() or not path.is_file() or sha256(path.read_bytes()).hexdigest() != pin:
                raise ValueError(f"reviewed edition changed or missing: {day}/{filename}")
        html = (folder / "index.html").read_text(encoding="utf-8")
        if parse(html)[0] != day or html.count(update_pdf(day)) != 1 or without_daily_filings(html, day) == html:
            raise ValueError("invalid dated update")
        start = html.index(f'<section class="ic-intro" id="daily-filings" data-edition="{day}">')
        sections[day] = html[start:html.index("</section>", start) + len("</section>")]
    return sections


def list_updates(archive, sections):
    path = archive / "index.html"
    if path.is_symlink() or not path.is_file():
        return
    html = path.read_text(encoding="utf-8")
    for day in sorted(sections, reverse=True):
        original = f'<li><a href="/intelligence/archive/{day}/">'
        extra = (f'<li><a href="/intelligence/updates/{day}/">{day} · SEC filing update</a>'
                 f' · <a href="/intelligence/updates/{day}/briefing.pdf" download="nordl-{day}-updated.pdf">'
                 'Download PDF</a></li>')
        if original in html and extra not in html:
            html = html.replace(original, extra + original, 1)
    path.write_text(html, encoding="utf-8")


def with_update(page, sections):
    # Keep all current aggregate figures. Only the verified, same-day filing
    # section and download action come from the immutable dated copy.
    date = DATE.search(page)
    day = date.group(1) if date else None
    if day not in sections or 'id="what-changed" data-aggregate-version="2"' not in page:
        return page
    if (parse(page)[0] != day or page.count(ANCHOR) != 1 or page.count(LEADS) != 1
            or 'SOURCE-LINKED PUBLIC AGGREGATES' not in page or 'Archived edition ·' in page):
        raise ValueError("unexpected live briefing")
    section = sections[day]
    if 'id="daily-filings"' in page:
        if page.count(section) != 1 or page.count('id="daily-filings"') != 1:
            raise ValueError("filings differ from reviewed copy")
    else:
        page = page.replace(LEADS, section + LEADS, 1)
    before, after = page.split(ANCHOR, 1)
    if not DOWNLOAD.match(after):
        raise ValueError("missing briefing download")
    return before + ANCHOR + DOWNLOAD.sub(update_pdf(day), after, count=1)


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
    sections = reviewed_sections(archive.parent)
    fix_archived_links(archive)
    list_updates(archive, sections)
    day = newest_pdf(archive)
    if not day or not page_path.is_file():
        print("No archived PDF or briefing page; unchanged")
        return 0
    page = page_path.read_text(encoding="utf-8")
    new = with_update(link(page, day), sections)
    page_path.write_text(new, encoding="utf-8")
    print("Linked PDF", day if new != page else "(already linked or no archive link)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
