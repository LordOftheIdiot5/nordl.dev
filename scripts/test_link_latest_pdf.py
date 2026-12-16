import hashlib
from unittest.mock import patch
import tempfile
import unittest
from pathlib import Path

import link_latest_pdf as L

PAGE = '<nav><a href="https://nordl.dev/">Nordl home</a><a href="/intelligence/archive/">Archive</a></nav><main>x</main>'


class LinkLatestPdf(unittest.TestCase):
    def setUp(self):
        empty = patch.object(L, "REVIEWED", {})
        empty.start()
        self.addCleanup(empty.stop)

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

    def updated(self):
        day = "2026-12-16"
        site = self.site([(day, True)]) / "intelligence"
        listing = site / "archive/index.html"
        listing.write_text(f'<ul><li><a href="/intelligence/archive/{day}/">{day}</a></li></ul>')
        live = site / "index.html"
        original = (f'<meta name="robots" content="noindex"><h1>What the data tells us</h1>'
                    f'Briefing date {day}. SOURCE-LINKED PUBLIC AGGREGATES'
                    + PAGE + '<section id="what-changed" data-aggregate-version="2">fresh</section>'
                    '<section class="ic-intro" id="research-leads"></section>')
        live.write_text(original)
        section = f'<section class="ic-intro" id="daily-filings" data-edition="{day}">checked</section>'
        folder = site / "updates" / day
        folder.mkdir(parents=True)
        copy = original.replace("fresh", "earlier").replace("</main>", "</main>" + section)
        (folder / "index.html").write_text(copy.replace(L.ANCHOR, L.ANCHOR + L.update_pdf(day)))
        (folder / "briefing.pdf").write_bytes(b"%PDF-1.7")
        pins = tuple(hashlib.sha256((folder / f).read_bytes()).hexdigest() for f in ("index.html", "briefing.pdf"))
        patcher = patch.object(L, "REVIEWED", {day: pins})
        patcher.start()
        self.addCleanup(patcher.stop)
        return site, live, folder, listing

    def test_only_the_filing_section_moves_to_a_fresh_aggregate(self):
        site, live, folder, listing = self.updated()
        for _ in range(2):
            L.main(["--site", str(site.parent)])
            html = live.read_text()
            self.assertIn("fresh", html)
            self.assertNotIn("earlier", html)
            self.assertEqual(html.count('id="daily-filings"'), 1)
            self.assertEqual(html.count("briefing.pdf"), 1)
            self.assertIn("/updates/2026-12-16/briefing.pdf", html)
            self.assertEqual(listing.read_text().count("SEC filing update"), 1)
            self.assertIn("/archive/2026-12-16/", listing.read_text())
            self.assertNotIn("checked", L.without_daily_filings(html, folder.name))

    def test_filing_section_does_not_follow_the_next_day(self):
        site, live, folder, listing = self.updated()
        live.write_text(live.read_text().replace("2026-12-16", "2026-12-17"))
        L.main(["--site", str(site.parent)])
        self.assertNotIn("daily-filings", live.read_text())
        self.assertNotIn("/updates/", live.read_text())
        self.assertIn("SEC filing update", listing.read_text())

    def test_changed_or_redirected_release_blocks_staging(self):
        for name in ("index.html", "briefing.pdf"):
            for action in ("replace", "symlink", "remove"):
                with self.subTest(name=name, action=action):
                    site, live, folder, listing = self.updated()
                    path = folder / name
                    path.rename(site / "original")
                    if action == "replace":
                        path.write_bytes(b"edited")
                    if action == "symlink":
                        path.symlink_to(site / "original")
                    with self.assertRaises(ValueError):
                        L.main(["--site", str(site.parent)])
                    self.assertNotIn("daily-filings", live.read_text())

    def test_already_inserted_different_section_is_rejected(self):
        site, live, folder, listing = self.updated()
        L.main(["--site", str(site.parent)])
        live.write_text(live.read_text().replace("checked", "different"))
        with self.assertRaises(ValueError):
            L.main(["--site", str(site.parent)])

    def test_updated_pdf_never_replaces_original_in_a_week(self):
        site, live, folder, listing = self.updated()
        week = site / "archive/week-2026-12-07"
        week.mkdir()
        (week / "index.html").write_text(PAGE.replace(L.ANCHOR, L.ANCHOR + L.update_pdf(folder.name)))
        (week / "briefing.pdf").write_bytes(b"%PDF-1.7")
        L.main(["--site", str(site.parent)])
        result = (week / "index.html").read_text()
        self.assertIn("week-2026-12-07/briefing.pdf", result)
        self.assertNotIn("/updates/", result)

    def test_no_pdf_unchanged(self):
        s = self.site([("2026-12-13", False)])
        L.main(["--site", str(s)])
        self.assertEqual((s / "intelligence" / "index.html").read_text(encoding="utf-8"), PAGE)


if __name__ == "__main__":
    unittest.main()
