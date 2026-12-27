"""Offline tests for the nordl.dev menu on every nordl.dev page (scripts/apply_site_menu.py)."""
import shutil
import tempfile
import unittest
from pathlib import Path

import apply_site_menu as sm

ROOT = Path(__file__).resolve().parent.parent
HOME = (ROOT / "index.html").read_text(encoding="utf-8")


class Menu(unittest.TestCase):
    def setUp(self):
        self.logo, self.inner = sm.source_menu(HOME)

    def test_menu_comes_from_the_homepage_without_homepage_only_parts(self):
        self.assertIn('href="/intelligence-map/"', self.inner)
        self.assertIn('href="/#today"', self.inner)          # in-page anchors point back to the homepage
        self.assertNotIn('href="#', self.inner)
        self.assertNotIn("<!--P:", self.inner)                # build-time freshness slots stay on the homepage
        self.assertNotIn("aria-current", self.inner)
        self.assertIn('class="nsm-logo"', self.logo)

    def test_dropdowns_export_as_flat_groups_without_duplicate_map_or_missing_platforms(self):
        for label in ("Overview", "Platforms", "Data", "About"):
            self.assertEqual(self.inner.count(f'<p class="nk-side-title">{label}</p>'), 1)
        self.assertNotIn("<details", self.inner)
        self.assertNotIn("hp-drop", self.inner)
        for link in ("/intelligence-map/", "/live/", "https://one.nordl.dev/"):
            self.assertEqual(self.inner.count(f'href="{link}"'), 1)
        with self.assertRaises(ValueError):
            sm.source_menu(HOME.replace('class="hp-drop"', 'class="other"', 1))

    def test_ordinary_page_gets_side_and_phone_menu_once_and_is_idempotent(self):
        page = '<!doctype html><html><head><title>x</title></head><body class="p"><main>Hi</main></body></html>'
        out = sm.apply_page(page, "intelligence/index.html", self.logo, self.inner)
        self.assertEqual(out.count(sm.START), 1)
        self.assertEqual(out.count(sm.HEAD_START), 1)
        self.assertIn('<body class="p" data-nsm>', out)
        self.assertIn('class="nsm-side"', out)
        self.assertIn('class="nsm-top"', out)
        self.assertIn('<a href="/intelligence/" aria-current="page">', out)
        self.assertEqual(sm.apply_page(out, "intelligence/index.html", self.logo, self.inner), out)

    def test_archived_briefing_without_head_or_body_tags(self):
        page = '<!doctype html><html lang="en"><meta charset="utf-8"><title>x</title><style>a{}</style><main class="ic-shell">x</main>'
        out = sm.apply_page(page, "intelligence/archive/2026-12-14/index.html", self.logo, self.inner)
        self.assertLess(out.index(sm.HEAD_START), out.index(sm.START))
        self.assertLess(out.index(sm.START), out.index("<main"))
        self.assertIn('<a href="/intelligence/archive/" aria-current="page">', out)
        self.assertEqual(sm.apply_page(out, "intelligence/archive/2026-12-14/index.html", self.logo, self.inner), out)

    def test_live_gets_a_menu_button_that_obs_mode_hides(self):
        page = (ROOT / "live" / "index.html").read_text(encoding="utf-8")
        out = sm.apply_page(page, "live/index.html", self.logo, self.inner)
        self.assertIn('class="nsm-menu nsm-live"', out)
        self.assertNotIn("data-nsm", out)   # the stage keeps its full-screen layout
        css = (ROOT / "kit" / "v1" / "site-menu.css").read_text(encoding="utf-8")
        self.assertIn("body.obs .nsm-live{display:none}", css)

    def test_map_side_panel_carries_the_nordl_menu_not_stockwatchs(self):
        page = ('<head></head><body><div class="shell"><aside aria-label="Stockwatch navigation" class="stock-nav" id="mainNav">'
                '<a class="wordmark" href="/">NORDL STOCKWATCH</a><div class="sidegroup"><div class="label">Markets</div>'
                '<a href="https://stocks.nordl.dev/stocks-v2.html" rel="noopener noreferrer" target="_blank" '
                'title="Open existing Stockwatch page in a new tab">Stocks</a></div>'
                '<div hidden=""><button id="sideMap">Reset map</button></div></aside><main>'
                '<a href="https://stocks.nordl.dev/x.html" target="_blank" rel="noopener">x</a>'
                '<a href="https://doi.org/1" rel="noopener" target="_blank">doi</a></main></body>')
        out = sm.apply_page(page, sm.MAP, self.logo, self.inner)
        self.assertNotIn("Stockwatch navigation", out)
        self.assertNotIn("STOCKWATCH", out)
        self.assertIn('<div class="sidegroup"><div class="label">Platforms</div>', out)
        self.assertIn('<button id="sideMap">', out)                       # the renderer's buttons are kept
        self.assertIn('<a href="https://stocks.nordl.dev/x.html">', out)  # Nordl link: same tab
        self.assertIn('href="https://doi.org/1" rel="noopener" target="_blank"', out)  # leaves Nordl: new tab
        self.assertEqual(sm.apply_page(out, sm.MAP, self.logo, self.inner), out)

    def test_nordl_hosts(self):
        for url in ("https://nordl.dev/", "https://stocks.nordl.dev/a", "https://leivro.com/datasets/"):
            self.assertTrue(sm.NORDL_HOST.match(url), url)
        for url in ("https://github.com/x", "https://notnordl.dev/", "https://nordl.dev.evil.com/"):
            self.assertFalse(sm.NORDL_HOST.match(url), url)

    def test_committed_site_passes_the_check(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp) / "site"
            shutil.copytree(ROOT, site, ignore=shutil.ignore_patterns(".git", "node_modules", "ops", "docs", "img"))
            self.assertEqual(sm.main(["--site", str(site), "--check"]), 0)
            # a page that loses its menu fails the check
            (site / "privacy.html").write_text("<html><head></head><body>x</body></html>", encoding="utf-8")
            self.assertEqual(sm.main(["--site", str(site), "--check"]), 1)


if __name__ == "__main__":
    unittest.main()
