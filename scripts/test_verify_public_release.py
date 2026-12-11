import json
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlparse
from verify_public_release import SITES, verify, git_blob_digest, public_route, html_diagnostics

class ReleaseVerificationTests(unittest.TestCase):
    def run_fixture(self, site, mismatch=False, healthy=True):
        base, assets = SITES[site]
        requests = []
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            for name in assets:
                (directory / name).write_bytes(name.encode())
            def get(url):
                requests.append(url)
                path = urlparse(url).path
                if path == "/api/database-health":
                    return json.dumps({"probe":"d1-read-v1","status":"ok" if healthy else "unavailable","scope":"read-only"}).encode()
                name = next(n for n in assets if public_route(n) == path)
                return b"mismatch" if mismatch and name == assets[0] else name.encode()
            result = verify(site, directory, get)
        self.assertEqual(len(requests), len(assets) + 1)
        self.assertTrue(all(u.startswith(base + "/") for u in requests))
        self.assertEqual(sum("/api/" in u for u in requests), 1)
        return result

    def test_git_fingerprints(self):
        base, assets = SITES["crypto"]
        fingerprints = {name: git_blob_digest(name.encode()) for name in assets}
        def get(url):
            path = urlparse(url).path
            if path == "/api/database-health":
                return b'{"probe":"d1-read-v1","status":"ok","scope":"read-only"}'
            return next(n for n in assets if public_route(n) == path).encode()
        self.assertTrue(verify("crypto", get=get, fingerprints=fingerprints)["passed"])

    def test_canonical_html_routes(self):
        self.assertEqual(public_route("index.html"), "/")
        self.assertEqual(public_route("world-atlas.html"), "/world-atlas")
        self.assertEqual(public_route("gpu-atlas.html"), "/gpu-atlas")
        self.assertEqual(public_route("app.js"), "/app.js")

    def test_html_diagnostics_without_hash_waiver(self):
        raw = b'<meta name="agent:endpoint" content="private-value"><script src="https://example.com/script.js?token=private-value"></script><script>hidden</script><link rel="stylesheet" href="/style.css?v=1">'
        result = html_diagnostics(raw)
        self.assertIn("agent:endpoint", result["metaNames"])
        self.assertEqual(result["scriptPaths"], ["example.com/script.js"])
        self.assertEqual(result["stylesheetPaths"], ["/style.css"])
        self.assertEqual(result["inlineScriptCount"], 1)
        self.assertNotIn("private-value", json.dumps(result))
        mismatch = self.run_fixture("crypto", mismatch=True)
        self.assertFalse(mismatch["passed"])
        self.assertIn("observedHtmlStructure", mismatch["assets"]["index.html"])

    def test_exact_release(self):
        for site in SITES:
            self.assertTrue(self.run_fixture(site)["passed"])

    def test_mismatch_and_unavailable(self):
        self.assertFalse(self.run_fixture("crypto", mismatch=True)["passed"])
        self.assertFalse(self.run_fixture("sentinel", healthy=False)["passed"])

if __name__ == "__main__":
    unittest.main()
