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


def flights(body, now):
    root = xml(body)
    if root.get("name") != "OSL" or root.find("flights") is None:
        raise ValueError("wrong airport")
    board = root.find("flights")
    updated = when(board.attrib["lastUpdate"])
    if updated < now-timedelta(hours=2):
        raise ValueError("old flight board")
    routes, seen = {}, set()
    for f in board.findall("flight"):
        uid = f.get("uniqueID") or f.get("uniqueId")
        if not uid or uid in seen:
            continue
        seen.add(uid)
        airport = f.findtext("airport", "")
        direction = f.findtext("arr_dep")
        scheduled = when(f.findtext("schedule_time"))
        if not re.fullmatch("[A-Z]{3}",airport) or airport=="OSL" or direction not in ("A","D"):
            continue
        if not now-timedelta(hours=3)<=scheduled<=now+timedelta(hours=5):
            continue
        code = f.find("status")
        if code is not None and code.get("code")=="C":
            continue
        row = routes.setdefault(airport,dict(airport=airport,arrivals=0,departures=0))
        row["arrivals" if direction=="A" else "departures"] += 1
    return sorted(routes.values(),key=lambda r:-(r["arrivals"]+r["departures"]))[:128],updated


def shipping(body, now):
    data=json.loads(body)
    stamp=when(data["dataUpdatedTime"])
    if data["type"]!="FeatureCollection" or stamp<now-timedelta(minutes=90):
        raise ValueError("AIS snapshot unavailable")
    # Discard identities and precise locations after de-duplication. Count a
    # vessel once, in its newest valid half-degree by one-degree grid cell.
    latest={}
    for f in data["features"]:
        p,g=f.get("properties") or {},f.get("geometry") or {}
        uid,t=p.get("mmsi"),p.get("timestampExternal")
        if (type(uid) is not int or not 0<uid<1000000000 or type(t) not in (int,float)
                or not stamp.timestamp()-900<=t/1000<=stamp.timestamp()+5
                or g.get("type")!="Point"):
            continue
        lon,lat=g["coordinates"][:2]
        if not (18<=lon<32 and 59<=lat<66.5):
            continue
        if uid not in latest or latest[uid][0]<t:
            latest[uid]=(t,math.floor(lat*2)/2+.25,math.floor(lon)+.5)
    cells={}
    for t,y,x in latest.values():
        cells[y,x]=cells.get((y,x),0)+1
    rows=[dict(lat=y,lon=x,count=n) for (y,x),n in cells.items() if n>=3]
    return sorted(rows,key=lambda r:-r["count"])[:128],stamp


# Keep the licensed feed separate from the linked newsrooms' content. Use
# headlines in memory to assign a finite topic, never as copy for the site.
DESKS = {**PUBLISHERS, "hindustantimes.com":"Hindustan Times", "timesofindia.indiatimes.com":"Times of India",
         "nzherald.co.nz":"NZ Herald","irishexaminer.com":"Irish Examiner","globalnews.ca":"Global News",
         "oilprice.com":"OilPrice", "kitco.com":"Kitco", "cna.com.tw":"CNA Taiwan","abcnews.com":"ABC News",
         "abcnews4.com":"ABC News 4","wsls.com":"WSLS","nbcsandiego.com":"NBC San Diego",
         "clickorlando.com":"News 6","news.webindia123.com":"Webindia123","fox35orlando.com":"FOX 35",
         "fox17.com":"FOX 17","perthnow.com.au":"PerthNow","jamaicaobserver.com":"Jamaica Observer",
         "news.com.au":"News Australia","businesstimes.com.sg":"Business Times","theage.com.au":"The Age",
         "straitstimes.com":"Straits Times","politico.com":"Politico","euractiv.com":"Euractiv",
         "rte.ie":"RTÉ","news24.com":"News24","jpost.com":"Jerusalem Post","latimes.com":"LA Times",
         "thestar.com":"Toronto Star","yahoo.com":"Yahoo News","news.yahoo.com":"Yahoo News",
         "indiatoday.in":"India Today","ndtv.com":"NDTV","indianexpress.com":"Indian Express",
         "dawn.com":"Dawn","arabnews.com":"Arab News","economictimes.indiatimes.com":"Economic Times",
         "marketwatch.com":"MarketWatch","barrons.com":"Barron's","cnbctv18.com":"CNBC TV18"}
SUBJECTS = {
    "Flooding":r"flood(?:ing|s|ed)?", "Storms":r"hurricane|cyclone|typhoon|tornado|storm",
    "Power outages":r"blackout|power (?:cut|failure|outage)s?", "Wildfires":r"wildfires?|bushfires?",
    "Air travel":r"airports?|airspace|flights?|airlines?", "Shipping":r"shipping|container ship|tanker|cargo ship",
    "Diplomacy":r"summit|negotiations|peace talks|ceasefire|peace deal|prisoner exchange",
    "Trade":r"tariffs?|trade deal|trade agreement|sanctions", "Politics":r"resigns?|elections?|referendum|prime minister",
    "Economy":r"inflation|interest rates?|central bank|economic growth|recession|unemployment|gdp",
    "Energy":r"oil prices?|crude|electricity|power grid|natural gas|lng|solar power|offshore wind",
    "Space":r"spacex|nasa|rocket launch", "Public safety":r"evacuat\w+|emergency declaration|landslide",
    "Public health":r"outbreak|pandemic", "Demonstrations":r"protests?|demonstrations?",
}
AREAS = ["United States","China","India","Japan","Brazil","United Kingdom","Australia","New Zealand","Canada",
         "Germany","France","Norway","Sweden","Finland","Poland","Russia","Ukraine","Israel","Iran","Gaza","Pakistan",
         "South Korea","Taiwan","Philippines","Indonesia","Mexico","South Africa","Italy","Spain","Egypt","Turkey",
         "Thailand","Argentina","Venezuela","Sudan","Bangladesh","Lebanon","Syria","Saudi Arabia","Vietnam"]
AREA_RE = re.compile(r"\b("+"|".join(AREAS)+r")\b")
WATCH = {
    "Federal Reserve":("United States",r"(?:us )?(?:federal reserve|fed)"),
    "Bank of England":("United Kingdom",r"(?:bank of england|boe)"),
    "Bank of Japan":("Japan",r"(?:bank of japan|boj)"),
    "European Central Bank":("Germany",r"(?:ecb|european central bank)"),
    "Bank of Canada":("Canada",r"bank of canada"),
    "Reserve Bank of Australia":("Australia",r"(?:reserve bank of australia|rba)"),
    "Norges Bank":("Norway",r"norges bank"),
}
def decision(title):
    title=title.lower().replace("u.s.","us")
    if re.search(r"[?]|\b(?:if|may|could|false|fact.check|might|after|expected|likely|would|preview|predict\w*|next|last|not|denies|year|rumou?rs?|retract\w*|correction|ago)\b",title):
        return ""
    for bank,(_,pattern) in WATCH.items():
        m=re.match(pattern+r" (cuts|raises|hikes|lifts|lowers) (?:key |benchmark |policy |interest )*rates? (?:by )?(\d{1,3}) ?(?:bps|basis points)\b",title)
        if m and m[2] in {"10","15","20","25","50","75","100"}:
            action="cuts" if m[1] in ("cuts","lowers") else "raises"
            return f"{bank} {action} rates by {m[2]} basis points"
    return ""


# Only a closed vocabulary of explicit actions produces an event sentence.
# No entity, numeral or phrase from a free-text field is passed to the page.
LOCATIONS = {**{a:a for a in AREAS}, "US":"United States","UK":"United Kingdom",
             "Flinders Island":"Australia","California":"United States","Sydney":"Australia",
             "Tasmania":"Australia","Queensland":"Australia","Texas":"United States",
             "London":"United Kingdom","Los Angeles":"United States","Manila":"Philippines",
             "Delhi":"India","Mumbai":"India","Tokyo":"Japan","Kyiv":"Ukraine","Oslo":"Norway",
             "Paris":"France","Berlin":"Germany","Taipei":"Taiwan","Helsinki":"Finland"}
ACTIONS = (
    (r"(?:calls|announces) (?:an? )?(?:snap|early) (?:general )?elections?","Elections","Early election announced in {}"),
    (r"(?:signs|agrees to) (?:a |the )?ceasefire(?: agreement| deal)?","Diplomacy","Ceasefire agreement reported for {}"),
    (r"(?:imposes|announces|introduces) new tariffs","Trade","New tariffs announced by {}"),
    (r"(?:suspends|halts|stops) (?:all )?(?:crude )?oil exports","Oil exports","Oil export suspension reported in {}"),
    (r"(?:resumes|restarts) (?:crude )?oil exports","Oil exports","Oil exports reported to resume in {}"),
    (r"(?:suspends|halts|stops) (?:all )?(?:natural )?gas exports","Gas exports","Gas export suspension reported in {}"),
    (r"(?:declares|announces) (?:a )?(?:national )?public health emergency","Public health","Public health emergency declared in {}"),
    (r"(?:closes|shuts) (?:its )?airspace","Air travel","Airspace closure reported in {}"),
    (r"reopens (?:its )?airspace","Air travel","Airspace reopening reported in {}"),
    (r"declares (?:a )?(?:national )?state of emergency","Public safety","State of emergency declared in {}"),
    (r"president resigns","Politics","Presidential resignation reported in {}"),
    (r"(?:pm|prime minister) resigns","Politics","Prime minister resigns in {}"),
    (r"(?:wildfire|bushfire) (?:now |is )?(?:under control|contained)","Wildfires","Wildfire reported under control in {}"),
    (r"(?:wildfire|bushfire) (?:forces|prompts) evacuations","Wildfires","Wildfire prompts evacuations in {}"),
    (r"(?:floods|flooding) (?:force|forces|prompt|prompts) evacuations","Flooding","Flooding prompts evacuations in {}"),
    (r"(?:airport|international airport) (?:closes|halts flights|suspends flights)","Air travel","Airport operations disrupted in {}"),
    (r"(?:restores|resumes) (?:electricity|power)","Power outages","Power restoration reported in {}"),
)
ALLOWED_FACTS = {sentence.format(place):(area,topic) for _,topic,sentence in ACTIONS
                 for place,area in LOCATIONS.items()}


def fact(title):
    if re.search(r"(?i)\b(?:if|may|could|might|not|would|rumou?rs?|denies|false|allegedly|last|ago|recalls|expected|before|partial|correction|analysis|anniversary|fact.check|old|fake|retract\w*|unconfirmed|reportedly|claims?|hoax|historical|simulation|drill|except|only|unless|video game)\b|[?]",title):
        return ""
    for place in LOCATIONS:
        if not title.startswith(place+" "):
            continue
        for pattern,_,sentence in ACTIONS:
            if re.match(pattern+r"(?:$|[ ,.:;-])",title[len(place)+1:],re.I):
                return sentence.format(place)
    return ""


def desk(url):
    host=urlsplit(url).hostname or ""
    link(url,host)
    if len(urlsplit(url).path)<6 or re.search(r"(?i)[?&](url|redirect|target)=",url):
        raise ValueError("not a news link")
    return DESKS[host.removeprefix("www.")]


def bulletins(body,now):
    feed=xml(body).find("channel")
    if not feed.findtext("title","").startswith("GDELT Article List"):
        raise ValueError("not GAL")
    built=parsedate_to_datetime(feed.findtext("lastBuildDate"))
    if built<now-timedelta(hours=1):
        raise ValueError("stale news index")
    found,seen=[],set()
    for item in feed.findall("item")[:30000]:
        url=item.findtext("link","").strip()
        try:
            name=desk(url)
            t=parsedate_to_datetime(item.findtext("pubDate",""))
            if not t.tzinfo or t>now or t<now-timedelta(minutes=60):
                continue
        except (ValueError,TypeError,KeyError,IndexError):
            continue
        title=" ".join(unescape(item.findtext("title","")).split())
        if not 15<=len(title)<=400 or re.search(r"(?i)\b(?:tag|quiz|opinion|podcast|horoscope|film|movie|soccer|nba|nfl|cricket|football|betting)\b",title):
            continue
        result=decision(title)
        topic="Rate decision" if result else next((key for key,rx in SUBJECTS.items() if re.search(r"\b(?:"+rx+r")\b",title,re.I)),None)
        event=fact(title)
        if not (topic or event):
            continue
        countries=set(AREA_RE.findall(title))
        area=next(iter(countries)) if len(countries)==1 else "Global"
        if result:
            area=next(place for bank,(place,_) in WATCH.items() if result.startswith(bank+" "))
        if event:
            result=event
            area,topic=ALLOWED_FACTS[event]
        # Collapse obvious wire copies and outlet suffixes before counting desks.
        canonical=re.sub("[^a-z0-9]","",re.split(r" [|\-–] ",title.lower())[0])
        if not canonical or canonical in seen or url in seen:
            continue
        seen.update([url,canonical])
        found.append(dict(url=url,publisher=name,indexed=utc(t),area=area,topic=topic,decision=result))
    return sorted(found,key=lambda r:(bool(r["decision"]),r["indexed"]),reverse=True)[:96],built


def rolling_bulletins(rows,old,now):
    # Keep the previous hour of pointers. A failed pull is never counted as new evidence.
    urls={r["url"] for r in rows}
    rows.extend(r for r in old["data"]["items"] if r["url"] not in urls and not r["decision"]
                and now-when(r["indexed"])<=timedelta(minutes=60))
    del rows[128:]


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


NASA_INDEX = "https://www.nasa.gov/news-release/"


def nasa_latest(fetch, now):
    """The ten-item general RSS window can roll past the latest press release."""
    page = fetch(NASA_INDEX)
    listing = page.split('id="hds-content-items"', 1)[1]
    match = re.search(r'<a href="(https://www\.nasa\.gov/news-release/[a-z0-9-]+/)" class="hds-content-item-heading">', listing)
    if not match:
        raise ValueError("missing NASA heading")
    url = match[1]
    head = fetch(url).split("</head>", 1)[0]
    if re.findall(r'<link rel="canonical" href="([^"]+)"', head) != [url]:
        raise ValueError("NASA release identity")
    title, = re.findall(r'<meta property="og:title" content="([^"]+)"', head)
    published, = re.findall(r'<meta name="parsely-pub-date" content="([^"]+)"', head)
    observed = datetime.fromisoformat(published.replace("Z", "+00:00"))
    rows = [dict(title=clean(unescape(title).removesuffix(" - NASA"), 240),
                 url=url, published=utc(observed))]
    validate("space-releases", rows, now)
    return rows, observed


def same_minute_update(old, new):
    """Preserve UK seconds only for an otherwise identical, minute-rounded list."""
    before, after = old["data"]["items"], new["data"]["items"]
    t, u = before[0]["updated"], after[0]["updated"]
    return (t == old["observedAt"] and u == new["observedAt"] and
            u.endswith(":00Z") and t[:16] == u[:16] and t > u and
            before[0] == dict(after[0], updated=t) and before[1:] == after[1:])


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
# Web forecasts only. Each city is a point, never a country-wide observation.
CITIES = [["Madrid",40.42,-3.7],["Cape Town",-33.92,18.42],["New York",40.71,-74.01],["São Paulo",-23.55,-46.63],["Tokyo",35.68,139.69],["Sydney",-33.87,151.21],["Mumbai",19.08,72.88],["Paris",48.86,2.35]]
MET = "https://api.met.no/weatherapi/locationforecast/2.0/compact"


def forecast_url(lat, lon):
    return f"{MET}?lat={lat}&lon={lon}"


def forecasts(fetch, now):
    target = now.replace(minute=0, second=0, microsecond=0) + timedelta(hours=6)
    rows = []
    for city, lat, lon in CITIES:
        raw = json.loads(fetch(forecast_url(lat, lon)))
        p = raw["properties"]
        units = p["meta"]["units"]
        if (raw["geometry"]["coordinates"][:2] != [lon,lat] or
                units["air_temperature"]!="celsius" or units["wind_speed"]!="m/s"):
            raise ValueError("unmatched point or unit")
        points = [r for r in p["timeseries"] if r["time"] == utc(target)]
        if len(points)!=1:
            raise ValueError("incomplete point forecast")
        values = points[0]["data"]["instant"]["details"]
        rows.append(dict(city=city,lat=lat,lon=lon,validAt=utc(target),issued=p["meta"]["updated_at"],
                         temp=values["air_temperature"],wind=values["wind_speed"]))
    validate("city-forecast",rows,now)
    return rows,min(when(r["issued"]) for r in rows)


SOURCES = {
    "city-forecast": (175, MET, forecasts, "MET Norway · Locationforecast 2.0",
                      "https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0 · Selected hourly point forecasts adapted by Nordl."),
    "oslo-flights": (25, "https://asrv.avinor.no/XmlFeed/v1.0?airport=OSL&TimeFrom=3&TimeTo=5", flights, "Flight data from Avinor.",
                     "https://partner.avinor.no/en/services/flight-data/",
                     "Link Flight data from Avinor. to https://www.avinor.no/ next to the data. Scheduled route counts only."),
    "baltic-ships": (25, "https://meri.digitraffic.fi/api/ais/v1/locations", shipping, "Fintraffic / digitraffic.fi",
                     "https://creativecommons.org/licenses/by/4.0/",
                     "Fintraffic, CC BY 4.0. Grouped AIS observations. Source https://www.digitraffic.fi/en/marine-traffic/ provided as is. Not for navigation."),
    "news-desk": (25,"https://data.gdeltproject.org/gdeltv3/gal/feed.rss",bulletins,"Nordl via GDELT",
                  "https://www.gdeltproject.org/about.html",
                  "Nordl classifications of GDELT Article List metadata. Credit and link https://www.gdeltproject.org/. Source links only."),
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
    if not isinstance(rows,list) or len(rows)>128 or (not rows and name not in ("us-weather","news-desk")):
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
        if name=="oslo-flights":
            exact(r,"airport arrivals departures")
            key=r["airport"]
            valid=(re.fullmatch(r"[A-Z]{3}",key) and key!="OSL" and all(
                type(r[k]) is int and 0<=r[k]<=500 for k in ("arrivals","departures"))
                and r["arrivals"]+r["departures"]>0)
        elif name=="baltic-ships":
            exact(r,"lat lon count")
            key=(r["lat"],r["lon"])
            valid=(positive(key[0],59,66.5) and positive(key[1],18,32) and key[0]%.5==.25 and key[1]%1==.5
                   and type(r["count"]) is int and 3<=r["count"]<=10000)
        elif name=="news-desk":
            exact(r,"url publisher indexed topic area decision")
            key=r["url"]
            valid=(desk(key)==r["publisher"] and stamp(r["indexed"]) and
                   timedelta(0)<=now-when(r["indexed"])<=timedelta(minutes=60) and
                   ((not r["decision"] and r["decision"]=="" and r["topic"] in SUBJECTS and r["area"] in AREAS+["Global"])
                    or (bool(r["decision"]) and ALLOWED_FACTS.get(r["decision"])==(r["area"],r["topic"]))
                    or (r["topic"]=="Rate decision" and bool(r["decision"]) and decision(r["decision"])==r["decision"]
                        and any(r["decision"].startswith(bank+" ") and r["area"]==v[0] for bank,v in WATCH.items()))))
        elif name=="world-reports":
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
        elif name=="city-forecast":
            exact(r,"city lat lon issued validAt temp wind")
            key=r["city"]
            valid=([key,r["lat"],r["lon"]] in CITIES and stamp(r["issued"]) and
                   now-when(r["issued"])<timedelta(hours=24) and
                   r["validAt"]==utc(now.replace(minute=0,second=0,microsecond=0)+timedelta(hours=6)) and
                   positive(r["temp"],-90,65) and positive(r["wind"],0,150))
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
    if name=="city-forecast" and keys!={c[0] for c in CITIES}:
        raise ValueError("missing forecast city")
    if name=="euro-rates" and not {"USD","NOK","GBP","SEK"}<=keys:
        raise ValueError("missing reference rates")


def parse(name, body, now):
    rows, observed = SOURCES[name][2](body.lstrip("\ufeff"), now)
    validate(name, rows, now)
    if observed and observed>now+timedelta(minutes=5):
        raise ValueError("future observation")
    return rows,observed
