#!/usr/bin/env python3
"""Nordl Live feeds: collect shared web data and four core free, no-key, public-domain or openly usable sources once and publish one small,
bounded JSON file each under data/live/ for the B01 broadcast page (live/) and any other Nordl page.

Feeds (owner approval 13 Dec 2026):
  earthquakes.json     USGS real-time GeoJSON summary feeds (M2.5+ past day, significant past week). Public domain.
  space-weather.json   NOAA SWPC JSON (planetary Kp, estimated Kp, real-time solar wind, IMF, GOES X-ray, scales, alerts).
                       Public domain.
  natural-events.json  NASA EONET v3 open events with a geometry in the last 30 days. Public domain.
  satellites.json      CelesTrak GP elements (OMM, fetched as FORMAT=csv as CelesTrak's usage policy asks) for the
                       "stations" and "visual" groups, once a day. Elements only: positions are computed in the browser.
                       No Starlink sample: the policy asks for only the data needed and enforces limits on the large
                       Starlink list, and 60 of ~11,000 would still mean downloading all of them.

Rules:
  * Every file is split into sections. A section that fails to download or fails its strict schema check keeps the
    previous good section (status "carried", with its own original retrieval time) or, with none, "unavailable".
    A file is only ever replaced by one that passes validate_document().
  * Each feed has a minimum age; a run skips a feed whose file is younger (collect once; CelesTrak once a day).
  * Every section records source URL, retrieval time, observation time and units; each file carries licence and
    attribution.
  * Sizes are bounded (MAX_* below); downloads are capped at MAX_DOWNLOAD bytes.
  * index.json lists each feed's last attempt, last success and error, so the page and the scheduler can tell.

Usage:
  python scripts/live_feeds.py --out DIR [--force] [--only NAME ...]
  python scripts/live_feeds.py --check DIR [--copy-to DIR]   validate published files (and copy the valid ones)
Exit status: 1 when every feed that was due failed completely, or when --check finds an invalid file; else 0.
"""
import argparse
import live_shared as shared
import csv
import gzip
import io
import json
import math
import os
import re
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

USER_AGENT = "nordl-live/1.0 (+https://nordl.dev/live/; collects once per schedule)"
MAX_DOWNLOAD = 16 * 1024 * 1024
TIMEOUT = 45
SCHEMA_VERSION = 1

MAX_QUAKES = 400
MAX_EVENTS = 250
MAX_TRACK = 24
MAX_ALERTS = 12
CAPS = {"stations": 40, "visual": 160}

USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/"
SWPC = "https://services.swpc.noaa.gov/"
EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30"
CELESTRAK = "https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=csv"

LICENCES = {
    "earthquakes": {
        "licence": "Public domain (U.S. Government work)",
        "licenceUrl": "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
        "attribution": "U.S. Geological Survey Earthquake Hazards Program",
    },
    "space-weather": {
        "licence": "Public domain (U.S. Government work, NOAA)",
        "licenceUrl": "https://www.swpc.noaa.gov/content/subscription-services",
        "attribution": "NOAA Space Weather Prediction Center",
    },
    "natural-events": {
        "licence": "Public domain (NASA); event sources keep their own terms",
        "licenceUrl": "https://www.nasa.gov/nasa-brand-center/images-and-media/",
        "attribution": "NASA Earth Observatory Natural Event Tracker (EONET) v3",
    },
    "satellites": {
        "licence": "Freely available from CelesTrak under its usage policy (no formal licence stated); orbital data from the U.S. Space Force public catalogue",
        "licenceUrl": "https://celestrak.org/usage-policy.php",
        "attribution": "CelesTrak (Dr T.S. Kelso), orbital elements from the 18th/19th Space Defense Squadron",
    },
}

FEEDS = {
    # name: minimum minutes between collections
    "earthquakes": 25,
    "space-weather": 25,
    "natural-events": 55,
    "satellites": 23 * 60,
}


class FeedError(Exception):
    pass


# ---------------------------------------------------------------- helpers
def now_utc():
    return datetime.now(timezone.utc).replace(microsecond=0)


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if dt else None


def parse_time(value):
    """ISO-8601 or SWPC 'YYYY-MM-DD HH:MM:SS(.fff)' -> aware UTC datetime. Missing zone = UTC."""
    if not isinstance(value, str) or not value:
        raise FeedError("time missing")
    v = value.strip().replace(" ", "T")
    if v.endswith("Z"):
        v = v[:-1] + "+00:00"
    m = re.match(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(\.\d+)?([+-]\d{2}:\d{2})?$", v)
    if not m:
        raise FeedError("bad time %r" % value)
    dt = datetime.fromisoformat(m.group(1) + (m.group(3) or "+00:00"))
    return dt.astimezone(timezone.utc)


def ms_time(value):
    if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
        raise FeedError("epoch ms missing")
    return datetime.fromtimestamp(value / 1000, tz=timezone.utc)


def num(value, lo=None, hi=None, allow_none=False):
    if value is None and allow_none:
        return None
    if isinstance(value, str):
        try:
            value = float(value)
        except ValueError:
            raise FeedError("not a number: %r" % value)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise FeedError("not a number: %r" % (value,))
    if (lo is not None and value < lo) or (hi is not None and value > hi):
        raise FeedError("out of range: %r" % value)
    return value


def text(value, limit=200, allow_none=True):
    if value is None and allow_none:
        return None
    if not isinstance(value, str):
        raise FeedError("not text")
    return " ".join(value.split())[:limit]


def fetch_json(url, retries=1):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                body = r.read(MAX_DOWNLOAD + 1)
                if len(body) > MAX_DOWNLOAD:
                    raise FeedError("response larger than %d bytes" % MAX_DOWNLOAD)
                if r.headers.get("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
            try:
                return json.loads(body)
            except ValueError:
                raise FeedError("not JSON: " + body[:80].decode("utf-8", "replace"))
        except (urllib.error.URLError, TimeoutError, OSError, FeedError) as e:
            last = e
            if isinstance(e, urllib.error.HTTPError) and e.code in (403, 404):
                break      # CelesTrak answers 403 when asked too often: never hammer it
            if attempt < retries:
                time.sleep(5)
    raise FeedError("%s: %s" % (url, last))


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None          # a 301/302 is reported as an error, never followed blindly


def fetch_text(url):
    """One polite request (CelesTrak): no retry and no redirect. Any non-200 answer stops the caller."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/csv", "Accept-Encoding": "gzip"})
    try:
        with urllib.request.build_opener(_NoRedirect).open(req, timeout=TIMEOUT) as r:
            if r.status != 200:
                raise FeedError("HTTP %s" % r.status)
            body = r.read(MAX_DOWNLOAD + 1)
            if len(body) > MAX_DOWNLOAD:
                raise FeedError("response larger than %d bytes" % MAX_DOWNLOAD)
            if r.headers.get("Content-Encoding") == "gzip":
                body = gzip.decompress(body)
    except urllib.error.HTTPError as e:
        raise FeedError("%s: HTTP %s" % (url, e.code))
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        raise FeedError("%s: %s" % (url, e))
    return body.decode("utf-8", "replace")


def omm_csv(body):
    rows = list(csv.DictReader(io.StringIO(body)))
    if not rows or set(OMM_FIELDS) - set(rows[0]):
        raise FeedError("CelesTrak: not OMM CSV: " + body[:80])
    return rows


def section(source_name, url, retrieved, observed, data, units=None):
    out = {"status": "ok", "source": {"name": source_name, "url": url}, "retrievedAt": iso(retrieved), "observedAt": iso(observed), "data": data}
    if units:
        out["units"] = units
    return out


# ---------------------------------------------------------------- USGS earthquakes
def parse_usgs(doc, max_items=MAX_QUAKES):
    if not isinstance(doc, dict) or doc.get("type") != "FeatureCollection" or not isinstance(doc.get("features"), list):
        raise FeedError("USGS: not a FeatureCollection")
    meta = doc.get("metadata") or {}
    generated = ms_time(meta.get("generated"))
    items, dropped = [], 0
    for f in doc["features"]:
        try:
            p, g = f["properties"], f["geometry"]
            if g.get("type") != "Point":
                raise FeedError("geometry")
            lon, lat, depth = (g["coordinates"] + [None])[:3]
            items.append({
                "id": text(f["id"], 40, False),
                "mag": round(num(p.get("mag"), -2, 10.5), 2),
                "magType": text(p.get("magType"), 8),
                "place": text(p.get("place"), 120) or text(p.get("title"), 120),
                "time": iso(ms_time(p.get("time"))),
                "updated": iso(ms_time(p.get("updated"))) if p.get("updated") is not None else None,
                "lat": round(num(lat, -90, 90), 4),
                "lon": round(num(lon, -180, 180), 4),
                "depthKm": round(num(depth, -10, 800), 2) if depth is not None else None,
                "tsunami": bool(p.get("tsunami")),
                "alert": p.get("alert") if p.get("alert") in ("green", "yellow", "orange", "red") else None,
                "sig": int(num(p.get("sig"), 0, 3000)) if p.get("sig") is not None else None,
                "status": text(p.get("status"), 20),
                "url": text(p.get("url"), 200),
            })
        except (FeedError, KeyError, TypeError, ValueError):
            dropped += 1
    if doc["features"] and dropped > max(2, len(doc["features"]) // 5):
        raise FeedError("USGS: %d of %d features malformed" % (dropped, len(doc["features"])))
    items.sort(key=lambda q: q["time"], reverse=True)
    return generated, {"count": len(items), "dropped": dropped, "title": text(meta.get("title"), 120), "items": items[:max_items]}


def collect_earthquakes(retrieved, fetch=fetch_json):
    out = {}
    for key, path in (("m25Day", "2.5_day.geojson"), ("significantWeek", "significant_week.geojson")):
        url = USGS + path
        try:
            generated, data = parse_usgs(fetch(url))
            out[key] = section("USGS Earthquake Hazards Program", url, retrieved, generated, data,
                               {"mag": "magnitude (magType)", "depthKm": "km", "time": "UTC"})
        except (FeedError, KeyError, TypeError, ValueError) as e:
            out[key] = {"status": "failed", "source": {"name": "USGS Earthquake Hazards Program", "url": url}, "error": str(e)[:300]}
    return out


# ---------------------------------------------------------------- NOAA SWPC space weather
def rows_of(doc):
    """SWPC products come either as a list of objects or as a list of lists with a header row."""
    if not isinstance(doc, list) or not doc:
        raise FeedError("SWPC: empty")
    if isinstance(doc[0], list):
        head = doc[0]
        return [dict(zip(head, r)) for r in doc[1:] if isinstance(r, list)]
    if not all(isinstance(r, dict) for r in doc):
        raise FeedError("SWPC: mixed rows")
    return doc


def g_scale(kp):
    return 0 if kp < 5 else min(5, int(math.floor(kp + 1e-9)) - 4)


def parse_kp(doc):
    rows = []
    for r in rows_of(doc):
        kp = r.get("Kp", r.get("kp_index", r.get("kp")))
        rows.append({"time": iso(parse_time(r.get("time_tag"))), "kp": round(num(kp, 0, 9), 2),
                     "stations": int(num(r.get("station_count"), 0, 50)) if r.get("station_count") is not None else None})
    if not rows:
        raise FeedError("Kp: no rows")
    rows.sort(key=lambda x: x["time"])
    rows = rows[-64:]          # 8 days of 3-hour values
    last = rows[-1]
    return parse_time(last["time"]), {"latest": dict(last, g=g_scale(last["kp"])), "series": rows}


def parse_kp_estimated(doc):
    rows = rows_of(doc)
    r = max(rows, key=lambda x: str(x.get("time_tag")))
    kp = num(r.get("estimated_kp", r.get("kp_index")), 0, 9)
    t = parse_time(r.get("time_tag"))
    return t, {"time": iso(t), "kp": round(kp, 2), "g": g_scale(kp)}


def downsample(rows, step_min):
    out, last = [], None
    for r in rows:
        t = parse_time(r["time"])
        if last is None or (t - last) >= timedelta(minutes=step_min):
            out.append(r)
            last = t
    return out


def parse_rtsw(doc, fields, window_h=24, step_min=10):
    """Real-time solar wind (1-minute, several spacecraft): keep only rows the SWPC marks active."""
    rows = [r for r in rows_of(doc) if r.get("active") is True]
    if not rows:
        raise FeedError("RTSW: no active rows")
    clean = []
    for r in rows:
        try:
            t = parse_time(r["time_tag"])
            vals = {k: (None if r.get(src) is None else round(num(r.get(src), lo, hi), 2)) for k, (src, lo, hi) in fields.items()}
        except (FeedError, KeyError):
            continue
        if all(v is None for v in vals.values()):
            continue
        clean.append(dict({"time": iso(t), "spacecraft": text(r.get("source"), 20)}, **vals))
    if not clean:
        raise FeedError("RTSW: no valid rows")
    clean.sort(key=lambda x: x["time"])
    end = parse_time(clean[-1]["time"])
    recent = [r for r in clean if parse_time(r["time"]) >= end - timedelta(hours=window_h)]
    return end, {"latest": clean[-1], "series": downsample(recent, step_min)}


WIND_FIELDS = {"speedKms": ("proton_speed", 0, 3000), "densityPcm3": ("proton_density", 0, 500), "temperatureK": ("proton_temperature", 0, 1e8)}
MAG_FIELDS = {"btNt": ("bt", 0, 500), "bzGsmNt": ("bz_gsm", -500, 500)}


def xray_class(flux):
    if flux is None or flux <= 0:
        return None
    for letter, base in (("X", 1e-4), ("M", 1e-5), ("C", 1e-6), ("B", 1e-7), ("A", 1e-8)):
        if flux >= base or letter == "A":
            return "%s%.1f" % (letter, flux / base)


def parse_xray(doc, step_min=5):
    rows = []
    for r in rows_of(doc):
        if r.get("energy") != "0.1-0.8nm":
            continue
        try:
            flux = num(r.get("flux"), 0, 1)
            rows.append({"time": iso(parse_time(r.get("time_tag"))), "fluxWm2": flux, "satellite": r.get("satellite")})
        except FeedError:
            continue
    if not rows:
        raise FeedError("X-ray: no 0.1-0.8 nm rows")
    rows.sort(key=lambda x: x["time"])
    last = rows[-1]
    series = [{"time": r["time"], "fluxWm2": float("%.4g" % r["fluxWm2"])} for r in downsample(rows, step_min)]
    return parse_time(last["time"]), {"latest": {"time": last["time"], "fluxWm2": float("%.4g" % last["fluxWm2"]), "class": xray_class(last["fluxWm2"]),
                                                 "satellite": "GOES-%s" % last["satellite"] if last.get("satellite") else None}, "series": series}


def parse_flare(doc):
    rows = rows_of(doc)
    r = rows[-1]
    t = parse_time(r.get("time_tag"))
    cls_re = re.compile(r"^[ABCMX]\d+(\.\d+)?$")
    def c(v):
        return v if isinstance(v, str) and cls_re.match(v) else None
    # SWPC can send "Unk" for any flare milestone. The observation time_tag above is mandatory.
    def optional_time(v):
        return None if v in (None, "", "Unk") else iso(parse_time(v))
    return t, {"time": iso(t), "currentClass": c(r.get("current_class")), "begin": optional_time(r.get("begin_time")), "max": optional_time(r.get("max_time")),
               "maxClass": c(r.get("max_class")), "end": optional_time(r.get("end_time"))}


def parse_scales(doc):
    cur = doc.get("0") if isinstance(doc, dict) else None
    if not isinstance(cur, dict):
        raise FeedError("scales: no current entry")
    t = parse_time(cur["DateStamp"] + "T" + cur["TimeStamp"])
    out = {"time": iso(t)}
    for k in ("R", "S", "G"):
        s = (cur.get(k) or {}).get("Scale")
        out[k] = int(num(s, 0, 5)) if s not in (None, "") else None
    return t, out


ALERT_HEAD = re.compile(r"^(ALERT|WARNING|WATCH|SUMMARY|EXTENDED WARNING|CANCEL WARNING|CANCEL WATCH|CANCEL SUMMARY):\s*(.+)$", re.M)


def parse_alerts(doc, retrieved, hours=72, max_items=MAX_ALERTS):
    rows = rows_of(doc)
    out = []
    for r in rows:
        try:
            t = parse_time(r.get("issue_datetime"))
        except FeedError:
            continue
        if t < retrieved - timedelta(hours=hours):
            continue
        msg = str(r.get("message") or "").replace("\r", "")
        m = ALERT_HEAD.search(msg)
        serial = re.search(r"Serial Number:\s*(\d+)", msg)
        out.append({"time": iso(t), "productId": text(r.get("product_id"), 12), "kind": m.group(1).title() if m else None,
                    "headline": text(m.group(2), 160) if m else text(msg.split("\n")[0], 160), "serial": serial.group(1) if serial else None})
    out.sort(key=lambda x: x["time"], reverse=True)
    latest = parse_time(out[0]["time"]) if out else retrieved
    return latest, {"windowHours": hours, "items": out[:max_items]}


SWPC_PARTS = [
    # key, path, parser, units
    ("kp", "products/noaa-planetary-k-index.json", lambda d, r: parse_kp(d), {"kp": "planetary K index 0-9 (3-hour)", "g": "NOAA G scale"}),
    ("kpEstimated", "json/planetary_k_index_1m.json", lambda d, r: parse_kp_estimated(d), {"kp": "estimated planetary K (1-minute)"}),
    ("solarWind", "json/rtsw/rtsw_wind_1m.json", lambda d, r: parse_rtsw(d, WIND_FIELDS), {"speedKms": "km/s", "densityPcm3": "protons/cm3", "temperatureK": "K", "series": "10-minute samples, 24 h"}),
    ("magneticField", "json/rtsw/rtsw_mag_1m.json", lambda d, r: parse_rtsw(d, MAG_FIELDS), {"btNt": "nT", "bzGsmNt": "nT (GSM)", "series": "10-minute samples, 24 h"}),
    ("xray", "json/goes/primary/xrays-6-hour.json", lambda d, r: parse_xray(d), {"fluxWm2": "W/m2, 0.1-0.8 nm", "class": "GOES flare class"}),
    ("flare", "json/goes/primary/xray-flares-latest.json", lambda d, r: parse_flare(d), {"maxClass": "GOES flare class"}),
    ("scales", "products/noaa-scales.json", lambda d, r: parse_scales(d), {"R": "radio blackout 0-5", "S": "solar radiation storm 0-5", "G": "geomagnetic storm 0-5"}),
    ("alerts", "products/alerts.json", parse_alerts, None),
]


def collect_space_weather(retrieved, fetch=fetch_json):
    out = {}
    for key, path, parser, units in SWPC_PARTS:
        url = SWPC + path
        try:
            observed, data = parser(fetch(url), retrieved)
            out[key] = section("NOAA Space Weather Prediction Center", url, retrieved, observed, data, units)
        except (FeedError, KeyError, TypeError, ValueError, IndexError) as e:
            out[key] = {"status": "failed", "source": {"name": "NOAA Space Weather Prediction Center", "url": url}, "error": str(e)[:300]}
    return out


# ---------------------------------------------------------------- NASA EONET
def point_of(g):
    t = g.get("type")
    c = g.get("coordinates")
    if t == "Point":
        lon, lat = c[0], c[1]
    elif t == "Polygon":
        ring = c[0]
        lon = sum(p[0] for p in ring) / len(ring)
        lat = sum(p[1] for p in ring) / len(ring)
    else:
        raise FeedError("geometry type %r" % t)
    return round(num(lat, -90, 90), 3), round(num(lon, -180, 180), 3)


def parse_eonet(doc, max_items=MAX_EVENTS):
    if not isinstance(doc, dict) or not isinstance(doc.get("events"), list):
        raise FeedError("EONET: no events list")
    items, dropped = [], 0
    for e in doc["events"]:
        try:
            geos = sorted((g for g in e["geometry"] if isinstance(g, dict)), key=lambda g: g["date"])
            if not geos:
                raise FeedError("no geometry")
            track = []
            for g in geos[-MAX_TRACK:]:
                lat, lon = point_of(g)
                track.append({"time": iso(parse_time(g["date"])), "lat": lat, "lon": lon})
            last = geos[-1]
            mag = last.get("magnitudeValue")
            items.append({
                "id": text(e["id"], 40, False),
                "title": text(e["title"], 120, False),
                "category": text(e["categories"][0]["id"], 40, False),
                "categoryTitle": text(e["categories"][0].get("title"), 60),
                "time": track[-1]["time"],
                "firstTime": iso(parse_time(geos[0]["date"])),
                "lat": track[-1]["lat"], "lon": track[-1]["lon"],
                "magnitude": round(num(mag), 2) if mag is not None else None,
                "magnitudeUnit": text(last.get("magnitudeUnit"), 20),
                "points": len(geos),
                "track": track if len(track) > 1 else [],
                "sources": [{"id": text(s.get("id"), 20), "url": text(s.get("url"), 240)} for s in (e.get("sources") or [])[:3]],
                "link": text(e.get("link"), 200),
            })
        except (FeedError, KeyError, TypeError, ValueError, IndexError):
            dropped += 1
    if doc["events"] and dropped > max(2, len(doc["events"]) // 5):
        raise FeedError("EONET: %d of %d events malformed" % (dropped, len(doc["events"])))
    items.sort(key=lambda x: x["time"], reverse=True)
    observed = parse_time(items[0]["time"]) if items else None
    counts = {}
    for i in items:
        counts[i["category"]] = counts.get(i["category"], 0) + 1
    return observed, {"count": len(items), "dropped": dropped, "byCategory": counts, "items": items[:max_items]}


def collect_natural_events(retrieved, fetch=fetch_json):
    try:
        observed, data = parse_eonet(fetch(EONET))
    except (FeedError, KeyError, TypeError, ValueError) as e:
        return {"events": {"status": "failed", "source": {"name": "NASA EONET v3", "url": EONET}, "error": str(e)[:300]}}
    return {"events": section("NASA EONET v3", EONET, retrieved, observed, data, {"time": "UTC, date of the latest geometry", "magnitude": "see magnitudeUnit"})}


# ---------------------------------------------------------------- CelesTrak GP (OMM JSON)
OMM_FIELDS = {
    "OBJECT_NAME": str, "OBJECT_ID": str, "EPOCH": str, "MEAN_MOTION": float, "ECCENTRICITY": float, "INCLINATION": float,
    "RA_OF_ASC_NODE": float, "ARG_OF_PERICENTER": float, "MEAN_ANOMALY": float, "EPHEMERIS_TYPE": int, "CLASSIFICATION_TYPE": str,
    "NORAD_CAT_ID": int, "ELEMENT_SET_NO": int, "REV_AT_EPOCH": int, "BSTAR": float, "MEAN_MOTION_DOT": float, "MEAN_MOTION_DDOT": float,
}


def clean_omm(o):
    out = {}
    for k, kind in OMM_FIELDS.items():
        v = o.get(k)
        if kind is str:
            out[k] = text(v, 60, False) if k != "OBJECT_ID" or v else ""
        else:
            v = num(v)
            out[k] = int(v) if kind is int else v
    parse_time(out["EPOCH"])
    if not (0 < out["MEAN_MOTION"] < 20 and 0 <= out["ECCENTRICITY"] < 1 and 0 <= out["INCLINATION"] <= 180):
        raise FeedError("elements out of range")
    return out


def sample_evenly(items, n):
    if len(items) <= n:
        return items
    step = len(items) / n
    return [items[int(i * step)] for i in range(n)]


def parse_celestrak(doc, group):
    if not isinstance(doc, list) or not doc:
        raise FeedError("CelesTrak %s: no elements" % group)
    items, dropped = [], 0
    for o in doc:
        try:
            items.append(clean_omm(o))
        except (FeedError, AttributeError, TypeError, ValueError):
            dropped += 1
    if dropped > max(2, len(doc) // 5):
        raise FeedError("CelesTrak %s: %d of %d malformed" % (group, dropped, len(doc)))
    items.sort(key=lambda o: o["NORAD_CAT_ID"])
    total = len(items)
    kept = sample_evenly(items, CAPS[group])
    newest = max(parse_time(o["EPOCH"]) for o in kept)
    return newest, {"group": group, "total": total, "kept": len(kept), "sample": "every %s by catalogue number" % ("object" if total == len(kept) else "%.0fth" % (total / len(kept))),
                    "elements": kept}


def collect_satellites(retrieved, fetch=None):
    fetch = fetch or (lambda url: omm_csv(fetch_text(url)))
    out, stop = {}, None
    for group in CAPS:
        url = CELESTRAK.format(group=group)
        if stop:      # CelesTrak policy: after any non-200 answer, stop querying and report to a human
            out[group] = {"status": "failed", "source": {"name": "CelesTrak GP elements", "url": url}, "error": "not requested after an earlier CelesTrak error: " + stop}
            continue
        try:
            observed, data = parse_celestrak(fetch(url), group)
            out[group] = section("CelesTrak GP elements", url, retrieved, observed, data, {"elements": "CCSDS OMM (SGP4 mean elements), JSON form of the CSV", "observedAt": "newest element epoch"})
        except (FeedError, KeyError, TypeError, ValueError) as e:
            stop = str(e)[:200]
            out[group] = {"status": "failed", "source": {"name": "CelesTrak GP elements", "url": url}, "error": str(e)[:300]}
    return out


COLLECTORS = {
    "earthquakes": collect_earthquakes,
    "space-weather": collect_space_weather,
    "natural-events": collect_natural_events,
    "satellites": collect_satellites,
}
SECTIONS = {
    "earthquakes": ["m25Day", "significantWeek"],
    "space-weather": [p[0] for p in SWPC_PARTS],
    "natural-events": ["events"],
    "satellites": list(CAPS),
}



def fetch_shared(url):
    headers={"User-Agent":USER_AGENT, "Accept-Encoding":"identity"}
    if url==shared.SOURCES["baltic-ships"][1]:
        headers.update({"Digitraffic-User":"Nordl/NordlLive 1.0 (+https://nordl.dev/live/)", "Accept-Encoding":"gzip"})
    limit=16000000 if url==shared.SOURCES["news-desk"][1] else 2000000
    req=urllib.request.Request(url,headers=headers)
    with urllib.request.build_opener(_NoRedirect).open(req,timeout=20) as response:
        if response.headers.get("Content-Encoding")=="gzip":
            import gzip
            with gzip.GzipFile(fileobj=response) as stream:
                body=stream.read(limit+1)
        else:
            body=response.read(limit+1)
        if response.status != 200 or len(body)>limit:
            raise FeedError("invalid status or oversized response")
        return body.decode("utf-8-sig")


def shared_collector(name):
    _, url, _, source, _, _ = shared.SOURCES[name]

    def collect(retrieved, fetch=fetch_shared):
        try:
            if name=="city-forecast":
                def spaced(point):
                    if fetch is fetch_shared:
                        time.sleep(1.05)
                    return fetch(point)
                rows, observed = shared.forecasts(spaced, retrieved)
                return {"records":section(source, url, retrieved, observed, {"items":rows})}
            body = fetch(url)
            used = url
            if name == "space-releases":
                rows, observed = shared.releases(body, retrieved, "www.nasa.gov")
                if not rows and shared.xml(body).findall("./channel/item"):
                    rows, observed = shared.nasa_latest(fetch, retrieved)
                    used = shared.NASA_INDEX
                shared.validate(name, rows, retrieved)
            else:
                rows, observed = shared.parse(name, body, retrieved)
            return {"records":section(source, used, retrieved, observed, {"items":rows})}
        except urllib.error.HTTPError as exc:
            return {"records":{"status":"unavailable","source":{"name":source,"url":url},
                               "error":"HTTP %d" % exc.code}}
        except Exception as exc:
            # Never publish response fragments or parser errors containing unreviewed data.
            return {"records":{"status":"unavailable","source":{"name":source,"url":url},
                               "error":"Source unavailable or rejected: " + type(exc).__name__}}
    return collect


for shared_name, (age, _, _, credit, terms, notice) in shared.SOURCES.items():
    FEEDS[shared_name] = age
    SECTIONS[shared_name] = ["records"]
    COLLECTORS[shared_name] = shared_collector(shared_name)
    LICENCES[shared_name] = dict(licence=notice, licenceUrl=terms, attribution=credit,
                                use={"web":True,"broadcast":False,"privateArchive":False,
                                     "paidDistribution":False,"automaticInterrupt":shared_name=="news-desk"})


def validate_shared(name, doc):
    try:
        if (any(doc[k]!=v for k,v in LICENCES[name].items()) or
                set(doc)!={"feed","schema","retrievedAt","sections",*LICENCES[name]}):
            raise ValueError()
        s=doc["sections"]["records"]
        _,url,_,source,_,_=shared.SOURCES[name]
        if set(doc["sections"])!={"records"} or s["status"] not in ("ok","carried"):
            raise ValueError()
        if set(s)-{"data","source","retrievedAt","observedAt","status","error"}:
            raise ValueError()
        checked=parse_time(s["retrievedAt"])
        if name == "space-releases" and s["source"].get("url") == shared.NASA_INDEX:
            url = shared.NASA_INDEX
        if (s["source"]!={"name":source,"url":url} or set(s["data"])!={"items"} or
                checked>parse_time(doc["retrievedAt"]) or
                (s["observedAt"] and parse_time(s["observedAt"])>checked+timedelta(minutes=5))):
            raise ValueError()
        shared.validate(name,s["data"]["items"],checked)
    except Exception as exc:
        raise FeedError(name+": rejected shared data") from exc


# ---------------------------------------------------------------- validation
def _check_time(v, where, allow_none=False):
    if v is None and allow_none:
        return
    try:
        parse_time(v)
    except FeedError:
        raise FeedError("%s: bad time %r" % (where, v))


def validate_document(name, doc):
    """Strict structural check of a published file. Raises FeedError."""
    if not isinstance(doc, dict) or doc.get("schema") != "nordl.live.%s.v%d" % (name, SCHEMA_VERSION) or doc.get("feed") != name:
        raise FeedError("%s: wrong schema" % name)
    if name in shared.SOURCES:
        validate_shared(name,doc)
        return
    for k in ("licence", "licenceUrl", "attribution"):
        if not isinstance(doc.get(k), str) or not doc[k]:
            raise FeedError("%s: missing %s" % (name, k))
    _check_time(doc.get("retrievedAt"), name)
    secs = doc.get("sections")
    if not isinstance(secs, dict) or sorted(secs) != sorted(SECTIONS[name]):
        raise FeedError("%s: sections %s" % (name, sorted(secs or {})))
    ok = 0
    for key, s in secs.items():
        where = name + "." + key
        if s.get("status") not in ("ok", "carried", "unavailable"):
            raise FeedError("%s: status %r" % (where, s.get("status")))
        if not isinstance(s.get("source"), dict) or not str(s["source"].get("url", "")).startswith("https://"):
            raise FeedError("%s: source url" % where)
        if s["status"] == "unavailable":
            if "data" in s:
                raise FeedError("%s: unavailable section carries data" % where)
            continue
        ok += 1
        _check_time(s.get("retrievedAt"), where)
        _check_time(s.get("observedAt"), where, allow_none=True)
        if not isinstance(s.get("data"), dict):
            raise FeedError("%s: data" % where)
        _validate_data(name, key, s["data"], where)
    if ok == 0:
        raise FeedError("%s: no section has data" % name)


def _validate_data(name, key, d, where):
    def items(field, required):
        lst = d.get(field)
        if not isinstance(lst, list):
            raise FeedError("%s: %s not a list" % (where, field))
        for i, it in enumerate(lst):
            for k in required:
                if k not in it:
                    raise FeedError("%s: %s[%d] lacks %s" % (where, field, i, k))
        return lst
    if name == "earthquakes":
        for q in items("items", ("id", "mag", "time", "lat", "lon")):
            num(q["mag"], -2, 10.5); num(q["lat"], -90, 90); num(q["lon"], -180, 180); _check_time(q["time"], where)
        if len(d["items"]) > MAX_QUAKES:
            raise FeedError(where + ": too many items")
    elif name == "natural-events":
        for e in items("items", ("id", "title", "category", "time", "lat", "lon")):
            num(e["lat"], -90, 90); num(e["lon"], -180, 180); _check_time(e["time"], where)
        if len(d["items"]) > MAX_EVENTS:
            raise FeedError(where + ": too many items")
    elif name == "satellites":
        els = items("elements", tuple(OMM_FIELDS))
        if len(els) > CAPS[key]:
            raise FeedError(where + ": over cap")
        for o in els:
            clean_omm(o)
    elif name == "space-weather":
        if key in ("kp", "solarWind", "magneticField", "xray"):
            if not isinstance(d.get("latest"), dict) or not isinstance(d.get("series"), list):
                raise FeedError(where + ": latest/series")
            _check_time(d["latest"].get("time"), where)
        if key == "kp":
            num(d["latest"]["kp"], 0, 9)
        if key == "kpEstimated":
            num(d.get("kp"), 0, 9)
        if key == "alerts":
            items("items", ("time", "headline"))


# ---------------------------------------------------------------- build, merge, write
def build_document(name, fresh, previous, retrieved):
    """Merge freshly collected sections with the previous good file: failed sections keep the previous good one."""
    prev_secs = (previous or {}).get("sections") or {}
    secs = {}
    for key in SECTIONS[name]:
        s = fresh.get(key)
        if s and s.get("status") == "ok":
            secs[key] = s
            continue
        old = prev_secs.get(key)
        err = (s or {}).get("error", "not collected")
        if old and old.get("status") in ("ok", "carried") and "data" in old:
            secs[key] = dict(old, status="carried", error=err[:300])
        else:
            src = (s or {}).get("source") or (old or {}).get("source") or {"name": LICENCES[name]["attribution"], "url": LICENCES[name]["licenceUrl"]}
            secs[key] = {"status": "unavailable", "source": src, "error": err[:300]}
    doc = {"schema": "nordl.live.%s.v%d" % (name, SCHEMA_VERSION), "feed": name, "retrievedAt": iso(retrieved), "sections": secs}
    doc.update(LICENCES[name])
    validate_document(name, doc)
    return doc


def write_atomic(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    os.replace(tmp, path)


def read_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def run(out_dir, only=None, force=False, now=None, collectors=COLLECTORS):
    out_dir = Path(out_dir)
    now = now or now_utc()
    index = read_json(out_dir / "index.json") or {}
    feeds_index = index.get("feeds") if isinstance(index.get("feeds"), dict) else {}
    due, failed_all = [], []
    for name, min_age in FEEDS.items():
        if only and name not in only:
            continue
        path = out_dir / (name + ".json")
        previous = read_json(path)
        if previous is not None:
            try:
                validate_document(name, previous)
            except FeedError:
                previous = None
        entry = dict(feeds_index.get(name) or {}, file=name + ".json")
        if name in shared.SOURCES:
            entry.update(LICENCES[name], schema="nordl.live.%s.v1" % name,
                         minimumMinutes=min_age, section="records")
        if name=="city-forecast" and entry.get("lastAttemptAt"):
            if now-parse_time(entry["lastAttemptAt"])<timedelta(minutes=min_age):
                feeds_index[name]=entry
                continue
        if not force and name in shared.SOURCES and (entry.get("errors") or {}).get("records") == "HTTP 429":
            attempt = parse_time(entry["lastAttemptAt"])
            if timedelta(0) <= now - attempt < timedelta(hours=6):
                entry["skipped"] = "rate limited, retry after six hours"
                feeds_index[name] = entry
                continue
        last_ok = previous and previous.get("retrievedAt")
        if not force and last_ok and now - parse_time(last_ok) < timedelta(minutes=min_age):
            entry["skipped"] = "younger than %d min" % min_age
            feeds_index[name] = entry
            continue
        entry.pop("skipped", None)
        due.append(name)
        entry["lastAttemptAt"] = iso(now)
        try:
            fresh = collectors[name](now)
        except (FeedError, KeyError, TypeError, ValueError) as e:
            fresh = {"_error": str(e)}
        if name in shared.SOURCES and previous and fresh.get("records",{}).get("status")=="ok":
            old=previous["sections"]["records"]
            new=fresh["records"]
            if name=="news-desk":
                shared.rolling_bulletins(new["data"]["items"],old,now)
            if name=="world-reports":
                shared.order_updates(new["data"]["items"],old,now)
            def latest(s):
                rows=s["data"]["items"]
                return s["observedAt"] or max((row.get("day","") for row in rows),default="")
            if name == "uk-diplomacy" and shared.same_minute_update(old, new):
                new["observedAt"] = old["observedAt"]
                new["data"] = old["data"]
            if latest(new)<latest(old):
                fresh={"records":{"status":"unavailable","error":"Source timestamp regressed"}}
        if all((fresh.get(k) or {}).get("status") != "ok" for k in SECTIONS[name]):
            failed_all.append(name)
        errors = {k: (fresh.get(k) or {}).get("error") or fresh.get("_error") for k in SECTIONS[name] if (fresh.get(k) or {}).get("status") != "ok"}
        try:
            doc = build_document(name, {k: v for k, v in fresh.items() if not k.startswith("_")}, previous, now)
            write_atomic(path, doc)
            entry["lastWrittenAt"] = iso(now)
            if not errors:
                entry["lastSuccessAt"] = iso(now)
        except FeedError as e:
            errors["_file"] = str(e)      # nothing usable: the previous file (if any) stays untouched
            if name in shared.SOURCES and name not in failed_all:
                failed_all.append(name)
        entry["errors"] = {k: str(v)[:300] for k, v in errors.items() if v} or None
        entry["status"] = "ok" if not errors else ("failed" if name in failed_all else "partial")
        feeds_index[name] = entry
    index = {"schema": "nordl.live.index.v1", "generatedAt": iso(now), "feeds": feeds_index,
             "note": "Each file keeps its last good sections when a source fails; see sections.*.status."}
    write_atomic(out_dir / "index.json", index)
    return due, failed_all


def check_dir(src, copy_to=None):
    src = Path(src)
    bad = []
    for name in FEEDS:
        p = src / (name + ".json")
        if not p.exists():
            continue
        try:
            validate_document(name, json.loads(p.read_text(encoding="utf-8")))
        except (FeedError, ValueError) as e:
            bad.append("%s: %s" % (p.name, e))
            continue
        if copy_to:
            Path(copy_to).mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, Path(copy_to) / p.name)
    if copy_to and (src / "index.json").exists() and read_json(src / "index.json"):
        shutil.copyfile(src / "index.json", Path(copy_to) / "index.json")
    return bad


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out")
    ap.add_argument("--only", nargs="*", choices=list(FEEDS))
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--check")
    ap.add_argument("--copy-to")
    a = ap.parse_args(argv)
    if a.check:
        bad = check_dir(a.check, a.copy_to)
        for b in bad:
            print("INVALID " + b)
        return 1 if bad else 0
    if not a.out:
        ap.error("--out or --check is required")
    due, failed = run(a.out, a.only, a.force)
    print(json.dumps({"due": due, "failedCompletely": failed}))
    return 1 if due and len(failed) == len(due) else 0


if __name__ == "__main__":
    sys.exit(main())
