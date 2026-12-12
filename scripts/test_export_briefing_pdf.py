"""Offline staging and eligibility-boundary tests; no source fetch."""
import tempfile
import unittest
from pathlib import Path

import archive_briefing as archive
import export_briefing_pdf as pdf

DAY = "2026-12-12"
WEEK = "week-2026-11-30"
PAGE = ('<!doctype html><html><head><meta name="robots" content="noindex"></head><body><main>'
        '<small>SOURCE-LINKED PUBLIC AGGREGATES</small><h1>What the data tells us</h1>'
        '<p>Briefing date 2026-12-12.</p><h2>Completed week · 2026-11-30 to 2026-12-06</h2>'
        '<h2>Daily overview</h2><article><h3>Synthetic evidence</h3><p>Unavailable, not zero.</p>'
        '<a href="https://example.org/source">Source evidence</a></article>'
        '<table><thead><tr><th>Measure</th><th>Value</th></tr></thead>'
        '<tbody><tr><td>Sample index</td><td>123.45</td></tr></tbody></table></main></body></html>')


class ExportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.stage = Path(tmp.name)
        archive.archive(PAGE, self.stage)
        self.base = self.stage / "intelligence/archive"
        self.render = lambda page, name, source_sha: b"%PDF-1.7\n" + name.encode()

    def snapshot(self):
        return {p.relative_to(self.base).as_posix(): p.read_bytes()
                for p in self.base.rglob("*") if p.is_file()}

    def test_exact_selected_editions_and_download_links(self):
        before = self.snapshot()
        result = pdf.export(self.stage, [DAY, WEEK], self.render)
        self.assertEqual(len(result["editions"]), 2)
        for row in result["editions"]:
            name = row["edition"]
            self.assertEqual(row["sourceSha256"], pdf.sha(before[name + "/index.html"]))
            self.assertEqual(row["pdfSha256"], pdf.sha((self.base / name / "briefing.pdf").read_bytes()))
            self.assertEqual((self.base / name / "index.html").read_bytes(), before[name + "/index.html"])
        index = (self.base / "index.html").read_text()
        self.assertEqual(index.count("Download PDF"), 2)
        self.assertFalse(result["publicationAuthorized"] or result["retentionAuthorized"])

    def test_no_overwrite(self):
        pdf.export(self.stage, [DAY], self.render)
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "already exists"):
            pdf.export(self.stage, [DAY], self.render)
        self.assertEqual(before, self.snapshot())

    def test_review_and_bad_week_denied(self):
        file = self.base / DAY / "index.html"
        original = file.read_text()
        for page in (original.replace("SOURCE-LINKED PUBLIC AGGREGATES", "REVIEW CANDIDATE"),
                     original.replace("2026-12-06", "2026-12-05"),
                     original.replace("Archived edition · daily · 2026-12-12", "Archived edition · daily · 2026-12-11")):
            file.write_text(page)
            before = self.snapshot()
            with self.assertRaises(ValueError):
                pdf.export(self.stage, [DAY], self.render)
            self.assertEqual(before, self.snapshot())

    def test_invalid_selection_and_repository_denied(self):
        for names in ([], [DAY, DAY], ["../outside"], ["2026-12-13"]):
            with self.assertRaises(ValueError):
                pdf.export(self.stage, names, self.render)
        (self.stage / ".git").mkdir()
        with self.assertRaisesRegex(ValueError, "non-repository stage"):
            pdf.export(self.stage, [DAY], self.render)

    def test_invalid_render_and_missing_index_link_no_writes(self):
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "PDF output"):
            pdf.export(self.stage, [DAY, WEEK], lambda *args: b"not pdf")
        self.assertEqual(before, self.snapshot())
        (self.base / "index.html").write_text("No archive links")
        before = self.snapshot()
        with self.assertRaisesRegex(ValueError, "index layout"):
            pdf.export(self.stage, [DAY], self.render)
        self.assertEqual(before, self.snapshot())

    def test_symlink_denied(self):
        path = self.base / DAY / "index.html"
        target = self.stage / "outside.html"
        path.rename(target)
        path.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "symlink"):
            pdf.export(self.stage, [DAY], self.render)


class PrintHeadTests(unittest.TestCase):
    BASE = '<base href="https://nordl.dev/intelligence/archive/x/">'

    def test_explicit_head(self):
        out = pdf.with_print_head("<html><head><title>T</title></head><body></body></html>", self.BASE)
        self.assertLess(out.index(self.BASE), out.index("</head>"))
        self.assertEqual(out.count("<style>"), 1)

    def test_implicit_head_like_published_editions(self):
        page = ('<!doctype html><html lang="en"><meta charset="utf-8"><title>Nordl</title>'
                '<style>a{}</style><header><nav></nav></header><main></main>')
        out = pdf.with_print_head(page, self.BASE)
        self.assertEqual(out.index(self.BASE), out.index("</title>") + len("</title>"))
        self.assertLess(out.index(self.BASE), out.index("<header>"))

    def test_header_is_not_head_and_ambiguous_denied(self):
        with self.assertRaisesRegex(ValueError, "missing HTML head"):
            pdf.with_print_head("<html><header></header><main></main>", self.BASE)
        with self.assertRaisesRegex(ValueError, "missing HTML head"):
            pdf.with_print_head("<title>a</title><svg><title>b</title></svg>", self.BASE)


if __name__ == "__main__":
    unittest.main()
