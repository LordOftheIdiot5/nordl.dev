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

    def test_archive_links_only_its_own_copy_or_none(self):
        names = ["2026-12-16", "week-2026-12-07", "2026-12-14", "2026-12-13"]
        s = self.site([(d, i < 2) for i, d in enumerate(names)])
        archive = s / "intelligence/archive"
        (archive / names[-1] / "briefing.pdf").write_bytes(b"")
        stale = L.link(PAGE, "2026-12-15")
        for d in names:
            (archive / d / "index.html").write_text(stale)
        for _ in range(2):
            L.main(["--site", str(s)])
            for i, d in enumerate(names):
                html = (archive / d / "index.html").read_text()
                self.assertNotIn("2026-12-15", html)
                if i < 2:
                    self.assertIn(f'archive/{d}/briefing.pdf', html)
                    self.assertIn(f'nordl-{d}.pdf', html)
                    self.assertEqual(html.count("Download PDF"), 1)
                else:
                    self.assertEqual(html, PAGE)

    def test_no_front_page_does_not_skip_archive(self):
        s = self.site([("week-2026-12-07", True)])
        (s / "intelligence/index.html").unlink()
        p = s / "intelligence/archive/week-2026-12-07/index.html"
        p.write_text(PAGE)
        L.main(["--site", str(s)])
        self.assertIn("week-2026-12-07/briefing.pdf", p.read_text())

    def test_no_pdf_unchanged(self):
        s = self.site([("2026-12-13", False)])
        L.main(["--site", str(s)])
        self.assertEqual((s / "intelligence" / "index.html").read_text(encoding="utf-8"), PAGE)


if __name__ == "__main__":
    unittest.main()
