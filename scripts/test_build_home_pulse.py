"""Offline tests for the homepage live-figure build (no network)."""
import json
import unittest
from pathlib import Path

import build_home_pulse as hp

ROOT = Path(__file__).resolve().parent.parent

ENERGY = {
    "zones": [{"zone": z, "label": l, "today": {"mean": m, "date": "2026-12-06"}} for z, l, m in [
        ("NO1", "Oslo", 2.35), ("NO2", "Kristiansand", 2.45), ("NO3", "Trondheim", 1.39),
        ("NO4", "Tromsø", 0.20), ("NO5", "Bergen", 2.29)]],
    "reservoirs": {"year": 2026, "week": 48, "zones": {
        "NO2": {"fill": 0.479, "normal": 0.803, "vsNormal": -0.325},
        "NO4": {"fill": 0.880, "normal": 0.777, "vsNormal": 0.103}}},
    "gasStorage": {"countries": [{"code": "EU", "fullPct": 61.9, "changePct": -0.64, "date": "2026-12-04"}]},
}


def company(i, chg, rvol=1.0, sector="Banks"):
    return {"ticker": f"T{i}.OL", "name": f"Co {i}", "sector": sector, "exchange": "Oslo", "date": "2026-12-04",
            "priceStatus": "reported", "changePct": chg, "rvol": rvol}


SIGNALS = {"marketComparisonDate": "2026-12-04",
           "companies": [company(i, 1.0) for i in range(12)] + [company(20 + i, -1.0) for i in range(10)]
           + [company(40, 0.0), company(41, 5.0, rvol=8.7, sector="Grid"),
              dict(company(42, 9.0), date="2026-11-30")]}
BTC = "date,open_usd,high_usd,low_usd,close_usd,change_pct,source_url\n" + "\n".join(
    f"{d},1,1,1,{c},,x" for d, c in [("2010-07-17", 0.05), ("2025-10-06", 124696.5), ("2025-11-30", 90368.4),
                                     ("2026-06-30", 58531.9), ("2026-11-30", 59539.5)])
SENTINEL = {"records": [{"name": "A <b>Bank</b>", "date": "2024-10-10", "region": "United States", "status": "Guilty plea",
                         "category": "Banking"},
                        {"name": "B", "date": "2020-01-01", "region": "Brazil"},
                        {"name": "C", "date": "2021-01-01", "region": "Brazil"}],
            "organizations": [1, 2], "financialEnforcement": [1]}
LEIVRO = {"generated_at_utc": "2026-12-05T16:59:44Z", "sources": [
    {"title": "Zigbee2MQTT — documented models", "records": 6034, "status": "fresh"},
    {"title": "Matter — certificates", "records": 4020, "status": "fresh"}]}
NEWS = {"status": "ok", "storage": "d1", "articles": 4188}

FIXTURES = {hp.SOURCES["energy"]: json.dumps(ENERGY), hp.SOURCES["signals"]: json.dumps(SIGNALS),
            hp.SOURCES["btc"]: BTC, hp.SOURCES["sentinel"]: json.dumps(SENTINEL),
            hp.SOURCES["leivro"]: json.dumps(LEIVRO), hp.SOURCES["news"]: json.dumps(NEWS)}


class Facts(unittest.TestCase):
    def test_energy(self):
        f = hp.energy_facts(ENERGY)
        self.assertEqual(f["hi"][0], "NO2")
        self.assertEqual(f["lo"][0], "NO4")
        self.assertAlmostEqual(f["ratio"], 12.25)
        self.assertEqual(f["res_worst"][0], "NO2")

    def test_stocks_counts_only_dated_reported_closes(self):
        f = hp.stocks_facts(SIGNALS)
        self.assertEqual((f["n"], f["up"], f["down"], f["flat"]), (24, 13, 10, 1))
        self.assertEqual(f["vol"]["ticker"], "T41.OL")

    def test_stocks_rejects_thin_sample(self):
        with self.assertRaises(ValueError):
            hp.stocks_facts({"marketComparisonDate": "2026-12-04", "companies": [company(1, 1.0)]})

    def test_btc(self):
        f = hp.btc_facts(BTC)
        self.assertAlmostEqual(f["yoy"], (59539.5 / 90368.4 - 1) * 100)
        self.assertEqual(f["peak_date"], "2025-10-06")

    def test_btc_extends_with_alchemy_daily_closes(self):
        daily = json.dumps({"schemaVersion": 1, "currency": "USD", "assets": {"bitcoin": {"symbol": "BTC", "days": [
            {"day": "2026-11-30", "close": 59551.7}, {"day": "2026-12-03", "close": 52885.6}, {"day": "2026-12-04", "close": 45365.1}]}}})
        f = hp.btc_facts(BTC, hp.daily_closes(daily))
        self.assertEqual(f["date"], "2026-12-04")
        self.assertAlmostEqual(f["close"], 45365.1)
        self.assertEqual(f["source"], "Alchemy daily close")
        self.assertEqual(f["rows"], 7)  # Maketo's 30 Nov row is kept; only later days are added
        self.assertEqual(hp.btc_facts(BTC)["source"], "maketo.com")

    def test_broken_daily_feed_falls_back_to_maketo(self):
        def getter(url):
            if url == hp.SOURCES["btc_daily"]:
                return '{"schemaVersion": 2}'
            return FIXTURES[url]
        facts, errors = hp.collect(getter)
        self.assertNotIn("btc", errors)
        self.assertEqual(facts["btc"]["date"], "2026-11-30")
        self.assertEqual(facts["btc"]["source"], "maketo.com")

    def test_btc_needs_a_close_near_one_year_ago(self):
        with self.assertRaises(ValueError):
            hp.btc_facts("date,close_usd\n2026-11-01,1\n2026-11-30,2\n")

    def test_news_requires_healthy_archive(self):
        with self.assertRaises(ValueError):
            hp.news_facts({"status": "database_error"})


class Rendering(unittest.TestCase):
    def setUp(self):
        self.page = (ROOT / "index.html").read_text(encoding="utf-8")

    def test_committed_page_has_every_slot_with_fallback(self):
        for slot in ["stamp", "map", "kpis", "leads", "datasets", "plat-stocks", "plat-energy", "plat-leivro",
                     "plat-sentinel", "plat-crypto"]:
            self.assertEqual(self.page.count(f"<!--P:{slot}-->"), 1, slot)
            self.assertEqual(self.page.count(f"<!--/P:{slot}-->"), 1, slot)
        for slot in ["fresh-stocks", "fresh-energy", "fresh-leivro", "fresh-sentinel", "fresh-crypto"]:
            # once in the desktop menu, once in the phone menu
            self.assertEqual(self.page.count(f"<!--P:{slot}-->"), 2, slot)

    def test_stocks_menu_shows_last_scan_not_last_close(self):
        rows = [{"date": "2026-12-11", "priceStatus": "reported", "changePct": 1.0, "sector": "X"}] * 25
        st = hp.stocks_facts({"marketComparisonDate": "2026-12-11", "generated": "2026-12-13T16:22:04+00:00", "companies": rows})
        self.assertEqual(st["date"], "2026-12-11")
        self.assertIn(">today<", hp.freshness(st["updated"], hp.dt.date(2026, 12, 13)))

    def test_freshness_states(self):
        today = hp.dt.date(2026, 12, 6)
        self.assertIn('data-fresh="fresh"', hp.freshness("2026-12-04", today))
        self.assertIn(">today<", hp.freshness("2026-12-06T10:00:00Z", today))
        self.assertIn('data-fresh="old"', hp.freshness("2026-11-30", today))
        self.assertIn("30 Nov", hp.freshness("2026-11-30", today))
        self.assertIn('data-fresh="archive"', hp.freshness("2024-10-10", today, archive=True))

    def test_full_build_fills_all_slots_and_escapes_source_text(self):
        facts, errors = hp.collect(lambda url: FIXTURES[url])
        self.assertEqual(errors, {})
        out = hp.apply(self.page, hp.render(facts), "6 Dec 2026 (UTC)")
        self.assertNotIn("<b>Bank</b>", out)
        self.assertIn("A &lt;b&gt;Bank&lt;/b&gt;", out)
        self.assertIn("Figures updated 6 Dec 2026 (UTC)", out)
        self.assertNotIn("Not yet built", out)
        self.assertIn("4,188 articles", out)
        self.assertIn("2 of 3 documented cases involve Brazil", out)
        self.assertIn('<span class="nk-big">13 ▲ 10 ▼</span>', out)
        map_slot = out.split("<!--P:map-->")[1].split("<!--/P:map-->")[0]
        self.assertIn('hp-zone is-peak', map_slot)            # NO2 is the most expensive fixture zone
        self.assertIn("<b>NO2</b><span>2.45</span>", map_slot)
        self.assertIn("<caption>", map_slot)                  # screen-reader table of every zone
        self.assertEqual(out.count('data-fresh="archive"><span class="nk-dot"></span>archive'), 2)

    def test_failed_source_keeps_its_fallback_and_others_render(self):
        def getter(url):
            if url == hp.SOURCES["sentinel"]:
                raise OSError("down")
            return FIXTURES[url]
        facts, errors = hp.collect(getter)
        self.assertEqual(errors, {"sentinel": "OSError"})
        out = hp.apply(self.page, hp.render(facts), "x")
        sentinel_slot = out.split("<!--P:plat-sentinel-->")[1].split("<!--/P:plat-sentinel-->")[0]
        self.assertEqual(sentinel_slot, "Open for the latest dated observations")
        self.assertIn("NO2", out.split("<!--P:kpis-->")[1].split("<!--/P:kpis-->")[0])

    def test_all_sources_down_shows_only_fallbacks(self):
        def getter(url):
            raise OSError("down")
        facts, errors = hp.collect(getter)
        self.assertEqual(len(errors), 6)
        out = hp.apply(self.page, hp.render(facts), "x")
        self.assertIn("Unavailable", out)
        self.assertNotIn("NOK/kWh", out)


if __name__ == "__main__":
    unittest.main()
