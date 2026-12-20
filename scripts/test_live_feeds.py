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
                if key.startswith(lf.shared.MET) or key in {spec[1] for spec in lf.shared.SOURCES.values()}:
                    return val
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



def shared_samples():
    def rss(host,path):
        return ('<rss><channel><item><title>Official statement</title><link>https://' + host + path +
                '</link><pubDate>Sat, 12 Dec 2026 16:00:00 +0100</pubDate></item></channel></rss>')
    rates = ''.join('<Cube time="2026-12-%s">%s</Cube>' % (day,
                    ''.join('<Cube currency="%s" rate="1.1"/>' % code for code in ("NOK","USD","SEK","GBP")))
                    for day in ("11","10"))
    axes = {"freq":"M","unit":"RCH_A","coicop18":"TOTAL","geo":"EA21","time":"2026-11"}
    sample = {
        "oslo-flights": ('<airport name="OSL"><flights lastUpdate="'+lf.iso(NOW)+'"><flight uniqueID="1">'
                         '<schedule_time>'+lf.iso(NOW)+'</schedule_time><airport>BGO</airport><arr_dep>D</arr_dep>'
                         '<status code="E"/></flight></flights></airport>'),
        "baltic-ships":json.dumps(dict(type="FeatureCollection",dataUpdatedTime=lf.iso(NOW),features=[
            dict(geometry=dict(type="Point",coordinates=[24.91,60.15]),
                 properties=dict(mmsi=i,timestampExternal=NOW.timestamp()*1000)) for i in range(1,5)])),
        "news-desk":('<rss><channel><title>GDELT Article List RSS Feed</title>'
                     '<lastBuildDate>13 Dec 2026 21:55:00 +0000</lastBuildDate>'
                     '<item><link>https://apnews.com/article/decision</link><title>Fed cuts interest rates by 25 basis points</title>'
                     '<pubDate>13 Dec 2026 21:50:00 +0000</pubDate></item></channel></rss>'),
        "world-reports": ('<div class="current-events" about="#section"><span class="bday itvstart">2026-12-13</span>'
                          '<div class="current-events-content description"><p><b>Business and economy</b></p>'
                          '<ul><li>Heading<ul><li>A transport agreement opens a new route in Norway. '
                          '<a href="https://apnews.com/article/example" class="external text">(AP)</a></li></ul></li></ul></div>'),
        "uk-diplomacy": ('<feed xmlns="http://www.w3.org/2005/Atom"><title>Updates (FCDO)</title>'
                         '<entry><title>Statement</title><updated>2026-12-11T12:00:00Z</updated>'
                         '<link rel="alternate" href="https://www.gov.uk/government/news/a"/></entry></feed>'),
        "eu-releases":rss("ec.europa.eu","/commission/presscorner/detail/en/ip_test"),
        "launch-plans": ('<h3 class="wp-block-heading"><strong>COSI</strong></h3>'
                         '<p>Launch Date: 2027<br>Launch Site: Test site<br>Launch Vehicle: SpaceX Falcon 9</p>'),
        "launch-schedule": ('<li><a href="https://www.nasa.gov/event/test/" class="hds-event-item">'
                            '<span class="hds-event-date" data-event-start-date="2027-12-31">Early 2027</span>'
                            '<h3 class="hds-event-title">Test mission</h3><span>Launch Schedule</span></a></li>'),
        "space-releases":rss("www.nasa.gov","/news-release/test/"),
        "fed-releases":rss("www.federalreserve.gov","/newsevents/pressreleases/monetary20261210a.htm"),
        "ecb-releases":rss("www.ecb.europa.eu","/press/pr/abc"),
        "norway-releases":rss("www.norges-bank.no","/en/test"),
        "euro-rates":'<Envelope>'+rates+'</Envelope>',
        "euro-inflation":json.dumps(dict(source="ESTAT",id=list(axes),value={"0":3.2},status={"0":"e"},
            dimension={k:{"category":{"index":{v:0}}} for k,v in axes.items()},updated="2026-12-01T09:00:00+0100")),
        "us-weather":json.dumps(dict(type="FeatureCollection",updated=lf.iso(NOW),features=[])),
        "news-volume":json.dumps(dict(query_details={"date_resolution":"15m"},
            timeline=[{"series":"Article Count","data":[{"date":"20261213T210000Z","value":2,"norm":15}]}])),
    }
    data={lf.shared.SOURCES[k][1]:v for k,v in sample.items()}
    for _,lat,lon in lf.shared.CITIES:
        data[lf.shared.forecast_url(lat,lon)]=json.dumps({
            "geometry":{"coordinates":[lon,lat,0]},
            "properties":{"meta":{"updated_at":lf.iso(NOW),"units":{"air_temperature":"celsius","wind_speed":"m/s"}},
              "timeseries":[{"time":lf.iso(NOW.replace(minute=0,second=0,microsecond=0)+timedelta(hours=6)),
                "data":{"instant":{"details":{"air_temperature":7,"wind_speed":2}}}}]}})
    return data


class SharedFeeds(unittest.TestCase):
    def test_city_coverage_and_time(self):
        rows,_=lf.shared.forecasts(shared_samples().__getitem__,NOW)
        for changes in ({"lat":180},{"temp":-200},{"wind":-1},{"validAt":lf.iso(NOW)},{"issued":"bad"}):
            with self.assertRaises(ValueError):
                lf.shared.validate("city-forecast",[dict(rows[0],**changes),*rows[1:]],NOW)
        with self.assertRaises(ValueError):
            lf.shared.validate("city-forecast",rows[:-1],NOW)


    def test_schedule_never_infers_placeholder_time(self):
        doc=lf.COLLECTORS["launch-schedule"](NOW,fetch=shared_samples().__getitem__)
        row,=doc["records"]["data"]["items"]
        self.assertEqual(row["window"],"Early 2027")
        self.assertEqual(set(row),{"window","title","url"})

    def test_maps_publish_only_aggregates(self):
        def example(name):
            return shared_samples()[lf.shared.SOURCES[name][1]]
        air=example("oslo-flights")
        row=air[air.index("<flight unique"):air.index("</flights>")]
        rows,_=lf.shared.parse("oslo-flights",air.replace(row,row*2+row.replace('"1"','"2"').replace('"E"','"C"')),NOW)
        self.assertEqual(rows,[dict(airport="BGO",arrivals=0,departures=1)])
        sea=json.loads(example("baltic-ships"))
        sea["features"].append(sea["features"][0])
        rows,_=lf.shared.parse("baltic-ships",json.dumps(sea),NOW)
        self.assertEqual(rows,[dict(lat=60.25,lon=24.5,count=4)])
        for f in sea["features"][:2]:
            f["properties"]["timestampExternal"]-=1200000
        self.assertRaises(ValueError,lf.shared.parse,"baltic-ships",json.dumps(sea),NOW)

    def test_news_desk_rejects_speculation_and_clones(self):
        n="news-desk"
        body=shared_samples()[lf.shared.SOURCES[n][1]]
        clone=body[body.index("<item>"):body.index("</channel>")].replace("apnews.com","www.bbc.com")
        rows,_=lf.shared.parse(n,body.replace("</channel>",clone+"</channel>"),NOW)
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["decision"],"Federal Reserve cuts rates by 25 basis points")
        for suffix in ("?", " next year", " after a forecast", " if growth slows"):
            self.assertFalse(lf.shared.decision("Fed cuts rates by 25 bps"+suffix))
        self.assertFalse(lf.shared.decision("US Fed may cut rates by 25 bps"))
        self.assertEqual(lf.shared.fact("Japan closes its airspace"),"Airspace closure reported in Japan")
        self.assertFalse(lf.shared.fact("Japan closes its airspace?"))
        self.assertEqual(lf.shared.fact("France calls snap elections"),"Early election announced in France")
        self.assertFalse(lf.shared.fact("France calls snap elections, false claims circulate"))
        self.assertFalse(lf.shared.fact("Japan closes airspace only for drill"))
        self.assertFalse(lf.shared.fact("New Zealand airport may close"))
        self.assertFalse(lf.shared.fact("Japan reopens its airspace after outage last year"))
        self.assertEqual(lf.shared.parse(n,body.replace("apnews.com","apnews.com.evil.net"),NOW)[0],[])
        self.assertRaises(ValueError,lf.shared.parse,n,body,NOW+timedelta(hours=2))

    def test_dated_world_citations(self):
        name="world-reports"
        sample=shared_samples()[lf.shared.SOURCES[name][1]]
        rows,t=lf.shared.parse(name,sample*2,NOW)
        self.assertIsNone(t)
        self.assertEqual(len(rows),1)
        self.assertTrue(rows[0]["title"].startswith("A transport"))
        self.assertEqual(rows[0]["citations"][0]["publisher"],"AP")
        for before,after in (("apnews.com","apnews.com.evil.org"),("2026-12-13","2026-12-14"),
                             ("2026-12-13","2026-12-01"),("https://","http://")):
            with self.assertRaises(ValueError):
                lf.shared.parse(name,sample.replace(before,after),NOW)
        self.assertIsNone(rows[0]["addedAt"])
        latest=copy.deepcopy(rows[0])
        latest["citations"][0]["url"]="https://apnews.com/article/second"
        old={"retrievedAt":lf.iso(NOW-timedelta(minutes=30)),"data":{"items":rows}}
        ordered=[rows[0],latest]
        lf.shared.order_updates(ordered,old,NOW)
        self.assertEqual(ordered[0]["addedAt"],lf.iso(NOW))
        self.assertIsNone(ordered[1]["addedAt"])
        lf.shared.order_updates([latest],dict(old,retrievedAt=lf.iso(NOW-timedelta(hours=3))),NOW)
        self.assertIsNone(latest["addedAt"])
        rows[0]["citations"][0]["publisher"]="Reuters"
        with self.assertRaises(ValueError):
            lf.shared.validate(name,rows,NOW)

    def test_plans_and_official_news(self):
        def sample(n):
            return shared_samples()[lf.shared.SOURCES[n][1]]
        plans,observed=lf.shared.parse("launch-plans",sample("launch-plans"),NOW)
        self.assertIsNone(observed)
        self.assertEqual(plans[0]["window"],"2027")
        for n,before,after in (("launch-plans","2027","TBD"),("uk-diplomacy","2026","2099"),
                               ("uk-diplomacy","www.gov.uk","evil.example"),("eu-releases","detail","other")):
            with self.assertRaises(ValueError):
                lf.shared.parse(n,sample(n).replace(before,after),NOW)

    def test_source_and_scope_fences(self):
        for name in lf.shared.SOURCES:
            sections=lf.COLLECTORS[name](NOW,fetch=shared_samples().__getitem__)
            doc=lf.build_document(name,sections,None,NOW)
            self.assertFalse(doc["use"]["broadcast"])
            for key, value in [("use",{"web":True,"broadcast":True}),("attribution","wrong")]:
                with self.assertRaises(lf.FeedError):
                    lf.validate_document(name,dict(doc,**{key:value}))
            bad=copy.deepcopy(doc)
            bad["sections"]["records"]["source"]["url"]="https://example.org/"
            with self.assertRaises(lf.FeedError):
                lf.validate_document(name,bad)
            doc["sections"]["records"]["data"]["items"].append({"html":"<script>"})
            with self.assertRaises(lf.FeedError):
                lf.validate_document(name,doc)

    def test_old_rates_and_incorrect_data_cannot_replace_good_pair(self):
        with tempfile.TemporaryDirectory() as tmp:
            urls=shared_samples()
            url=lf.shared.SOURCES["euro-rates"][1]
            name="euro-rates"
            def collect(t):
                return lf.COLLECTORS[name](t,fetch=urls.__getitem__)
            def run(t):
                lf.run(tmp,only=[name],now=t,force=True,collectors={name:collect})
                return lf.read_json(Path(tmp)/(name+".json"))["sections"]["records"]
            good=run(NOW)
            for body in (urls[url].replace("-11","-09"),"<bad/>",urls[url].replace("1.1","NaN")):
                urls[url]=body
                section=run(NOW+timedelta(hours=3))
                self.assertEqual(section["status"],"carried")
                self.assertEqual(section["retrievedAt"],good["retrievedAt"])
                self.assertEqual(section["data"],good["data"])

    def test_nasa_rollover_verifies_release_and_publication_time(self):
        src = lf.shared.SOURCES["space-releases"][1]
        idx = lf.shared.NASA_INDEX
        url = idx + "mission-update/"
        docs = {src: '<rss><channel><item><link>https://www.nasa.gov/article/example/</link></item></channel></rss>',
                idx: f'<div id="hds-content-items"><a href="{url}" class="hds-content-item-heading">',
                url: f'<link rel="canonical" href="{url}"><meta property="og:title" content="Update - NASA">'
                     '<meta name="parsely-pub-date" content="2026-12-10T12:00:00Z">'}
        def run():
            return lf.COLLECTORS["space-releases"](NOW, fetch=docs.__getitem__)["records"]
        self.assertEqual(run()["observedAt"], "2026-12-10T12:00:00Z")
        self.assertEqual(run()["source"]["url"], idx)
        good = docs[url]
        for bad in (good.replace("2026", "2099"), good.replace(url, idx), good.replace("pub-date","updated")):
            docs[url] = bad
            self.assertEqual(run()["status"], "unavailable")

    def test_uk_seconds_retained_only_for_identical_minute_rounded_feed(self):
        def sample(t, title="Update"):
            return {"observedAt":t, "data":{"items":[dict(updated=t, title=title, url="same")]}}
        old = sample("2026-12-10T18:12:35Z")
        match = lf.shared.same_minute_update
        self.assertTrue(match(old, sample("2026-12-10T18:12:00Z")))
        for other in (sample("2026-12-10T18:11:00Z"),sample("2026-12-10T18:12:01Z"),
                      sample("2026-12-10T18:12:00Z","Changed")):
            self.assertFalse(match(old,other))

    def test_rejects_future_and_untrusted_links(self):
        url=lf.shared.SOURCES["space-releases"][1]
        sample=shared_samples()[url]
        for body in (sample.replace("www.nasa.gov","www.nasa.gov.example.com"),sample.replace("2026","2029"),
                     "<!DOCTYPE rss>"+sample):
            doc=lf.COLLECTORS["space-releases"](NOW,fetch=lambda _:body)
            self.assertEqual(doc["records"]["status"],"unavailable")

    def test_weather_counts_only_current_unique_messages(self):
        p=dict(status="Actual",messageType="Alert",sender="x@noaa.gov",senderName="NWS Test",event="High Wind Warning",
               severity="Severe",effective=lf.iso(NOW),expires=lf.iso(NOW+timedelta(hours=1)))
        rows=[dict(id="1",properties=p)]*2+[dict(id="2",properties=dict(p,status="Test"))]
        raw=json.dumps(dict(type="FeatureCollection",updated=lf.iso(NOW),features=rows))
        data,_=lf.shared.parse("us-weather",raw,NOW)
        self.assertEqual(data,[dict(count=1,event="High Wind Warning",severity="Severe")])

class Pipeline(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name) / "live"

    def tearDown(self):
        self.tmp.cleanup()

    def collectors(self, mapping):
        f = fake_fetch(mapping)
        return {n: (lambda now, c=c: c(now, fetch=f)) for n, c in lf.COLLECTORS.items()}

    ALL = dict(SWPC_MAP, **shared_samples(), **{"2.5_day": "usgs_2.5_day.json", "significant_week": "usgs_2.5_day.json", "eonet": "eonet_open.json", "celestrak": "celestrak_stations.csv"})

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

    def test_shared_rate_limit_without_prior_success(self):
        def limited(now):
            return {"records":{"status":"unavailable", "error":"HTTP 429"}}
        args=dict(only=["news-volume"],collectors={"news-volume":limited})
        for hours, expected in ((0,True),(1,False),(5,False),(6,True)):
            due,_=lf.run(self.out,now=NOW+timedelta(hours=hours),**args)
            self.assertEqual(bool(due),expected)

    def test_minimum_age_skips_and_force_overrides(self):
        lf.run(self.out, now=NOW, collectors=self.collectors(self.ALL))
        due, _ = lf.run(self.out, now=NOW + timedelta(minutes=20), collectors=self.collectors(self.ALL))
        self.assertEqual(due, [])
        due, _ = lf.run(self.out, now=NOW + timedelta(minutes=30), collectors=self.collectors(self.ALL))
        self.assertEqual(set(due), {"earthquakes", "space-weather", "us-weather", "uk-diplomacy", "eu-releases", "world-reports","oslo-flights","baltic-ships","news-desk"})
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
