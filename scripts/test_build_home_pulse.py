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
# Hourly day-ahead prices for the Energy tile's zone (NO1): 24 hours of 6 Dec 2026, Oslo time (UTC+1).
HOURS = [1.0 + h / 10 for h in range(24)]
ENERGY["zones"][0]["today"].update({
    "local": HOURS, "hourLabels": [f"{h:02d}:00" for h in range(24)],
    "hourStartsUtc": [(hp.dt.datetime(2026, 12, 5, 23, tzinfo=hp.dt.timezone.utc) + hp.dt.timedelta(hours=h)).isoformat()
                      for h in range(24)]})
ENERGY["zones"][0]["currency"] = "NOK"
ENERGY["reservoirs"]["national"] = {"fill": 0.6157, "twh": 53.84}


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
REGISTRY = {"schema": 1, "generation": 4,
            "companyCoverage": {"schema": 1, "generation": 4, "listed": 500, "unlisted": 23, "total": 523}}
TRADER = {"generated_at": "2026-11-06T03:28:08+00:00", "risk": {"halted": False},
          "benchmark": {"available": True, "strategy_return_pct": 0.0, "buy_and_hold_return_pct": -7.71,
                        "days_running": 71.51}}
SITE_UP = (200, "Sun, 04 Oct 2026 01:01:33 GMT")

FIXTURES = {hp.SOURCES["energy"]: json.dumps(ENERGY), hp.SOURCES["signals"]: json.dumps(SIGNALS),
            hp.SOURCES["btc"]: BTC, hp.SOURCES["sentinel"]: json.dumps(SENTINEL),
            hp.SOURCES["leivro"]: json.dumps(LEIVRO), hp.SOURCES["news"]: json.dumps(NEWS),
            hp.SOURCES["registry"]: json.dumps(REGISTRY), hp.SOURCES["trader"]: json.dumps(TRADER)}


class PeerMove(unittest.TestCase):
    def setUp(self):
        def row(i, pct, rvol=1):
            return dict(company(i, pct, rvol), close=100+pct, currency="NOK",
                        previous=dict(close=100, date="2026-12-03"), volume=100*rvol,
                        medianVolume=100, thin=False, sessionComplete=True)
        self.rows = [row(0, 7, 3.5), row(1, -3), row(2, 0), row(3, 1)]
        self.generated = "2026-12-04T20:00:00Z"
        self.row = row

    def move(self):
        return hp.peer_move(self.rows, "2026-12-04", self.generated)

    def test_exact_peers_and_volume(self):
        self.rows += [dict(self.row(5, 15, 5), exchange="London"),
                      dict(self.row(6, 12, 4), sector="Other")]
        self.assertEqual(self.move()["ticker"], "T0.OL")
        self.assertEqual(self.move()["count"], 3)
        self.assertEqual(self.move()["median"], 0)
        self.rows.append(self.row(7, 1.01))
        self.assertEqual(self.move()["median"], .5)

    def test_no_mixed_closes_or_thin_peers(self):
        for bad in (dict(thin=True), dict(thin=None), dict(sessionComplete=False),
                    dict(priceStatus="retained"), dict(date="2026-12-03"), dict(close=200),
                    dict(currency="SEK"), dict(currency=["NOK"]), dict(previous=dict(close=100,date="2026-12-02")),
                    dict(previous=dict(close=100,date="2026-12-03",currency="USD")),
                    dict(previous=None), dict(sector="Other"), dict(exchange="London"),
                    dict(ticker="T0.OL"), dict(changePct=True)):
            with self.subTest(bad=bad):
                self.rows[1] = dict(self.row(1, -3), **bad)
                self.assertIsNone(self.move())

    def test_no_invalid_or_missing_volume(self):
        for bad in (dict(volume=None),dict(volume=0),dict(medianVolume=0),dict(rvol=None),
                    dict(rvol=True),dict(rvol=float("nan")),dict(rvol=8),dict(thin=True)):
            with self.subTest(bad=bad):
                self.rows[0] = dict(self.row(0, 7, 3.5), **bad)
                self.assertIsNone(self.move())

    def test_calendar_and_non_sector(self):
        for stamp in ("invalid", "2026-12-04", "2026-12-03T22:00:00Z", "2026-12-15T12:00:00Z",
                      "2026-12-04T20:00:00", "2026-12-04T01:00:00+02:00"):
            self.generated = stamp
            self.assertIsNone(self.move())
        self.generated = "2026-12-04T20:00:00Z"
        for row in self.rows:
            row["sector"] = "Original ten"
        self.assertIsNone(self.move())

    def test_built_card_and_fallback(self):
        self.rows[0].update(name="A & <B>")
        self.rows.extend(self.row(i, .01) for i in range(10, 26))
        st = hp.stocks_facts({"companies":self.rows, "generated":self.generated})
        slot = hp.overview({"stocks": st}, NOW.date())["start-stocks"]
        for part in ("A &amp; &lt;B&gt;", "+7.00%", "19 other listings", "+0.01%",
                     "+6.99 percentage points", "3.50× 20-day median volume", "3 Dec 2026 → 4 Dec 2026"):
            self.assertIn(part, slot)
        self.assertNotIn("hp-move", hp.overview({"stocks":dict(st, move=None)}, NOW.date())["start-stocks"])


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

    def test_new_session_and_retention(self):
        rows = [company(i,1) for i in range(40)]
        rows += [dict(company(100+i,-1),date="2026-12-07",priceStatus="retained" if i==0 else "reported") for i in range(22)]
        rows += [dict(company(200,4),date="2026-12-07",priceStatus="unavailable")]
        facts = hp.stocks_facts({"marketComparisonDate":"2026-12-04","companies":rows})
        self.assertEqual((facts["date"],facts["n"],facts["retained"],facts["down"]), ("2026-12-07",22,1,22))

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

    def test_overview_only_highlights_current_observations(self):
        facts, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        slots = hp.render(facts, NOW.date(), NOW)
        self.assertIn("Norway", slots["story"])
        self.assertIn("6 Dec 2026", slots["story"])
        self.assertIn("4 Dec 2026 close", slots["start-stocks"])
        self.assertIn("start-btc", slots)
        self.assertNotIn("story", hp.render(facts, NOW.date() + hp.dt.timedelta(days=4), NOW))
        market = hp.render(facts, hp.dt.date(2026, 12, 4), NOW)["story"]
        self.assertIn("13 up", market)
        self.assertIn("10 down", market)
        self.assertIn(hp.SOURCES["signals"], market)

    def test_overview_marks_retained_figures_without_promoting_them(self):
        facts, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        doc = json.loads(json.dumps(hp.last_good_doc(facts, None, NOW), default=hp._jsonable))
        cached = hp.load_last_good(doc, NOW)
        slots = hp.render({"_last_good": cached}, NOW.date(), NOW)
        self.assertNotIn("story", slots)
        for key in ("stocks", "energy", "btc"):
            self.assertIn("Last good read 6 Dec 2026", slots["start-"+key])
        self.assertNotIn("start-stocks", hp.render({}, NOW.date(), NOW))

    def test_hero_links_share_the_published_figures_and_fail_independently(self):
        facts, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        out = hp.apply(self.page, hp.render(facts, NOW.date(), NOW), "6 Dec 2026 (UTC)")
        hero = out.split('class="hp-hero"')[1].split('</section>')[0]
        self.assertIn("13 up", hero)
        self.assertIn("10 down", hero)
        self.assertIn("2.45 NOK/kWh", hero)
        self.assertIn("source records", hero)
        self.assertIn('href="/live/"', out)
        self.assertIn('href="#today"', hero)
        partial = hp.render({"energy": facts["energy"]}, NOW.date(), NOW)
        self.assertIn("start-energy", partial)
        self.assertNotIn("start-stocks", partial)
        self.assertNotIn("start-leivro", partial)

    def test_full_build_fills_all_slots_and_escapes_source_text(self):
        facts, errors = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        self.assertEqual(errors, {})
        out = hp.apply(self.page, hp.render(facts, NOW.date(), NOW), "6 Dec 2026 (UTC)")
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
        # both menus and the Sentinel tile
        self.assertEqual(out.count('data-fresh="archive"><span class="nk-dot"></span>archive'), 3)

    def test_failed_source_keeps_its_fallback_and_others_render(self):
        def getter(url):
            if url == hp.SOURCES["sentinel"]:
                raise OSError("down")
            return FIXTURES[url]
        facts, errors = hp.collect(getter, lambda url: SITE_UP)
        self.assertEqual(errors, {"sentinel": "OSError"})
        out = hp.apply(self.page, hp.render(facts), "x")
        sentinel_slot = out.split("<!--P:plat-sentinel-->")[1].split("<!--/P:plat-sentinel-->")[0]
        self.assertEqual(sentinel_slot, "Open for the latest dated observations")
        self.assertIn("NO2", out.split("<!--P:kpis-->")[1].split("<!--/P:kpis-->")[0])

    def test_all_sources_down_shows_only_fallbacks(self):
        def getter(url):
            raise OSError("down")
        facts, errors = hp.collect(getter)
        self.assertEqual(len(errors), 9)  # eight data files + the Wickerwood site check
        out = hp.apply(self.page, hp.render(facts), "x")
        self.assertIn("Unavailable", out)
        self.assertNotIn("NOK/kWh", out)



NOW = hp.dt.datetime(2026, 12, 6, 7, 40, tzinfo=hp.dt.timezone.utc)  # 08:40 in Oslo


def slot(out, name):
    return out.split(f"<!--P:{name}-->")[1].split(f"<!--/P:{name}-->")[0]


class Tiles(unittest.TestCase):
    def setUp(self):
        self.page = (ROOT / "index.html").read_text(encoding="utf-8")

    def test_committed_page_has_one_unbuilt_tile_per_platform_above_today(self):
        for k in hp.TILES:
            self.assertEqual(self.page.count(f"<!--P:tile-{k}-->"), 1, k)
        tiles = self.page.index('class="hp-tiles"')
        self.assertLess(self.page.index('src="/intelligence-map/globe.html"'), tiles)
        self.assertLess(tiles, self.page.index('<section id="today"'))
        self.assertNotIn("nk-fresh", self.page[tiles:self.page.index('<section id="today"')])

    def test_built_tiles_use_published_figures(self):
        facts, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        out = hp.apply(self.page, hp.render(facts, NOW.date(), NOW), "x")
        stocks = slot(out, "tile-stocks")
        self.assertIn('data-state="live">1</span>', stocks)     # only T41 (+5.0%) moved 2% or more on 4 Dec
        self.assertIn("across 24 listings at the 4 Dec 2026 close: 13 up, 10 down", stocks)
        self.assertIn('<circle class="up', stocks)              # Oslo dot on the mini map
        energy = slot(out, "tile-energy")
        self.assertIn('data-state="live">1.80</span>', energy)  # hour 08:00 local = index 8
        self.assertIn("NOK/kWh at 08:00, 6 Dec 2026", energy)
        self.assertIn("cheapest at 00:00", energy)
        self.assertIn("61.6% full (NVE week 48)", energy)
        self.assertIn("hp-tile-pulse", energy)
        self.assertIn('data-state="live">523</span>', slot(out, "tile-map"))
        self.assertIn("Listed and unlisted companies worldwide", slot(out, "tile-map"))
        self.assertNotIn("baseline", slot(out, "tile-map"))
        self.assertNotIn("<svg", slot(out, "tile-map"))
        trader = slot(out, "tile-trader")
        self.assertIn('data-state="live">0.0%</span>', trader)
        self.assertIn("Buy-and-hold basket -7.7% over the same 72 days", trader)
        self.assertIn('data-fresh="old"', trader)
        self.assertIn('data-state="status">Online</span>', slot(out, "tile-wickerwood"))
        self.assertIn("site last changed 4 Oct 2026", slot(out, "tile-wickerwood"))
        self.assertIn('data-state="live">3</span>', slot(out, "tile-sentinel"))
        self.assertIn('data-state="live">10,054</span>', slot(out, "tile-leivro"))

    def test_hour_outside_published_prices_shows_the_dated_mean(self):
        facts, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        later = hp.dt.datetime(2026, 12, 9, 12, tzinfo=hp.dt.timezone.utc)
        energy = hp.render(facts, later.date(), later)["tile-energy"]
        self.assertIn("NOK/kWh day-ahead mean, 6 Dec 2026", energy)
        self.assertIn('data-fresh="old"', energy)
        self.assertIn('Mean 06 Dec',energy)
        self.assertNotIn('today',energy)

    def test_crypto_tile_uses_the_last_30_daily_closes(self):
        days = [{"day": f"2026-12-{d:02d}", "close": 50000 + d * 100} for d in range(1, 6)]
        daily = json.dumps({"schemaVersion": 1, "currency": "USD", "assets": {"bitcoin": {"symbol": "BTC", "days": days}}})
        fx = dict(FIXTURES, **{hp.SOURCES["btc_daily"]: daily})
        facts, _ = hp.collect(lambda url: fx[url], lambda url: SITE_UP)
        crypto = hp.render(facts, hp.dt.date(2026, 12, 5))["tile-crypto"]
        self.assertIn('data-state="live">$50,500</span>', crypto)
        self.assertIn("Bitcoin daily close, 5 Dec 2026", crypto)
        self.assertIn("▼ 15.2% since 30 Nov 2026", crypto)     # 59,539.5 on 30 Nov -> 50,500 on 5 Dec

    def test_each_failed_source_gets_an_explicit_dated_unavailable_tile(self):
        def getter(url):
            raise OSError("down")
        def checker(url):
            raise OSError("down")
        facts, errors = hp.collect(getter, checker)
        slots = hp.render(facts, hp.dt.date(2026, 12, 13))
        for k in hp.TILES:
            t = slots[f"tile-{k}"]
            self.assertIn('data-state="unavailable">Unavailable</span>', t, k)
            self.assertIn("built on 13 Dec 2026", t, k)
            self.assertNotIn("nk-fresh", t, k)

    def test_site_down_is_not_live(self):
        with self.assertRaises(ValueError):
            hp.site_facts((503, None))
        self.assertEqual(hp.site_facts((200, None)), {"status": 200, "changed": None})

    def test_only_reconciled_company_totals(self):
        self.assertEqual(hp.registry_facts(REGISTRY)["total"], 523)
        for bad in ({}, {"generation": 1}, {"unlisted": 0}, {"total": 521}, {"listed": True}):
            with self.assertRaises(ValueError):
                hp.registry_facts(dict(REGISTRY, companyCoverage=dict(REGISTRY["companyCoverage"], **bad)
                                       if bad else {}))
        legacy = hp.last_good_doc({"registry": {"total": 565, "base": 521}}, None, NOW)
        self.assertNotIn("registry", hp.load_last_good(legacy, NOW))
        current = hp.last_good_doc({"registry": hp.registry_facts(REGISTRY)}, None, NOW)
        self.assertIn("registry", hp.load_last_good(current, NOW))

    def test_stated_session_that_disagrees_with_the_rows_uses_the_rows_session(self):
        # 14 Dec 2026: signals.json said marketComparisonDate 11 Dec while 155 reported rows were dated 14 Dec.
        rows = [dict(company(i, 1.0 if i % 2 else -1.0), date="2026-12-14") for i in range(30)]
        rows += [dict(company(90 + i, 3.0), date="2026-12-11") for i in range(4)]
        st = hp.stocks_facts({"marketComparisonDate": "2026-12-11", "generated": "2026-12-14T17:07:00+00:00",
                              "companies": rows})
        self.assertEqual((st["date"], st["n"]), ("2026-12-14", 30))
        self.assertEqual(st["label"], "14 Dec 2026 close")

    def test_same_day_scan_before_the_close_is_labelled_a_session(self):
        self.assertEqual(hp.session_label("2026-12-14", "2026-12-14T10:07:00+00:00"), "14 Dec 2026 session, 10:07 UTC")
        self.assertEqual(hp.session_label("2026-12-11", "2026-12-14T10:07:00+00:00"), "11 Dec 2026 close")
        self.assertEqual(hp.session_label("2026-12-11", None), "11 Dec 2026 close")

    def test_fetch_retries_network_errors_and_5xx_then_gives_up(self):
        calls, waits = [], []
        def once(url, timeout):
            calls.append(url)
            if len(calls) < 3:
                raise hp.urllib.error.URLError("timed out")
            return "ok"
        orig = hp.fetch_once
        hp.fetch_once = once
        try:
            self.assertEqual(hp.fetch("u", sleep=waits.append), "ok")
            self.assertEqual(waits, [2, 6])
            calls.clear()
            def not_found(url, timeout):
                calls.append(url)
                raise hp.urllib.error.HTTPError(url, 404, "nf", None, None)
            hp.fetch_once = not_found
            with self.assertRaises(hp.urllib.error.HTTPError):
                hp.fetch("u", sleep=waits.append)
            self.assertEqual(len(calls), 1)  # a 404 is not retried
        finally:
            hp.fetch_once = orig

    def test_daily_close_for_yesterday_reads_latest_close(self):
        today = hp.dt.date(2026, 12, 14)
        self.assertIn(">latest close<", hp.freshness("2026-12-13", today, daily_close=True))
        self.assertIn(">12 Dec<", hp.freshness("2026-12-12", today, daily_close=True))
        self.assertIn(">13 Dec<", hp.freshness("2026-12-13", today))

    def test_failed_source_shows_its_last_good_read_marked_as_such(self):
        good, _ = hp.collect(lambda url: FIXTURES[url], lambda url: SITE_UP)
        read = hp.dt.datetime(2026, 12, 6, 6, 0, tzinfo=hp.dt.timezone.utc)
        doc = json.loads(json.dumps(hp.last_good_doc(good, None, read), default=hp._jsonable))
        def getter(url):
            if url in (hp.SOURCES["signals"], hp.SOURCES["btc"]):
                raise OSError("down")
            return FIXTURES[url]
        facts, errors = hp.collect(getter, lambda url: SITE_UP)
        self.assertIn("stocks", errors)
        slots = hp.render(dict(facts, _last_good=hp.load_last_good(doc, NOW)), NOW.date(), NOW)
        stocks = slots["tile-stocks"]
        self.assertIn('data-state="last-good">1</span>', stocks)
        self.assertIn("Last good read 6 Dec 2026; the source could not be read at this build.", stocks)
        month = hp.load_last_good(doc, NOW)["btc"]["facts"]["month"]  # dates survive the JSON round trip
        self.assertIsInstance(month[0][0], hp.dt.date)
        self.assertIn('data-state="live"', slots["tile-energy"])   # a source read now is not marked
        self.assertNotIn("Last good", slots["tile-energy"])
        # older than LAST_GOOD_DAYS: the tile is unavailable, never an old figure
        late = NOW + hp.dt.timedelta(days=hp.LAST_GOOD_DAYS + 1)
        self.assertEqual(hp.load_last_good(doc, late), {})
        self.assertEqual(hp.load_last_good({"schema": 2}, NOW), {})

    def test_tile_text_is_escaped(self):
        bad = dict(SENTINEL, records=[dict(SENTINEL["records"][0], name="<script>x</script>")])
        t = hp.render({"sentinel": hp.sentinel_facts(bad)}, hp.dt.date(2026, 12, 13))["tile-sentinel"]
        self.assertNotIn("<script>", t)



class TrackingTests(unittest.TestCase):
    def test_partial_research_is_not_a_full_scan(self):
        registry = dict(total=2, generation=4, hash="proof")
        index = {"generated":NOW.isoformat(), "companiesWithNews7d":1, "listings":2,
                 "checked":{"ABC":NOW.isoformat()}, "official":{
            "generation":4, "payloadHash":"proof", "records":{"a":{"attempted":NOW.isoformat()}, "b":{}}}}
        self.assertEqual(hp.research_facts(index,registry,NOW)["attempts"],1)
        self.assertEqual(hp.research_facts(index,registry,NOW)["searches"],1)
        index["official"]["records"]["b"]={"attempted":NOW.replace(microsecond=8000).isoformat()}
        self.assertEqual(hp.research_facts(index,registry,NOW.replace(microsecond=9000))["attempts"],2)
        for bad in [dict(registry,total=3),dict(registry,generation=3),dict(registry,hash="other")]:
            with self.assertRaises(ValueError):
                hp.research_facts(index,bad,NOW)
        index["generated"] = "2099-12-01T04:00:00Z"
        with self.assertRaises(ValueError):
            hp.research_facts(index,registry,NOW)

    def test_lists_distinguish_publication_from_check_time(self):
        lists = [dict(id=k,status="ok",count=2,checkedAt=NOW.isoformat()) for k in ("uk","eu","un","ofac-sdn")]
        lists[0]["checkedAt"]="2026-12-01T10:00:00Z"
        data = hp.list_facts(dict(lists=lists),NOW)
        self.assertTrue(data["checked"].startswith("2026-12-01"))
        tile = hp.render({"sentinel":dict(hp.sentinel_facts(SENTINEL),lists=data)},now=NOW)["tile-sentinel"]
        self.assertIn("Lists 01 Dec",tile)
        self.assertIn('data-fresh="old"',tile)
        self.assertNotIn(">today<",tile)
        for change in [dict(status="failed"),dict(checkedAt="2099-12-05T00:00:00Z"),dict(id="uk"),dict(count=0)]:
            with self.assertRaises(ValueError):
                hp.list_facts(dict(lists=lists[:-1]+[dict(lists[-1],**change)]),NOW)

    def test_energy_fallback_displays_actual_day(self):
        facts,_=hp.collect(lambda url: FIXTURES[url],lambda url:SITE_UP)
        tile=hp.render(facts,now=NOW+hp.dt.timedelta(days=8))["tile-energy"]
        self.assertIn("Mean 06 Dec",hp.activity_badge("2026-12-06", NOW.date(),"Mean"))
        self.assertIn("6 Dec 2026",tile)
        self.assertNotIn("today",tile)
        self.assertIn('data-fresh="old"',tile)

    def test_scan_time_is_not_the_market_date(self):
        facts,_=hp.collect(lambda url: FIXTURES[url],lambda url:SITE_UP)
        facts["stocks"]["updated"]=NOW.isoformat()
        tile=hp.render(facts,now=NOW)["tile-stocks"]
        self.assertIn("Scan today",tile)
        self.assertIn("4 Dec 2026 close",tile)
        self.assertIn("07:40 UTC",tile)
        self.assertNotIn('data-fresh="fresh"',hp.freshness("2099-12-01",NOW.date()))

if __name__ == "__main__":
    unittest.main()
