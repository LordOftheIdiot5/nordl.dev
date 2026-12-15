"""Offline tests for scripts/live_feeds.py: each parser on small fixtures taken from the real sources (13 Dec 2026),
strict validation, last-good carry-over, minimum ages and the --check copy step. No network."""
import copy
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import live_feeds as lf  # noqa: E402

FIX = Path(__file__).parent / "fixtures" / "live"
NOW = datetime(2026, 12, 13, 22, 0, tzinfo=timezone.utc)


def fx(name):
    return json.loads((FIX / name).read_text(encoding="utf-8"))


def stations():
    return lf.omm_csv((FIX / "celestrak_stations.csv").read_text(encoding="utf-8"))


def fake_fetch(mapping):
    """URL -> fixture name (or an exception instance to raise)."""
    def fetch(url, retries=1):
        for key, val in mapping.items():
            if key in url:
                if isinstance(val, Exception):
                    raise val
                if val == "celestrak_stations.csv":
                    return stations()
                return copy.deepcopy(fx(val) if isinstance(val, str) else val)
        raise lf.FeedError("no fixture for " + url)
    return fetch


SWPC_MAP = {
    "noaa-planetary-k-index.json": "swpc_kp.json", "planetary_k_index_1m.json": "swpc_kp_1m.json",
    "rtsw_wind_1m.json": "swpc_rtsw_wind.json", "rtsw_mag_1m.json": "swpc_rtsw_mag.json",
    "xrays-6-hour.json": "swpc_xrays.json", "xray-flares-latest.json": "swpc_flare.json",
    "noaa-scales.json": "swpc_scales.json", "alerts.json": "swpc_alerts.json",
}


class Parsers(unittest.TestCase):
    def test_usgs(self):
        gen, d = lf.parse_usgs(fx("usgs_2.5_day.json"))
        self.assertEqual(d["count"], 3)
        self.assertEqual(d["dropped"], 0)
        q = d["items"][0]
        for k in ("id", "mag", "time", "lat", "lon", "depthKm", "place", "url"):
            self.assertIn(k, q)
        self.assertTrue(q["time"].endswith("Z"))
        self.assertEqual(gen.tzinfo, timezone.utc)
        self.assertEqual([i["time"] for i in d["items"]], sorted((i["time"] for i in d["items"]), reverse=True))

    def test_usgs_drops_bad_feature_and_rejects_wrong_shape(self):
        doc = fx("usgs_2.5_day.json")
        doc["features"][1]["geometry"]["coordinates"][1] = 123.0       # latitude out of range
        _, d = lf.parse_usgs(doc)
        self.assertEqual((d["count"], d["dropped"]), (2, 1))
        with self.assertRaises(lf.FeedError):
            lf.parse_usgs({"type": "Feature"})
        for f in doc["features"]:
            f["properties"]["mag"] = "big"
        with self.assertRaises(lf.FeedError):
            lf.parse_usgs(doc)

    def test_kp_both_layouts(self):
        t, d = lf.parse_kp(fx("swpc_kp.json"))
        self.assertEqual(len(d["series"]), 6)
        self.assertEqual(d["latest"]["time"], lf.iso(t))
        self.assertIn(d["latest"]["g"], range(6))
        rows = fx("swpc_kp.json")
        table = [["time_tag", "Kp", "a_running", "station_count"]] + [[r["time_tag"], str(r["Kp"]), r["a_running"], r["station_count"]] for r in rows]
        self.assertEqual(lf.parse_kp(table)[1]["series"], d["series"])
        with self.assertRaises(lf.FeedError):
            lf.parse_kp([{"time_tag": "2026-12-13T00:00:00", "Kp": 11}])

    def test_g_scale_and_xray_class(self):
        self.assertEqual([lf.g_scale(k) for k in (0, 4.67, 5, 5.67, 6, 7.33, 8, 9)], [0, 0, 1, 1, 2, 3, 4, 5])
        self.assertEqual(lf.xray_class(5.6e-7), "B5.6")
        self.assertEqual(lf.xray_class(3.8e-6), "C3.8")
        self.assertEqual(lf.xray_class(2.1e-4), "X2.1")
        self.assertEqual(lf.xray_class(4e-9), "A0.4")
        self.assertIsNone(lf.xray_class(0))

    def test_estimated_kp(self):
        t, d = lf.parse_kp_estimated(fx("swpc_kp_1m.json"))
        self.assertTrue(0 <= d["kp"] <= 9)
        self.assertEqual(d["time"], lf.iso(t))

    def test_solar_wind_keeps_active_spacecraft_only(self):
        t, d = lf.parse_rtsw(fx("swpc_rtsw_wind.json"), lf.WIND_FIELDS)
        active = {r["source"] for r in fx("swpc_rtsw_wind.json") if r["active"]}
        self.assertEqual({r["spacecraft"] for r in d["series"]} | {d["latest"]["spacecraft"]}, active)
        self.assertGreater(d["latest"]["speedKms"], 100)
        t2, m = lf.parse_rtsw(fx("swpc_rtsw_mag.json"), lf.MAG_FIELDS)
        self.assertIn("bzGsmNt", m["latest"])
        with self.assertRaises(lf.FeedError):
            lf.parse_rtsw([dict(r, active=False) for r in fx("swpc_rtsw_wind.json")], lf.WIND_FIELDS)

    def test_xray_long_channel(self):
        t, d = lf.parse_xray(fx("swpc_xrays.json"))
        self.assertRegex(d["latest"]["class"], r"^[ABCMX]\d+\.\d$")
        self.assertTrue(d["latest"]["satellite"].startswith("GOES-"))
        with self.assertRaises(lf.FeedError):
            lf.parse_xray([r for r in fx("swpc_xrays.json") if r["energy"] != "0.1-0.8nm"])

    def test_flare_unknown_optional_times_keep_reported_values(self):
        row = fx("swpc_flare.json")[-1]
        for key, field in (("begin_time", "begin"), ("max_time", "max"), ("end_time", "end")):
            with self.subTest(key=key):
                _, data = lf.parse_flare([{**row, key: "Unk"}])
                self.assertIsNone(data[field])
                self.assertEqual(data["time"], row["time_tag"])
                self.assertEqual(data["maxClass"], row["max_class"])

    def test_flare_rejects_bad_observation_and_malformed_optional_times(self):
        row = fx("swpc_flare.json")[-1]
        for key, value in (("time_tag", "Unk"), ("begin_time", "bad"), ("max_time", "bad"), ("end_time", "bad")):
            with self.subTest(key=key), self.assertRaises(lf.FeedError):
                lf.parse_flare([{**row, key: value}])

    def test_flare_scales_alerts(self):
        _, f = lf.parse_flare(fx("swpc_flare.json"))
        self.assertRegex(f["maxClass"], r"^[ABCMX]")
        _, s = lf.parse_scales(fx("swpc_scales.json"))
        self.assertEqual(set(s), {"time", "R", "S", "G"})
        _, a = lf.parse_alerts(fx("swpc_alerts.json"), NOW, hours=24 * 30)
        self.assertEqual(len(a["items"]), 3)
        self.assertTrue(all(i["headline"] for i in a["items"]))
        self.assertIn(a["items"][0]["kind"], ("Alert", "Warning", "Watch", "Summary"))
        _, none = lf.parse_alerts(fx("swpc_alerts.json"), NOW + timedelta(days=60))
        self.assertEqual(none["items"], [])

    def test_eonet(self):
        t, d = lf.parse_eonet(fx("eonet_open.json"))
        self.assertEqual(d["count"], 3)
        self.assertEqual(sum(d["byCategory"].values()), 3)
        moving = [i for i in d["items"] if i["points"] > 1]
        self.assertTrue(moving and len(moving[0]["track"]) > 1)
        poly = {"events": [{"id": "EONET_1", "title": "Test fire", "categories": [{"id": "wildfires", "title": "Wildfires"}], "sources": [],
                            "geometry": [{"date": "2026-12-12T00:00:00Z", "type": "Polygon", "coordinates": [[[10, 60], [12, 60], [12, 62], [10, 62]]]}]}]}
        _, p = lf.parse_eonet(poly)
        self.assertEqual((p["items"][0]["lat"], p["items"][0]["lon"]), (61.0, 11.0))
        with self.assertRaises(lf.FeedError):
            lf.parse_eonet({"events": "none"})

    def test_celestrak_csv_and_cap(self):
        rows = stations()
        self.assertEqual(rows[0]["NORAD_CAT_ID"], "25544")          # CSV gives text; parse_celestrak converts
        t, d = lf.parse_celestrak(rows, "stations")
        self.assertEqual(d["kept"], 3)
        self.assertEqual(set(d["elements"][0]), set(lf.OMM_FIELDS))
        self.assertIsInstance(d["elements"][0]["NORAD_CAT_ID"], int)
        self.assertIsInstance(d["elements"][0]["BSTAR"], float)
        many = [dict(rows[0], NORAD_CAT_ID=40000 + i) for i in range(500)]
        _, s = lf.parse_celestrak(many, "visual")
        self.assertEqual((s["total"], s["kept"]), (500, lf.CAPS["visual"]))
        with self.assertRaises(lf.FeedError):
            lf.omm_csv("No GP data found")
        bad = [dict(o, ECCENTRICITY=1.5) for o in rows]
        with self.assertRaises(lf.FeedError):
            lf.parse_celestrak(bad, "stations")
        with self.assertRaises(lf.FeedError):
            lf.parse_celestrak("No GP data found", "stations")


class Pipeline(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / "live"

    def tearDown(self):
        self.tmp.cleanup()

    def collectors(self, mapping):
        f = fake_fetch(mapping)
        return {n: (lambda now, c=c: c(now, fetch=f)) for n, c in lf.COLLECTORS.items()}

    ALL = dict(SWPC_MAP, **{"2.5_day": "usgs_2.5_day.json", "significant_week": "usgs_2.5_day.json", "eonet": "eonet_open.json", "celestrak": "celestrak_stations.csv"})

    def test_full_run_writes_valid_files(self):
        due, failed = lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        self.assertEqual(set(due), set(lf.FEEDS))
        self.assertEqual(failed, [])
        for name in lf.FEEDS:
            doc = json.loads((self.out / (name + ".json")).read_text(encoding="utf-8"))
            lf.validate_document(name, doc)
            self.assertTrue(all(s["status"] == "ok" for s in doc["sections"].values()))
            for s in doc["sections"].values():
                self.assertTrue(s["source"]["url"].startswith("https://"))
                self.assertEqual(s["retrievedAt"], lf.iso(NOW))
            self.assertTrue(doc["licence"] and doc["attribution"])
        idx = json.loads((self.out / "index.json").read_text(encoding="utf-8"))
        self.assertEqual(idx["feeds"]["earthquakes"]["status"], "ok")
        self.assertEqual(lf.check_dir(self.out), [])

    def test_minimum_age_skips_and_force_overrides(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        due, _ = lf.run(self.out, now=NOW + timedelta(minutes=20), collectors=self.collectors(self.ALL))
        self.assertEqual(due, [])
        due, _ = lf.run(self.out, now=NOW + timedelta(minutes=30), collectors=self.collectors(self.ALL))
        self.assertEqual(set(due), {"earthquakes", "space-weather"})
        due, _ = lf.run(self.out, now=NOW + timedelta(hours=2), collectors=self.collectors(self.ALL))
        self.assertNotIn("satellites", due)        # CelesTrak once a day
        due, _ = lf.run(self.out, now=NOW + timedelta(hours=2), force=True, collectors=self.collectors(self.ALL))
        self.assertIn("satellites", due)

    def test_failed_section_keeps_last_good(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        broken = dict(self.ALL, **{"rtsw_wind_1m.json": lf.FeedError("HTTP 503")})
        later = NOW + timedelta(hours=1)
        due, failed = lf.run(self.out, only=["space-weather"], now=later, collectors=self.collectors(broken))
        self.assertEqual(failed, [])
        doc = json.loads((self.out / "space-weather.json").read_text(encoding="utf-8"))
        wind = doc["sections"]["solarWind"]
        self.assertEqual(wind["status"], "carried")
        self.assertEqual(wind["retrievedAt"], lf.iso(NOW))           # the old retrieval time, never relabelled
        self.assertIn("503", wind["error"])
        self.assertEqual(doc["sections"]["kp"]["retrievedAt"], lf.iso(later))
        idx = json.loads((self.out / "index.json").read_text(encoding="utf-8"))
        self.assertEqual(idx["feeds"]["space-weather"]["status"], "partial")
        self.assertEqual(idx["feeds"]["space-weather"]["lastSuccessAt"], lf.iso(NOW))

    def test_total_failure_keeps_file_and_reports(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        before = (self.out / "earthquakes.json").read_text(encoding="utf-8")
        down = {"earthquake.usgs.gov": lf.FeedError("timed out")}
        due, failed = lf.run(self.out, only=["earthquakes"], now=NOW + timedelta(hours=1), collectors=self.collectors(down))
        self.assertEqual((due, failed), (["earthquakes"], ["earthquakes"]))
        doc = json.loads((self.out / "earthquakes.json").read_text(encoding="utf-8"))
        self.assertEqual({s["status"] for s in doc["sections"].values()}, {"carried"})
        self.assertEqual(json.loads(before)["sections"]["m25Day"]["data"], doc["sections"]["m25Day"]["data"])

    def test_first_run_failure_writes_nothing(self):
        down = {"eonet": lf.FeedError("HTTP 500")}
        due, failed = lf.run(self.out, only=["natural-events"], now=NOW, collectors=self.collectors(down))
        self.assertEqual(failed, ["natural-events"])
        self.assertFalse((self.out / "natural-events.json").exists())

    def test_check_rejects_and_skips_invalid(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        doc = json.loads((self.out / "earthquakes.json").read_text(encoding="utf-8"))
        doc["sections"]["m25Day"]["data"]["items"][0]["lat"] = 400
        (self.out / "earthquakes.json").write_text(json.dumps(doc), encoding="utf-8")
        dest = Path(self.tmp.name) / "site"
        bad = lf.check_dir(self.out, dest)
        self.assertEqual(len(bad), 1)
        self.assertFalse((dest / "earthquakes.json").exists())
        self.assertTrue((dest / "space-weather.json").exists())
        self.assertTrue((dest / "index.json").exists())

    def test_celestrak_stops_after_first_error(self):
        calls = []
        def fetch(url):
            calls.append(url)
            raise lf.FeedError("HTTP 403")
        out = lf.collect_satellites(NOW, fetch=fetch)
        self.assertEqual(len(calls), 1)
        self.assertEqual({s["status"] for s in out.values()}, {"failed"})
        self.assertIn("not requested", out["visual"]["error"])
        self.assertTrue(all("FORMAT=csv" in s["source"]["url"] for s in out.values()))

    def test_validate_rejects_wrong_schema_and_unavailable_with_data(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        doc = json.loads((self.out / "satellites.json").read_text(encoding="utf-8"))
        with self.assertRaises(lf.FeedError):
            lf.validate_document("satellites", dict(doc, schema="nordl.live.satellites.v0"))
        bad = copy.deepcopy(doc)
        bad["sections"]["stations"]["status"] = "unavailable"
        with self.assertRaises(lf.FeedError):
            lf.validate_document("satellites", bad)
        over = copy.deepcopy(doc)
        over["sections"]["stations"]["data"]["elements"] *= 20
        with self.assertRaises(lf.FeedError):
            lf.validate_document("satellites", over)


if __name__ == "__main__":
    unittest.main()
