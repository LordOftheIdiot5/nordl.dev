import json
import unittest
from pathlib import Path

import build_kit_sources as b

ROW = {"id": "X-1", "name": "Example", "source": "Provider", "terms_url": "https://example.org/terms", "frequency": "hourly",
       "retention": "append-git", "commercial_class": "eligible", "notes": "internal note: scripts/private.py:12",
       "evidence": "secret path", "permissions": {
           "internal_research": {"status": "allowed_with_conditions", "conditions": "attribution"},
           "public_display": {"status": "not_allowed", "note": "file.py:225 internal"},
           "api_delivery": {"status": "weird"},
           "_checked": "2026-12-14", "_basis": "repo/file.py:12"}}


class KitSourcesTests(unittest.TestCase):
    def test_projection_keeps_only_safe_fields(self):
        doc = b.build({"rows": [ROW]}, ["X-1"], "abc123")
        s = doc["sources"][0]
        text = json.dumps(doc)
        for leak in ("internal note", "secret path", "file.py", "private.py"):
            self.assertNotIn(leak, text)
        self.assertEqual(s["permissions"]["internal_research"], {"status": "allowed_with_conditions", "conditions": "attribution"})
        self.assertEqual(s["permissions"]["public_display"], {"status": "not_allowed"})
        self.assertEqual(s["permissions"]["api_delivery"], {"status": "unknown"})       # bad value -> unknown
        self.assertEqual(s["permissions"]["broadcast"], {"status": "unknown"})          # missing -> unknown
        self.assertEqual(s["archive"], "Kept history in git (appended)")
        self.assertEqual(doc["register"]["commit"], "abc123")

    def test_unknown_id_fails(self):
        with self.assertRaises(ValueError):
            b.build({"rows": [ROW]}, ["NOPE"], "x")

    def test_live_source_projection(self):
        self.assertEqual(b.project(dict(ROW, retention="r2-ca"))["archive"], "Content-addressed archive (Cloudflare R2)")
        doc = json.loads((Path(__file__).resolve().parents[1] / "kit/v2/sources.json").read_text(encoding="utf-8"))
        ids = {s["id"] for s in doc["sources"]}
        self.assertTrue({"EN-STATNETT", "EN-DA-NO-HKS", "EN-NVE-RESERVOIR", "EN-FINGRID", "SW-CBOE-EOD"} <= ids)

    def test_published_file_matches_rules(self):
        doc = json.loads((Path(__file__).resolve().parents[1] / "kit/v2/sources.json").read_text(encoding="utf-8"))
        for s in doc["sources"]:
            self.assertEqual(set(s["permissions"]), set(b.PERMISSIONS))
            for p in s["permissions"].values():
                self.assertIn(p["status"], b.STATUSES)
                self.assertLessEqual(set(p), {"status", "conditions"})
            self.assertTrue(s["termsUrl"] is None or s["termsUrl"].startswith("https://"))


if __name__ == "__main__":
    unittest.main()
