"""Offline tests for the briefing archive (no network)."""
import tempfile
import unittest
from pathlib import Path

import apply_site_menu as menu
import archive_briefing as ab

PAGE = ('<!doctype html><html><head><meta name="robots" content="noindex"></head><body><main>'
        '<h1>What the data tells us</h1><p>Briefing date {d}.</p>'
        '<h2>Completed week · {w1} to {w2}</h2></main></body></html>')


def page(d="2026-12-06", w1="2026-11-23", w2="2026-11-29"):
    return PAGE.format(d=d, w1=w1, w2=w2)


class ArchiveTests(unittest.TestCase):
    def test_daily_filings_do_not_become_last_weeks_facts(self):
        block = ('<section class="ic-intro" id="daily-filings" data-edition="2026-12-06">'
                 '<article>Daily-only accession</article></section>')
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / "intelligence/archive"
            ab.archive(page().replace("</main>", block + "</main>"), Path(tmp))
            self.assertIn(block, (base / "2026-12-06/index.html").read_text())
            weekly = (base / "week-2026-11-23/index.html").read_text()
            self.assertNotIn("Daily-only accession", weekly)
            self.assertIn("Completed week", weekly)

    def test_bad_filings_section_aborts_before_either_archive_write(self):
        start = '<section class="ic-intro" id="daily-filings" data-edition="2026-12-06">'
        for block in (start, start + "</section>" + start + "</section>",
                      start.replace("12-06", "12-05") + "</section>",
                      start + "<section></section></section>"):
            with self.subTest(block=block), tempfile.TemporaryDirectory() as tmp:
                with self.assertRaises(ValueError):
                    ab.archive(page().replace("</main>", block + "</main>"), Path(tmp))
                self.assertFalse((Path(tmp) / "intelligence").exists())

    def test_parse_date_and_week(self):
        self.assertEqual(ab.parse(page()), ("2026-12-06", ("2026-11-23", "2026-11-29")))

    def test_rejects_other_pages(self):
        for bad in ("<html><body>hello</body></html>", page().replace('content="noindex"', 'content="index"'),
                    page().replace("Briefing date", "Date")):
            with self.assertRaises(ValueError):
                ab.parse(bad)

    def test_daily_and_weekly_written_once_and_never_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            first = ab.archive(page(), root)
            self.assertTrue(first["daily"] and first["weekly"] and first["index"])
            day = root / "intelligence/archive/2026-12-06/index.html"
            self.assertIn("Archived edition · daily · 2026-12-06", day.read_text(encoding="utf-8"))
            again = ab.archive(page().replace("What the data", "What the data CHANGED<!--x--> tells us What the data"), root)
            self.assertFalse(again["daily"] or again["weekly"])
            self.assertNotIn("CHANGED", day.read_text(encoding="utf-8"))
            ab.archive(page("2026-12-07"), root)
            ab.archive(page("2026-12-14", "2026-11-30", "2026-12-06"), root)
            idx = (root / "intelligence/archive/index.html").read_text(encoding="utf-8")
            self.assertLess(idx.index("2026-12-14"), idx.index("2026-12-07"))
            self.assertIn("Week starting 2026-11-30", idx)
            self.assertIn('content="noindex"', idx)
            self.assertEqual(len([p for p in (root / "intelligence/archive").iterdir() if p.is_dir()]), 5)

    def test_rebuilt_index_keeps_pdf_links_and_catalog_lists_editions(self):
        import json
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = root / "intelligence/archive"
            ab.archive(page(), root)
            catalog = json.loads((base / "editions.json").read_text(encoding="utf-8"))
            self.assertEqual(catalog["schema"], "nordl-intelligence-editions/v1")
            self.assertEqual([r["edition"] for r in catalog["daily"]], ["2026-12-06"])
            self.assertEqual(catalog["weekly"][0], {
                "edition": "week-2026-11-23", "kind": "weekly", "date": "2026-11-23", "weekEnd": "2026-11-29",
                "html": "https://nordl.dev/intelligence/archive/week-2026-11-23/", "pdf": None})
            (base / "2026-12-06/briefing.pdf").write_bytes(b"%PDF-1.7\n")
            self.assertEqual(ab.refresh_lists(base), {"index": True, "catalog": True})
            self.assertEqual(ab.refresh_lists(base), {"index": False, "catalog": False})
            # Next day's run rebuilds the index: the earlier PDF link must survive.
            ab.archive(page("2026-12-07"), root)
            idx = (base / "index.html").read_text(encoding="utf-8")
            self.assertIn('<a href="/intelligence/archive/2026-12-06/briefing.pdf" download="nordl-2026-12-06.pdf">Download PDF</a>', idx)
            self.assertNotIn("2026-12-07/briefing.pdf", idx)
            catalog = json.loads((base / "editions.json").read_text(encoding="utf-8"))
            self.assertEqual([(r["edition"], bool(r["pdf"])) for r in catalog["daily"]],
                             [("2026-12-07", False), ("2026-12-06", True)])

    def test_archive_and_pdf_refresh_keep_one_current_menu(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = root / "intelligence/archive"
            ab.archive(page(), root)
            path = base / "index.html"
            first = path.read_text(encoding="utf-8")
            (base / "2026-12-06/briefing.pdf").write_bytes(b"%PDF-1.7")
            ab.refresh_lists(base)
            ab.archive(page("2026-12-07"), root)
            self.assertFalse(ab.refresh_lists(base)["index"])
            logo, nav = menu.source_menu((ab.ROOT / "index.html").read_text(encoding="utf-8"))
            for html in (first, path.read_text(encoding="utf-8")):
                self.assertEqual(html.count(menu.START), 1)
                self.assertEqual(html.count(menu.HEAD_START), 1)
                self.assertIn('href="/intelligence/archive/" aria-current="page"', html)
                self.assertEqual(menu.apply_page(html, "intelligence/archive/index.html", logo, nav), html)

    def test_index_matches_pdf_exporter_link_format(self):
        import export_briefing_pdf as pdf
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / "intelligence/archive"
            ab.archive(page(), Path(tmp))
            before = (base / "index.html").read_text(encoding="utf-8")
            exported = pdf.linked_index(before, ["2026-12-06"])
            (base / "2026-12-06/briefing.pdf").write_bytes(b"%PDF-1.7\n")
            self.assertEqual(ab.index(base), exported)

    def test_banner_inserted_after_body(self):
        out = ab.edition(page(), "daily · 2026-12-06")
        self.assertRegex(out, r"<body><p [^>]*>Archived edition")
        bodyless = page().replace("<body>", "").replace("</body>", "")
        self.assertRegex(ab.edition(bodyless, "x"), r"Archived edition · x.*</p><main>")


if __name__ == "__main__":
    unittest.main()
