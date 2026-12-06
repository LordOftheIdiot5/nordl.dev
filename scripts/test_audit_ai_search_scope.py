import tempfile
import unittest
from pathlib import Path
from audit_ai_search_scope import APPROVED, audit

class ScopeTests(unittest.TestCase):
    def fixture(self, root, extra="", noindex=False):
        urls = "".join("<url><loc>https://nordl.dev" + p + "</loc></url>" for p in sorted(APPROVED))
        (root / "sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + extra + "</urlset>")
        (root / "robots.txt").write_text("User-agent: *\nSitemap: https://nordl.dev/sitemap.xml\n")
        for p in APPROVED:
            file = root / ("index.html" if p == "/" else p.lstrip("/"))
            file.write_text("<title>Approved</title>" + ('<meta name="robots" content="noindex">' if noindex else ""))
        (root / "intelligence").mkdir()
        (root / "intelligence/index.html").write_text('<meta name="robots" content="noindex"><title>Preview</title>')
    def test_approved(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.fixture(root)
            self.assertTrue(audit(root)["passed"])
    def test_preview_in_sitemap(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.fixture(root, "<url><loc>https://nordl.dev/intelligence/</loc></url>")
            self.assertFalse(audit(root)["passed"])
    def test_noindex_approved(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.fixture(root, noindex=True)
            self.assertFalse(audit(root)["passed"])
    def test_subdomain(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.fixture(root, "<url><loc>https://crypto.nordl.dev/</loc></url>")
            self.assertFalse(audit(root)["passed"])
if __name__ == "__main__":
    unittest.main()
