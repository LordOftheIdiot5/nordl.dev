"""Keep the nordl.dev menu on every nordl.dev page (Phase 2 repair M1-M4, 14 Dec 2026).

The homepage menu (index.html, first <nav class="hp-nav">) is the one source of truth. This script copies it
into the other nordl.dev pages so a visitor never loses it:

  * ordinary pages (daily intelligence, archive, project pages): a side menu on wide screens and a top bar
    with a Menu button on phones, between <!--nordl-menu--> markers, styled by kit/v1/site-menu.css;
  * the Intelligence map: its side panel (until now a copy of Stockwatch's menu, 32 items opening
    stocks.nordl.dev in new tabs) gets the nordl.dev menu inside the same panel;
  * Nordl Live: a small Menu button outside the 1920x1080 stage, hidden in ?obs=1 so OBS output stays clean.

Links to Nordl's own sites open in the same tab; only links that leave Nordl may open a new tab, so the
script also removes target="_blank" from links to nordl.dev, *.nordl.dev and leivro.com.

It is idempotent (re-running replaces the marked block) and runs on the committed pages and again in the
Pages build on the staged site, so pages generated at build time (the daily briefing) get the menu too.

Usage: python scripts/apply_site_menu.py --site DIR [--check]
"""
import argparse
import re
import sys
from pathlib import Path

CSS_HREF = "/kit/v1/site-menu.css?v=m1"
START, END = "<!--nordl-menu-->", "<!--/nordl-menu-->"
HEAD_START, HEAD_END = "<!--nordl-menu-css-->", "<!--/nordl-menu-css-->"
NORDL_HOST = re.compile(r"^https?://(?:[a-z0-9-]+\.)*(?:nordl\.dev|leivro\.com)(?:[/?#:]|$)", re.I)
# Pages that are not standalone pages: the homepage has the menu itself; globe.html is embedded in it.
SKIP = {"index.html", "intelligence-map/globe.html"}
MAP = "intelligence-map/index.html"
LIVE = "live/index.html"
# Which menu link is "this page" (longest prefix wins).
CURRENT = [("intelligence/archive/", "/intelligence/archive/"), ("intelligence/", "/intelligence/"),
           ("intelligence-map/", "/intelligence-map/")]


def source_menu(home):
    """(logo_html, nav_inner_html) from the homepage, with homepage-only parts removed."""
    nav = re.search(r'<nav class="hp-nav" aria-label="Main navigation">(.*?)</nav>', home, re.S)
    logo = re.search(r'<a class="hp-logo" href="/"[^>]*>.*?</a>', home, re.S)
    if not nav or not logo:
        raise ValueError("homepage menu not found")
    inner = re.sub(r"<!--P:([a-z-]+)-->.*?<!--/P:\1-->", "", nav.group(1), flags=re.S)
    # Export expanded groups for the flat site and map menus. Their mobile
    # panels have their own disclosure control, separate from the homepage.
    if '<details class="nk-side-group"' in inner:
        inner = re.sub(r'<details class="nk-side-group" name="nordl-navigation">\s*'
                       r'<summary class="nk-side-title">([^<]+)</summary>\s*'
                       r'<div class="hp-drop">(.*?)</div>\s*</details>',
                       r'<div class="nk-side-group"><p class="nk-side-title">\1</p>\2</div>',
                       inner, flags=re.S)
        if '<details class="nk-side-group"' in inner:
            raise ValueError("unrecognized homepage navigation group")
        if 'href="/intelligence-map/"' in inner:
            inner = inner.replace('<a href="#globe-title">Intelligence map</a>', '')
    inner = inner.replace(' aria-current="location"', "")
    inner = re.sub(r'href="#', 'href="/#', inner)
    logo_html = logo.group(0).replace('class="hp-logo"', 'class="nsm-logo"').replace('class="hp-logo-svg"', 'class="nsm-logo-svg"')
    return logo_html, inner.strip()


def mark_current(inner, rel):
    for prefix, href in CURRENT:
        if rel.startswith(prefix):
            return inner.replace(f'<a href="{href}">', f'<a href="{href}" aria-current="page">', 1)
    return inner


def same_tab_for_nordl(page):
    """Drop target=_blank (and the rel it needed) from links to Nordl's own sites."""
    def fix(m):
        tag = m.group(0)
        href = re.search(r'href="([^"]*)"', tag)
        if not href or not NORDL_HOST.match(href.group(1)):
            return tag
        tag = re.sub(r'\s+target="_blank"', "", tag)
        tag = re.sub(r'\s+rel="noopener(?: noreferrer)?"', "", tag)
        return re.sub(r'\s+title="Open existing Stockwatch page in a new tab"', "", tag)
    return re.sub(r"<a\b[^>]*>", fix, page)


def put_css(page):
    block = f'{HEAD_START}<link rel="stylesheet" href="{CSS_HREF}">{HEAD_END}'
    if HEAD_START in page:
        return re.sub(re.escape(HEAD_START) + ".*?" + re.escape(HEAD_END), block, page, flags=re.S)
    if "</head>" in page:
        return page.replace("</head>", block + "</head>", 1)
    # Archived briefings omit the optional <head>/<body> tags: the link goes just before the menu block.
    return page.replace(START, block + START, 1) if START in page else block + page


def put_block(page, block):
    if START in page:
        return re.sub(re.escape(START) + ".*?" + re.escape(END), lambda m: block, page, flags=re.S)
    m = re.search(r"<body\b[^>]*>", page)
    if m:
        return page[:m.end()] + block + page[m.end():]
    m = re.search(r"<main\b", page)  # no <body> tag: the block opens the body just before <main>
    if not m:
        raise ValueError("no <body> or <main>")
    return page[:m.start()] + block + page[m.start():]


def flag_body(page, flag):
    m = re.search(r"<body\b[^>]*>", page)
    if not m or flag in m.group(0):  # no <body> tag: the CSS falls back to body:has(> .nsm-side)
        return page
    return page[:m.start()] + m.group(0)[:-1] + f" {flag}>" + page[m.end():]


def page_block(logo, inner):
    return (f'{START}<aside class="nsm-side" aria-label="Nordl">{logo}'
            f'<nav class="nsm-nav" aria-label="Nordl menu">{inner}</nav></aside>'
            f'<header class="nsm-top">{logo}<details class="nsm-menu"><summary>Menu</summary>'
            f'<div class="nsm-panel"><nav class="nsm-nav" aria-label="Nordl menu">{inner}</nav></div></details>'
            f'</header>{END}')


def live_block(inner):
    return (f'{START}<details class="nsm-menu nsm-live"><summary>Menu</summary>'
            f'<div class="nsm-panel"><nav class="nsm-nav" aria-label="Nordl menu">{inner}</nav></div></details>{END}')


def map_aside(page, logo, inner):
    """Replace the Intelligence map's side panel content (Stockwatch's menu) with the nordl.dev menu."""
    m = re.search(r'<aside aria-label="[^"]*" class="stock-nav[^"]*" id="mainNav">(.*?)</aside>', page, re.S)
    if not m:
        raise ValueError("map side panel not found")
    hidden = re.search(r'<div hidden="">.*?</div>', m.group(1), re.S)  # the renderer's own buttons
    groups = re.sub(r'<div class="nk-side-group"><p class="nk-side-title">(.*?)</p>',
                    r'<div class="sidegroup"><div class="label">\1</div>', inner)
    body = f'{START}{logo}{groups}{END}' + (hidden.group(0) if hidden else "")
    return page[:m.start()] + f'<aside aria-label="Nordl" class="stock-nav nsm-map" id="mainNav">{body}</aside>' + page[m.end():]


def apply_page(page, rel, logo, inner):
    inner = mark_current(inner, rel)
    if rel == MAP:
        page = map_aside(page, logo, inner)
    elif rel == LIVE:
        page = put_block(page, live_block(inner))
    else:
        page = flag_body(put_block(page, page_block(logo, inner)), "data-nsm")
    return same_tab_for_nordl(put_css(page))


def pages(site):
    for p in sorted(site.rglob("*.html")):
        rel = p.relative_to(site).as_posix()
        if rel in SKIP or rel.startswith(("kit/", "node_modules/", ".")):
            continue
        yield p, rel


def check(site):
    """Every page carries the menu once, and no link to a Nordl site opens a new tab."""
    errors = []
    for p, rel in pages(site):
        s = p.read_text(encoding="utf-8")
        if s.count(START) != 1 or s.count(HEAD_START) != 1:
            errors.append(f"{rel}: nordl.dev menu missing or duplicated")
        for tag in re.findall(r"<a\b[^>]*>", s):
            href = re.search(r'href="([^"]*)"', tag)
            if href and NORDL_HOST.match(href.group(1)) and 'target="_blank"' in tag:
                errors.append(f"{rel}: new-tab link to a Nordl site: {href.group(1)}")
    if MAP in {r for _, r in pages(site)} and "Stockwatch navigation" in (site / MAP).read_text(encoding="utf-8"):
        errors.append(f"{MAP}: still carries Stockwatch's menu")
    return errors


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--site", type=Path, required=True)
    ap.add_argument("--check", action="store_true", help="only verify, change nothing")
    a = ap.parse_args(argv)
    if not a.check:
        logo, inner = source_menu((a.site / "index.html").read_text(encoding="utf-8"))
        for p, rel in pages(a.site):
            s = p.read_text(encoding="utf-8")
            out = apply_page(s, rel, logo, inner)
            if out != s:
                p.write_text(out, encoding="utf-8", newline="")
    errors = check(a.site)
    for e in errors:
        print(f"::error::{e}")
    print(f"nordl.dev menu: {sum(1 for _ in pages(a.site))} pages checked, {len(errors)} problems")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
