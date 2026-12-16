"""Web-only adapters for the existing live_feeds pipeline. No API keys or credentials."""
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
import json
import math
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

UTC = timezone.utc


def utc(t):
    if not t or not t.tzinfo:
        raise ValueError("missing zone")
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def when(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(UTC)


def clean(x, length=200):
    if not isinstance(x, str):
        raise ValueError("expected text")
    x = " ".join(x.split())
    if not x or len(x) > length or re.search(r"[\x00-\x1f<>\u202a-\u202e\u2066-\u2069]", x):
        raise ValueError("invalid text")
    return x


def link(url, host):
    p = urlsplit(clean(url, 500))
    if p.scheme != "https" or p.netloc != host or "\\" in url or any(c.isspace() for c in url):
        raise ValueError("off-site link")
    return url


def xml(body):
    if re.search(r"<!DOCTYPE|<!ENTITY", body, re.I):
        raise ValueError("unexpected XML declaration")
    return ET.fromstring(body)


# Keep only the community-written text. Publisher pages, headlines and media
# are never requested. A citation is a link, not independent verification.
PUBLISHERS = {
    "apnews.com":"AP", "reuters.com":"Reuters", "bbc.com":"BBC", "bbc.co.uk":"BBC",
    "theguardian.com":"The Guardian", "france24.com":"France 24", "dw.com":"DW",
    "aljazeera.com":"Al Jazeera", "afp.com":"AFP", "cbc.ca":"CBC", "abc.net.au":"ABC Australia",
    "cnn.com":"CNN", "npr.org":"NPR", "cnbc.com":"CNBC", "abcnews.go.com":"ABC News",
    "news.sky.com":"Sky News", "euronews.com":"Euronews", "news.un.org":"UN News",
    "tbsnews.net":"The Business Standard", "gmanetwork.com":"GMA", "hongkongfp.com":"HKFP",
    "timesofisrael.com":"Times of Israel", "independent.co.uk":"The Independent",
    "newsinfo.inquirer.net":"Inquirer", "japantimes.co.jp":"Japan Times", "scmp.com":"SCMP",
    "channelnewsasia.com":"CNA", "straitstimes.com":"Straits Times", "nrk.no":"NRK",
    "thehindu.com":"The Hindu", "nytimes.com":"New York Times", "washingtonpost.com":"Washington Post",
    "cbsnews.com":"CBS News", "nbcnews.com":"NBC News", "bloomberg.com":"Bloomberg",
    "politico.eu":"Politico", "ft.com":"Financial Times", "lemonde.fr":"Le Monde",
}
TOPICS = {"Armed conflicts and attacks", "International relations", "Politics and elections",
          "Disasters and accidents", "Business and economy", "Law and crime",
          "Science and technology", "Health and environment", "Arts and culture"}


def publisher(url):
    parts = urlsplit(url)
    host = parts.hostname or ""
    link(url, host)
    if len(parts.path)<5 or re.search(r"(?i)[?&](url|redirect|target)=",url):
        raise ValueError("not an article")
    return PUBLISHERS[host.removeprefix("www.")]


def portal(day):
    d = date.fromisoformat(day)
    month = "January February March April May June July August September October November December".split()[d.month-1]
    return f"https://en.wikipedia.org/wiki/Portal:Current_events/{d.year}_{month}_{d.day}"


def world_reports(body, now):
    items = {}
    # Extract leaf items only, within dated sections. Preserve the reporting day,
    # with no fabricated time of publication or inference from page order.
    for block in re.split(r'<div class="current-events"(?:\s[^>]*)?>',body)[1:5]:
        date_match = re.search(r'\bitvstart">(\d{4}-\d\d-\d\d)</span>',block)
        if not date_match or 'current-events-content description">' not in block:
            continue
        day = date_match[1]
        if not 0 <= (now.date()-date.fromisoformat(day)).days <= 2:
            continue
        section = block.split('current-events-content description">',1)[1].split("</div>",1)[0]
        topic = None
        for m in re.finditer(r"<p><b>([^<]+)</b></p>|<li>((?:(?!<li>|</?ul>).)*?)</li>", section, re.S):
            if m[1]:
                topic = unescape(m[1])
                continue
            if topic not in TOPICS:
                continue
            text = m[2]
            refs = []
            for href in re.findall(r'<a [^>]*href="(https://[^"]+)"[^>]*class="external text"', text):
                u = unescape(href)
                try:
                    ref = {"url":u, "publisher":publisher(u)}
                except (KeyError, ValueError):
                    continue
                if ref not in refs:
                    refs.append(ref)
            if not refs or refs[0]["url"] in items:
                continue
            line = re.sub(r'<a [^>]*class="external text"[^>]*>.*?</a>', '', text, flags=re.S)
            line = unescape(re.sub(r"<[^>]+>", "", line)).strip()
            if not 38<=len(line)<=425 or re.search(r"https?://|[\[\]<>]|[\u202a-\u202e\u2066-\u2069]",line):
                continue
            items[refs[0]["url"]] = dict(title=clean(line,425), topic=topic, day=day, addedAt=None,
                                         url=portal(day), citations=refs[:3])
    return list(items.values())[:32], None


def order_updates(rows, old, now):
    # No first-run deluge or replay after a gap. Never assign publication times.
    known={item["citations"][0]["url"]:item["addedAt"] for item in old["data"]["items"]}
    gap=now-when(old["retrievedAt"])
    for item in rows:
        key=item["citations"][0]["url"]
        if key in known:
            item["addedAt"]=known[key]
        elif timedelta(0)<gap<=timedelta(hours=1) and item["day"]==now.date().isoformat():
            item["addedAt"]=utc(now)
        else:
            item["addedAt"]=None
    rows.sort(key=lambda x:(x["day"],x["addedAt"] or ""),reverse=True)


def launch_plans(body, now):
    # KSC publishes planning windows, sometimes only a year. No inferred times.
    rows = []
    for card in body.split('<h3 class="wp-block-heading">')[1:]:
        if "Launch Date:" not in card:
            continue
        name = clean(unescape(re.sub("<[^>]*>", "", card.split("</h3>")[0])), 100)
        info = card.split("Launch Date:", 1)[1].split("</p>")[0]
        parts = re.split(r"<br\s*/?>\s*Launch (?:Site|Vehicle):", info)
        window, site, vehicle = [clean(unescape(p), 110) for p in parts]
        year = re.search(r"\b20\d\d\b", window)
        if not year:
            raise ValueError("unrecognized window")
        if int(year[0]) >= now.year:
            rows.append(dict(title=name, window=window, site=site, vehicle=vehicle,
                             url=SOURCES["launch-plans"][1]))
    return rows, None


def diplomacy(body, now):
    ns = "{http://www.w3.org/2005/Atom}"
    feed = xml(body)
    if "FCDO" not in feed.findtext(ns+"title", ""):
        raise ValueError("unexpected publisher")
    items = {}
    for e in feed.findall(ns+"entry"):
        url = link(e.find(ns+"link[@rel='alternate']").attrib["href"], "www.gov.uk")
        if not url.startswith("https://www.gov.uk/government/"):
            continue
        updated = utc(datetime.fromisoformat(e.findtext(ns+"updated").replace("Z", "+00:00")))
        items.setdefault(url, dict(title=clean(unescape(e.findtext(ns+"title")), 240),
                                   updated=updated, url=url))
    rows = sorted(items.values(), key=lambda r:r["updated"], reverse=True)[:16]
    return rows, when(rows[0]["updated"])


def missions(body, now):
    # NASA's hidden date can be the last second of a placeholder YEAR.
    # Only the visible date range is published. Never infer an exact launch.
    items = {}
    for card in body.split("</li>"):
        if 'hds-event-item' not in card or 'Launch Schedule</span>' not in card:
            continue
        href = re.search(r'href="(https://www\.nasa\.gov/event/[^"]+)"[^>]+hds-event-item', card)
        title = re.search(r'<h3 class="hds-event-title[^>]*>([^<]+)</h3>', card)
        window = re.search(r'<span class="hds-event-date"[^>]*>([^<]+)</span>', card)
        if not (href and title and window):
            raise ValueError("schedule changed")
        label = clean(unescape(window[1]), 70)
        year = re.search(r'\b20\d\d\b', label)
        if not year or int(year[0]) < now.year:
            continue
        url = link(href[1], "www.nasa.gov")
        items[url] = dict(title=clean(unescape(title[1]), 130), window=label, url=url)
    return list(items.values())[:24], now


def releases(body, now, host):
    entries = {}
    for item in xml(body).findall("./channel/item")[:50]:
        url = item.findtext("link", "").strip()
        if urlsplit(url).netloc != host:
            continue
        if host == "ec.europa.eu" and not url.startswith("https://ec.europa.eu/commission/presscorner/detail/en/"):
            continue
        if host == "www.nasa.gov" and "/news-release/" not in url:
            continue
        if host == "www.ecb.europa.eu" and "/press/pr/" not in url:
            continue
        if host == "www.federalreserve.gov" and "/newsevents/pressreleases/monetary" not in url:
            continue
        t = parsedate_to_datetime(item.findtext("pubDate"))
        if t > now + timedelta(minutes=5):
            raise ValueError("future release")
        entries[url] = dict(title=clean(item.findtext("title"), 240), url=link(url, host), published=utc(t))
    rows = sorted(entries.values(), key=lambda x:x["published"], reverse=True)[:10]
    return rows, when(rows[0]["published"]) if rows else None


CURRENCIES = ("NOK", "SEK", "DKK", "USD", "GBP", "CHF", "JPY", "CAD", "AUD", "CNY", "INR", "KRW")


def rates(body, now):
    observations = {}
    for group in xml(body).iter():
        if "time" not in group.attrib:
            continue
        day = date.fromisoformat(group.attrib["time"])
        if day > now.date():
            raise ValueError("future exchange rate")
        observations[day] = {n.get("currency"):float(n.get("rate")) for n in group if n.get("currency") in CURRENCIES}
    days = sorted(observations, reverse=True)
    a,b = days[:2]
    rows = [dict(currency=c, day=str(a), rate=observations[a][c], previousDay=str(b), previous=observations[b][c])
            for c in CURRENCIES if c in observations[a] and c in observations[b]]
    return rows, None  # ECB publishes day precision. Never invent a fixing timestamp.


def weather(body, now):
    doc = json.loads(body)
    if doc.get("type") != "FeatureCollection" or not isinstance(doc.get("features"),list) or doc.get("pagination",{}).get("next"):
        raise ValueError("incomplete alert response")
    observed = when(doc["updated"])
    if abs((now-observed).total_seconds()) > 3600:
        raise ValueError("old alert snapshot")
    grouped, seen = {}, set()
    for feature in doc["features"]:
        p = feature["properties"]
        if (p["status"] != "Actual" or p["messageType"] not in ("Alert","Update") or
                p["severity"] not in ("Extreme","Severe") or not p["senderName"].startswith("NWS ") or
                not p["sender"].endswith("@noaa.gov") or
                not when(p["effective"]) <= now < when(p["expires"]) or feature["id"] in seen):
            continue
        seen.add(feature["id"])
        event = clean(p["event"], 65)
        key = (event, p["severity"])
        grouped[key] = grouped.get(key,0) + 1
    if doc["features"] and not seen:
        raise ValueError("no qualifying NWS records")
    return [dict(event=k[0], severity=k[1], count=n) for k,n in sorted(grouped.items(),key=lambda x:(x[0][1],-x[1]))], observed


def coverage(body, now):
    doc = json.loads(body)
    series, = doc["timeline"]
    if series["series"] != "Article Count" or doc["query_details"]["date_resolution"] != "15m":
        raise ValueError("unexpected coverage measure")
    rows = []
    for p in series["data"]:
        t = datetime.strptime(p["date"], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
        if t > now or t < now-timedelta(hours=26) or t.minute%15 or t.second:
            raise ValueError("out of range coverage interval")
        rows.append(dict(interval=utc(t), articles=p["value"], total=p["norm"]))
    rows.sort(key=lambda r:r["interval"],reverse=True)
    return rows, when(rows[0]["interval"]) if rows else None


def inflation(body, now):
    d = json.loads(body)
    axes = d["dimension"]
    expected = {"freq":"M","unit":"RCH_A","coicop18":"TOTAL","geo":"EA21"}
    if (d["source"] != "ESTAT" or d["id"] != [*expected,"time"] or
            any(axes[k]["category"]["index"] != {code:0} for k,code in expected.items())):
        raise ValueError("inflation series changed")
    rows = [dict(month=month, annualPct=d["value"][str(index)], flag=d.get("status",{}).get(str(index),""))
            for month,index in axes["time"]["category"]["index"].items() if str(index) in d["value"]]
    return sorted(rows,key=lambda x:x["month"],reverse=True), when(d["updated"])


def news(host):
    return lambda body,now: releases(body,now,host)


# Source, interval, parser, scope and public attribution are attached to every projection.
NASA = ("NASA", "https://www.nasa.gov/nasa-brand-center/images-and-media/", "Informational facts and source links only")
ECB = ("ECB", "https://www.ecb.europa.eu/home/disclaimer/html/index.en.html", "Free at the ECB website. Cite ECB. Identify calculations. Additional notices for paid use.")
SOURCES = {
    "world-reports": (25, "https://en.wikipedia.org/wiki/Portal:Current_events", world_reports,
                      "Wikipedia contributors", "https://creativecommons.org/licenses/by-sa/4.0/",
                      "Adapted Current events text under CC BY-SA 4.0. Each row links to its contributors. External reports linked only."),
    "launch-plans": (345, "https://public.ksc.nasa.gov/lspeducation/upcoming-missions/", launch_plans, *NASA),
    "uk-diplomacy": (25, "https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=foreign-commonwealth-development-office&order=updated-newest",
                     diplomacy, "UK FCDO", "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
                     "Contains public sector information licensed under the Open Government Licence v3.0. Atom update times."),
    "eu-releases": (25, "https://ec.europa.eu/commission/presscorner/api/rss?language=en",
                    news("ec.europa.eu"), "European Commission", "https://creativecommons.org/licenses/by/4.0/",
                    "European Union, CC BY 4.0. Original release titles with UTC dates and direct links."),

    "launch-schedule": (345, "https://www.nasa.gov/event-type/launch-schedule/", missions, *NASA),
    "space-releases": (115, "https://www.nasa.gov/feed/", news("www.nasa.gov"), *NASA),
    "fed-releases": (55, "https://www.federalreserve.gov/feeds/press_all.xml", news("www.federalreserve.gov"),
                     "Federal Reserve Board", "https://www.federalreserve.gov/disclaimer.htm", "Public domain Board monetary policy releases. Credit the Board."),
    "ecb-releases": (55, "https://www.ecb.europa.eu/rss/press.html", news("www.ecb.europa.eu"), *ECB),
    "norway-releases": (55, "https://www.norges-bank.no/en/rss-feeds/Press-releases---Norges-Bank/", news("www.norges-bank.no"), "Norges Bank",
                        "https://www.norges-bank.no/en/disclaimer/", "Unchanged release titles with credit and a direct link"),
    "euro-rates": (115, "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml", rates, *ECB),
    "euro-inflation": (690, "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_minr?lang=en&geo=EA21&coicop18=TOTAL&unit=RCH_A&lastTimePeriod=3", inflation, "Eurostat · prc_hicp_minr",
                       "https://ec.europa.eu/eurostat/help/copyright-notice", "Euro area (EA21), all items. Cite Eurostat and series."),
    "us-weather": (25, "https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe", weather, "National Weather Service",
                   "https://www.weather.gov/index.php/disclaimer", "Nordl counts of NWS messages. Consult official alerts."),
    "news-volume": (55, "https://api.gdeltproject.org/api/v2/doc/doc?query=%28earthquake%20OR%20flooding%20OR%20wildfire%29&mode=timelinevolraw&timespan=24h&format=json", coverage, "GDELT Project",
                    "https://www.gdeltproject.org/", "Cite and link GDELT. Matching articles per reported interval, not events."),
}


def validate(name, rows, now):
    if not isinstance(rows,list) or len(rows)>128 or (not rows and name!="us-weather"):
        raise ValueError("invalid item count")
    def exact(r, fields):
        if not isinstance(r,dict) or set(r)!=set(fields.split()):
            raise ValueError("unexpected fields")
    def positive(n, lower=0, upper=100000000):
        return type(n) in (int,float) and math.isfinite(n) and lower<=n<=upper
    def stamp(t):
        return t==utc(when(t)) and when(t)<=now+timedelta(minutes=5)
    keys = set()
    for r in rows:
        if name=="world-reports":
            exact(r,"title topic day url citations addedAt")
            if r["addedAt"] is not None and not stamp(r["addedAt"]):
                raise ValueError("invalid detection date")
            clean(r["title"],425)
            refs=r["citations"]
            if not isinstance(refs,list) or not 1<=len(refs)<=3:
                raise ValueError("missing citations")
            for ref in refs:
                exact(ref,"url publisher")
                if publisher(ref["url"])!=ref["publisher"]:
                    raise ValueError("publisher")
            key=refs[0]["url"]
            valid=(r["topic"] in TOPICS and r["url"]==portal(r["day"]) and
                   0<=(now.date()-date.fromisoformat(r["day"])).days<=2)
        elif name=="launch-plans":
            exact(r,"title window vehicle site url")
            key=clean(r["title"],100)
            for field in ("window","vehicle","site"):
                clean(r[field],110)
            valid=r["url"]==SOURCES[name][1] and bool(re.search(r"\b20\d\d\b",r["window"]))
        elif name=="uk-diplomacy":
            exact(r,"title updated url")
            clean(r["title"],240)
            key=link(r["url"],"www.gov.uk")
            valid=stamp(r["updated"]) and key.startswith("https://www.gov.uk/government/")
        elif name=="launch-schedule":
            exact(r,"title window url")
            clean(r["title"],130)
            clean(r["window"],70)
            key=link(r["url"],"www.nasa.gov")
            valid="/event/" in key and bool(re.search(r"\b20\d\d\b",r["window"]))
        elif name.endswith("-releases"):
            exact(r,"title published url")
            clean(r["title"],240)
            key=link(r["url"],urlsplit(SOURCES[name][1]).hostname)
            valid=stamp(r["published"]) and (name!="eu-releases" or
                  key.startswith("https://ec.europa.eu/commission/presscorner/detail/en/"))
        elif name=="euro-rates":
            exact(r,"day currency rate previousDay previous")
            key=r["currency"]
            valid=(key in CURRENCIES and positive(r["rate"],.000001) and positive(r["previous"],.000001) and
                   date.fromisoformat(r["previousDay"])<date.fromisoformat(r["day"])<=now.date())
        elif name=="euro-inflation":
            exact(r,"month annualPct flag")
            key=r["month"]
            valid=(date.fromisoformat(key+"-01")<=now.date() and positive(r["annualPct"],-100,500) and
                   bool(re.fullmatch(r"[a-z ]{0,6}",r["flag"])))
        elif name=="us-weather":
            exact(r,"event severity count")
            key=clean(r["event"],65),r["severity"]
            valid=key[1] in ("Severe","Extreme") and type(r["count"]) is int and 0<r["count"]<100000
        elif name=="news-volume":
            exact(r,"interval articles total")
            key=r["interval"]
            valid=(stamp(key) and type(r["articles"]) is int and type(r["total"]) is int and
                   0<=r["articles"]<=r["total"] and r["total"]>0)
        else:
            raise ValueError("unregistered")
        if not valid or key in keys:
            raise ValueError("invalid or duplicate observation")
        keys.add(key)
    if name=="euro-rates" and not {"USD","NOK","GBP","SEK"}<=keys:
        raise ValueError("missing reference rates")


def parse(name, body, now):
    rows, observed = SOURCES[name][2](body.lstrip("\ufeff"), now)
    validate(name, rows, now)
    if observed and observed>now+timedelta(minutes=5):
        raise ValueError("future observation")
    return rows,observed
