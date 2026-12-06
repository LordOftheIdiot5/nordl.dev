"""Offline tests for the briefing archive (no network)."""
import tempfile
import unittest
from pathlib import Path

import archive_briefing as ab

PAGE = ('<!doctype html><html><head><meta name="robots" content="noindex"></head><body><main>'
        '<h1>What the data tells us</h1><p>Briefing date {d}.</p>'
        '<h2>Completed week · {w1} to {w2}</h2></main></body></html>')


def page(d="2026-12-06", w1="2026-11-23", w2="2026-11-29"):
    return PAGE.format(d=d, w1=w1, w2=w2)


class ArchiveTests(unittest.TestCase):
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

    def test_banner_inserted_after_body(self):
        out = ab.edition(page(), "daily · 2026-12-06")
        self.assertRegex(out, r"<body><p [^>]*>Archived edition")
        bodyless = page().replace("<body>", "").replace("</body>", "")
        self.assertRegex(ab.edition(bodyless, "x"), r"Archived edition · x.*</p><main>")


if __name__ == "__main__":
    unittest.main()
