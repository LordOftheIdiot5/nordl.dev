"""Opt-in Live regression. Uses public Nordl projections once, then replays in memory.
Run from the checkout root with Python Playwright and Chromium installed.
No real provider, archive or broadcast requests. All faults injected inside the browser test.
"""
import argparse
import json
import mimetypes
import live_shared
from pathlib import Path
from urllib.parse import urlsplit
from urllib.error import HTTPError
from urllib.request import urlopen, Request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://nordl.dev/"
URLS = ([ORIGIN + "data/live/" + n + ".json" for n in ("earthquakes","natural-events","space-weather","satellites")] +
        ["https://energy.nordl.dev/data/" + n + ".json" for n in ("fingrid-v1","fingrid-v2","energy")] +
        ["https://stocks.nordl.dev/data/" + n + ".json" for n in ("economic-feeds","cboe-eod-closes-v1","listing-coverage-v1")] +
        ["https://energy.nordl.dev/data/us-grid-v1.json","https://energy.nordl.dev/data/economics-v1.json",
         "https://stocks.nordl.dev/data/company-economic-segments-v1.json",
         "https://energy.nordl.dev/data/economic-reference-v1.json"])


SHARED = {k:ORIGIN+"data/live/"+k+".json" for k in live_shared.SOURCES}


def grab(url):
    with urlopen(Request(url, headers={"User-Agent":"Nordl Live candidate (+https://nordl.dev/)"}), timeout=25) as r:
        assert r.geturl() == url and r.status == 200
        body = r.read(8000001)
        assert len(body) <= 8000000
        return body


def test_browser(docs, shots):
    errors = []
    offline = False
    inputs = docs.copy()

    def route(req):
        url = req.request.url.split("?")[0]
        if url in inputs:
            return req.fulfill(body=inputs[url] if not offline else b"", status=503 if offline else 200,
                               content_type="application/json", headers={"Access-Control-Allow-Origin":"*"})
        if url.startswith(ORIGIN):
            path = (ROOT / urlsplit(url).path.lstrip("/")).resolve()
            if path.is_dir():
                path = path / "index.html"
            if path.is_relative_to(ROOT) and path.is_file():
                return req.fulfill(path=str(path), content_type="application/javascript" if path.suffix==".js"
                                   else mimetypes.guess_type(str(path))[0] or "application/octet-stream")
        return req.abort()

    def refresh(page):
        page.evaluate("() => window.testRefresh()")
        page.wait_for_timeout(500)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width, height in [(1920,1080),(390,844),(1440,900),(320,720)]:
            page = browser.new_page(viewport={"width":width, "height":height}, service_workers="block")
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console",lambda msg: errors.append(msg.text[:220]) if msg.type=="error" and
                    "Failed to load resource" not in msg.text else None)
            page.route("**/*",route)
            page.add_init_script("""const oldInterval=window.setInterval;
                window.setInterval=(fn,ms,...rest)=>{
                  if(ms===300000)window.testRefresh=fn;
                  return oldInterval(fn,ms,...rest)
                }""")
            fixed = width == 1920
            page.goto(ORIGIN+"live/?motion=0&scene=earth"+("&obs=1" if fixed else ""))
            page.wait_for_function("window.NordlLive && Object.keys(NordlLive.meta).length===(document.body.classList.contains('obs')?6:9) && Object.keys(NordlLayers.meta).length===4",timeout=15000)
            assert page.evaluate("Object.values({...NordlLive.meta,...NordlLayers.meta}).every(m=>m.ok)"), page.evaluate("NordlLive.meta")
            assert page.locator("#issuer-updates").evaluate("el=>el.hidden") == fixed
            if not fixed:
                page.wait_for_function("document.querySelector('#issuer-updates p').textContent.includes('unavailable')")
                assert page.locator("#issuer-updates li").count()==0
            assert page.evaluate("NordlLive.status().every(s=>s.cards.every(id=>document.getElementById(id)))")
            scenes = ["earth","energy","markets","commodities","launches"]
            if not fixed:
                page.wait_for_function("Object.keys(NordlBrief.meta).length===NordlBrief.names.length")
                assert page.locator("#calendarButton").get_attribute("hidden") is None
                page.locator("#sections [data-group=Energy]").click()
                page.locator("#dots button[aria-label='Industry benchmarks']").click()
                assert page.locator(".indPlot svg").is_visible()
                assert page.locator(".indPick button").count()>=2
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                page.locator(".indPick button").nth(1).click()
                assert page.locator(".indPick button").nth(1).get_attribute("aria-pressed")=="true"
                assert page.evaluate("NordlLive.data.econ.series.some(s=>s.key==='eia:RBRTE')")
                page.locator("#sections [data-group=Markets]").click()
                page.locator("#dots button[aria-label='Companies to watch']").click()
                for group in range(6):
                    page.locator("#leadersBoard nav button").nth(group).click()
                    assert page.locator(".watchRows article").count()==6
                    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                assert "Nordea" in page.locator("#leadersBoard").inner_text()
                page.locator("#sections [data-group=World]").click()
                page.locator("#dots button[aria-label='City forecasts']").click()
                assert page.locator("#forecastBoard").is_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                page.locator("#sections [data-group=World]").click()
                page.locator("#dots button[aria-label='US weather watch']").click()
                assert page.locator("#weatherBoard").is_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                page.evaluate("scrollTo(0,0)")
                page.locator("#sections [data-group=World]").click()
                page.locator("#dots button").last.click()
                assert page.locator("#stage").get_attribute("data-scene")=="brief"
                assert page.locator("#worldWire a").count()>0
                assert page.locator("#worldFx table").count()==1
                assert page.locator("#worldVolume .event-name").count()>0
                if page.locator(".more-releases").count():
                    page.locator(".more-releases").click()
                    assert page.locator("#worldWire a").count()>6
                    page.locator(".more-releases").click()
                    page.evaluate("scrollTo(0,0)")
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                if shots:
                    page.screenshot(path=str(shots / f"brief-{width}.png"),full_page=True,style="footer.crawl{position:static!important}")
            else:
                assert page.evaluate("Object.keys(NordlBrief.meta).length===0")
            for i, name in enumerate(scenes):
                page.evaluate("i=>NordlLive.show(i)", i)
                page.wait_for_timeout(560)
                assert page.locator("#stage").get_attribute("data-scene")==name
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), (width,name)
                assert "NaN" not in page.locator(".scene.on").inner_text()
                assert page.evaluate("NordlLive.status().every(s=>s.cards.every(id=>document.getElementById(id)))")
                if fixed:
                    assert page.locator(".lv-data:visible").count()==0
                    assert page.evaluate("""[...document.querySelectorAll('.scene.on .card, .scene.on p.src')].every(x=>
                        x.getBoundingClientRect().bottom<=1081)"""), name
                if shots and width in (390,1920):
                    # Place the sticky footer at the document end only in the stitched mobile screenshot.
                    page.screenshot(path=str(shots / f"{name}-{width}.png"), full_page=True,
                                    style="footer.crawl{position:static!important}" if not fixed else None)
                if name=="markets":
                    if width < 860:
                        sectors = page.locator("#sectorList li")
                        assert sectors.count() > 0 and sectors.first.is_visible()
                        assert sectors.evaluate_all("rows=>rows.every(x=>x.scrollWidth<=x.clientWidth+1 && x.querySelector('b').textContent.endsWith('%'))")
                    # Compare only the part of the venue sample that still
                    # has an exact listing and exchange identity.
                    assert page.evaluate("""()=>{
                      const {cboe:c,listings}=NordlLive.data;
                      const paired=c.rows.filter(r=>r.previous&&Number.isFinite(r.changePct));
                      const identified=paired.filter(r=>listings.records.some(l=>
                        l.id===r.listingId&&(!l.mic||l.mic===r.mic)));
                      return paired.length===c.coverage.withChange&&identified.length>0&&
                        document.getElementById('mHero').innerText.includes(identified.length+" of "+c.rows.length);
                    }""")
                    if not fixed:
                        page.locator("#mHero .lv-data").click()
                        page.locator("dialog[open]").get_by_text("Broadcast", exact=True).first.wait_for(timeout=4000)
                        assert "Cboe Europe" in page.locator("dialog[open]").inner_text()
                        assert page.evaluate("""()=>{
                          const dialog = document.querySelector("dialog[open]");
                          return dialog.innerText.includes(NordlLive.data.cboe.session) &&
                            [...dialog.querySelectorAll("dt")].some(n=>n.textContent==="Observed" &&
                              n.nextElementSibling.textContent==="Not supplied");
                        }""")
                        page.keyboard.press("Escape")
                if name=="energy":
                    assert "%" in page.locator("#gFin").inner_text()
                    if not fixed:
                        assert "Retained" not in page.locator("#gFin .fresh").inner_text()
                        assert page.evaluate("""()=>{
                          const pair=NordlLive.finView().paired;
                          return document.querySelector('#gFin').innerText.includes(new Date(pair).toISOString().slice(11,16));
                        }""")
            assert "NASA" in page.locator("#crawl").text_content()
            assert "Cboe" not in page.locator("#crawl").text_content()
            assert page.locator("#launchPin").is_visible()
            assert page.evaluate("""()=>{const r=document.getElementById("earth").getBoundingClientRect();
                const p=document.getElementById("launchPin").getBoundingClientRect();
                const fixed = document.body.dataset.layout === "fixed";
                return Math.abs(p.x+p.width/2-r.x-r.width*(fixed ? .38 : .5))<2 &&
                    Math.abs(p.y+p.height/2-r.y-r.height*(fixed ? .54 : .5))<2}"""), width
            assert page.locator("#theme").get_attribute("aria-pressed")=="false"
            if fixed:
                assert page.locator(".mission-panel").bounding_box()["height"] <= 898
                assert not page.locator("#theme").is_visible()
                assert page.evaluate("document.querySelector('.earth-side').scrollHeight<=document.querySelector('.earth-side').clientHeight+1")
                for j in range(6):
                    page.evaluate("j=>document.querySelectorAll('#launchList button')[j].click()",j)
                    box = page.locator(".mission-panel").bounding_box()
                    assert box["height"]+box["y"]<=1016, (j,box)
            else:
                assert page.evaluate("""document.querySelector('#dots').getBoundingClientRect().top >= document.querySelector('.nsm-live summary').getBoundingClientRect().bottom ||
                    document.querySelector('#dots').getBoundingClientRect().right <= document.querySelector('.nsm-live summary').getBoundingClientRect().left""")
                page.locator("#calendarButton").click()
                assert page.locator("#missionCalendar a").count()>0
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                if shots:
                    page.screenshot(path=str(shots / f"calendar-{width}.png"),full_page=True,style="footer.crawl,.bar{position:static!important}")
                page.locator("#calendarButton").click()
                page.locator("#launchList button").filter(has_text="CAPSTONE").click()
                assert "CAPSTONE" in page.locator("#launchName").text_content()
                assert "09:55 UTC" in page.locator("#launchTime").inner_text()
                assert "Māhia" in page.locator("#launchTag").text_content()
                page.locator("#sections [data-group=World]").click()
                assert page.locator("#scene-earth #globeBox").count()==1
                if width == 390:
                    page.locator("#theme").click()
                    page.wait_for_selector('#theme[aria-pressed=true]')
                    page.locator("#theme").click()
                    page.wait_for_selector('#theme[aria-pressed=false]')
                if width < 860:
                    page.locator("#sections [data-group=Energy]").click()
                    for el in ["flowRows","finRows"]:
                        assert "MW" in page.locator("#"+el).inner_text()
                page.locator("#sections [data-group=World]").click()
            print(width, page.evaluate("NordlLive.earthKind()"), "five scenes", flush=True)
            if fixed:
                offline = True
                refresh(page)
                assert page.evaluate("""['gRenew','gFin','mHero','commod','swPanel','eqPanel','evPanel'].every(id=>
                    document.getElementById(id).textContent.toLowerCase().includes('retained'))"""),page.evaluate("NordlLive.status()")
                assert page.evaluate("!document.querySelector('.fresh.live')")
                offline = False
                for url in inputs:
                    inputs[url]=b'{}'
                refresh(page)
                assert page.evaluate("NordlLive.status().every(s=>Object.values(s.feeds).every(v=>v==='retained'))")
                inputs.update(docs)
                # Deliberately misalign Fingrid and break a single NOAA section.
                fg = json.loads(docs[URLS[5]])
                # The last slot may already be null. Remove a real paired
                # reading to exercise the regression guard, even in that case.
                feeds = {f["datasetId"]: f["points"] for f in fg["feeds"]}
                production = {p["time"] for p in feeds[192] if p["value"] is not None}
                pair = max((p for p in feeds[193] if p["time"] in production and
                            p["value"] is not None and p["value"] > 0), key=lambda p:p["time"])
                pair["value"] = None
                inputs[URLS[5]] = json.dumps(fg).encode()
                inputs[URLS[4]] = b'{}'
                sw = json.loads(docs[URLS[2]])
                sw["sections"]["solarWind"]["data"] = {}
                inputs[URLS[2]] = json.dumps(sw).encode()
                cb = json.loads(docs[URLS[8]])
                cb["rows"][0]["close"] = 0
                inputs[URLS[8]] = json.dumps(cb).encode()
                refresh(page)
                assert page.evaluate("""!NordlLive.meta.fingrid2.ok && !NordlLive.meta.cboe.ok &&
                  NordlLayers.feeds['space-weather'].sections.solarWind.status==='carried'""")
                inputs.update(docs)
                refresh(page)
                future = json.loads(docs[URLS[6]])
                future["grid"]["checkedAt"] = "2099-01-01T00:00:00Z"
                inputs[URLS[6]] = json.dumps(future).encode()
                inputs[URLS[7]] = b'{"series":[]}'
                fg["publicAuthorized"] = False
                inputs[URLS[5]] = json.dumps(fg).encode()
                refresh(page)
                assert page.evaluate("""!NordlLive.meta.energy.ok && !NordlLive.meta.econ.ok &&
                    !NordlLive.data.fingrid2 && document.querySelector('#gFin').textContent.includes('%')""")
                inputs.update(docs)
                refresh(page)
                assert page.evaluate("Object.values({...NordlLive.meta,...NordlLayers.meta}).every(m=>m.ok)")
                print("HTTP failures, malformed JSON objects, partial feeds, misaligned slots and recovery passed",flush=True)
            page.close()
        for w,h in ((1440,900),(390,844),(320,740),(1920,1080)):
            page=browser.new_page(viewport={"width":w,"height":h})
            page.route("**/*",route)
            page.on("pageerror",lambda error:errors.append(str(error)))
            page.goto(ORIGIN+"live/?scene=grid&motion=0")
            for scene in ("grid","air","sea"):
                page.locator("#sections [data-group="+("Energy" if scene=="grid" else "World")+"]").click()
                page.locator("#dots button").nth({"grid":6,"air":7,"sea":8}[scene]).click()
                page.wait_for_selector("#netRows button",timeout=7500)
                page.wait_for_timeout(800)
                print(scene,w,page.locator("#netStat").text_content(),page.locator("#netDetail").text_content(),flush=True)
                assert page.locator("#netOverlay").is_visible()
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                if shots and w in (390,1440):
                    page.screenshot(path=str(shots/f"{scene}-{w}.png"),full_page=True,style="footer.crawl{position:static!important}")
                page.locator("#netRows button").first.click()
                assert page.locator("#netRows button").first.get_attribute("aria-pressed")=="true"
                page.locator("#netRows button").first.click()
            page.locator("#dots button").first.click()
            assert page.locator("#scene-earth #globeBox").count()==1
            page.close()
        for w,h in ((1440,900),(390,844),(320,760),(1920,1080)):
            page=browser.new_page(viewport={"width":w,"height":h})
            page.route("**/*",route)
            page.on("pageerror", lambda error:errors.append(str(error)))
            requests=[]
            page.on("request",lambda r: requests.append(r.url))
            fixed=w==1920
            page.goto(ORIGIN+"live/"+("?obs=1&program=world,earth,launches&dwell=90" if fixed else "?dwell=90"))
            page.wait_for_selector("#scene-world.on")
            page.wait_for_function("document.getElementById('focusCount').textContent.length>0")
            if fixed:
                assert page.evaluate("!NordlLive.scenes.some(s=>s.id==='brief') && !Object.keys(NordlBrief.meta).length")
                assert page.locator("#monitorSwitch").is_hidden() and page.locator("#monitorFeed").is_hidden()
                assert not page.locator("#watchVideo").is_visible()
                page.wait_for_timeout(3100)
                assert page.locator("#worldTrail").is_visible()
                assert page.locator("#worldFocus").bounding_box()["y"]+page.locator("#worldFocus").bounding_box()["height"]<1016
            else:
                page.wait_for_selector("#focusLinks a")
                page.wait_for_function("/CC BY-SA|GDELT|Bluesky/.test(document.getElementById('focusCredit').textContent)")
                assert page.locator("#cityGrid a").count()==18
                assert page.locator("#capTable li").count()==20
                assert page.locator("#glFrame iframe").count()==0
                page.wait_for_timeout(1500)
                assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
                assert not any("youtube" in u for u in requests)
            if shots:
                page.screenshot(path=str(shots/f"world-{w}.png"),full_page=not fixed,style="footer.crawl{position:static!important}" if not fixed else "")
            if not fixed:
                first=page.locator("#focusCopy").text_content()
                page.locator("#nextStory").click()
                assert page.locator("#focusCopy").text_content()!=first
                page.locator("#previousStory").click()
                assert page.locator("#focusCopy").text_content()==first
                assert page.locator("#pause").get_attribute("aria-label")=="Resume rotation"
                page.locator("#watchVideo").click()
                assert not any("youtube" in u for u in requests)
                assert page.locator("#channelChoice button").count()==4
                for i in range(4):
                    page.locator("#channelChoice button").nth(i).click()
                    frame=page.locator("#videoWindow iframe")
                    assert frame.count()==1 and frame.get_attribute("src").startswith("https://www.youtube-nocookie.com/embed/")
                    assert frame.bounding_box()["height"]>=200
                page.keyboard.press("Escape")
                page.wait_for_function("!document.querySelector('iframe')")
                assert page.locator("#pause").get_attribute("aria-label")=="Resume rotation"
                page.locator("#sections [data-group=Space]").click()
                page.wait_for_selector("#launchList button:has-text('Blue Moon')")
                page.locator("#launchList button").filter(has_text="Starliner").click()
                assert "Atlas V" in page.locator("#launchVehicle").inner_text()
                assert page.locator("#launchCountdown").is_hidden()
                page.locator("#sections [data-group=World]").click()
                page.locator("#dots button").last.click()
                assert page.locator("#worldDigest a").count()>1
                page.locator("#next").click()
                assert page.locator("#stage").get_attribute("data-scene")=="earth"
            page.close()
            print("World",w,"passed",flush=True)
        page=browser.new_page(viewport={"width":1920,"height":1080})
        requests=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request",lambda req: requests.append(req.url))
        page.route("**/*",route)
        page.goto(ORIGIN+"live/?obs=1&production=1&program=world,earth&motion=0")
        page.wait_for_function("window.NordlLive && NordlLive.data.econ && NordlLive.data.fingrid2")
        assert page.evaluate("NordlLive.scenes.map(s=>s.id)")==["earth","energy","markets","commodities","launches"]
        for i in range(5):
            page.evaluate("i=>NordlLive.show(i)",i)
            page.wait_for_timeout(300)
            assert page.locator("#onAir4").is_visible()
            assert not page.locator("#onAir4").get_by_text("Data check").count()
            assert page.evaluate("""[...document.querySelectorAll('#onAir4 *')].every(e=>{
              const r=e.getBoundingClientRect();
              return r.x>=96&&r.y>=54&&r.right<=1824&&r.bottom<=1026&&e.scrollWidth<=e.clientWidth+1;
            })""")
        assert not any("nordl-live-desk" in url or "youtube" in url for url in requests)
        assert page.evaluate("!Object.keys(NordlBrief.meta).length && !document.querySelector('iframe')")
        page.evaluate("()=>{delete NordlLive.data.econ;NordlLive.show(3)}")
        assert "Waiting for a verified update" in page.locator("#onAir4").inner_text()
        page.close()
        print("OBS 4A allowlist, margins and unavailable fallback passed",flush=True)
        page=browser.new_page(viewport={"width":390,"height":844})
        page.route("**/*",route)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"live/?scene=world&monitor=conflict")
        page.wait_for_selector("#monitorFilters")
        page.wait_for_function("NordlBrief.feeds['world-reports']")
        page.evaluate("""()=>{
          const day=new Date().toISOString().slice(0,10);
          const f=NordlBrief.feeds["world-reports"];
          f.data.items=["A cargo ship was attacked in the Red Sea.","A power station was attacked in Sudan."].map((title,i)=>({
            day,title,topic:"Armed conflicts and attacks",url:"https://en.wikipedia.org/wiki/Portal:Current_events/",
            citations:[{url:"https://example.org/"+i,publisher:"Fixture"}]}));
          NordlWorld.display();
        }""")
        page.locator('#monitorFilters [data-filter="shipping"]').click()
        assert page.locator("#focusRegion").inner_text()=="Red Sea"
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        page.locator('#monitorFilters [data-filter="all"]').click()
        page.locator("#riskToggle").click()
        page.locator('#riskOverview button[title*="Red Sea"]').click()
        assert "Freight costs" in page.locator("#riskDetail").inner_text()
        assert "cargo ship" in page.locator("#riskDetail section").first.inner_text()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        page.locator("#conflictToggle").click()
        assert page.locator("#riskDetail").is_hidden()
        page.locator('#monitorList button').filter(has_text="Sudan").click()
        assert page.locator("#focusRegion").inner_text()=="Sudan"
        page.evaluate("NordlBrief.feeds['world-reports'].data.items=[];NordlWorld.display()")
        assert "No matching reports" in page.locator("#worldFocus").inner_text()
        assert not page.locator("#focusLinks a").count()
        page.locator("#allNews").click()
        assert page.locator("#monitorFeed").is_hidden()
        page.close()
        print("Conflict filters, region selection, withdrawal and empty coverage passed",flush=True)
        page=browser.new_page(viewport={"width":390,"height":844})
        page.route("**/*",route)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"live/?scene=world&monitor=signals")
        page.wait_for_selector("#signalCoverage")
        page.wait_for_function("NordlLive.data.energy && NordlLive.meta.energy.ok")
        page.evaluate("""()=>{
          const day=new Date().toISOString().slice(0,10);
          const data=NordlLive.data.energy;
          data.generated=new Date().toISOString();
          data.gasStorage={source:"GIE AGSI",countries:[{date:day,code:"EU",fullPct:61.5,changePct:-0.35}]};
          NordlWorld.display();
        }""")
        page.locator('#monitorFilters [data-filter="energy"]').click()
        page.locator('#monitorList [data-item="watch/gas"]').click()
        assert page.locator("#signalChart").is_visible()
        assert "61.5%" in page.locator("#signalChart").inner_text()
        assert page.locator("#monitorTV").is_hidden()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        page.evaluate("NordlLive.data.energy.gasStorage.countries[0].stale=true;NordlWorld.display()")
        assert page.locator('#monitorList [data-item="watch/gas"]').count()==0
        assert "Gas storage fell" not in page.locator("#focusCopy").inner_text()
        page.locator("#allNews").click()
        assert page.locator("#signalChart").is_hidden() and page.locator("#signalCoverage").is_hidden()
        page.close()
        print("Signal selection, source withdrawal and isolation passed",flush=True)
        page=browser.new_page(viewport={"width":1440,"height":900})
        page.route("**/*",route)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"live/?scene=earth")
        page.wait_for_function("window.NordlReports && window.NordlWorld")
        for width in (1440,390):
            page.set_viewport_size({"width":width,"height":900})
            assert page.evaluate("""()=>{
              const el=document.querySelector('#webLocator');
              const first={priority:true,place:"Black Sea",source:"Fixture",title:"A regional report",
                why:"A change has yet to be verified.",citations:[{}],url:"https://example.org/1"};
              const show=item=>NordlReports.wire({news:()=>item?[item]:[]},true);
              show(first);
              if(el.offsetWidth<50||el.querySelector('img').offsetWidth>145)return false;
              show({source:"Fixture",title:"Next headline",url:"https://example.org/2"});
              if(el.offsetWidth||el.dataset.place||el.querySelector('img').offsetWidth)return false;
              show(first);show(null);
              return el.hidden&&!el.dataset.place;
            }""")
        page.close()
        print("Locator removed on next headline and empty feed, phone and desktop passed",flush=True)
        page=browser.new_page(viewport={"width":1920,"height":1080})
        page.route("**/*",route)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"live/?obs=1&production=1&bulletin=1&motion=0")
        page.wait_for_selector("#pgEdition")
        assert page.evaluate("""()=>{
          const day=new Date().toISOString().slice(0,10);
          const r={day,place:"Bangladesh",citations:[{publisher:"Source"}],title:"Several people are killed and at least 20 others are injured in clashes between groups in Bangladesh."};
          const summary=NordlWorld.briefing(r);
          if(!summary?.[0].includes("Clashes")||summary[0].includes("20 others")||NordlWorld.briefing({...r,old:true}))return false;
          const now=Date.now;
          const t=now();
          Date.now=()=>t+3600000;
          const due=NordlProgramme.due();
          Date.now=now;
          return due&&!NordlProgramme.due()&&!NordlVoice.active&&!document.querySelector("#pgAudio").textContent;
        }""")
        assert page.evaluate("!Object.keys(NordlBrief.meta).length && !document.querySelector('iframe')")
        page.close()
        page=browser.new_page(viewport={"width":1360,"height":860})
        page.route("**/*",route)
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.goto(ORIGIN+"live/?dwell=120&motion=0")
        page.wait_for_function("window.NordlLive && Object.keys(NordlBrief.meta).length===NordlBrief.names.length")
        page.locator("#pause").click()
        page.locator("#watchVideo").click()
        page.locator("#channelChoice button").first.click()
        page.locator("#armCoverage").check()
        page.locator("#closeVideo").click()
        page.wait_for_function("!document.querySelector('iframe')")
        page.evaluate("""()=>{
          const iso=m=>new Date(Date.now()-m*60000).toISOString().slice(0,19)+'Z';
          NordlLayers.meta.earthquakes={ok:false};
          NordlBrief.meta['news-desk']={ok:true};
          const desk=NordlBrief.feeds['news-desk']={status:'ok',interrupt:true,observedAt:iso(4),retrievedAt:iso(2),data:{items:[]}};
          const one={publisher:'AP',url:'https://apnews.com/article/fixture1',topic:'Air travel',
                     decision:'Airspace closure reported in Japan',area:'Japan',indexed:iso(5)};
          const two={...one,publisher:'BBC',url:'https://www.bbc.com/news/fixture2'};
          const check=()=>NordlWorld.newsroom().some(r=>r.corroborated);
          for(const item of [one,{...two,indexed:iso(45)},{...two,url:one.url},{...two,decision:'Airspace reopening reported in Japan'}]){
            desk.data.items=[one,item];if(check())throw Error('unsafe news interruption');
          }
          const directA={...one,publisher:'Axios',url:'https://bsky.app/profile/axios.com/post/3klavmfcrpt26'};
          const directB={...one,publisher:'Semafor',url:'https://bsky.app/profile/semafor.com/post/3klavmfcrpt27'};
          const relatedA={...directA,publisher:'France 24',url:'https://bsky.app/profile/france24.com/post/3klavmfcrpt26'};
          const relatedB={...directB,publisher:'RFI',url:'https://bsky.app/profile/rfi.fr/post/3klavmfcrpt27'};
          desk.data.items=[relatedA,relatedB];
          if(check()||NordlWorld.newsroom().length!==1)throw Error('same newsroom group');
          desk.data.items=[directA,{...directB,reportOnly:true,summary:one.decision,decision:''}];
          if(check()||NordlWorld.newsroom().length!==1)throw Error('syndication');
          desk.data.items=[directA,directB];
          if(!check()||NordlWorld.nextBulletin())throw Error('stale direct pair took over');
          desk.data.items=[directA,{...directB,indexed:iso(1)}];
          const fresh=NordlWorld.newsroom()[0];
          if(!fresh.breaking||fresh.postedAt!==directA.indexed)throw Error('missing original clock');
          desk.data.items=[one,two];
          desk.status='carried';if(check())throw Error('retained bulletin');
          desk.status='ok';if(!check())throw Error('corroboration');
        }""")
        page.wait_for_timeout(1400)
        assert not page.locator("#scene-report").is_visible()
        page.locator("#pause").click()
        page.wait_for_selector("#scene-report.news-report.on",timeout=6000)
        assert page.locator("#newsProof a").count()==3
        assert page.locator("#reportSource").is_hidden()
        assert "Japan" in page.locator("#reportPlace").inner_text()
        assert page.locator("#liveWindow iframe").count()==1
        assert page.locator("#liveWindow iframe").get_attribute("src")=="https://www.youtube-nocookie.com/embed/HvZt-nh9sGg"
        page.locator("#liveWindow button").click()
        assert not page.locator("#liveWindow iframe").count()
        page.evaluate("NordlBrief.feeds['news-desk'].status='carried'")
        page.wait_for_selector("#scene-world.on",timeout=4000)
        page.evaluate("NordlBrief.feeds['news-desk'].status='ok'")
        page.wait_for_timeout(1200)
        assert not page.locator("#scene-report").is_visible()
        page.close()
        print("News corroboration, disagreement, expiry, opt-out, correction and return passed",flush=True)
        # Exercise the real poller, using only a local, clearly artificial response.
        import time
        endpoint="https://nordl-live-desk.gauchovidar.workers.dev/v1/live"
        now=int(time.time()*1000)
        observed=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(now/1000-8))
        first=dict(topic="Air travel",area="Japan",decision="Airspace closure reported in Japan",
                   indexed=observed,publisher="AP",url="https://apnews.com/article/fixture1")
        second=dict(first,publisher="BBC",url="https://www.bbc.com/news/fixture2")
        snap=dict(version=1,at=now,ok=True,marineOK=True,ships=[[60.6,23.5,now-5000,7]],
                  desk=dict(observedAt=observed,retrievedAt=observed,items=[first]))
        inputs[endpoint]=json.dumps(snap).encode()
        page=browser.new_page(viewport={"width":1920,"height":1080})
        page.route("**/*",route)
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.add_init_script("""const native=window.setInterval;
          window.setInterval=(f,delay,...rest)=>{
            if(delay===15000)window.updateFromDesk=f;
            return native(f,delay,...rest);
          }""")
        page.goto(ORIGIN+"live/?tv=1&dwell=90")
        page.wait_for_function("window.NordlLive && NordlBrief.feeds['news-desk']?.fast")
        assert page.locator("#tvBand").is_visible()
        page.wait_for_function("NordlLive.data.listings && NordlLive.data.econ")
        # No relationship or impact claim from a place, a partial token or an
        # expired story. Render only an exact, unambiguous directory match.
        assert page.evaluate("""()=>{
          const el=document.createElement("div");
          const data=NordlLive.data;
          const original=data.listings;
          data.listings={...original,generated:"fixture",records:[{name:"Nokia",id:"test",mic:"XHEL"}]};
          try{
            const draw=(title,topic="Business",old=false)=>NordlLive.storyEvidence(el,{title,topic,old});
            draw("Nokia announced an update");
            if(el.hidden||!el.innerText.includes("Nokia")||!el.innerText.includes("XHEL"))return false;
            draw("Nokian reports results");
            if(!el.hidden)return false;
            draw("Nokia announced an update","Business",true);
            if(!el.hidden)return false;
            draw("Nokia","Flooding");
            if(!el.hidden)return false;
            draw("Exports resumed","Oil exports");
            const brent=data.econ.series.find(s=>s.key==="eia:RBRTE");
            return !el.hidden&&el.textContent.includes(brent.period)&&!!el.querySelector("svg");
          }finally{data.listings=original;}
        }""")
        assert page.locator("#glView,#cityGrid").count()==0
        assert page.evaluate("NordlBrief.liveShips().length===1 && !NordlWorld.nextBulletin()")
        page.evaluate("NordlLayers.meta.earthquakes={ok:false}")
        # Direct newsroom + independent index. A spoofed profile must not qualify.
        second.update(publisher="Reuters",url="https://bsky.app/profile/reuters.com/post/3klavmfcrpt26")
        assert page.evaluate("r=>NordlWorld.direct(r)",second)
        assert not page.evaluate("r=>NordlWorld.direct({...r,publisher:'AP'})",second)
        assert not page.evaluate("r=>NordlWorld.direct({...r,url:r.url+'?spoof'})",second)
        # A replay can verify the camera path, never real-world latency.
        # Publish inside this test tab and leave the indexed article older.
        page.wait_for_timeout(1100)
        second["indexed"]=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())
        snap['press']=dict(count=1,total=16,items=[second])
        snap['at']=now=int(time.time()*1000)
        inputs[endpoint]=json.dumps(snap).encode()
        page.evaluate("updateFromDesk()")
        page.wait_for_selector("#scene-report.news-report.on .locked",timeout=9000)
        assert "Japan" in page.locator("#tvLine").inner_text()
        page.wait_for_selector('#mapProof li[data-kind="Globe zoom"]',state="attached",timeout=12000)
        assert page.locator('#mapProof li[data-kind="Globe zoom"]').count()==1
        assert "1/1 within 2 min" in page.locator("#mapDelay").text_content()
        # Run past the automatic map timeout with a deliberately slow voice.
        # Removing the event must still take priority over the speech hold.
        page.evaluate("""()=>{
          window.savedVoice=NordlVoice;
          window.NordlVoice={active:true,cue(){},stop(){this.active=false}};
          window.originalClock=performance.now.bind(performance);
          performance.now=()=>originalClock()+22500;
        }""")
        page.wait_for_timeout(1450)
        assert page.locator("#scene-report.news-report.on").is_visible()
        assert "Japan" in page.locator("#tvLine").inner_text()
        assert page.locator("#newsProof a").count()==3
        assert page.evaluate("document.documentElement.scrollHeight<=innerHeight+1")
        snap["at"]+=100
        snap["desk"]["items"]=[]
        snap["press"]["items"]=[]
        inputs[endpoint]=json.dumps(snap).encode()
        page.evaluate("updateFromDesk()")
        page.wait_for_selector("#scene-world.on",timeout=4000)
        assert page.evaluate("!NordlVoice.active")
        assert page.evaluate("""()=>{
          const day=new Date().toISOString().slice(0,10);
          const title="The National Assembly of Region A, the eastern region in Example, votes 24-5 with two abstentions to elect Alex Green as the new prime minister.";
          const row={title,day};
          const [line,why]=NordlWorld.briefing(row);
          return line.includes("Alex Green")&&why.includes("Example")&&!NordlWorld.briefing({...row,old:true})&&
            !NordlWorld.briefing({title:"Incomplete headline",day});
        }""")
        page.evaluate("performance.now=originalClock; window.NordlVoice=savedVoice")
        page.evaluate("NordlLive.show(8)")
        assert "Cargo" in page.locator("#netDetail").inner_text()
        assert "5 min" in page.locator("#netExplain").inner_text() or "five minutes" in page.locator("#netExplain").inner_text()
        # Exercise the longest credit list with all six regions in the same frame.
        inputs[endpoint]=json.dumps(dict(snap,at=now+350,gironde=[[44.86,-0.554,now-1700,13]],boston=[[42.35,-71.04,now-1700,12]],boats=[[62,7,now-3000,9]],
            queensland=[[-27.5,153.04,now-1200,10]],provence=[[43.11,5.93,now-1400,11]],
            ships=[[60.6,23.5,now-5000,7],[61,22,now-3000,6],[61.5,22,now-2000,8]])).encode()
        page.evaluate("updateFromDesk()")
        page.wait_for_function("document.querySelectorAll('#areaBoard button').length===6")
        assert page.evaluate("document.documentElement.scrollHeight<=1080")
        assert page.evaluate("document.querySelector('#netSource').getBoundingClientRect().bottom<=document.querySelector('#tvBand').getBoundingClientRect().top")
        # Check the news caption and voice controls against the live grid.
        page.evaluate("NordlLive.show(NordlLive.scenes.findIndex(s=>s.id==='grid'))")
        page.wait_for_selector("#scene-grid.on")
        assert page.evaluate("""()=>{
          const band=document.querySelector('#tvBand').getBoundingClientRect();
          const btn=document.querySelector('#narrate').getBoundingClientRect();
          return document.documentElement.scrollHeight<=1080&&band.bottom<=document.querySelector('.crawl').getBoundingClientRect().top+.5&&
            document.querySelector('#netSource').getBoundingClientRect().bottom<=band.top&&
            document.elementFromPoint(btn.x+btn.width/2,btn.y+btn.height/2)?.id==='narrate';
        }""")
        page.evaluate("NordlLive.show(8)")
        # A publisher flag has no details to read aloud or measure.
        notice=dict(second,decision="",notice=True,topic="World news",
                    indexed=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(time.time()-1)))
        mark=int(time.time()*1000)
        inputs[endpoint]=json.dumps(dict(snap,at=mark,pressAt=mark,pulse=dict(count=1,total=48,items=[notice]),desk=None)).encode()
        page.evaluate("updateFromDesk()")
        page.wait_for_function("document.querySelector('#tvFlag').textContent==='Source alert'",timeout=5500)
        assert page.locator("#tvBand").get_attribute("data-script")==""
        assert not page.evaluate("NordlWorld.nextBulletin()")
        now=mark
        page.wait_for_timeout(600)
        # The press frame advances while ship and grid timestamps remain unchanged.
        pulse=dict(second,indexed=notice["indexed"],decision="",reportOnly=True,summary="A vessel ran aground in Japan",topic="Maritime",
                   publisher="The Independent",url="https://bsky.app/profile/the-independent.com/post/3klavmfcrpt26",
                   why="The port authority has yet to confirm any disruption.")
        inputs[endpoint]=json.dumps(dict(snap,at=now+350,pressAt=now+550,pulse=dict(count=1,total=63,items=[pulse]))).encode()
        page.evaluate("updateFromDesk()")
        page.wait_for_function("document.querySelector('#tvLine').textContent.includes('ran aground')",timeout=5500)
        assert page.evaluate("!NordlWorld.nextBulletin()")
        assert page.evaluate("NordlBrief.feeds['news-desk'].press==='1/63' && NordlWorld.newsroom()[0].meaning.includes('port authority')")
        assert page.locator("#tvFlag").inner_text().lower()=="reported"
        assert page.evaluate("url=>NordlBrief.arrival(url)?.check>0",pulse["url"])
        assert page.locator("#narrate").is_visible()
        page.wait_for_function("document.querySelector('#screenDelay').innerText.includes('screen') || document.querySelector('#screenDelay').innerText.includes('display')")
        assert "port authority" in page.locator("#tvWhy").inner_text()
        assert page.locator("#tvWhy").is_visible()
        assert page.locator("#newsLocator").get_attribute("data-place")=="Japan"
        page.wait_for_selector('#mapProof li[data-place="Japan"][data-status="Reported"]',state="attached",timeout=5500)
        assert page.evaluate("document.documentElement.scrollHeight<=1080")
        assert "ran aground" in page.locator("#mapProof").text_content()
        assert "2/2 within 2 min" in page.locator("#mapDelay").text_content()
        assert "2/2 within 2 min" in page.locator("#screenDelay").text_content()
        assert "Presentation" in page.locator("#mapProof").text_content()
        assert page.locator('#mapProof [data-kind="Globe zoom"]').count()==1
        assert not page.locator('#mapProof [data-kind="Globe zoom"][data-status="Reported"]').count()
        # A second item must be visible while speech owns the main caption.
        # It should still be eligible for a full turn after speech completes.
        assert page.evaluate("""()=>{
          const saved=NordlVoice;
          window.NordlVoice={active:true,cue(){},stop(){this.active=false}};
          const item={priority:true,place:"Canada",status:"Reported",title:"A parliamentary vote in Canada",
            url:"https://example.org/news",why:"Royal assent is pending.",
            citations:[{publisher:"Test",url:"https://example.org/news"}],source:"Test",postedAt:new Date().toISOString()};
          NordlReports.wire({news:()=>[item]},false);
          const strip=document.getElementById("incoming");
          const visible=strip.getBoundingClientRect().height>0&&strip.innerText.includes("Royal assent")&&
            document.querySelector("#tvLine").innerText.includes("ran aground");
          window.NordlVoice=saved;
          const queued=NordlReports.priority([item],false);
          NordlReports.wire({news:()=>[]},false);
          return visible&&queued===item&&strip.hidden;
        }""")
        page.locator("#voiceSettings").click()
        page.locator("#presenterPace").select_option("0.9")
        assert page.evaluate("!document.querySelector('#rememberPresenter').checked")
        page.locator("#voicePanel button").click()
        assert page.evaluate("document.documentElement.scrollHeight<=1080")
        for scene,layer in (("grid","usa"),("sea","ports"),("air","airports"),("sea","lanes")):
            page.goto(ORIGIN+f"live/?scene={scene}&layer={layer}")
            page.wait_for_selector(".atlasRows button",timeout=9000)
            assert page.evaluate("NordlAtlas.view.layer")==layer
        page.close()
        del inputs[endpoint]
        print("15-second feed contract, TV bulletin, camera, withdrawal and individual ship passed",flush=True)
        now=int(time.time()*1000)
        snap.update(at=now,boats=[[62.1,6.4,now-1000,9]],
                    aircraft=dict(model="A320",points=[[52.4,10.1,now-5000,113],[54.5,5.5,now-301000,200]]))
        snap["press"]["items"]=[dict(second,decision="",reportOnly=True,summary="A train derailment was reported in Japan"),
                                dict(second,decision="",reportOnly=True,summary="A train derailment was reported in Japan",
                                     publisher="AP",url="https://bsky.app/profile/apnews.com/post/3klavmfcrpt26")]
        inputs[endpoint]=json.dumps(snap).encode()
        page=browser.new_page(viewport={"width":390,"height":844})
        page.route("**/*",route)
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.add_init_script("""const native=window.setInterval;
          window.setInterval=(f,d,...args)=>{if(d===15000)window.refreshDesk=f;return native(f,d,...args)}""")
        page.goto(ORIGIN+"live/?scene=earth")
        page.wait_for_function("window.NordlLive && NordlBrief.liveAir().points.length===1")
        page.wait_for_function("Number(document.querySelector('#trafficLayer')?.dataset.air)>0 && Number(document.querySelector('#trafficLayer')?.dataset.ships)>0")
        assert page.evaluate("NordlBrief.liveShips().length===2 && !NordlWorld.nextBulletin()")
        assert "train derailment" in page.evaluate("NordlBrief.news()[0].title")
        assert page.evaluate("""()=>{
          const items=NordlBrief.feeds['news-desk'].data.items;
          const previous=items[1].indexed;
          items[1].indexed=new Date(Date.parse(previous)-67000).toISOString();
          const reports=NordlWorld.newsroom();
          const valid=reports.length===1&&reports[0].postedAt===items[1].indexed&&!reports[0].breaking;
          items[1].indexed=previous;
          return valid;
        }""")
        page.locator("#airCount").click()
        page.wait_for_selector("#scene-air.on")
        assert "A320" in page.locator("#netDetail").inner_text()
        page.locator("#netRows button").first.click()
        assert page.locator("#netRows button").first.get_attribute("aria-pressed")=="true"
        end=now//1800000*1800000
        stamp_gb=lambda ms:time.strftime("%Y-%m-%dT%H:%MZ",time.gmtime(ms/1000))
        snap["britain"]={"source":"NESO","from":stamp_gb(end-1800000),"to":stamp_gb(end),
                         "actual":126,"forecast":104,"checkedAt":now,
                         "mix":dict(wind=50,solar=5,hydro=2,biomass=3,coal=0,gas=15,nuclear=14,imports=10,other=1)}
        hour=now//3600000*3600000
        snap["marineWeather"]={"source":"NOAA NDBC","from":hour-10800000,"through":now,
                               "cells":[[21,-79,10,hour],[35,123,6,hour-3600000]]}
        snap["gironde"]=[[44.86,-0.554,now-1100,13]]
        snap["boston"]=[[42.35,-71.04,now-1200,12]]
        snap["provence"]=[[43.11,5.93,now-1300,11]]
        snap["marineWeather"]["hour"]={"start":hour-3600000,"points":[[12.4,179.1],[12.4,-179.1]]}
        snap["international"]=dict(total=22,count=2,items=snap["press"]["items"])
        snap.update(at=now+10,aircraft=None,boats=[],queensland=[[-27.5,153.12,now-1100,10]],
                    flightSamples=dict(source="FlyItalyADSB",model="Regional",areas=[["London",1],["Tokyo",1]],
                    points=[[51.5,-.2,now-3000,315],[35.6,139.7,now-2000,45]]))
        inputs[endpoint]=json.dumps(snap).encode()
        page.evaluate("refreshDesk()")
        page.wait_for_function("document.querySelector('#mapArea').options.length===3")
        page.locator('#areaBoard [data-region="Tokyo"]').click()
        assert page.locator("#mapArea").input_value()=="Tokyo"
        assert page.evaluate("NordlBrief.feeds['news-desk'].press==='2/22' && !NordlWorld.nextBulletin()")
        assert "Tokyo" in page.locator("#netDetail").inner_text()
        assert "FlyItalyADSB" in page.locator("#netSource").inner_text()
        assert page.locator("#netRows button").count()==1
        page.evaluate("NordlLive.show(8)")
        page.select_option("#mapArea","Bordeaux")
        assert "Bordeaux" in page.locator("#netRows").inner_text()
        assert "TBM" in page.locator("#netSource").inner_text()
        page.select_option("#mapArea","Boston")
        assert "MassDOT" in page.locator("#netSource").inner_text()
        assert "Boston ferry" in page.locator("#netRows").inner_text()
        page.select_option("#mapArea","Toulon")
        assert "Mistral" in page.locator("#netSource").inner_text()
        assert page.locator("#netRows button").count()==1
        page.select_option("#mapArea","Brisbane")
        assert "Brisbane" in page.locator("#netRows").inner_text()
        assert "Translink" in page.locator("#netSource").inner_text()
        assert "Fintraffic" not in page.locator("#netSource").inner_text()
        assert "27.5° S" in page.locator("#netRows").inner_text()
        assert "OpenStreetMap" in page.locator("#netSource").inner_text()
        page.click('[data-mode="ocean"]')
        assert page.locator("#atlasPanel h2").text_content()=="16 reports · 2 cells"
        page.click('[data-mode="hour"]')
        assert page.locator("#atlasPanel h2").text_content()=="2 reporting locations"
        assert page.evaluate("NordlAtlas.view.rows.find(x=>x.name==='North Pacific').value===2")
        page.click('[data-mode="ports"]')
        assert page.evaluate("NordlAtlas.view.points.length>1000")
        page.click('[data-mode="main"]')
        page.evaluate("NordlLive.show(6)")
        assert "50.0%" in page.locator("#gbBars").inner_text()
        assert "126" in page.locator("#gbIntensity").inner_text()
        for key in ["usa","mix","gas","hydro","plants"]:
            page.click(f'[data-mode="{key}"]')
            assert page.locator(".atlasRows button").count()>=1, key
        page.click('[data-mode="main"]')
        assert page.locator("#areaBoard").is_hidden()
        page.evaluate("NordlLive.show(0); NordlLive.show(8)")
        assert page.locator("#mapArea").input_value()==""
        page.evaluate("NordlLive.show(7)")
        snap.update(at=now+20,flightSamples=None,queensland=[])
        inputs[endpoint]=json.dumps(snap).encode()
        page.evaluate("refreshDesk()")
        page.wait_for_function("!NordlBrief.liveAir().points.length && document.querySelector('#netLegend').textContent.includes('Timetable')")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        page.close()
        print("Native positions, expiry, air fallback and single-source story controls passed",flush=True)
        # Rehearse only against in-memory projections. A synthetic report never reaches a public asset.
        page=browser.new_page(viewport={"width":1440,"height":900})
        page.route("**/*",route)
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.goto(ORIGIN+"live/?dwell=90")
        page.wait_for_function("window.NordlReports && NordlLayers.meta.earthquakes?.ok && !document.getElementById('dispatch').hidden")
        page.evaluate("NordlLive.show(0)")
        page.locator("#pause").click()
        page.evaluate("""()=>{
            const section=NordlLayers.feeds.earthquakes.sections.m25Day;
            const iso=ms=>new Date(Date.now()-ms).toISOString().slice(0,19)+'Z';
            window.sample=(fields={},status='ok')=>{
              const q={id:'test0001',url:'https://earthquake.usgs.gov/earthquakes/eventpage/test0001',
                lat:28,lon:-95,depthKm:19,mag:6.7,time:iso(420000),updated:iso(60000),
                status:'reviewed',place:'Rehearsal only',...fields};
              NordlLayers.feeds.earthquakes.sections.m25Day={...section,status,
                observedAt:iso(10000),retrievedAt:iso(5000),data:{items:[q]}};
              return NordlReports.pick(NordlReports.reviewed());
            };
            for(const fields of [{mag:6.4},{status:'automatic'},{time:iso(7200000)},{updated:iso(-60000)},
                                 {url:'https://example.org/'},{lat:92}]){
              if(sample(fields)) throw Error('unsafe interruption');
            }
            if(sample({},'carried') || !sample()) throw Error('freshness gate');
        }""")
        page.wait_for_timeout(1300)
        assert page.locator("#stage").get_attribute("data-scene")=="earth"
        page.locator("#interruptions").click()
        page.locator("#pause").click()
        page.wait_for_timeout(1300)
        assert page.locator("#stage").get_attribute("data-scene")=="earth"
        page.locator("#interruptions").click()
        page.wait_for_selector("#scene-report.on .locked",timeout=9000)
        assert "6.7" in page.locator("#reportMagnitude").inner_text()
        if shots:
            page.screenshot(path=str(shots/"rehearsal-1440.png"))
        page.wait_for_selector("#scene-earth.on #globeBox",timeout=23000)
        assert page.evaluate("!NordlReports.pick(NordlReports.reviewed())")
        page.set_viewport_size({"width":390,"height":844})
        page.locator("#dots button").last.click()
        page.locator("#wireFilter").click()
        assert page.locator("#worldWire a").count()>0
        page.locator("#mapReview").click()
        page.wait_for_selector("#scene-report.on .locked")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        if shots:
            page.screenshot(path=str(shots/"rehearsal-390.png"),full_page=True,style="footer.crawl{position:static!important}")
        page.evaluate("sample({status:'automatic'})")
        page.wait_for_selector("#scene-brief.on",timeout=4000)
        page.evaluate("sample()")
        page.locator("#mapReview").click()
        page.locator("#reportReturn").click()
        assert page.locator("#stage").get_attribute("data-scene")=="brief"
        assert page.locator("#pause").get_attribute("aria-label")=="Resume rotation"
        page.close()
        print("Map priority, freshness, pause, opt-out, zoom, timed return and withdrawal passed",flush=True)
        page=browser.new_page(viewport={"width":1920,"height":1080})
        page.route("**/*",route)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(ORIGIN+"live/?obs=1&program=markets,energy,launches,markets&dwell=8")
        assert page.evaluate("NordlLive.scenes.map(s=>s.id).join(',')")== "markets,energy,launches"
        page.wait_for_selector('#stage[data-scene=energy]', timeout=12000)
        page.wait_for_selector('#stage[data-scene=launches]', timeout=12000)
        assert "Cboe" not in page.locator("#crawl").text_content()
        page.wait_for_selector('#stage[data-scene=markets]', timeout=12000)
        assert page.locator("#scene-earth #globeBox").count()==1
        assert "Cboe" in page.locator("#crawl").text_content()
        page.evaluate("Date.now=()=>Date.parse('2026-12-16T12:00:00Z')")
        # The first automatic trip already advanced the mission cursor.
        page.evaluate("NordlLive.show(2)")
        assert "MUSE" in page.locator("#launchName").text_content()
        page.evaluate("document.querySelector('#launchList button').click()")
        assert "MetOp" in page.locator("#launchName").text_content()
        assert "00:36 UTC" in page.locator("#launchTime").text_content()
        assert "36h 36m" in page.locator("#launchCountdown").text_content()
        assert page.locator("#launchWatch").get_attribute("href").startswith("https://www.esa.int/")
        page.evaluate("Date.now=()=>Date.parse('2026-12-18T00:36:00Z')")
        page.wait_for_function("document.querySelector('#launchName').textContent === 'MUSE'", timeout=3500)
        assert "MetOp" not in page.locator("#crawl").text_content()
        assert page.locator("#launchCountdown").is_hidden()
        assert not page.locator("#launchCountdown").text_content()
        page.evaluate("Date.now=()=>Date.parse('2027-01-16T00:36:00Z')")
        page.wait_for_function("document.querySelector('#launchType').textContent.includes('Archive')", timeout=3500)
        assert "MUSE" not in page.locator("#crawl").text_content()
        assert not errors, errors
        # A story can move from a breaking card to World, Sea and a map
        # interruption. The same voice history must cover all these callers.
        voice_page=browser.new_page()
        voice_page.set_content('<button hidden id="narrate"></button><button id="theme"></button><div id="tvBand"></div>')
        voice_page.evaluate("""()=>{
          window.lines=[];window.u=null;
          Object.defineProperty(window,"speechSynthesis",{value:{
            getVoices:()=>[{localService:false,lang:'en-US'},{localService:true,lang:'en-GB'}],
            addEventListener(){},speak(u){window.u=u;lines.push(u.text);u.onstart()},
            cancel(){window.u=null}
          }});
          window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}};
        }""")
        voice_page.add_script_tag(path=str(ROOT/'live'/'theme.js'))
        spoken=voice_page.evaluate("""()=>{
          const story={place:"Spain",title:"A port suspended operations",status:"Reported",citations:[{publisher:"One"}]};
          const say=(item=story)=>NordlVoice.cue(item.title+". Affected sailings are uncertain.",false,{story:item});
          NordlVoice.cue("Too late to start",false,{remaining:1200});
          document.querySelector("#narrate").click();
          if(lines.length)throw Error("Late cue");
          say();
          if(!u.voice.localService)throw Error("Non-local voice");
          const clock=performance.now.bind(performance);
          performance.now=()=>clock()+25000;
          if(!NordlVoice.active)throw Error("Voice expired before completion");
          say();
          if(lines.length!==1)throw Error("Replayed long cue");
          say();u.onend();
          if(!NordlVoice.active)throw Error("Missing breath after speech");
          performance.now=()=>clock()+27000;
          if(NordlVoice.active)throw Error("Speech hold never released");
          NordlVoice.cue("A chart",false,{urgent:true});u.onend();
          say({...story,citations:[{publisher:"Two"}]});
          const extra={...story,status:"Breaking",citations:[...story.citations,{publisher:"Two"}]};
          say(extra);u.onend();say({...extra,status:"Corroborated"});
          say({...story,title:"Operations have resumed"});u.onend();
          NordlVoice.cue("Another chart",false,{});
          NordlVoice.cue("Paused",true,{urgent:true});
          return lines;
        }""")
        assert len(spoken)==4 and "Affected" in spoken[0] and spoken[1]=="A chart" and "One and Two" in spoken[2] and "resumed" in spoken[3],spoken
        voice_page.close()
        print("Narration duplicate suppression, confirmation, pacing and new facts passed",flush=True)
        print("Program round trip passed",flush=True)
        browser.close()


def offline_company_journey():
    """Drive the full page with the real polling, navigation and visibility checks."""
    from datetime import datetime, timezone

    desk = "https://nordl-live-desk.gauchovidar.workers.dev/v1/live"
    stocks = "https://stocks.nordl.dev/data/"
    link = "https://bsky.app/profile/axios.com/post/3klavmfcrpt26"
    title = "Equinor presents a new plan"
    listing = dict(id="ref:XOSL:EQNR", name="Equinor", mic="XOSL", venue="Oslo")
    bar = dict(listingId=listing["id"], mic="XOSL", currency="NOK",
               date="2026-12-22", close=105, changePct=5,
               previous=dict(date="2026-12-21", close=100))
    generated = "2026-12-23T09:00:00Z"
    fixtures = {
        stocks+"listing-coverage-v1.json": dict(generated=generated, records=[listing]),
        stocks+"cboe-eod-closes-v1.json": dict(source="Cboe Europe", generated=generated,
                                               session=bar["date"], rows=[bar]),
    }

    def intercept(route):
        url = route.request.url.split("?")[0]
        if url in fixtures:
            return route.fulfill(json=fixtures[url], headers={"Access-Control-Allow-Origin": "*"})
        if url.startswith(ORIGIN):
            path = (ROOT / urlsplit(url).path.lstrip("/")).resolve()
            if path.is_dir():
                path /= "index.html"
            if path.is_relative_to(ROOT) and path.is_file() and path.suffix != ".json":
                return route.fulfill(path=str(path))
        return route.abort()

    def scene(group, label):
        page.locator("#sections [data-group="+group+"]").click()
        page.get_by_role("button", name=label, exact=True).first.click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width in (320, 390, 1440):
            fixtures.pop(desk, None)
            errors = []
            page = browser.new_page(viewport={"width": width, "height": 900},
                                    offline=True, service_workers="block")
            page.set_default_timeout(8000)
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("**/*", intercept)
            page.clock.install(time="2026-12-29T11:00:00Z")
            page.goto(ORIGIN+"live/?motion=0&dwell=120&scene=earth")
            page.wait_for_function("window.NordlLive && NordlLive.market()?.companies.length===1")
            start = (page.evaluate("Date.now()")//1000+2)*1000
            posted = datetime.fromtimestamp(start/1000, timezone.utc).isoformat(timespec="milliseconds")
            item = dict(publisher="Axios", indexed=posted, url=link, topic="Business",
                        area="Norway", decision="", reportOnly=True, summary=title)

            def poll(seconds, items):
                t = start+seconds*1000
                page.clock.set_system_time(datetime.fromtimestamp(t/1000, timezone.utc))
                fixtures[desk] = dict(version=1, at=t-1000, press=dict(total=16, count=1, items=items))
                with page.expect_response(desk):
                    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
                page.wait_for_function("t=>Date.parse(NordlBrief.feeds['news-desk']?.retrievedAt)===t",
                                       arg=t-1000)

            poll(3, [item])
            story = page.locator("#focusCopy strong")
            evidence = page.locator("#storyEvidence")
            credit = page.locator("#focusLinks a")
            receipt = page.locator("#proofList li")
            # The headline is measured only after the actual dispatch is painted.
            page.wait_for_function("document.querySelectorAll('#proofList li').length===1")
            assert page.locator("#dispatchTitle").is_visible()
            assert page.locator("#dispatchTitle").inner_text() == title
            assert receipt.locator("a").get_attribute("href") == link
            assert receipt.get_attribute("data-posted") == posted
            arrival = page.evaluate("url=>NordlBrief.arrival(url)", link)
            assert arrival["posted"] == start and arrival["check"] == start+2000
            seen = receipt.evaluate("n=>Date.parse(n.dataset.seen)")
            assert arrival["check"] <= arrival["received"] <= seen <= start+120000, (arrival, seen)
            assert int(receipt.get_attribute("data-seconds")) == (seen-start+999)//1000
            assert "1/1 within 2 min" in page.locator("#screenDelay").text_content()
            first_seen = receipt.get_attribute("data-seen")
            scene("World", "World in focus")
            story.wait_for()
            assert story.inner_text() == title
            assert credit.get_attribute("href") == link and "Axios" in credit.inner_text()
            context = evidence.inner_text()
            for word in ("Equinor", "Market context only", "Cboe Europe", "105", "NOK", "100", bar["date"]):
                assert word in context, context
            evidence.scroll_into_view_if_needed()
            assert evidence.is_visible()
            assert evidence.evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight+1")
            scene("Markets", "European companies")
            assert not evidence.is_visible() and not story.is_visible()
            scene("World", "World in focus")
            assert evidence.inner_text() == context
            assert receipt.count() == 1 and receipt.get_attribute("data-seen") == first_seen
            poll(10, [])
            page.wait_for_function("!NordlWorld.newsroom().length")
            scene("Markets", "European companies")
            scene("World", "World in focus")
            assert evidence.is_hidden() and not credit.count() and not story.count()
            poll(15, [item])
            scene("Markets", "European companies")
            scene("World", "World in focus")
            story.wait_for()
            assert credit.get_attribute("href") == link and evidence.inner_text() == context
            assert receipt.count() == 1 and receipt.get_attribute("data-seen") == first_seen
            # A desk snapshot older than 125 seconds cannot keep the story on screen.
            page.clock.set_system_time(datetime.fromtimestamp(start/1000+145, timezone.utc))
            scene("Markets", "European companies")
            scene("World", "World in focus")
            assert evidence.is_hidden() and not credit.count() and not story.count()
            assert not errors, errors
            print("Live full company journey passed", width)
            page.close()
        browser.close()


def offline_live():
    """Exercise the shipped functions with fixed inputs and no network."""
    root = ROOT / "live"
    src = (root / "b01.js").read_text(encoding="utf-8")
    def extract(start, end):
        pos = src.index(start)
        return src[pos:src.index(end, pos)]
    js = "\n".join([
        extract("  function priceNow(", "  function renderEnergy("),
        extract("  function finData(", "  /* ---------- markets"),
        extract("  function renderMarkets(", "  /* ---------- commodities"),
        extract("  const COMMOD =", "  function tvEvidence("),
    ])
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for width in (320, 1440):
            page = browser.new_page(viewport={"width":width,"height":820}, offline=True)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.route("**/*", lambda route: route.abort())
            page.set_content("""<div id="storyEvidence"></div><p id="deliveryScore"></p>
                <p id="screenDelay"></p><p id="mapDelay"></p>""")
            page.add_script_tag(path=str(root / "industry.js"))
            page.add_script_tag(path=str(root / "reports.js"))
            page.clock.install(time="2026-12-29T11:00:00Z")
            page.evaluate("""src=>{
              const verify=(value,msg)=>{if(!value)throw Error(msg)};
              const webBrief=true, fin=Number.isFinite, data={}, meta={}, mk={}, cards={}, times={};
              const $=id=>document.getElementById(id)||document.body.appendChild(Object.assign(document.createElement('div'),{id}));
              const stamp=s=>Number.isFinite(Date.parse(s)), dayKey=stamp, fmt=String, cls=()=>'', esc=String, sign=String;
              const el=(name,attrs,host)=>host.appendChild(document.createElement(name)), hhmm=t=>t.toISOString().slice(11,16);
              const powerRows=()=>{}, gauge=(node,opts)=>{node.textContent=opts.note;return node};
              const freshness=(node,_,time)=>times[node.id]=+time, unavailable=node=>node.textContent='Unavailable';
              const market=()=>mk, addData=(node,card)=>cards[node.id]=card;
              const {osloPrice,renderFinland,renderMarkets,storyEvidence}=eval(
                '(function(){'+src+'; return {osloPrice,renderFinland,renderMarkets,storyEvidence}})()');
              const t=Date.parse('2026-12-20T23:00:00Z');
              const day=(i,v)=>({local:[v],hourStartsUtc:[new Date(t+i*3600000).toISOString()]});
              const z={zone:'NO1',currency:'NOK',displaySource:'Test',today:day(0,1.7)};
              verify(osloPrice(z,t).previous===null,'no prior');
              for(const v of [-.01,0]){
                osloPrice({...z,today:day(-1,v)},t-3600000);
                verify(osloPrice(z,t).previous===v&&osloPrice(z,t).carried,'midnight carry');
                verify(osloPrice({...z,termsUrl:'changed'},t).previous===null,'different source');
              }
              verify(osloPrice({...z,tomorrow:day(0,2)},t)===null,'overlapping hours');
              osloPrice({...z,today:day(-2,3)},t-7200000);
              verify(osloPrice(z,t).previous===null,'gap');
              verify(osloPrice({...z,currency:'EUR'},t)===null,'currency');
              renderFinland();verify($('gFin').textContent==='Unavailable','missing Finland');
              meta.fingrid2={ok:true};
              data.fingrid2={provider:'fingrid',schema_version:2,publicAuthorized:true,
                feeds:[[192,0,90],[193,0,100],[181,6,40],[194,9,10],[187,12,30],[191,15,null]]
                  .map(([datasetId,min,value])=>({datasetId,unit:'MW',points:[{value,time:new Date(t+min*60000).toISOString()}]}))};
              renderFinland();
              verify(times.finFresh===t+360000&&times.gFin===t,'independent Fingrid clocks');
              verify(!$('gFin').textContent.includes('rest is imported'),'no invented flows');
              Object.assign(mk,{generated:'2026-12-21T11:00:00Z',checkedAt:'2026-12-21T12:00:00Z',
                companies:[{changePct:1,name:'Example',close:101,previous:{close:100}}],total:1,date:'2026-12-18',prevDate:'2026-12-17',mean:1});
              renderMarkets();
              for(const id of ['mHero','mBreadth']){
                const card=cards[id];
                verify(card.observedAt===undefined&&card.collectedAt===mk.checkedAt&&
                  card.data.note.includes(mk.date)&&card.data.note.includes(mk.prevDate),'session date '+id);
              }
              const host=$('storyEvidence'),id='ref:XOSL:EQNR',name='Equinor',model='upstream.benchmark_revenue',unit='USD/boe';
              const segment={model,segment:'Oil and gas production',unit,status:'ready'};
              const company={id,name,exposures:[{...segment}]};
              const overview={schema:'nordl.economics.overview.v1',companies:[company],models:[{
                model_id:model,frequency:'month',version:1,kind:'estimated',unit,coverage:'complete',status:'ready',
                freshness:{state:'current'},spark:[['2026-10',34],['2026-11',35]],previous:{period:'2026-10',value:34},
                latest:{period:'2026-11',value:35,complete:true,inputs:['wb_brent','gas_eu'].map(benchmark=>({
                  benchmark,value:1,source:'World Bank',licence:'World Bank Commodity Price Data (Pink Sheet), CC BY 4.0'}))}}]};
              data.industry={generated_at:'2026-12-29T08:00:00Z',schema:'nordl.economics.export.v1',overview};
              data.segments={generated:'2026-12-19',companies:{[id]:{name,segments:[segment]}}};
              data.econ={series:[{key:'eia:RBRTE',unit:'USD/barrel',period:'2026-12-18',value:11,
                history:[{date:'2026-12-17',value:10},{date:'2026-12-18',value:11}]}]};
              for(const k of ['industry','segments','econ'])meta[k]={ok:true};
              const draw=()=>{storyEvidence(host,{topic:'Oil exports',title:'Fixture'});return host.querySelector('a')};
              verify(new URL(draw().href).searchParams.get('economics_company')===id&&host.innerText.includes('impact unknown'),'company exposure');
              for(const k of ['industry','segments','econ']){
                meta[k].ok=false;verify(!draw(),'stale '+k);meta[k].ok=true;verify(draw(),'recovered '+k);
              }
              for(const key of ['status','unit','segment']){
                const old=segment[key];segment[key]='blocked';verify(!draw(),'mismatched '+key);segment[key]=old;verify(draw(),'restored');
              }
              meta.segments.cycle=1;verify(!draw(),'refresh in progress');meta.industry.cycle=1;verify(draw(),'paired');
              company.exposures.push({...segment,status:'blocked'});verify(!draw(),'conflicting exposure');
              company.exposures.pop();verify(draw(),'restored match');
              data.industry.generated_at='2026-12-28T22:00:00Z';verify(!draw(),'expired benchmark');
              data.industry.generated_at='2026-12-29T08:00:00Z';verify(draw(),'renewed benchmark');
              data.segments.generated='2020-01-01';verify(!draw(),'stale mapping');
              data.segments.generated='2026-12-19';verify(draw(),'new mapping');
              storyEvidence(host,{topic:'Oil exports',title:'Link only',path:'/example'});
              verify(host.hidden,'link-only report');
              overview.companies.push(company);verify(!draw(),'duplicate');
              storyEvidence(host,{topic:'Oil exports',title:'Old',old:true});verify(host.hidden,'clear stale evidence');
              const posted=Math.ceil(performance.timeOrigin),url='https://example.org/event';
              window.NordlWorld={direct:()=>true,locationFor:()=>true,newsroom:()=>[
                {place:'Oslo',topic:'Markets',title:'Example',why:'Context',url,citations:[{url,indexed:new Date(posted).toISOString()}]}]};
              window.NordlBrief={arrival:source=>source===url?{posted,check:posted,received:posted}:undefined};
              window.dispatchEvent(new Event('nordl-desk-ready'));
              verify($('mapDelay').innerText.includes('1 pending')&&$('screenDelay').innerText.includes('1 pending'),'no premature delivery');
              const story=NordlWorld.newsroom()[0];
              const other={url:'https://example.org/older',indexed:new Date(posted-60000).toISOString()};
              const refresh=citations=>{
                NordlWorld.newsroom=()=>[{...story,citations,corroborated:true}];
                window.dispatchEvent(new Event('nordl-desk-ready'));
              };
              refresh([other]);
              verify($('deliveryScore').textContent.includes('0 corroborated'),'unrelated source');
              refresh([other,...story.citations]);
              verify($('deliveryScore').textContent.includes('1 eligible report · 1 corroborated'),'original receipt survives');
              verify($('screenDelay').textContent.includes('1 pending'),'corroboration is not visibility');
              window.replayStory={...story,citations:[other,...story.citations],status:'Corroborated'};
              window.originalPosted=posted;
            }""", js)
            page.evaluate("""async()=>{
              const headline=document.createElement('b'), detail=document.createElement('span');
              const card=document.createElement('div'), proof=document.createElement('ol');
              proof.id='proofList';
              headline.textContent=replayStory.title;
              detail.textContent=replayStory.why;
              card.append(headline,detail);
              document.body.prepend(card,proof);
              const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
              card.hidden=true;
              NordlReports.measure(headline,replayStory);
              await paint();
              if(proof.children.length)throw Error('hidden report recorded');
              card.hidden=false;
              const wrong={...replayStory,citations:[{url:replayStory.url,indexed:new Date(originalPosted-1).toISOString()}]};
              NordlReports.measure(headline,replayStory);
              NordlReports.measure(headline,{...replayStory,citations:[]});
              await paint();
              if(proof.children.length)throw Error('withdrawn source counted before paint');
              NordlReports.measure(headline,wrong);
              await paint();
              if(proof.children.length)throw Error('unmatched timestamp recorded');
              NordlReports.measure(headline,replayStory);
              await paint();
              NordlReports.measure(headline,replayStory);
              await paint();
              const entry=proof.firstElementChild;
              if(proof.children.length!==1||entry.querySelector('a').href!==replayStory.url||
                 Date.parse(entry.dataset.posted)!==originalPosted||
                 !document.querySelector('#screenDelay').innerText.includes('1/1 within 2 min')||
                 !document.querySelector('#mapDelay').innerText.includes('1 pending'))
                throw Error('expected exactly one original screen receipt, no map receipt');
            }""")
            assert not errors, errors
            print("Live offline checks passed",width)
            page.close()
        browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--public-inputs",action="store_true")
    mode.add_argument("--offline",action="store_true")
    parser.add_argument("--screenshots",type=Path)
    args=parser.parse_args()
    if args.offline:
        offline_live()
        offline_company_journey()
        raise SystemExit(0)
    if args.screenshots:
        args.screenshots.mkdir(exist_ok=True)
    with ThreadPoolExecutor(5) as pool:
        urls=URLS+list(SHARED.values())
        def optional_volume(url):
            try:
                return grab(url)
            except HTTPError as exc:
                if url==SHARED["news-volume"] and exc.code==404:
                    return b"{}"
                raise
        test_browser(dict(zip(urls,pool.map(optional_volume,urls))),args.screenshots)
