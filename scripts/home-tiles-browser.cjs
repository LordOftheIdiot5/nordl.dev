// Browser check for the live tiles under the homepage globe (run against a local static server).
// Usage: node scripts/home-tiles-browser.cjs http://127.0.0.1:8767 [screenshot-dir]
// Works on the committed page (every tile "not yet built") and on the built page (live figures, dated last-good figures or an explicit,
// dated "Unavailable"). At 1440 and 390 px: tiles sit between the globe and today's figures, no horizontal overflow,
// no page or console errors, every tile has a value or an explicit unavailable state, and every link resolves.
// TILES_SKIP_EXTERNAL=1 skips requesting the external tile links (offline runs).
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const base = (process.argv[2] || "http://127.0.0.1:8767").replace(/\/$/, "");
const shots = process.argv[3] || "";
const TILES = ["stocks", "energy", "crypto", "sentinel", "leivro", "map", "trader", "wickerwood"];

function observePage(page, errors) {
  page.on("pageerror", e=>errors.push(e.stack||e.message));
  page.on("requestfailed", r=>{
    if(r.resourceType()==="script"&&r.url().startsWith(base+"/"))
      errors.push(r.url()+" "+r.failure()?.errorText);
  });
}

async function waitForGlobe(page, errors) {
  // live.js can finish its script queue even after a load error. Verify that
  // the embedded renderer actually started before navigating away.
  await page.waitForFunction(()=>document.getElementById("hp-globe-frame")?.contentWindow?.NORDL_MAP_READY);
  assert.deepEqual(errors, [], "globe startup errors");
  assert.equal(await page.frameLocator("#hp-globe-frame").locator("#globeOverlay").count(),1);
}

const external=url=>url.origin!==new URL(base).origin;

// The site may be unbuilt or already populated. Exercise refresh with dated,
// offline inputs without substituting a fixture for the existing tile checks.
async function checkPeerMove(browser,width) {
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"});
  const errors=[];
  observePage(page,errors);
  const now=Date.now(), date=n=>new Date(now-86400000*n).toISOString().slice(0,10);
  const company=(i,changePct,rvol=1)=>({
    ticker:"T"+i+".ST",name:"Sample company "+i,currency:"SEK",exchange:"Stockholm",
    sector:"Pharma & medtech",date:date(0),sessionComplete:true,priceStatus:"reported",thin:false,
    close:100+changePct,previous:{date:date(1),close:100},changePct,rvol,volume:100*rvol,medianVolume:100
  });
  const rows=[company(1,14.17,3.52),company(2,.71),company(3,2),company(4,-1),
    {...company(5,19,7),thin:true}, {...company(6,22,6),priceStatus:"retained"},
    {...company(7,25,5),sessionComplete:false},
    {...company(8,27,4),previous:{date:date(2),close:100}},
    ...Array.from({length:15},(_,i)=>({...company(i+10,1),exchange:"Oslo"}))];
  const feed={generated:new Date(now).toISOString(),companies:rows};
  const serve=r=>r.fulfill({json:feed,headers:{"access-control-allow-origin":"*"}});
  await page.route(external,r=>{
    const url=new URL(r.request().url());
    if(url.href==="https://stocks.nordl.dev/data/signals.json")return serve(r);
    return r.fulfill({json:{},headers:{"access-control-allow-origin":"*"}});
  });
  try {
    await page.goto(base+"/",{waitUntil:"load"});
    await waitForGlobe(page,errors);
    const card=page.locator('.hp-signal[data-topic="stocks"]'),move=card.locator(".hp-move");
    await move.waitFor({timeout:5000});
    const text=await move.innerText();
    for(const line of ["Sample company 1","+14.17%","3 other listings","median +0.71%","+13.46 percentage points","3.52×","T1.ST"])
      assert.ok(text.includes(line),text);
    assert.ok(await card.evaluate(c=>c.scrollWidth<=c.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1));
    assert.ok(await card.evaluate(c=>c.querySelector(".hp-origin").getBoundingClientRect().top>=
      c.querySelector(".hp-move").getBoundingClientRect().bottom-.5),"source link overlaps the move");
    if(shots)await card.screenshot({path:shots+"/peer-move-"+width+".png"});
    const refresh=()=>page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    for(const invalid of [date(0)+"T00:00:00", date(0)+"T00:01:00+02:00", "invalid"]){
      feed.generated=invalid;
      await refresh();
      await card.locator(".hp-retained").waitFor({timeout:5000});
      assert.equal(await move.innerText(),text);
      feed.generated=new Date().toISOString();
      await refresh();
      await card.locator(".hp-retained").waitFor({state:"detached",timeout:5000});
    }
    // A delayed response must not replace the new comparison.
    feed.generated=new Date(now-2000).toISOString();
    rows[0].name="Old observation";
    await refresh();
    await card.locator(".hp-retained").waitFor({timeout:5000});
    assert.equal(await move.innerText(),text);
    // A fresh reading without adequate peers clears the prior comparison.
    rows[3].currency=["SEK"];
    feed.generated=new Date().toISOString();
    await refresh();
    await move.waitFor({state:"detached",timeout:5000});
    assert.equal(await card.locator(".hp-retained").count(),0);
    assert.equal(await card.locator("b").count(),1);
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM} : {});
  const report = [];
  const checked = new Map();
  try {
    for (const width of [1440, 390]) {
      await checkPeerMove(browser,width);
      for (const motion of ["no-preference", "reduce"]) {
        const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: motion});
        const errors = [], consoleErrors = [], failedLoads = [];
        observePage(page,errors);
        page.on("console", m => {
          if (m.type() !== "error") return;
          // A failed network read (offline runner, a site down) is reported, not hidden: the tiles must still render.
          if (/^Failed to load resource/.test(m.text())) failedLoads.push(m.text()); else consoleErrors.push(m.text());
        });
        const today=new Date().toISOString().slice(0,10), hash="a".repeat(64);
        const file="news-store/"+today.slice(0,7)+".json";
        const directory={schema:1,generation:1,payloadHash:hash,coverage:{total:1},companies:[{id:"A",name:"Example AG"}]};
        const feed={schema:1,generation:1,payloadHash:hash,fromDate:new Date(Date.parse(today)-6*86400000).toISOString().slice(0,10),
          throughDate:today,inputs:{[file]:{status:"available",sha256:hash}},items:[
            {id:"b".repeat(32),companyId:"A",published:today,topic:"Contracts",kind:"issuer_disclosure",file,row:0}]};
        if(process.env.TILES_SKIP_EXTERNAL==="1")await page.route(external,r=>
          r.fulfill({json:{},headers:{"access-control-allow-origin":"*"}}));
        await page.route("https://stocks.nordl.dev/data/company-directory-v1.json",r=>r.fulfill({json:directory,headers:{"access-control-allow-origin":"*"}}));
        await page.route("https://stocks.nordl.dev/data/company-intelligence-v1.json",r=>r.fulfill({json:feed,headers:{"access-control-allow-origin":"*"}}));
        await page.goto(base + "/", {waitUntil: "load"});
        await waitForGlobe(page,errors);
        await page.waitForTimeout(1500);  // let home-pulse.js read Energy's file (or fail) before measuring

        // The first screen stays useful if an individual feed is missing or retained.
        const area=page.locator("#issuer-updates");
        await area.getByText("Example AG").waitFor();
        assert.equal(await area.locator("a").getAttribute("href"),"/intelligence-map/?company=A");
        await area.getByRole("button",{name:"Mentions"}).click();
        assert.equal(await area.locator("a").count(),0);
        await area.getByRole("button",{name:"Disclosures"}).click();
        const signals = page.locator(".hp-signal");
        assert.deepEqual(await signals.evaluateAll(xs=>xs.map(x=>x.dataset.topic)), ["stocks","energy","btc"]);
        for (const card of await signals.all()) {
          assert.match(await card.locator(".hp-origin").getAttribute("href"), /^https:\/\//);
          if (await card.locator("b").count()) {
            assert.match(await card.locator(".hp-asof").textContent(), /\d{1,2} [A-Z][a-z]{2} \d{4}/);
          } else {
            assert.match(await card.innerText(), /Unavailable/);
          }
        }
        assert.equal(await page.locator(".hp-quick a[href='/live/']").isVisible(),true);
        const tiles = page.locator(".hp-tiles > a.hp-tile");
        assert.deepEqual(await tiles.evaluateAll(xs => xs.map(x => x.dataset.tile)), TILES, "one tile per platform, in order");
        const pos = await page.evaluate(() => {
          const top = el => el.getBoundingClientRect().top + scrollY;
          return {globe: top(document.getElementById("hp-globe-frame")), tiles: top(document.querySelector(".hp-tiles")),
                  today: top(document.getElementById("today"))};
        });
        assert.ok(pos.globe < pos.tiles && pos.tiles < pos.today, "tiles must sit between the globe and today's figures: " + JSON.stringify(pos));

        const info = await tiles.evaluateAll(xs => xs.map(a => {
          const q = s => a.querySelector(s), r = a.getBoundingClientRect(), v = q(".hp-tile-value");
          const pulse = q(".hp-tile-pulse");
          return {tile: a.dataset.tile, href: a.getAttribute("href"), state: v && v.dataset.state, value: v && v.textContent.trim(),
                  unit: (q(".hp-tile-unit") || {}).textContent || "", line: (q(".hp-tile-line") || {}).textContent || "",
                  src: (q(".hp-tile-src") || {}).textContent || "", fresh: !!q(".hp-tile-fresh .nk-fresh"),
                  graph: !!q(".hp-tile-graph"), left: r.left, right: r.right, height: r.height, live: a.dataset.live === "1",
                  pulseAnim: pulse ? getComputedStyle(pulse).animationName : null};
        }));
        for (const t of info) {
          assert.ok(t.value, `${t.tile}: empty value`);
          assert.ok(t.src.trim(), `${t.tile}: no source line`);
          assert.ok(t.line.trim(), `${t.tile}: no sentence`);
          assert.ok(t.graph, `${t.tile}: no graph or graph placeholder`);
          if (t.state === "live") {
            assert.match(t.value, /\d/, `${t.tile}: live tile without a number`);
            assert.ok(t.fresh, `${t.tile}: live tile without a freshness dot`);
          } else if (t.state === "last-good") {
            assert.match(t.value, /\d/, `${t.tile}: retained tile without a number`);
            assert.ok(t.fresh && !t.live, `${t.tile}: invalid retained freshness or live flag`);
            assert.match(t.line, /^Last good read \d{1,2} [A-Z][a-z]{2} \d{4}; the source could not be read at this build\. /,
                         `${t.tile}: missing last-good date or outage notice`);
          } else if (t.state === "status") {
            assert.ok(t.fresh, `${t.tile}: status tile without a freshness dot`);
          } else if (t.state === "unavailable") {
            assert.equal(t.value, "Unavailable");
            assert.match(t.line, /\d{1,2} [A-Z][a-z]{2} \d{4}/, `${t.tile}: unavailable without the build date`);
          } else {
            assert.equal(t.state, "unbuilt", `${t.tile}: unknown state ${t.state}`);
            assert.equal(t.value, "Unavailable");
            assert.ok(!t.fresh, `${t.tile}: freshness dot on an unbuilt tile`);
          }
          assert.ok(t.left >= 0 && t.right <= width + 0.5, `${t.tile}: tile leaves the screen at ${width}px`);
          assert.ok(t.height >= 44, `${t.tile}: tap target under 44px`);
          if (motion === "reduce" && t.pulseAnim) assert.equal(t.pulseAnim, "none", `${t.tile}: pulse animates under reduced motion`);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `homepage overflows at ${width}px`);
        assert.deepEqual(errors, [], "page errors");
        assert.deepEqual(consoleErrors, [], "console errors");

        if (motion === "no-preference") {
          for (const t of info) {
            const url = new URL(t.href, base + "/").href;
            if (checked.has(url)) continue;
            if (!url.startsWith(base) && process.env.TILES_SKIP_EXTERNAL === "1") { checked.set(url, "skipped"); continue; }
            const res = await page.request.get(url, {timeout: 30000, maxRedirects: 5, failOnStatusCode: false});
            checked.set(url, res.status());
            assert.ok(res.status() < 400, `${t.tile}: link ${url} answered ${res.status()}`);
          }
          if (shots) {
            await page.locator(".hp-pulse").screenshot({path: `${shots}/tiles-${width}.png`});
            await page.screenshot({path: `${shots}/home-tiles-${width}.png`, fullPage: false});
          }
        }
        report.push({width, motion, states: Object.fromEntries(info.map(t => [t.tile, t.state])),
          energyLiveHour: info.find(t => t.tile === "energy").live, failedLoads: failedLoads.length});
        await page.close();
      }
    }
  } finally { await browser.close(); }
  console.log("NORDL_TILES_BROWSER " + JSON.stringify({report, links: Object.fromEntries(checked)}));
})().catch(e => { console.error(e); process.exit(1); });
