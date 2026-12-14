"""Nordl intelligence engine v1: what actually changed since the last edition.

Reads only data the Nordl sites already publish (Stockwatch signals and economic feeds, Energy snapshot),
detects material changes with fixed rules, ranks them, and drops anything an earlier edition already
reported. No AI, no investment advice, nothing invented: a missing source only removes its findings and is
listed as a gap.

Workplan: nordl-platform docs/SYSTEM-DATA-AND-INTERFACE-WORKPLAN.md, section 10.
"""
import argparse
import json
import math
import statistics
import sys
import urllib.request
from datetime import date, datetime, timezone
from email.utils import parsedate_to_datetime
from html import escape

SOURCES = {
    "signals": "https://stocks.nordl.dev/data/signals.json",
    "econ": "https://stocks.nordl.dev/data/economic-feeds.json",
    "energy": "https://energy.nordl.dev/data/energy.json",
}
PREVIOUS = "https://nordl.dev/intelligence/findings.json"
LIMITS = {"signals": 8_000_000, "econ": 4_000_000, "energy": 8_000_000, "previous": 1_000_000}

# Thresholds (kept here so the page can state them).
STOCK_SIGMA = 2.5          # excess move vs market, in the company's own standard deviations
STOCK_SIGMA_ALONE = 3.0    # qualifies without the volume condition
STOCK_RVOL = 1.5           # relative volume for the 2.5σ case
SECTOR_MIN = 5             # companies per sector
SECTOR_SPREAD = 1.5        # percentage points between best and worst sector median
ECON_SIGMA_DAILY = 2.0
ECON_SIGMA_MONTHLY = 1.5
POWER_JUMP = 0.25          # day-ahead mean, tomorrow vs today
POWER_MIN_ABS = 0.15       # local currency per kWh
RESERVOIR_GAP = -0.10      # 10 percentage points below seasonal normal
GAS_DRAW = -0.30           # percentage points in one day, EU storage
PER_DOMAIN = 3
TOP = 8

STOCKWATCH = "https://stocks.nordl.dev/"
ENERGY = "https://energy.nordl.dev/"


def fetch_json(url, limit):
    req = urllib.request.Request(url, headers={"User-Agent": "Nordl intelligence engine (+https://nordl.dev/intelligence/)",
                                               "Accept-Encoding": "identity", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(req, timeout=30) as r:
        if r.status != 200:
            raise ValueError("HTTP status")
        raw = r.read(limit + 1)
    if not 0 < len(raw) <= limit:
        raise ValueError("size")
    return json.loads(raw)


def num(x):
    return type(x) in (int, float) and math.isfinite(x)


def finding(fid, domain, observed, title, fact, score, sources, context=None, entities=()):
    return {"id": fid, "domain": domain, "observed": observed, "title": title, "fact": fact,
            "context": context, "score": round(float(score), 3), "sources": sources, "entities": list(entities)}


def clean(text):
    """Collapse whitespace and drop invisible characters from source headlines."""
    if not isinstance(text, str):
        return None
    text = "".join(ch for ch in text if ch not in "\u200b\u200c\u200d\u2060\ufeff")
    return " ".join(text.split()) or None


def robust_sd(values):
    """Spread of typical moves: median absolute deviation, so one old spike does not hide new ones."""
    med = statistics.median(values)
    mad = statistics.median(abs(v - med) for v in values) * 1.4826
    return mad or statistics.pstdev(values)


def pub_date(value):
    """Date (UTC) of an ISO or RFC 2822 timestamp, or None."""
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).date().isoformat()
    except ValueError:
        pass
    try:
        return parsedate_to_datetime(value).astimezone(timezone.utc).date().isoformat()
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- Stockwatch

def stock_findings(sig):
    session = sig.get("marketComparisonDate")
    if not isinstance(session, str):
        return [], ["Stockwatch scan names no completed session."]
    market = sig.get("marketPct")
    rows = [c for c in sig.get("companies") or [] if c.get("date") == session and c.get("priceStatus") == "reported"
            and not c.get("thin") and num(c.get("changePct"))]
    alerts = sig.get("alerts") or []
    out, used_alerts = [], set()

    def same_day_story(c):
        # Only issuer disclosures and news Stockwatch rated highly material (3); level-2 news is mostly brand chatter.
        cands = [a for a in alerts if a.get("ticker") == c["ticker"] and pub_date(a.get("published")) == session
                 and (a.get("kind") == "disclosure" or (a.get("material") or 0) >= 3)]
        cands += [s for s in c.get("stories") or [] if pub_date(s.get("published")) == session
                  and (s.get("kind") == "disclosure" or (s.get("material") or 0) >= 3)]
        cands.sort(key=lambda a: (a.get("kind") != "disclosure", -(a.get("material") or 0)))
        return cands[0] if cands else None

    for c in rows:
        z, rv = c.get("excessSigma"), c.get("rvol")
        if not num(z):
            continue
        rv = rv if num(rv) else 0.0
        if not (abs(z) >= STOCK_SIGMA_ALONE or (abs(z) >= STOCK_SIGMA and rv >= STOCK_RVOL)):
            continue
        vol = f", on {rv:.1f}× its normal volume" if rv else ""
        mkt = f" while the median company moved {market:+.2f}%" if num(market) else ""
        fact = (f'{c["name"]} ({c.get("exchange", "?")}) closed {c["changePct"]:+.2f}% on {session}{mkt}. '
                f"That is {z:+.1f}σ from its usual day{vol}.")
        ctx, srcs = None, [{"label": "Stockwatch", "url": STOCKWATCH}]
        story = same_day_story(c)
        if story:
            head = clean(story.get("english")) or clean(story.get("headline"))
            if head:
                ctx = (f'Reported the same day: "{head}" ({story.get("publisher") or "source"}). '
                       "Same timing only; not shown to be the cause.")
                if isinstance(story.get("url"), str) and story["url"].startswith("https://"):
                    srcs.append({"label": story.get("publisher") or "Report", "url": story["url"]})
                if story.get("key"):
                    used_alerts.add(story["key"])
        score = min(abs(z), 8) / STOCK_SIGMA * (1 + min(rv, 10) / 10)
        out.append(finding(f'stock-move:{c["ticker"]}:{session}', "Markets", session,
                           f'{c["name"]} {"jumped" if z > 0 else "fell"} {abs(c["changePct"]):.1f}%',
                           fact, score, srcs, ctx, [c["ticker"]]))

    sectors = {}
    for c in rows:
        if c.get("sector"):
            sectors.setdefault(c["sector"], []).append(c["changePct"])
    med = {s: statistics.median(v) for s, v in sectors.items() if len(v) >= SECTOR_MIN}
    if len(med) >= 2:
        top = max(med, key=med.get)
        low = min(med, key=med.get)
        spread = med[top] - med[low]
        if spread >= SECTOR_SPREAD:
            up = sum(1 for c in rows if c["changePct"] > 0)
            down = sum(1 for c in rows if c["changePct"] < 0)
            fact = (f"{top} led with a median of {med[top]:+.2f}% ({len(sectors[top])} companies) and {low} lagged at "
                    f"{med[low]:+.2f}% ({len(sectors[low])} companies) on {session}. Breadth: {up} up, {down} down"
                    + (f"; median company {market:+.2f}%." if num(market) else "."))
            out.append(finding(f"sector-spread:{session}", "Markets", session, f"{top} led, {low} lagged",
                               fact, spread / 2, [{"label": "Stockwatch sectors", "url": STOCKWATCH}]))

    issuers = {}
    for a in alerts:
        if a.get("kind") != "disclosure" or (a.get("material") or 0) < 3 or a.get("key") in used_alerts:
            continue
        head = clean(a.get("english")) or clean(a.get("headline"))
        if pub_date(a.get("published")) != session or not head:
            continue
        issuers.setdefault(a.get("ticker") or a.get("name") or head, []).append((head, a))
    for who, items in issuers.items():
        a0 = items[0][1]
        name = a0.get("name") or a0.get("ticker") or "Issuer"
        srcs = [{"label": "Stockwatch", "url": STOCKWATCH}]
        for _, a in items[:3]:
            if isinstance(a.get("url"), str) and a["url"].startswith("https://"):
                srcs.append({"label": a.get("publisher") or "Disclosure", "url": a["url"]})
        heads = " · ".join(h for h, _ in items[:3])
        title = name if len(items) == 1 else f"{name}: {len(items)} disclosures"
        out.append(finding("disclosure:" + "+".join(sorted(str(a.get("key")) for _, a in items)), "Company disclosures", session, title,
                           f'{heads} ({a0.get("publisher") or "issuer disclosure"}, {session}).', 1.0 + 0.1 * min(len(items), 3), srcs,
                           "Company announcement; price effect not assessed.", [a0["ticker"]] if a0.get("ticker") else []))
    return out, []


# ---------------------------------------------------------------- Economic series

def series_points(s):
    pts = [(h["date"], h["value"]) for h in s.get("history") or [] if isinstance(h, dict) and num(h.get("value")) and isinstance(h.get("date"), str)]
    if isinstance(s.get("period"), str) and num(s.get("value")) and (not pts or pts[-1][0] < s["period"]):
        pts.append((s["period"], s["value"]))
    pts.sort()
    return pts


def econ_findings(econ):
    out, gaps = [], []
    for s in econ.get("series") or []:
        pts = series_points(s)
        if len(pts) < 24:
            continue
        days = [(date.fromisoformat(b[0]) - date.fromisoformat(a[0])).days for a, b in zip(pts[-30:], pts[-29:])]
        daily = statistics.median(days) <= 5
        rate = s.get("unit") == "percent"
        vals = [v for _, v in pts]
        if rate:
            ch = [b - a for a, b in zip(vals, vals[1:])]
        else:
            ch = [(b - a) / a * 100 for a, b in zip(vals, vals[1:]) if a]
        hist = ch[-251:-1] if daily else ch[-121:-1]
        if len(hist) < 20:
            continue
        sd = robust_sd(hist)
        if not sd:
            continue
        z = (ch[-1] - statistics.median(hist)) / sd
        if abs(z) < (ECON_SIGMA_DAILY if daily else ECON_SIGMA_MONTHLY):
            continue
        period, value = pts[-1]
        unit = s.get("unit", "")
        change = f"{ch[-1]:+.2f} percentage points" if rate else f"{ch[-1]:+.2f}%"
        step = "previous trading day" if daily else "previous release"
        window = "the past year of daily moves" if daily else "the past ten years of releases"
        label = s.get("label") or s.get("key")
        fact = f"{label}: {value:g} {unit} for {period}, {change} from the {step} ({z:+.1f}σ against {window})."
        srcs = [{"label": (s.get("provider") or "").upper() or "Source", "url": s.get("sourceUrl") or "https://stocks.nordl.dev/"}]
        out.append(finding(f'econ:{s.get("key")}:{period}', "Economy and commodities", period,
                           f'{label.split(" spot price")[0]} {"up" if ch[-1] > 0 else "down"} {abs(ch[-1]):.2f}{" pp" if rate else "%"}',
                           fact, abs(z) / 2.5, srcs, None if daily else "Monthly official statistic; revisions possible."))
    return out, gaps


# ---------------------------------------------------------------- Energy

def energy_findings(en):
    out = []
    jumps = []
    for z in en.get("zones") or []:
        t, m = z.get("today") or {}, z.get("tomorrow") or {}
        if z.get("stale") or not (t.get("complete") and m.get("complete")) or not (num(t.get("mean")) and num(m.get("mean"))) or not t["mean"]:
            continue
        rel = (m["mean"] - t["mean"]) / t["mean"]
        if abs(rel) >= POWER_JUMP and abs(m["mean"] - t["mean"]) >= POWER_MIN_ABS:
            jumps.append((z["zone"], z.get("currency", ""), t["mean"], m["mean"], rel, m.get("date"), t.get("date")))
    if jumps:
        jumps.sort(key=lambda j: -abs(j[4]))
        big = jumps[0]
        rest = ", ".join(f"{j[0]} {j[4] * 100:+.0f}%" for j in jumps[1:])
        fact = (f"Average day-ahead power price for {big[5]} in {big[0]}: {big[3]:.2f} {big[1]}/kWh versus {big[2]:.2f} on {big[6]} "
                f"({big[4] * 100:+.0f}%)." + (f" Also: {rest}." if rest else ""))
        out.append(finding(f"power-dayahead:{big[5]}", "Energy", big[5],
                           f'Nordic power {"up" if big[4] > 0 else "down"} {abs(big[4]) * 100:.0f}% for tomorrow in {big[0]}',
                           fact, abs(big[4]) / POWER_JUMP, [{"label": "Energy Nordl prices", "url": ENERGY + "#prices"}],
                           "Day-ahead auction result; excludes grid fees and taxes.", [j[0] for j in jumps]))

    res = en.get("reservoirs") or {}
    low = sorted(((k, v) for k, v in (res.get("zones") or {}).items() if num(v.get("vsNormal")) and v["vsNormal"] <= RESERVOIR_GAP
                  and num(v.get("fill")) and num(v.get("normal"))), key=lambda kv: kv[1]["vsNormal"])
    if low and res.get("week") and res.get("year"):
        parts = "; ".join(f'{k} {v["fill"] * 100:.0f}% full vs {v["normal"] * 100:.0f}% normal ({v["vsNormal"] * 100:+.0f} pp)' for k, v in low)
        wk = f'{res["year"]}-W{int(res["week"]):02d}'
        out.append(finding(f"reservoirs:{wk}", "Energy", wk, f"Hydro reservoirs below normal in {len(low)} Norwegian area{'s' if len(low) > 1 else ''}",
                           f"Week {res['week']}: {parts}. Normal = median of {low[0][1].get('years', 'past')} years (NVE).",
                           abs(low[0][1]["vsNormal"]) / 0.15, [{"label": "NVE via Energy Nordl", "url": ENERGY + "#hydro"}],
                           "Lower reservoirs can mean less flexible hydro supply into winter; weather decides how much."))

    for c in (en.get("gasStorage") or {}).get("countries") or []:
        if c.get("code") == "EU" and num(c.get("changePct")) and num(c.get("fullPct")) and c["changePct"] <= GAS_DRAW:
            out.append(finding(f'gas-storage:EU:{c.get("date")}', "Energy", c.get("date"), "EU gas storage drawing down fast",
                               f'EU gas storage {c["fullPct"]:.1f}% full on {c.get("date")}, {c["changePct"]:+.2f} pp in a day.',
                               abs(c["changePct"]) / 0.3 * 0.8, [{"label": "GIE AGSI via Energy Nordl", "url": ENERGY + "#gas"}]))
    return out, []


# ---------------------------------------------------------------- Assembly

def rank(findings, previous, edition):
    """Drop findings an earlier edition reported, keep same-day rebuilds, cap per domain, top N."""
    first = {}
    for f in (previous or {}).get("findings") or []:
        if isinstance(f, dict) and isinstance(f.get("id"), str) and isinstance(f.get("firstReported"), str):
            first[f["id"]] = f["firstReported"]
    for f in (previous or {}).get("seen") or []:
        if isinstance(f, list) and len(f) == 2 and all(isinstance(x, str) for x in f):
            first.setdefault(f[0], f[1])
    fresh, repeats = [], 0
    for f in findings:
        fr = first.get(f["id"])
        if fr and fr < edition:
            repeats += 1
            continue
        f["firstReported"] = fr or edition
        fresh.append(f)
    fresh.sort(key=lambda f: -f["score"])
    per, chosen = {}, []
    for f in fresh:
        if per.get(f["domain"], 0) >= PER_DOMAIN:
            continue
        per[f["domain"]] = per.get(f["domain"], 0) + 1
        chosen.append(f)
        if len(chosen) == TOP:
            break
    # Remember everything reported in the last 60 days so it is never reported twice.
    seen = {k: v for k, v in first.items() if (date.fromisoformat(edition) - date.fromisoformat(v)).days <= 60}
    for f in chosen:
        seen.setdefault(f["id"], f["firstReported"])
    return chosen, repeats, sorted([k, v] for k, v in seen.items())


def build(edition, loader=fetch_json, previous=None):
    docs, gaps, status = {}, [], {}
    for name, url in SOURCES.items():
        try:
            docs[name] = loader(url, LIMITS[name])
            status[name] = {"url": url, "generated": docs[name].get("generated"), "ok": True}
        except Exception as exc:  # a source failing removes only its findings
            status[name] = {"url": url, "ok": False, "error": type(exc).__name__}
            gaps.append(f"{name} source could not be read; its findings are missing from this edition.")
    if previous is None:
        try:
            previous = loader(PREVIOUS, LIMITS["previous"])
        except Exception:
            previous = {}
    found = []
    for name, fn in (("signals", stock_findings), ("econ", econ_findings), ("energy", energy_findings)):
        if name in docs:
            try:
                f, g = fn(docs[name])
                found += f
                gaps += g
            except Exception as exc:
                gaps.append(f"{name} findings failed validation ({type(exc).__name__}); none shown.")
    chosen, repeats, seen = rank(found, previous, edition)
    return {"schema": 1, "edition": edition, "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "findings": chosen, "candidates": len(found), "repeatsDropped": repeats, "gaps": gaps,
            "sources": status, "seen": seen}


def e(x):
    return escape(str(x), quote=True)


def render(doc):
    cards = []
    for f in doc["findings"]:
        links = "".join(f'<a href="{e(s["url"])}">{e(s["label"])} ↗</a>' for s in f["sources"])
        ctx = f'<p>{e(f["context"])}</p>' if f.get("context") else ""
        cards.append(f'<article class="ic-lead ic-finding" data-finding="{e(f["id"])}"><div class="ic-tag">{e(f["domain"])} · {e(f["observed"])}</div>'
                     f'<h3>{e(f["title"])}</h3><div class="ic-fact">{e(f["fact"])}</div>{ctx}<div class="ic-links">{links}</div></article>')
    if not cards:
        cards.append('<p role="status" class="ic-quiet"><b>No material change today.</b> Nothing in the published data passed the thresholds '
                     'below that an earlier edition had not already reported.</p>')
    note = (f'{doc["candidates"]} candidate{"s" if doc["candidates"] != 1 else ""} checked; {doc["repeatsDropped"]} already reported in an earlier edition and left out. '
            f"Rules: company moves of {STOCK_SIGMA}σ or more against the market with {STOCK_RVOL}× volume (or {STOCK_SIGMA_ALONE}σ alone); "
            f"sector spread of {SECTOR_SPREAD} pp or more; issuer disclosures rated material; economic series moving {ECON_SIGMA_DAILY}σ (daily) "
            f"or {ECON_SIGMA_MONTHLY}σ (monthly) against their own history; Nordic day-ahead prices changing {POWER_JUMP * 100:.0f}% or more; "
            "reservoirs 10 pp or more below normal. Not investment advice.")
    gaps = "".join(f"<li>{e(g)}</li>" for g in doc["gaps"])
    gap_html = f'<div class="ic-gaps"><h3>Missing from this edition</h3><ul>{gaps}</ul></div>' if gaps else ""
    return ('<section class="ic-intro" id="what-changed"><div class="ic-heading"><div><p class="ic-kicker">01 / WHAT CHANGED</p>'
            '<h2>What changed since the last edition</h2></div><p>New, measured changes in the data Nordl publishes, largest first. '
            'Each item is reported once.</p></div><div class="ic-leads">' + "".join(cards) + '</div>'
            f'<p class="ic-method">{e(note)}</p>{gap_html}</section>')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--edition", default=datetime.now(timezone.utc).date().isoformat())
    p.add_argument("--out", help="write findings JSON here")
    a = p.parse_args()
    doc = build(a.edition)
    text = json.dumps(doc, ensure_ascii=False, indent=1)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as fh:
            fh.write(text)
    for f in doc["findings"]:
        print(f'[{f["score"]:.2f}] {f["domain"]} · {f["title"]}\n    {f["fact"]}' + (f'\n    {f["context"]}' if f.get("context") else ""))
    print(f'candidates={doc["candidates"]} repeats={doc["repeatsDropped"]} gaps={doc["gaps"]}', file=sys.stderr)


if __name__ == "__main__":
    main()
