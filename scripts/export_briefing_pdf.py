"""Export explicitly reviewed archived aggregate HTML to PDFs in a disposable site stage.

No source fetch, archive mutation, deployment, or retention/publication grant.
Requires an existing Python Playwright installation and Chromium executable.
"""
import argparse
import hashlib
import json
import re
from datetime import date, timedelta
from pathlib import Path

from archive_briefing import EDITION_DIR, MAX_BYTES, parse

PRINT_CSS = """
@page { size: A4; margin: 15mm 14mm 17mm; }
* { color: #172536 !important; background: transparent !important;
    box-shadow: none !important; text-shadow: none !important; }
html, body { font: 10.5pt/1.45 system-ui, sans-serif !important; margin: 0 !important; }
main, .ic-shell { max-width: none !important; width: auto !important; padding: 0 !important; margin: 0 !important; }
nav, button, .ic-nav { display: none !important; }
h1 { font-size: 23pt !important; } h2 { font-size: 16pt !important; } h3 { font-size: 12pt !important; }
h1, h2, h3 { break-after: avoid; }
p, li { orphans: 3; widows: 3; }
.grid, .ic-grid, .ic-status, .ic-leads, .graph-grid { display: block !important; }
article { border: 1px solid #a7b2be !important; border-radius: 4px !important;
          padding: 8pt !important; margin: 0 0 8pt !important; break-inside: avoid; }
article strong { font-size: 18pt !important; }
a { color: #136b75 !important; overflow-wrap: anywhere; }
.scroll, table { overflow: visible !important; max-width: 100% !important; }
table { width: 100% !important; border-collapse: collapse; font-size: 9pt !important; }
th, td { border-bottom: 1px solid #bac4cd !important; padding: 4pt !important; overflow-wrap: anywhere; }
tr { break-inside: avoid; } thead { display: table-header-group; }
img, svg { max-width: 100% !important; }
"""
MAX_PDF = 20 * 1024 * 1024


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def checked(root, *parts):
    path = root
    for part in parts:
        path = path / part
        if path.is_symlink():
            raise ValueError("symlink in stage")
    return path


def with_print_head(page_html, base):
    """Add the base URL and print CSS inside the document head.

    Published editions omit the optional <head> tags (the head is implicit), so
    fall back to just after the single </title>, which is always inside the head.
    """
    extra = base + "<style>" + PRINT_CSS + "</style>"
    for pattern in (r"(</head\s*>)", r"(</title\s*>)"):
        if len(re.findall(pattern, page_html, re.I)) == 1:
            if pattern.startswith(r"(</head"):
                return re.sub(pattern, lambda m: extra + m.group(1), page_html, count=1, flags=re.I)
            return re.sub(pattern, lambda m: m.group(1) + extra, page_html, count=1, flags=re.I)
    raise ValueError("missing HTML head")


def read_html(path):
    if not path.is_file() or not 0 < path.stat().st_size <= MAX_BYTES:
        raise ValueError("invalid HTML file")
    raw = path.read_bytes()
    if not 0 < len(raw) <= MAX_BYTES:
        raise ValueError("invalid HTML bytes")
    return raw, raw.decode("utf-8")


def reviewed_page(name, page):
    if not EDITION_DIR.fullmatch(name):
        raise ValueError("invalid edition name")
    if ("SOURCE-LINKED PUBLIC AGGREGATES" not in page or
            any(token in page for token in ("REVIEW CANDIDATE", 'id="evidence-graph"',
                                             'class="graph-story"', 'data-link-status='))):
        raise ValueError("aggregate export boundary")
    published, week = parse(page)
    day = date.fromisoformat(published)
    if not week:
        raise ValueError("missing completed week")
    start, end = map(date.fromisoformat, week)
    if (start.weekday() != 0 or end != start + timedelta(days=6)
            or end != day - timedelta(days=day.weekday() + 1)):
        raise ValueError("invalid completed week")
    if name.startswith("week-"):
        if name != "week-" + str(start) or f"Archived edition · weekly · {week[0]} to {week[1]} (published {published})" not in page:
            raise ValueError("weekly edition mismatch")
    elif name != str(day) or f"Archived edition · daily · {published}" not in page:
        raise ValueError("daily edition mismatch")
    return published, week


def linked_index(index, names):
    for name in names:
        prefix = f'<a href="/intelligence/archive/{name}/">'
        matches = list(re.finditer(re.escape(prefix) + r"[^<]+</a>", index))
        href = f'href="/intelligence/archive/{name}/briefing.pdf"'
        if len(matches) != 1 or href in index:
            raise ValueError("unexpected archive index layout")
        m = matches[0]
        link = f' · <a {href} download="nordl-{name}.pdf">Download PDF</a>'
        index = index[:m.end()] + link + index[m.end():]
    return index


def export(stage, names, render):
    """Operate only on an isolated, writable stage, with explicit reviewed editions."""
    stage = Path(stage).absolute()
    if any(p.is_symlink() for p in (stage, *stage.parents)) or any((p / ".git").exists() for p in (stage, *stage.parents)):
        raise ValueError("disposable non-repository stage required")
    if not names or len(names) > 16 or len(set(names)) != len(names):
        raise ValueError("explicit unique edition list required")
    base = checked(stage, "intelligence", "archive")
    index_path = checked(base, "index.html")
    index_raw, index = read_html(index_path)
    pending = []
    for name in names:
        if not EDITION_DIR.fullmatch(name):
            raise ValueError("invalid edition name")
        source = checked(base, name, "index.html")
        target = checked(base, name, "briefing.pdf")
        if target.exists():
            raise ValueError("PDF already exists")
        raw, page = read_html(source)
        published, week = reviewed_page(name, page)
        pending.append((name, source, target, raw, page, published, week))
    new_index = linked_index(index, names)
    results = []
    rendered = []
    for name, source, target, raw, page, published, week in pending:
        pdf = render(page, name, sha(raw))
        if not isinstance(pdf, bytes) or not 0 < len(pdf) <= MAX_PDF or not pdf.startswith(b"%PDF-"):
            raise ValueError("invalid PDF output")
        rendered.append((source, target, raw, pdf))
        results.append({"edition": name, "published": published, "week": list(week),
                        "sourceSha256": sha(raw), "pdfSha256": sha(pdf), "pdfBytes": len(pdf)})
    if any(source.read_bytes() != raw for source, _, raw, _ in rendered) or index_path.read_bytes() != index_raw:
        raise ValueError("stage changed during export")
    for _, target, _, pdf in rendered:
        with target.open("xb") as handle:
            handle.write(pdf)
    index_path.write_bytes(new_index.encode("utf-8"))  # byte-exact; no newline translation
    return {"scope": "staged_archived_html_pdf_export", "editions": results,
            "retentionAuthorized": False, "publicationAuthorized": False}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--stage", type=Path, required=True)
    p.add_argument("--edition", action="append", required=True)
    p.add_argument("--chromium", required=True, type=Path)
    a = p.parse_args(argv)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(a.chromium), headless=True, timeout=15000,
                                     args=["--disable-background-networking"])
        try:
            context = browser.new_context(java_script_enabled=False, service_workers="block")
            context.route("**/*", lambda route: route.abort())
            def render(page_html, name, source_sha):
                page = context.new_page()
                try:
                    base = f'<base href="https://nordl.dev/intelligence/archive/{name}/">'
                    if re.search(r"<base\b", page_html, re.I):
                        raise ValueError("unexpected existing base URL")
                    print_html = with_print_head(page_html, base)
                    # Inject styles before load: add_style_tag waits on disabled scripts.
                    page.set_content(print_html, wait_until="load", timeout=15000)
                    footer = ('<div style="font-size:8px;width:100%;padding:0 14mm;color:#526273;">'
                              f'Nordl Intelligence · {name} · HTML SHA256 {source_sha[:16]} · '
                              '<span class="pageNumber"></span>/<span class="totalPages"></span></div>')
                    return page.pdf(format="A4", print_background=False, display_header_footer=True,
                                    header_template="<span></span>", footer_template=footer,
                                    margin={"top":"15mm", "bottom":"17mm", "left":"14mm", "right":"14mm"})
                finally:
                    page.close()
            result = export(a.stage, a.edition, render)
        finally:
            browser.close()
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
