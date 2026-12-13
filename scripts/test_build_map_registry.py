import json
import tempfile
import unittest
from pathlib import Path

import build_map_registry as b

ROOT = Path(__file__).resolve().parent.parent
MAP_JS = (ROOT / "intelligence-map" / "map.js").read_text(encoding="utf-8")


def registry(*companies, schema=1):
    return {"schema": schema, "generation": 99, "signed": False, "added": list(companies)}


class MapRegistry(unittest.TestCase):
    def test_snapshot_ids(self):
        ids = b.snapshot_ids(MAP_JS)
        self.assertIn("listing:XNAS:NVDA", ids)
        self.assertGreaterEqual(len(ids), 552)

    def test_only_new_enabled_companies(self):
        known = {"listing:XSTO:OLD"}
        adds = b.additions(registry(
            {"id": "listing:XSTO:OLD", "kind": "listed", "name": "Old", "mic": "XSTO", "status": "enabled"},
            {"id": "listing:XHKG:2727", "kind": "listed", "name": "Shanghai Electric", "mic": "XHKG",
             "sector": "Grid & energy", "status": "enabled"},
            {"id": "entity:NO:995754606", "kind": "unlisted", "name": "Consto AS", "sector": "Construction",
             "status": "enabled"},
            {"id": "listing:XOSL:PAUSED", "kind": "listed", "name": "Paused", "mic": "XOSL", "status": "paused"},
            {"id": "bad id<script>", "kind": "listed", "name": "x", "status": "enabled"},
        ), known)
        self.assertEqual([a["id"] for a in adds], ["entity:NO:995754606", "listing:XHKG:2727"])
        self.assertEqual(adds[0]["venue"], "Unlocated")   # unlisted: never placed
        self.assertEqual(adds[1]["venue"], "HKSE")        # exchange point only

    def test_bad_schema_rejected(self):
        with self.assertRaises(ValueError):
            b.additions(registry(schema=2), set())

    def test_failure_keeps_committed_fallback(self):
        with tempfile.TemporaryDirectory() as d:
            site = Path(d)
            (site / "intelligence-map").mkdir()
            (site / "intelligence-map" / "map.js").write_text(MAP_JS, encoding="utf-8")
            fallback = site / "intelligence-map" / "registry-live.js"
            fallback.write_text("// fallback\n", encoding="utf-8")
            bad = site / "reg.json"
            bad.write_text("{not json", encoding="utf-8")
            self.assertEqual(b.main(["--site", str(site), "--registry", str(bad)]), 0)
            self.assertEqual(fallback.read_text(encoding="utf-8"), "// fallback\n")

    def test_written_file_is_inert_script(self):
        text = b.render(registry(), [{"id": "entity:NO:1", "name": "</script><b>", "venue": "Unlocated",
                                      "sector": "", "kind": "unlisted"}], "2026-12-13T00:00:00Z")
        self.assertNotIn("</script>", text)
        payload = json.loads(text.split("=", 1)[1].rstrip().rstrip(";").replace("<\\/", "</"))
        self.assertEqual(payload["generation"], 99)


if __name__ == "__main__":
    unittest.main()
