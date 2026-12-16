import unittest

import intelligence_findings as f

SESSION = "2026-12-14"


def company(ticker, change, z, rvol, sector="Tech", **kw):
    row = {"ticker": ticker, "name": ticker + " AB", "exchange": "Stockholm", "sector": sector, "date": SESSION,
           "priceStatus": "reported", "thin": False, "changePct": change, "excessSigma": z, "rvol": rvol, "stories": []}
    row.update(kw)
    return row


def signals(companies, alerts=()):
    return {"marketComparisonDate": SESSION, "marketPct": 0.3, "companies": list(companies), "alerts": list(alerts)}


def daily_series(key, moves, last, unit="USD/barrel"):
    value, hist, day = 100.0, [], 1
    for m in moves + [last]:
        value *= 1 + m / 100
        hist.append({"date": f"2026-{1 + day // 28:02d}-{1 + day % 28:02d}", "value": round(value, 4)})
        day += 1
    return {"key": key, "provider": "eia", "label": key + " spot price", "unit": unit, "history": hist,
            "period": hist[-1]["date"], "value": hist[-1]["value"], "sourceUrl": "https://www.eia.gov/opendata/"}


class StockTests(unittest.TestCase):
    def test_unusual_move_needs_sigma_and_volume(self):
        out, _ = f.stock_findings(signals([company("BIG", 7.7, 4.2, 4.4), company("QUIET", 2.0, 2.6, 1.0),
                                           company("LOUD", 4.0, 3.1, 0.5)]))
        ids = {x["id"] for x in out}
        self.assertIn("stock-move:BIG:" + SESSION, ids)
        self.assertIn("stock-move:LOUD:" + SESSION, ids)          # 3σ qualifies alone
        self.assertNotIn("stock-move:QUIET:" + SESSION, ids)      # 2.6σ without volume does not

    def test_thin_old_and_unreported_rows_are_ignored(self):
        rows = [company("THIN", 9, 5, 5, thin=True), company("OLD", 9, 5, 5, date="2026-12-11"),
                company("RET", 9, 5, 5, priceStatus="retained")]
        out, _ = f.stock_findings(signals(rows))
        self.assertFalse([x for x in out if x["id"].startswith("stock-move")])

    def test_story_materiality_is_not_a_right_to_republish(self):
        trivial = {"kind": "news", "headline": "Drivers promoted", "publisher": "Racing", "material": 2,
                   "published": "Mon, 14 Dec 2026 10:00:00 GMT", "url": "https://example.com/a"}
        real = {"kind": "disclosure", "headline": "Wins​​ contract", "publisher": "NewsWeb", "material": 3,
                "published": "2026-12-14T12:00:00Z", "url": "https://example.com/b", "ticker": "BIG", "key": "k1"}
        out, _ = f.stock_findings(signals([company("BIG", 7.7, 4.2, 4.4, stories=[trivial])], [real]))
        move = next(x for x in out if x["id"].startswith("stock-move"))
        self.assertIsNone(move["context"])
        self.assertEqual(move["sources"], [{"label": "Stockwatch", "url": f.STOCKWATCH}])
        self.assertFalse([x for x in out if x["id"].startswith("disclosure")])

    def test_sector_spread_survives_held_disclosures(self):
        rows = [company(f"P{i}", 1.6, 0.5, 1, sector="Property") for i in range(5)]
        rows += [company(f"A{i}", -2.0, -0.5, 1, sector="Aquaculture") for i in range(5)]
        alerts = [{"kind": "disclosure", "material": 3, "ticker": "NRC", "name": "NRC Group", "key": f"n{i}", "publisher": "NewsWeb",
                   "headline": f"Notice {i}", "published": "2026-12-14T08:00:00Z", "url": "https://example.com/" + str(i)} for i in range(2)]
        out, _ = f.stock_findings(signals(rows, alerts))
        spread = next(x for x in out if x["id"] == "sector-spread:" + SESSION)
        self.assertEqual(spread["title"], "Property led, Aquaculture lagged")
        disc = [x for x in out if x["id"].startswith("disclosure")]
        self.assertEqual(disc, [])

    def test_no_feed_text_translation_or_keys_in_html_json_or_memory(self):
        import json
        for kind in ("news", "disclosure"):
            item = dict(kind=kind, material=3, published=SESSION + "T08:00:00Z", ticker="BIG",
                        headline="raw-secret", english="translation-secret", publisher="publisher-secret",
                        key="alert-secret", url="https://example.com/secret", approved=True)
            data = signals([company("BIG", 7, 5, 4, stories=[item])], [dict(item, ticker="OTHER")])
            previous = {"seen": [["disclosure:old-secret", SESSION], ["market:old", SESSION]]}
            doc = f.build(SESSION, loader=lambda url, _: data if url == f.SOURCES["signals"] else {},
                          previous=previous)
            self.assertNotIn("secret", json.dumps(doc) + f.render(doc))
            self.assertIn(["market:old", SESSION], doc["seen"])
            self.assertTrue(any(x["id"].startswith("stock-move:BIG:") for x in doc["findings"]))


class EconTests(unittest.TestCase):
    def test_new_spike_found_despite_old_spike(self):
        moves = [(-1) ** i * 1.5 for i in range(260)]
        moves[100] = 80.0  # one old spike must not hide a new one
        out, _ = f.econ_findings({"series": [daily_series("eia:GAS", moves, 21.6)]})
        self.assertEqual(len(out), 1)
        self.assertIn("+21.60%", out[0]["fact"])

    def test_ordinary_move_is_not_a_finding(self):
        moves = [(-1) ** i * 3.0 for i in range(260)]
        out, _ = f.econ_findings({"series": [daily_series("eia:OIL", moves, 3.2)]})
        self.assertEqual(out, [])


class EnergyTests(unittest.TestCase):
    def zone(self, name, today, tomorrow):
        return {"zone": name, "currency": "SEK", "stale": False, "today": {"complete": True, "mean": today, "date": "2026-12-14"},
                "tomorrow": {"complete": True, "mean": tomorrow, "date": "2026-12-15"}}

    def test_day_ahead_jump_and_reservoirs(self):
        en = {"zones": [self.zone("SE1", 2.25, 0.71), self.zone("SE3", 1.0, 1.05), self.zone("NO1", 0.2, 0.3)],
              "reservoirs": {"year": 2026, "week": 49, "zones": {"NO2": {"fill": 0.47, "normal": 0.79, "vsNormal": -0.32, "years": 31},
                                                                  "NO4": {"fill": 0.87, "normal": 0.85, "vsNormal": 0.02}}}}
        out, _ = f.energy_findings(en)
        power = next(x for x in out if x["id"] == "power-dayahead:2026-12-15")
        self.assertEqual(power["entities"], ["SE1"])  # SE3 too small; NO1 +50% but only 0.10/kWh
        res = next(x for x in out if x["id"] == "reservoirs:2026-W49")
        self.assertIn("NO2 47% full vs 79% normal", res["fact"])
        self.assertNotIn("NO4", res["fact"])


class RankTests(unittest.TestCase):
    def item(self, fid, domain="Markets", score=1.0):
        return f.finding(fid, domain, SESSION, fid, "fact", score, [])

    def test_repeats_dropped_same_day_kept_and_caps(self):
        prev = {"findings": [{"id": "old", "firstReported": "2026-12-14"}, {"id": "today", "firstReported": "2026-12-15"}],
                "seen": [["ancient", "2026-09-01"]]}
        items = [self.item("old"), self.item("today"), self.item("new1", score=3)]
        items += [self.item(f"m{i}", score=2) for i in range(4)]
        chosen, repeats, seen = f.rank(items, prev, "2026-12-15")
        ids = [x["id"] for x in chosen]
        self.assertNotIn("old", ids)
        self.assertEqual(repeats, 1)
        self.assertEqual(len(ids), f.PER_DOMAIN)          # all "Markets": capped
        self.assertEqual(ids[0], "new1")                   # largest first
        self.assertNotIn(["ancient", "2026-09-01"], seen)  # forgotten after 60 days
        self.assertIn(["old", "2026-12-14"], seen)

    def test_failed_source_becomes_gap(self):
        def loader(url, limit):
            if "energy" in url:
                raise OSError("down")
            if url == f.PREVIOUS:
                return {}
            return {"generated": "x"} if "economic" in url else signals([company("BIG", 7.7, 4.2, 4.4)])
        doc = f.build("2026-12-15", loader=loader)
        self.assertTrue(any("energy" in g for g in doc["gaps"]))
        self.assertFalse(doc["sources"]["energy"]["ok"])
        self.assertTrue(any(x["id"].startswith("stock-move:BIG") for x in doc["findings"]))


class RenderTests(unittest.TestCase):
    def test_escapes_and_quiet_day(self):
        doc = {"findings": [f.finding("x", "Markets", SESSION, "<b>t</b>", "a & b", 1, [{"label": "S", "url": "https://e.com/?a=1&b=2"}])],
               "candidates": 1, "repeatsDropped": 0, "gaps": []}
        html = f.render(doc)
        self.assertIn('id="what-changed"', html)
        self.assertIn("&lt;b&gt;t&lt;/b&gt;", html)
        self.assertIn("a &amp; b", html)
        quiet = f.render({"findings": [], "candidates": 4, "repeatsDropped": 4, "gaps": ["energy source could not be read"]})
        self.assertNotIn("No material change today", quiet)
        self.assertIn("No new aggregate findings", quiet)
        self.assertIn("Missing from this edition", quiet)


if __name__ == "__main__":
    unittest.main()
