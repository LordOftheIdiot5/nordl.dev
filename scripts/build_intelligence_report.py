"""Build the public aggregate edition in a staged site directory, never publish source clones."""
import argparse,json,os,subprocess,sys,tempfile
from datetime import datetime,timezone
from pathlib import Path
from urllib.request import Request,urlopen
from intelligence_command_center import COVERAGE_URL, COVERAGE_PAGE, validate_live, enhance, specialist_facts
from intelligence_findings import build as build_findings, render as render_findings
ENERGY="https://energy.nordl.dev/data/energy.json"
LEIVRO="https://leivro.com/data-products/coverage.json"
def fetch(url,limit):
    with urlopen(Request(url,headers={"User-Agent":"Nordl briefing (+https://nordl.dev/intelligence/)","Accept-Encoding":"identity"}),timeout=20) as r:
        if r.status!=200 or r.geturl()!=url:raise ValueError("unexpected source response")
        raw=r.read(limit+1)
    if not 0<len(raw)<=limit:raise ValueError("source size")
    return json.loads(raw)
def source_file(root,name,url,limit):
    try:d=fetch(url,limit)
    except (ValueError,OSError):d={}
    p=root/name;p.write_text(json.dumps(d),encoding="utf-8");return p
def build(stock,site):
    stock=stock.resolve();site=site.resolve()
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        energy=source_file(tmp,"energy.json",ENERGY,8*1024*1024)
        leivro=source_file(tmp,"leivro.json",LEIVRO,256*1024)
        out=tmp/"result"
        subprocess.run([sys.executable,str(stock/"scripts/nordl_briefing_n48.py"),
            "--as-of",str(datetime.now(timezone.utc).date()),"--energy-file",str(energy),
            "--leivro-file",str(leivro),"--out",str(out),"--public-aggregate","--public-evidence-paths","--fetch-public-context"],check=True)
        d=json.loads((out/"briefing.json").read_text());page=(out/"briefing.html").read_text()
        if d["publication"]!="public_aggregate_noindex" or not d["daily"]["stockwatch"] or "noindex" not in page or "SOURCE-LINKED PUBLIC AGGREGATES" not in page or "REVIEW CANDIDATE" in page:raise ValueError("public aggregate contract")
        if 'id="evidence-graph"' in page or 'class="graph-story"' in page or "data-link-status=" in page:raise ValueError("review graph leakage")
        if page.count('class="public-path"')!=3 or page.count('id="public-evidence-paths"')!=1:raise ValueError("public evidence projection unavailable or unexpected")
        if not d["weekly"]["start"]<=d["weekly"]["end"]<d["asOf"]:raise ValueError("completed week")
        original=json.loads((stock/"data/listing-coverage-v1.json").read_text())
        extra=json.loads((stock/"data/grid-listing-expansion-v1.json").read_text())
        n=len(original["records"])+len(extra["records"])
        inventory=d["daily"]["stockwatch"]
        if inventory["listings"]!=n or inventory["expandedReferenceListings"]!=len(extra["records"]) or inventory["originalInventory"]["listings"]!=len(original["records"]):raise ValueError("expanded inventory mismatch")
        if inventory["datedPrices"]+inventory["missingPrices"]!=n:raise ValueError("inventory arithmetic")
        # Prefer the stable first-party expanded JSON contract, not brittle HTML source-name matching.
        live=None
        live_reason=None
        try:
            live=validate_live(fetch(COVERAGE_URL,16384),inventory,datetime.now(timezone.utc))
        except (ValueError,OSError,TypeError,KeyError,AttributeError,OverflowError) as exc:
            live_reason=type(exc).__name__+": "+str(exc)[:120]
        # Replace exactly one existing combined card if the old parser succeeded.
        import re
        page,count=re.subn(r'<article class="coverage-primary">.*?</article>',"",page,count=1,flags=re.S)
        marker='<section id="daily"><h2>Daily overview</h2><div class="grid">'
        if page.count(marker)!=1:raise ValueError("report layout contract")
        from html import escape
        if live:
            remaining=live["universe"]-live["combined"]
            warning=f'<article class="coverage-primary" data-coverage-state="observed"><small>Combined current-only price coverage</small><strong>{live["combined"]}/{live["universe"]}</strong><p>{live["baseline"]} local dated listings + {live["additional"]} unique additional source observations · {remaining} still missing</p><p>Observed {escape(live["observedAt"])} · current-only coverage, not completed-session freshness. Source snapshots may expire.</p><a href="{COVERAGE_PAGE}">Check live coverage</a></article>'
            d["unavailable"].pop("currentPriceCoverage",None)
        else:
            warning=f'<article class="coverage-primary" data-coverage-state="unavailable" role="status"><small>Combined current-only price coverage</small><strong>Unavailable</strong><p>Live coverage could not be validated. No count inferred.</p><a href="{COVERAGE_PAGE}">Check live coverage</a></article>'
            d["unavailable"]["currentPriceCoverage"]="Expanded summary unavailable or inconsistent"
        d["daily"]["currentPriceCoverage"]=live
        page=page.replace(marker,marker+warning,1)
        # Rebuild the old parser's generic error line; no stale warning on verified recovery.
        if live:page=page.replace("<li>currentPriceCoverage: unavailable or invalid</li>","")
        print("Q14_COVERAGE "+json.dumps({"state":"observed" if live else "unavailable","reason":live_reason,"combined":live["combined"] if live else None,"universe":n}))
        page=enhance(page,d,stock,live,specialist_facts())
        # Intelligence engine v1: what changed since the last edition (workplan section 10).
        # A failure leaves an explicit unavailable notice and never blocks the deployment.
        anchor='<section class="ic-intro" id="research-leads">'
        if page.count(anchor)!=1:raise ValueError("research leads anchor")
        try:
            findings=build_findings(d["asOf"])
            section=render_findings(findings)
            (site/"intelligence").mkdir(parents=True,exist_ok=True)
            (site/"intelligence/findings.json").write_text(json.dumps(findings,ensure_ascii=False),encoding="utf-8")
            print("NORDL_FINDINGS "+json.dumps({"edition":findings["edition"],"shown":len(findings["findings"]),"candidates":findings["candidates"],"repeatsDropped":findings["repeatsDropped"],"gaps":findings["gaps"]}))
        except Exception as exc:
            section='<section class="ic-intro" id="what-changed"><div class="ic-heading"><div><p class="ic-kicker">01 / WHAT CHANGED</p><h2>What changed since the last edition</h2></div></div><p role="status">Change detection was unavailable for this edition; nothing is inferred.</p></section>'
            print("::warning::findings unavailable: "+type(exc).__name__)
        page=page.replace(anchor,section+anchor,1)
        # Only the rendered aggregate edition is published. No source clones,
        # quote files, raw data, private records, or intermediate JSON are copied.
        target=site/"intelligence/index.html";target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(page,encoding="utf-8")
        live=d["daily"].get("currentPriceCoverage")
        print("NORDL_PUBLIC_INTELLIGENCE "+json.dumps({"date":d["asOf"],"inventory":d["daily"]["stockwatch"]["datedPrices"],"universe":n,"combinedObserved":live["combined"] if live else None,
            "completedWeek":d["weekly"]["start"],"freightRows":len(d["weekly"]["freight"]),"reservoirRows":len(d["weekly"]["reservoirs"]),"usGridDate":(d["daily"].get("usGrid") or {}).get("date"),"unavailable":d["unavailable"]}))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--stockwatch",required=True,type=Path);p.add_argument("--site",required=True,type=Path);a=p.parse_args()
    build(a.stockwatch,a.site)
