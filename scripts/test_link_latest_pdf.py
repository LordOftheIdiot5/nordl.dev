import tempfile
import unittest
from pathlib import Path

import link_latest_pdf as L

PAGE = '<nav><a href="https://nordl.dev/">Nordl home</a><a href="/intelligence/archive/">Archive</a></nav><main>x</main>'


class LinkLatestPdf(unittest.TestCase):
    def site(self, editions):
        tmp = Path(tempfile.mkdtemp())
        (tmp / "intelligence" / "archive").mkdir(parents=True)
        (tmp / "intelligence" / "index.html").write_text(PAGE, encoding="utf-8")
        for name, pdf in editions:
            d = tmp / "intelligence" / "archive" / name
            d.mkdir()
            (d / "index.html").write_text("x", encoding="utf-8")
            if pdf:
                (d / "briefing.pdf").write_bytes(b"%PDF-1.7")
        return tmp

    def test_links_newest_daily_pdf(self):
        s = self.site([("2026-12-12", True), ("2026-12-13", True), ("2026-12-14", False), ("week-2026-12-07", True)])
        L.main(["--site", str(s)])
        page = (s / "intelligence" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="/intelligence/archive/2026-12-13/briefing.pdf"', page)
        self.assertEqual(page.count("briefing.pdf"), 1)
        L.main(["--site", str(s)])  # idempotent
        self.assertEqual((s / "intelligence" / "index.html").read_text(encoding="utf-8"), page)

    def test_no_pdf_unchanged(self):
        s = self.site([("2026-12-13", False)])
        L.main(["--site", str(s)])
        self.assertEqual((s / "intelligence" / "index.html").read_text(encoding="utf-8"), PAGE)


if __name__ == "__main__":
    unittest.main()
