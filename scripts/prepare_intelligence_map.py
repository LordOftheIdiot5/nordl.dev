#!/usr/bin/env python3
"""Build the production Intelligence map pages from the V13 review package (run once per package).

Inputs: the extracted V13 package (index.html = homepage globe view, intelligence-map.html = full workspace;
ZIP SHA256 43144bb77a320b8add4f7959c3f26d549cf8ba32fc6c6ee3fea7f6948c7a665e).
Outputs in intelligence-map/:
  index.html  full workspace, linked from the site menu at /intelligence-map/
  globe.html  the V13 homepage globe view without its copy of the lower homepage (the real homepage keeps
              its own sections) and without the frozen market-close figures; embedded in the homepage hero.
Renderer and data files are copied separately and must match the package's SHA256SUMS, except for the
documented registry hook in map.js (see scripts/build_map_registry.py).

The package's side panel is Stockwatch's menu; run scripts/apply_site_menu.py --site . afterwards so the page
keeps the nordl.dev menu (the Pages build also runs it on every deploy).

Usage: python scripts/prepare_intelligence_map.py /path/to/extracted-v13 [--site .]
"""
import argparse
import re
from pathlib import Path

SCRIPTS = ["map.js", "activity-data.js", "globe.js", "facility-data.js", "facility-directory.js"]
# registry-live.js (written at deploy by build_map_registry.py) is the fallback; live.js then reads
# Stockwatch's published data (CORS-open) at page load: dated closes from the hourly scan and the
# onboarding registry, and starts the renderer. live.js and the map.js hooks are the same as Stockwatch's
# (stockwatch scripts/prepare_intelligence_map.py); copy them from there when they change.
LIVE_SCRIPTS = ('<script src="registry-live.js"></script>'
                '<script src="live.js" data-data="https://stocks.nordl.dev/data/" data-scripts="' + " ".join(SCRIPTS) + '"></script>')

EMBED_STYLE = """<style>
/* Homepage hero embed: the nordl.dev page supplies the header, menu and every lower section. */
html,body.embed{background:transparent}
body.embed .top,body.embed .stock-nav,body.embed .market-heading,body.embed .market-breadth,body.embed .market-strip{display:none}
body.embed .shell{display:block;min-height:0}
body.embed .content{margin:0;padding:0}
body.embed .market-head{display:block;margin:0}
/* Phones: globe and today's activity only; the industry panel and the facility directory stay on the full map. */
@media (max-width:760px){body.embed #industryPanel,body.embed #facilityDirectory{display:none}}
</style>"""

EMBED_SIZE = """<script>
/* Tell the homepage how tall the globe view is (same origin only). */
(function(){if(window.parent===window)return;var last=0;function send(){var h=Math.ceil(document.documentElement.scrollHeight);if(h!==last){last=h;window.parent.postMessage({nordlGlobeHeight:h},location.origin)}}
if('ResizeObserver'in window)new ResizeObserver(send).observe(document.body);window.addEventListener('load',send);send()})();
</script>"""


def common(html: str) -> str:
    # Same as /intelligence/: reachable from the menu, outside the approved search scope until the owner
    # adds it (docs/AI-SEARCH-PILOT.md, scripts/audit_ai_search_scope.py).
    html = re.sub(r'<meta (?:name="robots" content="noindex,nofollow"|content="noindex,nofollow" name="robots")/?>',
                  '<meta name="robots" content="noindex">', html, count=1)
    html = re.sub(r'<span class="preview-pill">.*?</span>', "", html, count=1)
    html = html.replace('data-home="index.html"', 'data-home="/"').replace('data-intel="intelligence-map.html"', 'data-intel="/intelligence-map/"')
    html = html.replace('href="index.html"', 'href="/"').replace('href="intelligence-map.html', 'href="/intelligence-map/')
    html = html.replace("<span>Stockwatch</span><span class=\"crumb-sep\">/</span>", "<span>Nordl</span><span class=\"crumb-sep\">/</span>")
    tags = "".join(f'<script src="{s}"></script>' for s in SCRIPTS)
    assert html.count(tags) == 1, "renderer script order changed"
    html = html.replace(tags, LIVE_SCRIPTS)
    assert html.count('<meta name="robots" content="noindex">') == 1 and "Private review" not in html
    return html


def full_page(src: str) -> str:
    html = common(src)
    html = re.sub(r"<title>.*?</title>", "<title>Intelligence map · Nordl</title>", html, count=1)
    return html


def globe_page(src: str) -> str:
    cut = src.index('<div id="hubLower" class="hub-lower">')
    end = src.index("</main>", cut)
    html = src[:cut] + src[end:]
    assert "hubLower" not in html.replace('href="#hubLower"', "")
    html = html.replace('<a href="#hubLower">Explore Nordl ↓</a>', "")
    html = common(html)
    html = re.sub(r"<title>.*?</title>", "<title>Nordl globe</title><base target=\"_top\">" + EMBED_STYLE, html, count=1)
    html = html.replace('<body class="home"', '<body class="home embed"', 1)
    html = html.replace("</body>", EMBED_SIZE + "</body>", 1)
    assert '<body class="home embed"' in html
    return html


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("package")
    ap.add_argument("--site", default=".")
    a = ap.parse_args()
    pkg, out = Path(a.package), Path(a.site) / "intelligence-map"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(full_page((pkg / "intelligence-map.html").read_text(encoding="utf-8")), encoding="utf-8")
    (out / "globe.html").write_text(globe_page((pkg / "index.html").read_text(encoding="utf-8")), encoding="utf-8")
    print("wrote intelligence-map/index.html and intelligence-map/globe.html")


if __name__ == "__main__":
    main()
