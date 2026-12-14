"""Public command center: only source-linked public aggregates and reviewed statistical projections."""
from datetime import datetime,timezone,timedelta,date
from html import escape
from pathlib import Path
import json,math,re
COVERAGE_URL="https://stockwatch-nasdaq-display.gauchovidar.workers.dev/coverage-summary-v2"
COVERAGE_PAGE="https://stockwatch-nasdaq-display.gauchovidar.workers.dev/coverage-expanded"
NVE="https://api.nve.no/doc/magasinstatistikk/"
FREIGHT="https://agtransport.usda.gov/Transportation-Costs/Grain-Transportation-Cost-Indicators/8uye-ieij"
HOUSING="https://stocks.nordl.dev/real-estate.html"
MATERIALS="https://stocks.nordl.dev/materials.html"
def e(x):return escape(str(x),quote=True)
def require(ok,msg):
    if not ok:raise ValueError(msg)
def integer(x):return type(x) is int and x>=0
def number(x):return type(x) in (float,int) and math.isfinite(x)
def validate_live(doc,inventory,now):
    expected={"schemaVersion","cohort","universe","covered","baseline","additional","remaining","checkedAt","sourceCounts","original","expansion"}
    require(set(doc)==expected and doc["schemaVersion"]==2 and doc["cohort"]=="expanded-research","coverage schema")
    u,c,b,a,r=(doc[k] for k in ("universe","covered","baseline","additional","remaining"))
    require(all(integer(x) for x in (u,c,b,a,r)) and u==inventory["listings"] and b==inventory["datedPrices"] and c==b+a and c+r==u,"coverage reconciliation")
    o,x=doc["original"],doc["expansion"]
    require(set(o)=={"universe","covered","remaining"} and set(x)=={"listings","covered","remaining"} and all(integer(v) for v in [*o.values(),*x.values()]),"cohort schema")
    require(o["universe"]==inventory["originalInventory"]["listings"] and x["listings"]==inventory["expandedReferenceListings"] and o["covered"]+o["remaining"]==o["universe"] and x["covered"]+x["remaining"]==x["listings"] and o["universe"]+x["listings"]==u and o["covered"]+x["covered"]==c and o["remaining"]+x["remaining"]==r,"cohort reconciliation")
    ts=datetime.fromisoformat(doc["checkedAt"].replace("Z","+00:00"))
    require(ts.tzinfo is not None and now-timedelta(minutes=15)<=ts<=now+timedelta(minutes=2),"coverage freshness")
    rows=doc["sourceCounts"];names={v["source"] for v in rows}
    require(len(names)==len(rows) and {"Nasdaq","Euronext","Aquis","Cboe"}<=names<={"Nasdaq","Euronext","Aquis","Cboe","LSEG","TRADEcho","Marketstack"},"source coverage")
    for v in rows:require(set(v)=={"source","observations","exclusive"} and integer(v["observations"]) and integer(v["exclusive"]) and v["exclusive"]<=v["observations"]<=u,"source counts")
    require(sum(v["exclusive"] for v in rows)<=a,"exclusive count")
    return {"source":COVERAGE_PAGE,"observedAt":ts.isoformat(),"combined":c,"baseline":b,"additional":a,"universe":u,"sourceCounts":rows}
def period_year(p):
    require(isinstance(p,str) and re.fullmatch(r"20\d\d(?:-(?:0[1-9]|1[0-2]|Q[1-4]))?",p),"period")
    return int(p[:4])
def housing_snapshot(stock,filename,dataset,as_of):
    d=json.loads((stock/"data"/filename).read_text())
    require(d["schemaVersion"]==1 and d["source"]=="Eurostat" and d["dataset"]==dataset and d["publication"]=="public_statistical_projection","housing scope")
    require(datetime.fromisoformat(d["retrievedAt"]).date()<=as_of and re.fullmatch("[a-f0-9]{64}",d["sourceSha256"]) and re.fullmatch("[a-f0-9]{64}",d["normalizedSha256"]),"housing provenance")
    require(d["sourceDataBrowser"]==f"https://ec.europa.eu/eurostat/databrowser/view/{dataset}/default/table?lang=en","source link")
    series={}
    for s in d["series"]:
        g=s["geo"];rows=s["observations"]
        require(re.fullmatch("[A-Z]{2}",g) and g not in series and rows,"series scope")
        prev=""
        for p,v,f in rows:
            require(period_year(p)<=as_of.year and prev<p and number(v) and v>=0 and isinstance(f,str),"observation")
            prev=p
        series[g]=rows
    require(sum(map(len,series.values()))==d["observationCount"],"count")
    return series,d
def h_change(rows):
    end=rows[-1];previous=str(period_year(end[0])-5)+end[0][4:]
    old=next((r for r in rows if r[0]==previous),None)
    if not old or old[1]<=0 or any("b" in r[2].lower() for r in rows if previous<r[0]<=end[0]):return None
    return (end[1]/old[1]-1)*100,previous,end[0]
def lead(title,scope,fact,meaning,next_step,links):
    return '<article class="ic-lead"><div class="ic-tag">'+e(scope)+'</div><h3>'+e(title)+'</h3><div class="ic-fact">'+e(fact)+'</div><p><b>What it may mean</b> '+e(meaning)+'</p><p><b>What to verify next</b> '+e(next_step)+'</p><div class="ic-links">'+''.join(f'<a href="{e(url)}">{e(label)} ↗</a>' for label,url in links)+'</div></article>'
def build_leads(d,stock):
    daily=d["daily"];week=d["weekly"];as_of=date.fromisoformat(d["asOf"]);cards=[];extras={}
    # Only an editorial source-backed sector lead, never an equity recommendation.
    theme=next((t for t in d["themes"] if t["id"]=="us_grid_equipment"),None)
    if theme:
        rows={r["id"]:r for r in theme["evidence"]}
        if "us-doe-distribution" in rows and "astor-us-contract" in rows:
            a,b=rows["us-doe-distribution"],rows["astor-us-contract"]
            cards.append(lead("Grid equipment and industrial capacity","Structural demand · dated evidence",a["fact"]+" "+b["fact"],"Documented sector demand and a specific contractual exposure. Orders are not realized profit.","Check capacity, delivery dates, margins, cash flow and valuation before drawing an investment conclusion.",[("DOE assessment",a["source"]),("Issuer disclosure",b["source"]),("Grid supply research","https://energy.nordl.dev/grid-supply.html")]))
    reservoirs=[r for r in week["reservoirs"] if number(r.get("changePp")) and number(r.get("value")) and number(r.get("baseline"))]
    if reservoirs:
        r=min(reservoirs,key=lambda x:x["changePp"])
        cards.append(lead("Nordic hydro and power markets","Completed-week observation",f'{r["series"].split(":")[-1]} · {r["date"]}: {r["value"]:.2f}% filled versus {r["baseline"]:.2f}% seasonal normal ({r["changePp"]:+.2f} pp).',"Reservoir deviations provide context for flexibility and potential power-market pressure. They do not predict prices.","Compare inflows, weather, demand, transmission and observed market prices.",[("NVE statistics",NVE),("Energy research","https://energy.nordl.dev/")]))
    try:
        rents,rd=housing_snapshot(stock,"housing-rents-h119.json","prc_hicp_minr",as_of)
        permits,pd=housing_snapshot(stock,"housing-permits-h119.json","sts_cobp_q",as_of)
        over,od=housing_snapshot(stock,"housing-overburden-h122.json","ilc_lvho07a",as_of)
        inc,idd=housing_snapshot(stock,"housing-income-h122.json","ilc_di03",as_of)
        extras["housing"]=sum(x["observationCount"] for x in (rd,pd,od,idd))
        rc,pc=h_change(rents["NO"]),h_change(permits["NO"])
        o=over["NO"][-1]
        if rc and pc:
            cards.append(lead("Housing supply and affordability","National indices · Norway",f'Rent index {rc[0]:+.1f}% ({rc[1]}–{rc[2]}); permit index {pc[0]:+.1f}% ({pc[1]}–{pc[2]}). Housing-cost overburden {o[1]:.1f}% in survey year {o[0]}.',"Opposing rent and permit movements may indicate supply pressure, but the indices have different frequencies; permits are not completions.","Check completed dwellings, inventory, transaction volumes, local rents, financing and developer balance sheets.",[("Eurostat rents",rd["sourceDataBrowser"]),("Eurostat permits",pd["sourceDataBrowser"]),("Eurostat overburden",od["sourceDataBrowser"]),("Housing workspace",HOUSING)]))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError):extras["housing"]=None
    freight=[r for r in week["freight"] if number(r.get("changePct"))]
    if freight:
        r=max(freight,key=lambda x:abs(x["changePct"]))
        cards.append(lead("Freight and commodity logistics","Completed-week observation",f'{r["route"]} · {r["date"]}: index {r["value"]:.2f}; {r["changePct"]:+.1f}% vs exact prior week.',"A change in a grain shipping cost index merits investigation of route economics, not a forecast of freight revenue.","Check bunker costs, route congestion, vessel capacity, cargo demand and charter rates.",[("USDA AMS",FREIGHT),("Shipping workspace","https://stocks.nordl.dev/shipping.html")]))
    try:
        m=json.loads((stock/"data/materials-n77.json").read_text())
        require(m["source"]=="USGS Mineral Commodity Summaries 2026" and m["license"]=="CC0-1.0" and m["schemaVersion"]==1 and m["sourceUrl"]=="https://www.usgs.gov/data/mineral-commodity-summaries-2026-data-release" and len(m["rows"])<=m["sourceNumeric"]<=m["sourceRows"],"mineral provenance")
        require(datetime.fromisoformat(m["retrievedAt"]).date()<=as_of and all(len(r)==len(m["fields"]) for r in m["rows"]),"mineral rows")
        extras["minerals"]=len(m["rows"])
        cards.append(lead("Minerals and industrial inputs","Source coverage · not a current price signal",f'{len(m["rows"]):,} published USGS observations in the reviewed mineral explorer; historical source tables include production and reserves.',"Production and reserve data can support supply-chain research when matched to documented industrial uses. This is coverage, not evidence of a shortage.","Add comparable dated commodity prices, mine capacity and verified buyer exposure before inferring effects on earnings.",[("USGS release",m["sourceUrl"]),("Minerals workspace",MATERIALS)]))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,OverflowError):extras["minerals"]=None
    return cards,extras
def specialist_facts(getter=None):
    """Sentinel and Crypto public aggregates from their published files (same reader as the homepage).
    Each is None when its source cannot be read or validated; nothing is inferred."""
    try:
        import build_home_pulse as hp
    except ImportError:
        return {"sentinel":None,"crypto":None}
    get=getter or hp.fetch
    out={}
    for key,src,fn in (("sentinel","sentinel",lambda t:hp.sentinel_facts(json.loads(t))),("crypto","btc",lambda x:hp.btc_facts(x,hp.optional_daily(get)))):
        try:out[key]=fn(get(hp.SOURCES[src]))
        except Exception:out[key]=None
    return out
def render_command(d,stock,live,facts=None):
    daily=d["daily"];week=d["weekly"];inv=daily["stockwatch"];prod=daily["leivro"];cards,extras=build_leads(d,stock)
    facts=facts if facts is not None else {"sentinel":None,"crypto":None}
    se,cr=facts.get("sentinel"),facts.get("crypto")
    def status(name,state,detail,url):
        return f'<article class="ic-status"><span class="ic-tag">{e(state)}</span><h3>{e(name)}</h3><p>{e(detail)}</p><a href="{e(url)}">Open platform ↗</a></article>'
    status_cards=[
      status("Stockwatch","Observed inventory",f'{inv["datedPrices"]:,}/{inv["listings"]:,} local dated listings; '+(f'{live["combined"]:,}/{live["universe"]:,} combined current-only coverage observed {live["observedAt"]}.' if live else "Combined current-only coverage unavailable; no count inferred."),"https://stocks.nordl.dev/"),
      status("Energy Nordl","Source-dated evidence" if week["reservoirs"] or daily.get("usGrid") else "Unavailable",f'{len(week["reservoirs"])} qualifying completed-week reservoir deviations; '+(f'US grid date {daily["usGrid"]["date"]}.' if daily.get("usGrid") else "US grid snapshot unavailable."),"https://energy.nordl.dev/"),
      status("Leivro","Retrieved catalogue" if prod else "Unavailable",f'{prod["sourceEntries"]:,} source entries across {prod["collections"]} validated collections; possible overlap.' if prod else "Catalogue coverage unavailable.","https://leivro.com/"),
      status("Nordl Sentinel","Official records" if se else "Unavailable",f'{se["n"]} documented corporate cases and {se["enf"]} enforcement records; latest case {se["latest"]["date"]}. Historical evidence, not current risk.' if se else "Sentinel aggregate could not be read or validated; no count inferred.","https://sentinel.nordl.dev/"),
      status("Nordl Crypto","Dated history" if cr else "Unavailable",f'Bitcoin daily close {cr["close"]:,.0f} USD on {cr["date"]} ({cr["yoy"]:+.0f}% over one year); {cr["rows"]:,} daily closes since {cr["first"][:4]}.' if cr else "Crypto history could not be read or validated; no price inferred.","https://crypto.nordl.dev/")]
    gaps=[]
    if not live:gaps.append("Combined current-only equity coverage could not be validated.")
    if not prod:gaps.append("Leivro catalogue source could not be validated.")
    if not daily.get("usGrid"):gaps.append("US electricity snapshot unavailable or outside freshness window.")
    for key,label in (("housing","Housing"),("minerals","Minerals")):
        if extras.get(key) is None:gaps.append(label+" projection unavailable or failed validation.")
    if not se:gaps.append("Sentinel aggregate could not be read or validated.")
    if not cr:gaps.append("Crypto history could not be read or validated.")
    gaps.append("No validated cross-sector return model, valuation ranking or buy/sell signal.")
    gap_items="".join(f"<li>{e(g)}</li>" for g in gaps)
    return '<section class="ic-intro" id="research-leads"><div class="ic-heading"><div><p class="ic-kicker">02 / STANDING THEMES</p><h2>Standing research themes</h2></div><p>Longer-running themes with dated evidence. They change slowly; new changes are listed above. Research leads, not investment recommendations.</p></div><div class="ic-leads">'+("".join(cards) or '<p role="status">No validated research leads available for this edition.</p>')+'</div></section><section id="platform-status"><div class="ic-heading"><div><p class="ic-kicker">02 / PLATFORM STATUS</p><h2>All five platforms</h2></div><p>Coverage, evidence dates and publication boundaries; not a claim of continuous system uptime.</p></div><div class="ic-platforms">'+''.join(status_cards)+'</div><div class="ic-gaps"><h3>What is missing or needs review</h3><ul>'+gap_items+'</ul></div></section>'
def enhance(page,d,stock,live,facts=None):
    marker='<section id="daily">'
    require(page.count(marker)==1 and '</style><main><header>' in page,"briefing layout contract")
    page=page.replace('</style><main><header>','</style><link rel="stylesheet" href="/intelligence/command-center.css?v=q14"><main class="ic-shell"><header class="ic-header">',1)
    page=page.replace('<nav><a href="https://nordl.dev/">Nordl home</a>','<nav aria-label="Intelligence navigation"><a href="https://nordl.dev/">Nordl home</a><a href="#what-changed">What changed</a><a href="#research-leads">Standing themes</a><a href="#platform-status">Platform status</a><a href="/intelligence/archive/">Archive</a>',1)
    page=page.replace(marker,render_command(d,stock,live,facts)+marker,1)
    return page
