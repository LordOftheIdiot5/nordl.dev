import json
import unittest
from pathlib import Path

import check_homepage_release as gate

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
MANIFEST = json.loads(gate.MANIFEST.read_text(encoding="utf-8"))


class HomepageReleaseGate(unittest.TestCase):
    def test_committed_homepage_passes(self):
        self.assertEqual(gate.check(PAGE, MANIFEST), [])

    def test_manifest_pins_all_nine_sections(self):
        self.assertEqual(MANIFEST["sections"], ["today", "leads", "platforms", "datasets", "work",
                                                "research", "projects", "partnerships", "concepts"])
        self.assertGreaterEqual(len(MANIFEST["links"]), 30)

    def test_removed_section_fails(self):
        start = PAGE.index('<section id="concepts"')
        end = PAGE.index("</section>", start) + len("</section>")
        self.assertTrue(any("sections changed" in e for e in gate.check(PAGE[:start] + PAGE[end:], MANIFEST)))

    def test_removed_link_fails(self):
        link = next(l for l in MANIFEST["links"] if l.startswith("https://"))
        broken = PAGE.replace(f'href="{link}"', 'href="#gone"')
        self.assertTrue(any("links removed" in e for e in gate.check(broken, MANIFEST)))

    def test_globe_below_sections_fails(self):
        frame = PAGE[PAGE.index("<iframe"):PAGE.index("</iframe>") + len("</iframe>")]
        moved = PAGE.replace(frame, "").replace('<footer class="hp-foot">', frame + '<footer class="hp-foot">')
        self.assertIn("the globe must sit above the existing sections", gate.check(moved, MANIFEST))

    def test_missing_menu_link_fails(self):
        once = PAGE.replace(gate.MENU_LINK, "", 1)
        self.assertIn("both menus must link the Intelligence map", gate.check(once, MANIFEST))

    def test_filled_build_slots_still_pass(self):
        filled = PAGE.replace("<!--P:kpis-->", "<!--P:kpis--><b>42</b>", 1)
        self.assertEqual(gate.check(filled, MANIFEST), [])


if __name__ == "__main__":
    unittest.main()
