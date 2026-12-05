"""Build the public aggregate edition in a staged site directory, never publish source clones."""
import argparse,json,os,subprocess,sys,tempfile
from datetime import datetime,timezone
from pathlib import Path
from urllib.request import Request,urlopen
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
        live=d["daily"].get("currentPriceCoverage")
        if live and (live["universe"]!=n or live["combined"]!=live["baseline"]+live["additional"] or not 0<=live["combined"]<=n):raise ValueError("live coverage mismatch")
        if live is None:
            marker='<section id="daily"><h2>Daily overview</h2><div class="grid">'
            if page.count(marker)!=1:raise ValueError("report layout contract")
            warning='<article class="coverage-primary" data-coverage-state="unavailable" role="status"><small>Combined current-only price coverage</small><strong>Unavailable</strong><p>Live coverage could not be validated. No count inferred.</p><a href="https://stockwatch-nasdaq-display.gauchovidar.workers.dev/coverage-expanded">Check live coverage</a></article>'
            page=page.replace(marker,marker+warning,1)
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
