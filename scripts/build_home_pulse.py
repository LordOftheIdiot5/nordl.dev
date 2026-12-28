"""Render the homepage's live figures at build time.

Reads only public, already-published files from the Nordl platforms, computes a
few dated observations and writes them into the staged index.html between
<!--P:slot--> ... <!--/P:slot--> markers. Every slot keeps its committed
fallback ("unavailable") when its source cannot be read or validated, so a
failed source never shows an old figure as current. No credentials, no
databases, no new schedules: it runs inside the existing Pages build.
"""
import argparse
import collections
import csv
import email.utils
import datetime as dt
import html
import io
import json
import re
import math
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

SOURCES = {
    "energy": "https://energy.nordl.dev/data/energy.json",
    "signals": "https://stocks.nordl.dev/data/signals.json",
    "news": "https://stockwatch-research-api.gauchovidar.workers.dev/api/health",
    "btc": "https://crypto.nordl.dev/history/maketo-bitcoin-daily.csv",
    "btc_daily": "https://crypto.nordl.dev/api/daily-prices",
    "sentinel": "https://sentinel.nordl.dev/data.json",
    "leivro": "https://leivro.com/data-health.json",
    "registry": "https://stocks.nordl.dev/data/onboarding-registry.json",
    "research": "https://stocks.nordl.dev/data/news-universe/index.json",
    "lists": "https://sentinel.nordl.dev/sanctions-lists.json",
    "trader": "https://trader.nordl.dev/data/state.json",
    "wickerwood": "https://loti.nordl.dev/",
}
MAX_BYTES = 6_000_000
UA = "nordl-home-build/1 (+https://nordl.dev/)"
e = html.escape


RETRY_WAITS = (2, 6)  # seconds between attempts: a slow or briefly failing source gets three tries


def fetch_once(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError("response too large")
    return body.decode("utf-8")


def fetch(url, timeout=20, waits=RETRY_WAITS, sleep=time.sleep):
    """GET with a per-attempt timeout and retries on network errors and 5xx/429 answers."""
    for attempt in range(len(waits) + 1):
        try:
            return fetch_once(url, timeout)
        except urllib.error.HTTPError as ex:
            if ex.code < 500 and ex.code != 429 or attempt == len(waits):
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            if attempt == len(waits):
                raise
        sleep(waits[attempt])


def site_check(url, timeout=25):
    """A site with no data feed: is it up, and when did it last change? -> (status, Last-Modified or None)."""
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.headers.get("Last-Modified")


def day(iso):
    """'2026-12-04' or ISO timestamp -> '4 Dec 2026'."""
    d = dt.date.fromisoformat(str(iso)[:10])
    return f"{d.day} {d.strftime('%b')} {d.year}"


def num(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)):
        raise ValueError("not a number")
    if x != x:
        raise ValueError("NaN")
    return float(x)


def fmt_int(n):
    return f"{int(n):,}"


# ---------------------------------------------------------------- computations

def energy_facts(data):
    zones = {z["zone"]: z for z in data["zones"]}
    no = []
    for k in ("NO1", "NO2", "NO3", "NO4", "NO5"):
        t = zones[k]["today"]
        no.append((k, zones[k]["label"], num(t["mean"]), t["date"]))
    hi = max(no, key=lambda z: z[2])
    lo = min(no, key=lambda z: z[2])
    res = data["reservoirs"]
    rz = [(k, num(v["fill"]), num(v["normal"]), num(v["vsNormal"])) for k, v in res["zones"].items()]
    worst = min(rz, key=lambda z: z[3])
    best = max(rz, key=lambda z: z[3])
    eu = next(c for c in data["gasStorage"]["countries"] if c["code"] == "EU")
    out = {
        "hi": hi, "lo": lo, "date": hi[3],
        "ratio": hi[2] / lo[2] if lo[2] > 0.01 else None,
        "res_worst": worst, "res_best": best, "res_week": res["week"], "res_year": res["year"],
        "gas_pct": num(eu["fullPct"]), "gas_change": num(eu["changePct"]), "gas_date": eu["date"],
        "zones": {k: (lbl, m) for k, lbl, m, _ in no},
        "all": {k: (z["label"], z.get("currency", ""), num(z["today"]["mean"])) for k, z in zones.items()
                if k in MAP_LAYOUT_ZONES},
        "hourly": hourly_prices(zones.get(TILE_ZONE)),
        "res_national": res.get("national") if isinstance(res.get("national"), dict) else None,
    }
    return out


TILE_ZONE = "NO1"


def hourly_prices(zone):
    """Today's (and, once published, tomorrow's) hourly day-ahead prices for the homepage tile, or None."""
    if not zone:
        return None
    days = []
    for key in ("today", "tomorrow"):
        b = zone.get(key) or {}
        vals, starts, labels = b.get("local") or [], b.get("hourStartsUtc") or [], b.get("hourLabels") or []
        if len(vals) >= 20 and len(vals) == len(starts) == len(labels):
            days.append({"date": b["date"], "local": [num(v) for v in vals], "starts": starts, "labels": labels})
    if not days:
        return None
    return {"zone": zone["zone"], "label": zone.get("label", ""), "currency": zone.get("currency", ""), "days": days}


def price_at(hourly, now):
    """(day, index) of the hour containing `now`, else (first day, None) when no published hour covers it."""
    for d in hourly["days"]:
        for i, s in enumerate(d["starts"]):
            start = dt.datetime.fromisoformat(s)
            if start <= now < start + dt.timedelta(hours=1):
                return d, i
    return hourly["days"][0], None


# Nordic bidding zones as a tile map, roughly north to south (None = empty cell).
MAP_LAYOUT = [[None, "NO4", "SE1"], [None, "NO3", "SE2"], ["NO5", "NO1", "SE3"], ["NO2", None, "SE4"]]
MAP_LAYOUT_ZONES = {z for row in MAP_LAYOUT for z in row if z}
MAP_RAMP = ["#163b39", "#22564f", "#2e6b63", "#3fa393", "#7fd3b9", "#f5b544"]


def map_html(en):
    zones = en["all"]
    by_cur = {}
    for k, (_, cur, v) in zones.items():
        by_cur.setdefault(cur, []).append(v)
    peak = en["hi"][0]
    cells = []
    for row in MAP_LAYOUT:
        for k in row:
            if not k or k not in zones:
                cells.append('<span aria-hidden="true"></span>')
                continue
            label, cur, v = zones[k]
            lo, hi = min(by_cur[cur]), max(by_cur[cur])
            t = 0 if hi == lo else (v - lo) / (hi - lo)
            colour = MAP_RAMP[min(len(MAP_RAMP) - 1, int(t * (len(MAP_RAMP) - 1) + 0.5))]
            cls = "hp-zone" + (" is-light" if colour in MAP_RAMP[:3] else "") + (" is-peak" if k == peak else "")
            cells.append(f'<span class="{cls}" style="background:{colour}" title="{e(label)}">'
                         f'<b>{e(k)}</b><span>{v:.2f}</span></span>')
    rows = "".join(f"<tr><th scope=\"row\">{e(k)} {e(zones[k][0])}</th><td>{zones[k][2]:.2f} {e(zones[k][1])}/kWh</td></tr>"
                   for k in sorted(zones))
    return (f'<div class="hp-map-head"><figcaption id="map-title" class="nk-label">Nordic power</figcaption>'
            f'<span class="nk-source">{e(day(en["date"]))}</span></div>'
            f'<div class="hp-map-grid" role="img" aria-label="Day-ahead mean price by bidding zone; '
            f'{e(peak)} is the most expensive Norwegian zone">{"".join(cells)}</div>'
            f'<div class="hp-map-scale"><span class="nk-source">cheap</span><i></i><span class="nk-source">expensive</span></div>'
            f'<table class="hp-sr"><caption>Day-ahead mean price by zone, {e(day(en["date"]))}</caption>{rows}</table>'
            f'<p class="nk-source">Day-ahead mean · NOK/kWh (NO), SEK/kWh (SE) · Nord Pool via hvakosterstrommen.no</p>')


def session_date(data, reported):
    """Use the newest substantial session, as on Stockwatch, with a homepage minimum of 20."""
    counts = collections.Counter(c.get("date") for c in reported if c.get("date"))
    threshold = max(20, sum(counts.values()) * .3)
    return max((d for d, n in counts.items() if n >= threshold), default=None)


# European venues have all closed by 17:00 UTC; a same-day scan before that describes a session still trading.
CLOSE_UTC_HOUR = 17


def session_label(session, generated):
    """'4 Dec 2026 close', or '14 Dec 2026 session, 10:07 UTC' when the scan ran before the close that day."""
    try:
        g = dt.datetime.fromisoformat(str(generated).replace("Z", "+00:00")).astimezone(dt.timezone.utc)
    except (TypeError, ValueError):
        return f"{day(session)} close"
    if g.date().isoformat() == str(session)[:10] and g.hour < CLOSE_UTC_HOUR:
        return f"{day(session)} session, {g:%H:%M} UTC"
    return f"{day(session)} close"


def peer_move(rows, session, generated):
    """Match the two closes, not just the end date. Count listings, not issuers."""
    def finite(x):
        return type(x) in (int, float) and math.isfinite(x)

    def label(x):
        return isinstance(x, str) and bool(x.strip())

    if not isinstance(generated, str) or not re.fullmatch(
            r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:[0-5]\d)", generated):
        return None
    try:
        end = dt.date.fromisoformat(session)
        scan = utc_stamp(generated, dt.datetime.now(dt.timezone.utc))
    except (ValueError, TypeError, OverflowError):
        return None
    if end.isoformat() != session or not 0 <= (scan.date() - end).days <= 7:
        return None

    groups = collections.defaultdict(list)
    candidates, seen = [], set()
    for r in rows:
        ticker, sector, venue = r.get("ticker"), r.get("sector"), r.get("exchange")
        if not label(ticker) or ticker.strip().upper() in seen:
            return None
        seen.add(ticker.strip().upper())
        curr = r.get("currency")
        prior = r.get("previous")
        if (r.get("sessionComplete") is not True or r.get("priceStatus") != "reported"
                or r.get("thin") is not False or r.get("date") != session
                or not label(sector) or sector.strip().lower() in {"unknown", "original ten", "unclassified"}
                or not label(venue) or venue.strip().lower() == "unknown"
                or not label(curr) or not re.fullmatch("[a-zA-Z]{3}", curr)
                or not isinstance(prior, dict) or prior.get("currency", curr) != curr
                or not finite(r.get("changePct")) or not all(finite(v) and v > 0 for v in
                                                            (prior.get("close"), r.get("close")))):
            continue
        try:
            start = dt.date.fromisoformat(prior.get("date"))
        except (ValueError, TypeError):
            continue
        if (start.isoformat() != prior["date"] or not 1 <= (end-start).days <= 7 or
                abs(100 * (r["close"] / prior["close"] - 1) - r["changePct"]) > .0051):
            continue
        key = (venue, sector, curr, prior["date"])
        groups[key].append(r)
        if (label(r.get("name")) and abs(r["changePct"]) >= 2 and
                all(finite(r.get(field)) and r[field] > 0 for field in ("volume", "medianVolume", "rvol"))
                and r["rvol"] > 1 and abs(r["volume"]/r["medianVolume"] - r["rvol"]) <= .01):
            candidates.append((r, key))

    for r, key in sorted(candidates, key=lambda pair: (-pair[0]["rvol"], pair[0]["ticker"])):
        peers = [x["changePct"] for x in groups[key] if x is not r]
        if len(peers) >= 3:
            return dict(name=r["name"], ticker=r["ticker"], sector=r["sector"], venue=r["exchange"],
                        change=r["changePct"], volume=r["rvol"], start=key[-1],
                        count=len(peers), median=statistics.median(peers))


def move_card(move, date):
    median = move["median"]
    # Preserve half-basis-point medians from even samples.
    digits = 3 if abs(median * 100 - round(median * 100)) > .0001 else 2
    return (f'<span class="hp-move"><span class="hp-move-head">{e(move["name"])} '
            f'<em>{move["change"]:+.2f}%</em></span>'
            f'<span>{e(move["venue"])} · {e(move["sector"])}</span>'
            f'<span>{move["count"]} other listings · median {median:+.{digits}f}%</span>'
            f'<span>{move["change"]-median:+.{digits}f} percentage points vs median · '
            f'{move["volume"]:.2f}× 20-day median volume</span>'
            f'<span>{e(move["ticker"])} · {day(move["start"])} → {day(date)}</span></span>')


def stocks_facts(data):
    reported = [c for c in data["companies"]
                if c.get("priceStatus") in ("reported", "retained") and c.get("date")
                and isinstance(c.get("changePct"), (int, float)) and not isinstance(c.get("changePct"), bool)]
    cmp_date = session_date(data, reported)
    rows = [c for c in reported if c.get("date") == cmp_date]
    if not cmp_date or len(rows) < 20:
        raise ValueError("too few dated closes")
    up = sum(1 for c in rows if c["changePct"] > 0)
    down = sum(1 for c in rows if c["changePct"] < 0)
    flat = len(rows) - up - down
    movers = [c for c in rows if isinstance(c.get("rvol"), (int, float)) and abs(c["changePct"]) >= 2]
    move = peer_move(rows, cmp_date, data.get("generated"))
    vol = (next(c for c in rows if c["ticker"] == move["ticker"]) if move else
           max(movers, key=lambda c: c["rvol"], default=None))
    sectors = {}
    for c in rows:
        sectors.setdefault(c.get("sector") or "Unclassified", []).append(c["changePct"])
    avg = {k: sum(v) / len(v) for k, v in sectors.items() if len(v) >= 5}
    best = max(avg.items(), key=lambda kv: kv[1]) if avg else None
    worst = min(avg.items(), key=lambda kv: kv[1]) if avg else None
    # "updated" = the hourly scan that produced these figures; markets close on weekends and holidays,
    # so the menu shows when Stockwatch last refreshed, while the figures stay labelled with their close.
    venues = {}
    for c in rows:
        venues.setdefault(c.get("exchange") or "Unknown", []).append(c["changePct"])
    retained = sum(c.get("priceStatus") == "retained" for c in rows)
    return {"move": move, "retained": retained, "date": cmp_date, "updated": data.get("generated") or cmp_date, "n": len(rows), "up": up,
            "label": session_label(cmp_date, data.get("generated")),
            "down": down, "flat": flat, "vol": vol, "best": best, "worst": worst,
            "big": sum(1 for c in rows if abs(c["changePct"]) >= 2),
            "avg": sum(c["changePct"] for c in rows) / len(rows),
            "venues": {k: (len(v), sum(v) / len(v)) for k, v in venues.items()}}


def daily_closes(text):
    """Alchemy daily Bitcoin closes from Nordl Crypto's /api/daily-prices: [(date, close)]."""
    d = json.loads(text)
    btc = (d.get("assets") or {}).get("bitcoin") or {}
    if d.get("schemaVersion") != 1 or d.get("currency") != "USD" or btc.get("symbol") != "BTC":
        raise ValueError("daily price schema")
    out = []
    for r in btc.get("days") or []:
        out.append((dt.date.fromisoformat(r["day"]), num(r["close"])))
    return out


def btc_facts(text, daily=None):
    """Maketo's long daily history, extended with Alchemy closes for days after its last row."""
    rows = [r for r in csv.DictReader(io.StringIO(text)) if r.get("date") and r.get("close_usd")]
    pts = [(dt.date.fromisoformat(r["date"]), float(r["close_usd"])) for r in rows]
    pts.sort()
    source = "maketo.com"
    if daily:
        known = pts[-1][0]
        extra = sorted(p for p in daily if p[0] > known and p[1] > 0)
        if extra:
            pts.extend(extra)
            source = "Alchemy daily close"
    last_d, last = pts[-1]
    target = last_d - dt.timedelta(days=365)
    year_ago = min(pts, key=lambda p: abs((p[0] - target).days))
    if abs((year_ago[0] - target).days) > 7:
        raise ValueError("no close near one year ago")
    peak = max(pts, key=lambda p: p[1])
    window = [p for p in pts if p[0] >= target]
    step = max(1, len(window) // 52)
    spark = [p[1] for p in window[::step]]
    if spark[-1] != last:
        spark.append(last)
    return {"date": last_d.isoformat(), "close": last, "yoy": (last / year_ago[1] - 1) * 100,
            "peak": peak[1], "peak_date": peak[0].isoformat(), "from_peak": (last / peak[1] - 1) * 100,
            "spark": spark, "rows": len(pts), "first": pts[0][0].isoformat(), "source": source,
            "month": [p for p in pts if p[0] > last_d - dt.timedelta(days=30)]}


def sentinel_facts(data):
    recs = [r for r in data["records"] if r.get("date") and r.get("name")]
    if not recs:
        raise ValueError("no records")
    latest = max(recs, key=lambda r: r["date"])
    regions = {}
    for r in recs:
        regions[r.get("region") or "Unknown"] = regions.get(r.get("region") or "Unknown", 0) + 1
    top = max(regions.items(), key=lambda kv: kv[1])
    return {"n": len(recs), "latest": latest, "top_region": top,
            "orgs": len(data.get("organizations") or []), "enf": len(data.get("financialEnforcement") or []),
            "years": sorted(collections.Counter(int(r["date"][:4]) for r in recs).items())}


def leivro_facts(data):
    src = data["sources"]
    total = sum(int(s["records"]) for s in src if isinstance(s.get("records"), int))
    fresh = sum(1 for s in src if s.get("status") in ("fresh", "reviewed"))
    ranked = sorted((s for s in src if isinstance(s.get("records"), int)), key=lambda s: -s["records"])
    return {"total": total, "sources": len(src), "fresh": fresh, "date": data["generated_at_utc"], "big": ranked[:2],
            "top": ranked[:5]}


def registry_facts(data):
    """Accept only a reconciled, same-generation company count from Stockwatch."""
    counts = data.get("companyCoverage") or {}
    if (data.get("schema") != 1 or counts.get("schema") != 1
            or type(data.get("generation")) is not int or counts.get("generation") != data["generation"]
            or any(type(counts.get(key)) is not int or counts[key] < 0 for key in ("listed", "unlisted", "total"))
            or not counts["listed"] or not counts["unlisted"]
            or counts["total"] != counts["listed"] + counts["unlisted"]):
        raise ValueError("invalid company coverage")
    return {"total": counts["total"], "metric": "companies-v1", "generation": data["generation"],
            "hash": data.get("payloadHash"), "listed": counts["listed"], "unlisted": counts["unlisted"]}


def utc_stamp(raw, now):
    if not isinstance(raw, str) or "T" not in raw:
        raise ValueError("missing timestamp")
    parsed = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if not parsed.tzinfo or parsed > now:
        raise ValueError("unverified timestamp")
    return parsed.astimezone(dt.timezone.utc)


def research_facts(index, registry, now):
    official = index["official"]
    stamp = utc_stamp(index["generated"], now)
    rows = official["records"]
    if (not isinstance(registry.get("hash"), str) or not registry["hash"] or registry["hash"] != official["payloadHash"]
            or registry["generation"] != official["generation"] or not isinstance(rows, dict)
            or len(rows) != registry["total"]):
        raise ValueError("different directories")
    # The index truncates generated to seconds but retains attempt microseconds.
    end = min(now, stamp.replace(microsecond=999999))
    attempts = [utc_stamp(row["attempted"], end) for row in rows.values() if row.get("attempted")]
    news = index["companiesWithNews7d"]
    checked = index["checked"]
    if (type(index["listings"]) is not int or not isinstance(checked, dict)
            or len(checked) > index["listings"] or type(news) is not int or not 0 <= news <= index["listings"]):
        raise ValueError("invalid news count")
    searches = sum(utc_stamp(value, end).date() == stamp.date() for value in checked.values())
    return {"stamp": stamp.isoformat(), "news": news, "searches": searches,
            "attempts": sum(t.date() == stamp.date() for t in attempts)}


def list_facts(data, now):
    rows = data["lists"]
    if (len(rows) != 4 or {r["id"] for r in rows} != {"ofac-sdn", "eu", "uk", "un"}
            or any(r["status"] != "ok" or type(r["count"]) is not int or r["count"] < 1 for r in rows)):
        raise ValueError("incomplete list checks")
    checked = min(utc_stamp(row["checkedAt"], now) for row in rows)
    return {"checked": checked.isoformat(), "counts": [row["count"] for row in rows]}


def activity_badge(iso, today, label):
    date = dt.date.fromisoformat(iso[:10])
    if date > today:
        return '<span class="nk-fresh" data-fresh="old">Date unverified</span>'
    state = "fresh" if date == today and label != "Mean" else "old"
    caption = label + " " + ("today" if state == "fresh" else date.strftime("%d %b"))
    return (f'<span class="nk-fresh" data-fresh="{state}" data-day="{date.isoformat()}">'
            f'<span class="nk-dot"></span>{e(caption)}</span>')


def trader_facts(data):
    b = data["benchmark"]
    if not b.get("available"):
        raise ValueError("no benchmark")
    return {"date": data["generated_at"], "strategy": num(b["strategy_return_pct"]),
            "basket": num(b["buy_and_hold_return_pct"]), "days": num(b["days_running"]),
            "halted": bool((data.get("risk") or {}).get("halted"))}


def site_facts(check):
    status, modified = check
    if status != 200:
        raise ValueError(f"HTTP {status}")
    changed = email.utils.parsedate_to_datetime(modified).date().isoformat() if modified else None
    return {"status": status, "changed": changed}


def news_facts(data):
    if data.get("status") != "ok" or not isinstance(data.get("articles"), int):
        raise ValueError("news archive unhealthy")
    return {"articles": data["articles"]}


# -------------------------------------------------------------------- renderers

def spark_svg(values, label):
    lo, hi = min(values), max(values)
    span = (hi - lo) or 1
    n = len(values) - 1
    pts = " ".join(f"{i / n * 100:.1f},{30 - (v - lo) / span * 28 - 1:.1f}" for i, v in enumerate(values))
    return (f'<svg class="hp-spark" viewBox="0 0 100 30" preserveAspectRatio="none" role="img" '
            f'aria-label="{e(label)}"><polyline points="{pts}" fill="none" stroke="currentColor" '
            f'stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>')


def kpi(label, value, meaning, source, extra=""):
    return (f'<article class="nk-card"><p class="nk-label">{e(label)}</p><p class="nk-value">{value}</p>'
            f'{extra}<p class="nk-meaning">{e(meaning)}</p><p class="nk-source">{e(source)}</p></article>')


def metric(big, small):
    return f'<span class="nk-big">{e(big)}</span><span class="nk-source">{e(small)}</span>'


def freshness(iso, today, archive=False, daily_close=False):
    """Menu dot: fresh = newest data within 3 days, old = older (still dated), archive = not a live feed.
    daily_close: a close for yesterday (UTC) is the newest complete day, so it reads "latest close", not a date
    that looks a day old (finding F5); the tile itself still names the exact day."""
    if archive:
        return '<span class="nk-fresh" data-fresh="archive"><span class="nk-dot"></span>archive</span>'
    d = dt.date.fromisoformat(str(iso)[:10])
    age = (today - d).days
    if age < 0:
        return '<span class="nk-fresh" data-fresh="old">Date unverified</span>'
    state = "fresh" if age <= 3 else "old"
    label = "today" if age <= 0 else f"{d.day} {d.strftime('%b')}"
    if daily_close and age > 1:
        state = "old"
    if daily_close and 0 <= age <= 1:
        label = "latest close"
    expires = d + dt.timedelta(days=1 if daily_close else 0)
    return (f'<span class="nk-fresh" data-fresh="{state}" data-day="{expires.isoformat()}">'
            f'<span class="nk-dot"></span>{e(label)}</span>')


def arrow(x):
    return "▲" if x > 0 else ("▼" if x < 0 else "•")


def overview(f, today):
    """Summarize the same observations as the platform tiles, even without JavaScript."""
    slots = {}
    cached = f.get("_last_good") or {}

    def signal(key, format_reading):
        retained = cached.get(key) if key not in f else None
        row = retained["facts"] if retained else f.get(key)
        if not row:
            return
        value, note, date, chart = format_reading(row)
        warning = (f'<span class="hp-retained">Last good read {e(day(retained["read_at"]))} · source unavailable</span>'
                   if retained else "")
        dated = ""
        if key in ("stocks", "btc"):
            stamp = row.get("updated") or row["date"]
            try:
                source_time = dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
                ms = int(source_time.astimezone(dt.timezone.utc).timestamp()*1000) if source_time.tzinfo else 0
            except (TypeError, ValueError):
                ms = 0
            dated = f' data-session="{e(row["date"])}" data-stamp="{ms}"'
        slots["start-" + key] = (f'<b{dated}>{e(value)}</b><span class="hp-description">{e(note)}</span>'
                                f'<span class="hp-asof">{e(date)}</span>{warning}{chart}')

    def markets(st):
        note = f'{st["up"]} up · {st["down"]} down · {st["flat"]} flat'
        if st.get("retained"):
            note += f' · {st["retained"]} retained'
        chart = ""
        if st.get("move"):
            chart = move_card(st["move"], st["date"])
        elif st.get("best") and st.get("worst") and st["best"][0] != st["worst"][0]:
            chart = '<span class="hp-range">' + "".join(
                f'<span>{e(name)} <em>{change:+.2f}%</em></span>'
                for name, change in (st["best"], st["worst"])) + "</span>"
        return f'{st["avg"]:+.2f}%', note, st["label"], chart

    def power(en):
        zone, label, price, date = en["hi"]
        prices = [v[1] for v in en["zones"].values()]
        return (f'{price:.2f} NOK/kWh', f'Highest average · {label.split(" & ")[0]} ({zone})',
                day(date), g_bars(prices, "Daily mean prices from NO1 to NO5", prices.index(max(prices)),
                                  signed=min(prices) < 0))

    def bitcoin(bt):
        series = bt.get("month") or []
        url = SOURCES["btc_daily" if bt["source"] == "Alchemy daily close" else "btc"]
        slots["btc-source"] = f'<a class="hp-origin" href="{e(url)}">Bitcoin data ↗</a>'
        note = "Daily close in USD"
        graph = ""
        if len(series) > 1 and series[0][1] > 0:
            note = f'{(bt["close"] / series[0][1] - 1) * 100:+.1f}% since {day(series[0][0].isoformat())}'
            graph = g_line([v for _, v in series], "Bitcoin daily closes in US dollars")
        return f'${bt["close"]:,.0f}', note, day(bt["date"]) + " close", graph

    signal("stocks", markets)
    signal("energy", power)
    signal("btc", bitcoin)
    le = f.get("leivro")
    if le:
        slots["start-leivro"] = f'{fmt_int(le["total"])} source records · {e(day(le["date"]))}'

    # A fresh retrieval of an old session must never become today's lead.
    st, en = f.get("stocks"), f.get("energy")
    if st and st["date"] == today.isoformat() and st.get("retained",0) < st["n"]:
        up, down, flat = st["up"], st["down"], st["flat"]
        if up == down:
            title = f'Equal numbers of listings rose and fell across {st["n"]} tracked listings'
        else:
            title = f'{max(up, down)} of {st["n"]} tracked listings {"rose" if up > down else "fell"}'
        body = f'{st["big"]} moved at least 2% in either direction.'
        if st.get("retained"):
            body += f' Includes {st["retained"]} retained readings.'
        mover = st.get("vol")
        if mover and mover.get("name") and mover["rvol"] > 1:
            body += (f' {mover["name"]} moved {mover["changePct"]:+.2f}% on '
                     f'{mover["rvol"]:.1f}× its usual trading volume. The cause is unconfirmed.')
        caption, source = "Stockwatch · " + st["label"], SOURCES["signals"]
        chart = (f'<div class="hp-breadth" aria-hidden="true"><span class="up" style="flex:{up}"></span>'
                 f'<span class="flat" style="flex:{flat}"></span><span class="down" style="flex:{down}"></span></div>'
                 f'<div class="hp-key"><span>{up} up</span><span>{flat} flat</span><span>{down} down</span></div>')
    elif en and en["hi"][3] == en["lo"][3] == today.isoformat():
        high, low = en["hi"], en["lo"]
        title = f'Norway’s power price gap reached {high[2]-low[2]:.2f} NOK/kWh'
        body = (f'Daily averages ranged from {low[2]:.2f} in {low[0]} to {high[2]:.2f} in {high[0]}. '
                'These are day-ahead prices. Household bills also depend on grid fees and taxes.')
        caption, source = "Nord Pool via Nordl Energy · " + day(high[3]), SOURCES["energy"]
        chart = ""
    else:
        return slots
    slots["story"] = (f'<div class="hp-story-copy"><p class="nk-label">{e(caption)}</p>'
                      f'<h2>{e(title)}</h2><p>{e(body)}</p></div>'
                      f'<div class="hp-story-data">{chart}<a href="{e(source)}">View source data ↗</a></div>')
    return slots


def render(f, today=None, now=None):
    """f: dict of computed facts (missing keys = failed source). Returns {slot: html}."""
    now = now or dt.datetime.now(dt.timezone.utc)
    today = today or now.date()
    s = {}
    en, st, bt, se, le, nw = (f.get(k) for k in ("energy", "stocks", "btc", "sentinel", "leivro", "news"))

    s.update(overview(f, today))

    cards = []
    if en and en["ratio"]:
        cards.append(kpi("Nordic power, south vs north",
                         f'{en["hi"][2]:.2f} <small>vs</small> {en["lo"][2]:.2f}',
                         f'NOK/kWh on {day(en["date"])} in {en["hi"][0]} ({en["hi"][1]}) and {en["lo"][0]} ({en["lo"][1]}): '
                         f'about {en["ratio"]:.0f}× apart.',
                         f'Day-ahead mean · Nord Pool via hvakosterstrommen.no · {day(en["date"])}'))
    if en:
        k, fill, normal, vs = en["res_worst"]
        cards.append(kpi(f"Hydro reservoirs · {k}", f"{fill * 100:.1f}%",
                         f"full, against a {en['res_worst'][2] * 100:.1f}% normal for this week "
                         f"({vs * 100:+.1f} points).",
                         f"NVE · week {en['res_week']}, {en['res_year']}"))
    if st:
        bar = (f'<div class="hp-breadth" role="img" aria-label="{st["up"]} up, {st["down"]} down, {st["flat"]} flat">'
               f'<span style="flex:{st["up"]}" class="up"></span><span style="flex:{max(st["flat"], 0.0001)}" class="flat"></span>'
               f'<span style="flex:{st["down"]}" class="down"></span></div>')
        cards.append(kpi("European market breadth", f'{st["up"]} ▲ <small>·</small> {st["down"]} ▼',
                         f'of {st["n"]} listings with a dated close; {st["flat"]} unchanged.',
                         f'Stockwatch observations · {st["label"]}', bar))
    if bt:
        cards.append(kpi("Bitcoin, one year", f'{arrow(bt["yoy"])} {abs(bt["yoy"]):.0f}%',
                         f'${bt["close"]:,.0f} on {day(bt["date"])}; {abs(bt["from_peak"]):.0f}% below its '
                         f'{day(bt["peak_date"])} peak.',
                         f"Daily close · {bt['source']} · via Nordl Crypto",
                         spark_svg(bt["spark"], "Bitcoin weekly closes over the past year")))
    if cards:
        s["kpis"] = "".join(cards)

    leads = []
    if en:
        k, fill, normal, vs = en["res_worst"]
        b = en["res_best"]
        leads.append(("Energy", "Observed",
                      f"{k} reservoirs are {abs(vs) * 100:.0f} points below normal",
                      f"{k} is {fill * 100:.1f}% full against a {normal * 100:.1f}% normal; {b[0]} is "
                      f"{b[3] * 100:+.0f} points. The highest Norwegian daily mean was {en['hi'][2]:.2f} NOK/kWh "
                      f"in {en['hi'][0]}.",
                      "Inflow outlook and transmission limits between zones.",
                      f"NVE week {en['res_week']} · Nord Pool {day(en['date'])}",
                      "https://energy.nordl.dev/"))
    if st and st["vol"]:
        c = st["vol"]
        leads.append(("Markets", "Cause unverified",
                      f"{c['name']} moved {c['changePct']:+.2f}% on {c['rvol']:.1f}× usual volume",
                      f"{c['ticker']} on {c['exchange']}. The largest volume spike among moves of 2% or more.",
                      "Whether an issuer filing or news explains it.",
                      f"Stockwatch · {st['label']}",
                      "https://stocks.nordl.dev/"))
    if se:
        r = se["latest"]
        leads.append(("Legal risk", "Official record",
                      f"Latest documented case: {r['name']}",
                      f"{r.get('status', '')} · {r.get('category', '')} · {r.get('region', '')}. "
                      f"{se['top_region'][1]} of {se['n']} documented cases involve {se['top_region'][0]}.",
                      "Coverage is mostly US Justice Department announcements so far.",
                      f"Nordl Sentinel · {day(r['date'])}",
                      "https://sentinel.nordl.dev/"))
    if leads:
        s["leads"] = "".join(
            f'<article class="nk-card hp-lead"><div class="hp-chips"><span class="nk-chip">{e(a)}</span>'
            f'<span class="nk-chip nk-chip--state">{e(b)}</span></div><h3>{e(c)}</h3><p>{e(d)}</p>'
            f'<p class="hp-check"><strong>Still to check:</strong> {e(x)}</p>'
            f'<p class="nk-source">{e(src)}</p><a class="hp-more" href="{e(url)}">Open the evidence →</a></article>'
            for a, b, c, d, x, src, url in leads)

    if st:
        s["plat-stocks"] = metric(f'{st["up"]} ▲ {st["down"]} ▼', f'{st["n"]} listings · {st["label"]}')
        try:
            s["fresh-stocks"] = activity_badge(utc_stamp(st["updated"], now).isoformat(), today, "Scan")
        except ValueError:
            s["fresh-stocks"] = freshness(st["date"], today)
    if en and len(en.get("all", {})) >= 5:
        s["map"] = map_html(en)
    if en:
        big = f'{en["ratio"]:.0f}× spread' if en["ratio"] else f'{en["hi"][2]:.2f} NOK/kWh'
        s["plat-energy"] = metric(big, f'{en["hi"][0]} vs {en["lo"][0]} power price · {day(en["date"])}')
        s["fresh-energy"] = freshness(en["date"], today)
    if le:
        s["plat-leivro"] = metric(fmt_int(le["total"]), f'source records · checked {day(le["date"])}')
        s["fresh-leivro"] = freshness(le["date"], today)
    if se:
        s["plat-sentinel"] = metric(f'{se["n"]} cases', f'latest {day(se["latest"]["date"])} · {se["enf"]} enforcement records')
        s["fresh-sentinel"] = (activity_badge(se["lists"]["checked"], today, "Lists")
                               if se.get("lists") else freshness(se["latest"]["date"], today, archive=True))
    if bt:
        s["plat-crypto"] = metric(f'${bt["close"]:,.0f}', f'Bitcoin · {day(bt["date"])} close · {bt["yoy"]:+.0f}% in a year')
        s["fresh-crypto"] = freshness(bt["date"], today, daily_close=True)

    ds = []
    if en:
        ds.append(("Energy", "Nordic power prices and hydro reservoirs",
                   f"9 price zones hourly · 5 reservoir zones weekly vs 31-year normal",
                   f"Updated {day(en['date'])}", "https://energy.nordl.dev/"))
    if st:
        ds.append(("Markets", "European listing observations",
                   f"{st['n']} dated closes on the latest session · sector and venue tags",
                   st["label"], "https://stocks.nordl.dev/stocks.html"))
    if nw:
        ds.append(("Markets", "Issuer news and filings archive",
                   f"{fmt_int(nw['articles'])} articles with issuer, date and original link",
                   "Live count from the research archive", "https://stocks.nordl.dev/news.html"))
    if le:
        ds.append(("Products", "Product compatibility and certification",
                   f"{fmt_int(le['total'])} records · " + ", ".join(b['title'].split(' — ')[0] for b in le["big"]),
                   f"Checked {day(le['date'])}", "https://leivro.com/datasets/"))
    if bt:
        ds.append(("Digital assets", "Bitcoin daily history",
                   f"{fmt_int(bt['rows'])} daily closes since {bt['first'][:4]}",
                   f"Last close {day(bt['date'])}", "https://crypto.nordl.dev/"))
    if se:
        ds.append(("Legal risk", "Corporate enforcement cases",
                   f"{se['n']} cases · {se['enf']} enforcement records · {se['orgs']} organisations",
                   "Each linked to the official announcement", "https://sentinel.nordl.dev/"))
    if ds:
        s["datasets"] = "".join(
            f'<a class="hp-dataset" href="{e(u)}"><span class="nk-label">{e(a)}</span><strong>{e(b)}</strong>'
            f'<span>{e(c)}</span><span class="nk-source">{e(d)}</span></a>' for a, b, c, d, u in ds)
    s.update(render_tiles(f, today, now))
    return s


# ------------------------------------------------------------- live tiles (under the globe)
# One tile per platform or project: one number, a one-line sentence, source + date, a small graph and the
# freshness dot. Every figure comes from that site's own published file; a source that cannot be read gets an
# explicit "Unavailable" tile carrying the build date, never an older or guessed figure.

TILES = ["stocks", "energy", "crypto", "sentinel", "leivro", "map", "trader", "wickerwood"]
TILE_NAMES = {"stocks": "Stockwatch's signals file", "energy": "Nordl Energy's data file",
              "crypto": "Nordl Crypto's Bitcoin history", "sentinel": "Sentinel's case archive",
              "leivro": "Leivro's data-health file", "map": "the Stockwatch company directory",
              "trader": "Trader's published state", "wickerwood": "the Wickerwood site"}
# European exchange cities (lon, lat) for the Stockwatch mini map; venues elsewhere are counted, not drawn.
VENUES = {"Oslo": (10.75, 59.91), "Stockholm": (18.07, 59.33), "Copenhagen": (12.57, 55.68),
          "Helsinki": (24.94, 60.17), "Iceland": (-21.94, 64.15), "XETRA": (8.68, 50.11), "Frankfurt": (8.68, 50.11),
          "Paris": (2.35, 48.86), "Amsterdam": (4.9, 52.37), "Brussels": (4.35, 50.85), "Lisbon": (-9.14, 38.72),
          "Milan": (9.19, 45.46), "MCE": (-3.7, 40.42), "Vienna": (16.37, 48.21), "Prague": (14.42, 50.08),
          "Warsaw": (21.01, 52.23), "LSE": (-0.13, 51.51), "Irish": (-6.26, 53.35), "Swiss": (8.54, 47.37)}


def _pct(x, digits=1):
    return f"{0:.{digits}f}%" if round(x, digits) == 0 else f"{x:+.{digits}f}%"


def g_line(values, label, mark=None):
    """Sparkline with a soft area and a pulsing dot on `mark` (default: the last point)."""
    lo, hi = min(values), max(values)
    span = (hi - lo) or 1
    n = max(1, len(values) - 1)
    pts = [(i / n * 100, 30 - (v - lo) / span * 26 - 1) for i, v in enumerate(values)]
    line = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    mx, my = pts[len(pts) - 1 if mark is None else mark]
    return (f'<span class="hp-tile-graph" role="img" aria-label="{e(label)}">'
            f'<svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">'
            f'<path class="area" d="M0,32 L{line.replace(" ", " L")} L100,32 Z"/>'
            f'<polyline pathLength="1" points="{line}" vector-effect="non-scaling-stroke"/></svg>'
            f'<i class="hp-tile-pulse" style="left:{mx:.1f}%;top:{my / 32 * 100:.1f}%"></i></span>')


def g_bars(values, label, hot=None, signed=False):
    """Small bar chart; `hot` = index drawn in the accent colour; signed bars grow from a middle zero line."""
    n = len(values)
    w = 100 / n
    top = max(abs(v) for v in values) or 1
    bars = []
    for i, v in enumerate(values):
        h = abs(v) / top * (14 if signed else 28)
        y = (16 - h if v >= 0 else 16) if signed else 30 - h
        cls = ("pos" if v >= 0 else "neg") if signed else ("hot" if i == hot else "")
        bars.append(f'<rect class="{cls}" x="{i * w + w * 0.18:.1f}" y="{y:.1f}" width="{w * 0.64:.1f}" '
                    f'height="{max(h, 0.6):.1f}" style="--i:{i}"/>')
    zero = '<line x1="0" x2="100" y1="16" y2="16"/>' if signed else ""
    return (f'<span class="hp-tile-graph is-bars" role="img" aria-label="{e(label)}">'
            f'<svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">{zero}{"".join(bars)}</svg></span>')


def g_venues(venues):
    """Mini map of European exchanges: dot size = listings with a dated close, colour = average move."""
    def xy(lon, lat):
        return (lon + 24) / 54 * 100, (67 - lat) / 30 * 60
    drawn = {k: v for k, v in venues.items() if k in VENUES}
    if not drawn:
        return '<span class="hp-tile-graph is-empty" aria-hidden="true"></span>'
    hot = max((k for k in drawn if drawn[k][0] >= 3), key=lambda k: abs(drawn[k][1]), default=None)
    grid = "".join(f'<line x1="0" x2="100" y1="{y}" y2="{y}"/>' for y in (12, 24, 36, 48)) + \
           "".join(f'<line y1="0" y2="60" x1="{x}" x2="{x}"/>' for x in (20, 40, 60, 80))
    dots = []
    for k, (n, avg) in sorted(drawn.items(), key=lambda kv: -kv[1][0]):
        x, y = xy(*VENUES[k])
        cls = ("up" if avg > 0.05 else "down" if avg < -0.05 else "flat") + (" is-hot" if k == hot else "")
        dots.append(f'<circle class="{cls}" cx="{x:.1f}" cy="{y:.1f}" r="{1.6 + n ** 0.5 * 0.75:.1f}">'
                    f'<title>{e(k)}: {n} listings, average {avg:+.2f}%</title></circle>')
    label = "European exchanges by average move: " + "; ".join(
        f"{k} {avg:+.1f}% ({n})" for k, (n, avg) in sorted(drawn.items(), key=lambda kv: -kv[1][0])[:6])
    return (f'<span class="hp-tile-graph is-map" role="img" aria-label="{e(label)}">'
            f'<svg viewBox="0 0 100 60" preserveAspectRatio="xMidYMid meet" aria-hidden="true">'
            f'<g class="grid">{grid}</g>{"".join(dots)}</svg></span>')


def tile(fresh, value, unit, graph, line, source, state="live"):
    return (f'<span class="hp-tile-fresh">{fresh}</span>'
            f'<span class="hp-tile-value" data-state="{state}">{value}</span>'
            f'<span class="hp-tile-unit">{e(unit)}</span>{graph}'
            f'<span class="hp-tile-line">{e(line)}</span><span class="hp-tile-src">{e(source)}</span>')


def tile_unavailable(key, today):
    return tile("", "Unavailable", "no figure shown",
                '<span class="hp-tile-graph is-empty" aria-hidden="true"></span>',
                f"{TILE_NAMES[key][0].upper()}{TILE_NAMES[key][1:]} could not be read when this page was built "
                f"on {day(today.isoformat())}, so no figure is shown.",
                "Open the page for its own dated figures", state="unavailable")


def energy_tile(en, now, today):
    h = en["hourly"]
    d, i = price_at(h, now)
    vals = d["local"]
    if i is None:
        value, unit = f"{sum(vals) / len(vals):.2f}", f"{h['currency']}/kWh day-ahead mean, {day(d['date'])}"
    else:
        value, unit = f"{vals[i]:.2f}", f"{h['currency']}/kWh at {d['labels'][i]}, {day(d['date'])}"
    cheap = d["labels"][vals.index(min(vals))]
    res = en.get("res_national")
    tail = (f" Norway's reservoirs are {num(res['fill']) * 100:.1f}% full (NVE week {en['res_week']})."
            if res and "fill" in res else "")
    line = f"{h['zone']} {h['label']}: {min(vals):.2f}–{max(vals):.2f} on {day(d['date'])}, cheapest at {cheap}.{tail}"
    badge = (freshness(d["date"], today) if i is not None
             else activity_badge(d["date"], today, "Mean"))
    return tile(badge, value, unit,
                g_line(vals, f"Hourly day-ahead price in {h['zone']}, {day(d['date'])}", i),
                line, "Nord Pool day-ahead via hvakosterstrommen.no · NVE")


def render_tiles(f, today, now):
    out = {}
    last_good = {k: v for k, v in (f.get("_last_good") or {}).items() if k not in f}
    f = dict(f, **{k: v["facts"] for k, v in last_good.items()})
    st, en, bt, se, le, rg, tr, ww = (f.get(k) for k in ("stocks", "energy", "btc", "sentinel", "leivro",
                                                          "registry", "trader", "wickerwood"))
    if st:
        try:
            scan = utc_stamp(st["updated"], now)
            badge = activity_badge(scan.isoformat(), today, "Scan")
            scan_text = "Scan " + day(scan.isoformat()) + scan.strftime(" · %H:%M UTC")
        except ValueError:
            badge = freshness(st["date"], today)
            scan_text = "Scan time unavailable"
        out["stocks"] = tile(badge, fmt_int(st["big"]), "listings moved 2% or more",
                             g_venues(st["venues"]),
                             f"Average move {st['avg']:+.2f}% across {st['n']} listings at the {st['label']}: "
                             f"{st['up']} up, {st['down']} down.",
                             scan_text)
    if en and en.get("hourly"):
        out["energy"] = energy_tile(en, now, today)
    if bt and len(bt.get("month") or []) >= 5:
        m = bt["month"]
        chg = (m[-1][1] / m[0][1] - 1) * 100
        out["crypto"] = tile(freshness(bt["date"], today, daily_close=True), f"${bt['close']:,.0f}",
                             f"Bitcoin daily close, {day(bt['date'])}",
                             g_line([p[1] for p in m], "Bitcoin daily closes over the last 30 days"),
                             f"{arrow(chg)} {abs(chg):.1f}% since {day(m[0][0].isoformat())}; {abs(bt['from_peak']):.0f}% below the "
                             f"{day(bt['peak_date'])} peak.", f"{bt['source']} · via Nordl Crypto")
    if se:
        ys = dict(se["years"])
        span = list(range(min(ys), max(ys) + 1))
        out["sentinel"] = tile(freshness(se["latest"]["date"], today, archive=True), fmt_int(se["n"]),
                               "documented enforcement cases",
                               g_bars([ys.get(y, 0) for y in span], f"Cases per year, {span[0]} to {span[-1]}",
                                      hot=len(span) - 1),
                               f"Latest: {se['latest']['name']}, {day(se['latest']['date'])}.",
                               "Official announcements · Nordl Sentinel archive")
        if se.get("lists"):
            meta = se["lists"]
            when = meta["checked"]
            out["sentinel"] = tile(activity_badge(when, today, "Lists"), "4", "sanctions lists monitored",
                                   g_bars(meta["counts"], "Records per list, including overlapping entries"),
                                   f"{se['n']} enforcement cases in the archive. Latest case {day(se['latest']['date'])}.",
                                   f"Oldest list check · {day(when)} · {when[11:16]} UTC")
    if le:
        top = le["top"]
        out["leivro"] = tile(activity_badge(le["date"], today, "Report"), fmt_int(le["total"]), "records in the catalogue",
                             g_bars([s["records"] for s in top], "Records in the largest sources: " + "; ".join(
                                 f"{s['title']} {s['records']}" for s in top), hot=0),
                             f"{le['fresh']} of {le['sources']} sources fresh or reviewed; largest: "
                             f"{top[0]['title'].split(' — ')[0]}.", f"Coverage report · {day(le['date'])} {le['date'][11:16]} UTC")
    if rg:
        # The registry has a reconciled count but no time series or source timestamp.
        # Label the observation date, not an invented source publication date.
        observed = last_good.get("registry", {}).get("read_at", today.isoformat())
        observed_day = dt.date.fromisoformat(str(observed)[:10])
        marker = (f'<span class="nk-fresh" data-fresh="archive"><span class="nk-dot"></span>'
                  f'Read {e(day(observed_day.isoformat()))}</span>')
        out["map"] = tile(marker, fmt_int(rg["total"]), "Listed and unlisted companies worldwide",
                          '<span class="hp-tile-graph is-empty" aria-hidden="true"></span>',
                          "Explore the intelligence map →", "Source · Stockwatch company directory")
        if rg.get("research"):
            stats = rg["research"]
            stamp = stats["stamp"]
            if "stocks" in out and "stocks" not in last_good and "registry" not in last_good:
                search_text = f"{stats['searches']} listings checked for news · {day(stamp)}"
                out["stocks"] = out["stocks"].replace('<span class="hp-tile-src">',
                    '<span class="hp-tile-src"><span class="hp-news-scan">' + e(search_text) + '</span>', 1)
            out["map"] = tile(activity_badge(stamp, today, "Index"), fmt_int(rg["total"]),
                              f"{rg['listed']} listed · {rg['unlisted']} unlisted",
                              g_bars([rg["listed"], rg["unlisted"]], "Listed and unlisted company counts").replace(
                                  '<span ', f'<span data-directory="{e(rg["hash"])}" data-total="{rg["total"]}" '
                                  f'data-generation="{rg["generation"]}" data-reading="{int(dt.datetime.fromisoformat(stamp).timestamp()*1000)}" ', 1),
                              f"Research attempted for {stats['attempts']} companies on {day(stamp)}. "
                              f"{stats['news']} tickers with news references in 7 days.",
                              f"News index · {day(stamp)} {stamp[11:16]} UTC")
    if tr:
        out["trader"] = tile(freshness(tr["date"], today), _pct(tr["strategy"]), "paper strategy return",
                             g_bars([tr["strategy"], tr["basket"]], f"Strategy {_pct(tr['strategy'])}, "
                                    f"buy-and-hold basket {_pct(tr['basket'])}", signed=True),
                             f"Buy-and-hold basket {_pct(tr['basket'])} over the same {tr['days']:.0f} days. "
                             "Paper desk paused; this is its last published state.",
                             f"Trader published state · {day(tr['date'])}")
    if ww:
        when = ww["changed"] or today.isoformat()
        out["wickerwood"] = tile(freshness(when, today), "Online", "at the last site check",
                                 '<span class="hp-tile-graph is-empty" aria-hidden="true"></span>',
                                 "Folk-horror village defence game by Loti Studios"
                                 + (f"; site last changed {day(ww['changed'])}." if ww["changed"] else "."),
                                 f"loti.nordl.dev · checked {day(today.isoformat())}", state="status")
    for key, lg in last_good.items():  # honest last-good: the tile says the figure is from an earlier read
        k = FACT_TILE.get(key)
        if out.get(k):
            out[k] = re.sub(r'<span class="hp-tile-fresh">.*?(?=<span class="hp-tile-value")',
                            '<span class="hp-tile-fresh"><span class="nk-fresh" data-fresh="old">Last good</span></span>',
                            out[k], count=1)
            out[k] = out[k].replace('<span class="hp-tile-line">', '<span class="hp-tile-line">'
                                    f'Last good read {e(day(lg["read_at"]))}; the source could not be read at this '
                                    'build. ', 1).replace('data-state="live"', 'data-state="last-good"', 1)
    return {f"tile-{k}": out.get(k) or tile_unavailable(k, today) for k in TILES}


# ------------------------------------------------------------- last good read
# Facts that were read successfully are published with the site (data/home-pulse-last-good.json). When a source
# cannot be read at a later build, its tile may show the previous facts for up to LAST_GOOD_DAYS, saying so, and
# with the figure's own date; after that the tile is "Unavailable".

LAST_GOOD_URL = "https://nordl.dev/data/home-pulse-last-good.json"
LAST_GOOD_PATH = "data/home-pulse-last-good.json"
LAST_GOOD_DAYS = 3
FACT_TILE = {"stocks": "stocks", "energy": "energy", "btc": "crypto", "sentinel": "sentinel", "leivro": "leivro",
             "registry": "map", "trader": "trader"}


def _jsonable(x):
    if isinstance(x, (dt.date, dt.datetime)):
        return x.isoformat()
    raise TypeError(type(x).__name__)


def last_good_doc(facts, previous, now):
    """Merge this build's facts over the previous file: {schema, sources: {key: {read_at, facts}}}."""
    sources = dict((previous or {}).get("sources") or {})
    for key in FACT_TILE:
        if key in facts:
            sources[key] = {"read_at": now.isoformat(timespec="seconds"), "facts": facts[key]}
    return {"schema": 1, "generated": now.isoformat(timespec="seconds"), "sources": sources}


def load_last_good(doc, now):
    """{key: {read_at, facts}} for entries read within LAST_GOOD_DAYS; bad entries are ignored."""
    out = {}
    if not isinstance(doc, dict) or doc.get("schema") != 1:
        return out
    for key, v in (doc.get("sources") or {}).items():
        try:
            if key not in FACT_TILE or not isinstance(v.get("facts"), dict):
                continue
            read_at = dt.datetime.fromisoformat(v["read_at"])
            if not dt.timedelta(0) <= now - read_at <= dt.timedelta(days=LAST_GOOD_DAYS):
                continue
            facts = dict(v["facts"])
            if key == "registry" and (facts.get("metric") != "companies-v1"
                                      or type(facts.get("total")) is not int or facts["total"] <= 0):
                continue  # Never fall back to the old listing/admission count.
            if key == "btc":
                facts["month"] = [(dt.date.fromisoformat(d), num(c)) for d, c in facts.get("month") or []]
            out[key] = {"read_at": v["read_at"], "facts": facts}
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return out


def apply(page, slots, stamp):
    def sub(m):
        key = m.group(1)
        return f"<!--P:{key}-->{slots[key]}<!--/P:{key}-->" if key in slots else m.group(0)
    page = re.sub(r"<!--P:([a-z-]+)-->.*?<!--/P:\1-->", sub, page, flags=re.S)
    return page.replace("<!--P:stamp-->Not yet built<!--/P:stamp-->",
                        f"<!--P:stamp-->Figures updated {e(stamp)}<!--/P:stamp-->")


def optional_daily(getter):
    """Daily closes are an extension: if they cannot be read, Maketo alone is used."""
    try:
        return daily_closes(getter(SOURCES["btc_daily"]))
    except Exception:
        return None


def collect(getter=fetch, checker=None):
    """Read every source; `checker` (default: a live HEAD request, only when `getter` is the live fetch) checks
    the sites that publish no data file."""
    checker = checker or (site_check if getter is fetch else None)
    facts, errors = {}, {}
    plan = [("energy", "energy", lambda t: energy_facts(json.loads(t))),
            ("stocks", "signals", lambda t: stocks_facts(json.loads(t))),
            ("news", "news", lambda t: news_facts(json.loads(t))),
            ("btc", "btc", lambda t: btc_facts(t, optional_daily(getter))),
            ("sentinel", "sentinel", lambda t: sentinel_facts(json.loads(t))),
            ("leivro", "leivro", lambda t: leivro_facts(json.loads(t))),
            ("registry", "registry", lambda t: registry_facts(json.loads(t))),
            ("trader", "trader", lambda t: trader_facts(json.loads(t)))]
    for key, src, fn in plan:
        try:
            facts[key] = fn(getter(SOURCES[src]))
        except Exception as ex:  # one failed source must not hide the others
            errors[key] = type(ex).__name__
    try:  # Wickerwood publishes no data file: the tile reports whether the site answers and when it last changed
        if checker is None:
            raise LookupError("no site checker")
        facts["wickerwood"] = site_facts(checker(SOURCES["wickerwood"]))
    except Exception as ex:
        errors["wickerwood"] = type(ex).__name__
    # Optional public metadata must never suppress a valid underlying figure.
    now = dt.datetime.now(dt.timezone.utc)
    for key, source in [("registry", "research"), ("sentinel", "lists")]:
        if key not in facts:
            continue
        try:
            raw = json.loads(getter(SOURCES[source]))
            facts[key][source] = (research_facts(raw, facts[key], now) if key == "registry"
                                  else list_facts(raw, now))
        except (ValueError, KeyError, TypeError, OSError, AttributeError, OverflowError):
            continue
    return facts, errors


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--site", type=Path, required=True, help="staged site folder containing index.html")
    a = p.parse_args(argv)
    facts, errors = collect()
    now = dt.datetime.now(dt.timezone.utc)
    try:
        previous = json.loads(fetch(LAST_GOOD_URL))
    except Exception:
        previous = None
    last_good = load_last_good(previous, now)
    used = sorted(k for k in last_good if k in errors)
    index = a.site / "index.html"
    try:
        out = a.site / LAST_GOOD_PATH
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(last_good_doc(facts, previous, now), default=_jsonable, separators=(",", ":")),
                       encoding="utf-8")
    except Exception as ex:
        print(f"::warning::Last-good file not written ({type(ex).__name__}).")
    try:
        slots = render(dict(facts, _last_good=last_good), now=now)
        stamp = day(now.isoformat()) + now.strftime(" · %H:%M UTC")
        index.write_text(apply(index.read_text(encoding="utf-8"), slots, stamp), encoding="utf-8")
    except Exception as ex:  # keep the committed fallbacks rather than block the deploy
        print(f"::warning::Homepage figures not rendered ({type(ex).__name__}); fallbacks kept.")
        return 0
    print(json.dumps({"rendered": sorted(slots), "failedSources": errors, "lastGoodUsed": used}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
