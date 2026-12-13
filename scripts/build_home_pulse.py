"""Render the homepage's live figures at build time.

Reads only public, already-published files from the Nordl platforms, computes a
few dated observations and writes them into the staged index.html between
<!--P:slot--> ... <!--/P:slot--> markers. Every slot keeps its committed
fallback ("unavailable") when its source cannot be read or validated, so a
failed source never shows an old figure as current. No credentials, no
databases, no new schedules: it runs inside the existing Pages build.
"""
import argparse
import csv
import datetime as dt
import html
import io
import json
import re
import sys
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
}
MAX_BYTES = 6_000_000
UA = "nordl-home-build/1 (+https://nordl.dev/)"
e = html.escape


def fetch(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read(MAX_BYTES + 1)
    if len(body) > MAX_BYTES:
        raise ValueError("response too large")
    return body.decode("utf-8")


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
    }
    return out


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
            cls = "hp-zone" + (" is-light" if t < 0.45 else "") + (" is-peak" if k == peak else "")
            cells.append(f'<span class="{cls}" style="background:{colour}" title="{e(label)}">'
                         f'<b>{e(k)}</b><span>{v:.2f}</span></span>')
    rows = "".join(f"<tr><th scope=\"row\">{e(k)} {e(zones[k][0])}</th><td>{zones[k][2]:.2f} {e(zones[k][1])}/kWh</td></tr>"
                   for k in sorted(zones))
    return (f'<div class="hp-map-head"><figcaption id="map-title" class="nk-label">Nordic power today</figcaption>'
            f'<span class="nk-fresh" data-fresh="fresh"><span class="nk-dot"></span>{e(day(en["date"]))}</span></div>'
            f'<div class="hp-map-grid" role="img" aria-label="Day-ahead mean price by bidding zone; '
            f'{e(peak)} is the most expensive Norwegian zone">{"".join(cells)}</div>'
            f'<div class="hp-map-scale"><span class="nk-source">cheap</span><i></i><span class="nk-source">expensive</span></div>'
            f'<table class="hp-sr"><caption>Day-ahead mean price by zone, {e(day(en["date"]))}</caption>{rows}</table>'
            f'<p class="nk-source">Day-ahead mean · NOK/kWh (NO), SEK/kWh (SE) · Nord Pool via hvakosterstrommen.no</p>')


def stocks_facts(data):
    cmp_date = data["marketComparisonDate"]
    rows = [c for c in data["companies"]
            if c.get("date") == cmp_date and c.get("priceStatus") == "reported"
            and isinstance(c.get("changePct"), (int, float)) and not isinstance(c.get("changePct"), bool)]
    if len(rows) < 20:
        raise ValueError("too few dated closes")
    up = sum(1 for c in rows if c["changePct"] > 0)
    down = sum(1 for c in rows if c["changePct"] < 0)
    flat = len(rows) - up - down
    movers = [c for c in rows if isinstance(c.get("rvol"), (int, float)) and abs(c["changePct"]) >= 2]
    vol = max(movers, key=lambda c: c["rvol"]) if movers else None
    sectors = {}
    for c in rows:
        sectors.setdefault(c.get("sector") or "Unclassified", []).append(c["changePct"])
    avg = {k: sum(v) / len(v) for k, v in sectors.items() if len(v) >= 5}
    best = max(avg.items(), key=lambda kv: kv[1]) if avg else None
    worst = min(avg.items(), key=lambda kv: kv[1]) if avg else None
    # "updated" = the hourly scan that produced these figures; markets close on weekends and holidays,
    # so the menu shows when Stockwatch last refreshed, while the figures stay labelled with their close.
    return {"date": cmp_date, "updated": data.get("generated") or cmp_date, "n": len(rows), "up": up,
            "down": down, "flat": flat, "vol": vol, "best": best, "worst": worst}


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
            "spark": spark, "rows": len(pts), "first": pts[0][0].isoformat(), "source": source}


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
            "orgs": len(data.get("organizations") or []), "enf": len(data.get("financialEnforcement") or [])}


def leivro_facts(data):
    src = data["sources"]
    total = sum(int(s["records"]) for s in src if isinstance(s.get("records"), int))
    fresh = sum(1 for s in src if s.get("status") in ("fresh", "reviewed"))
    big = sorted((s for s in src if isinstance(s.get("records"), int)), key=lambda s: -s["records"])[:2]
    return {"total": total, "sources": len(src), "fresh": fresh, "date": data["generated_at_utc"], "big": big}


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


def freshness(iso, today, archive=False):
    """Menu dot: fresh = newest data within 3 days, old = older (still dated), archive = not a live feed."""
    if archive:
        return '<span class="nk-fresh" data-fresh="archive"><span class="nk-dot"></span>archive</span>'
    d = dt.date.fromisoformat(str(iso)[:10])
    age = (today - d).days
    state = "fresh" if age <= 3 else "old"
    label = "today" if age <= 0 else f"{d.day} {d.strftime('%b')}"
    return f'<span class="nk-fresh" data-fresh="{state}"><span class="nk-dot"></span>{e(label)}</span>'


def arrow(x):
    return "▲" if x > 0 else ("▼" if x < 0 else "•")


def render(f, today=None):
    """f: dict of computed facts (missing keys = failed source). Returns {slot: html}."""
    today = today or dt.datetime.now(dt.timezone.utc).date()
    s = {}
    en, st, bt, se, le, nw = (f.get(k) for k in ("energy", "stocks", "btc", "sentinel", "leivro", "news"))

    cards = []
    if en and en["ratio"]:
        cards.append(kpi("Nordic power, south vs north",
                         f'{en["hi"][2]:.2f} <small>vs</small> {en["lo"][2]:.2f}',
                         f'NOK/kWh today in {en["hi"][0]} ({en["hi"][1]}) and {en["lo"][0]} ({en["lo"][1]}): '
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
                         f'Stockwatch observations · {day(st["date"])} close', bar))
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
                      f"{b[3] * 100:+.0f} points. Today's highest Norwegian price is {en['hi'][2]:.2f} NOK/kWh "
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
                      f"Stockwatch · {day(st['date'])} close",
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
        s["plat-stocks"] = metric(f'{st["up"]} ▲ {st["down"]} ▼', f'{st["n"]} listings · {day(st["date"])} close')
        s["fresh-stocks"] = freshness(st["updated"], today)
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
        s["fresh-sentinel"] = freshness(se["latest"]["date"], today, archive=True)
    if bt:
        s["plat-crypto"] = metric(f'${bt["close"]:,.0f}', f'Bitcoin · {day(bt["date"])} close · {bt["yoy"]:+.0f}% in a year')
        s["fresh-crypto"] = freshness(bt["date"], today)

    ds = []
    if en:
        ds.append(("Energy", "Nordic power prices and hydro reservoirs",
                   f"9 price zones hourly · 5 reservoir zones weekly vs 31-year normal",
                   f"Updated {day(en['date'])}", "https://energy.nordl.dev/"))
    if st:
        ds.append(("Markets", "European listing observations",
                   f"{st['n']} dated closes on the latest session · sector and venue tags",
                   f"{day(st['date'])} close", "https://stocks.nordl.dev/stocks.html"))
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
    return s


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


def collect(getter=fetch):
    facts, errors = {}, {}
    plan = [("energy", "energy", lambda t: energy_facts(json.loads(t))),
            ("stocks", "signals", lambda t: stocks_facts(json.loads(t))),
            ("news", "news", lambda t: news_facts(json.loads(t))),
            ("btc", "btc", lambda t: btc_facts(t, optional_daily(getter))),
            ("sentinel", "sentinel", lambda t: sentinel_facts(json.loads(t))),
            ("leivro", "leivro", lambda t: leivro_facts(json.loads(t)))]
    for key, src, fn in plan:
        try:
            facts[key] = fn(getter(SOURCES[src]))
        except Exception as ex:  # one failed source must not hide the others
            errors[key] = type(ex).__name__
    return facts, errors


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--site", type=Path, required=True, help="staged site folder containing index.html")
    a = p.parse_args(argv)
    facts, errors = collect()
    index = a.site / "index.html"
    try:
        slots = render(facts)
        stamp = day(dt.datetime.now(dt.timezone.utc).isoformat()) + " (UTC)"
        index.write_text(apply(index.read_text(encoding="utf-8"), slots, stamp), encoding="utf-8")
    except Exception as ex:  # keep the committed fallbacks rather than block the deploy
        print(f"::warning::Homepage figures not rendered ({type(ex).__name__}); fallbacks kept.")
        return 0
    print(json.dumps({"rendered": sorted(slots), "failedSources": errors}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
