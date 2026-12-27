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

(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? {executablePath: process.env.PLAYWRIGHT_CHROMIUM} : {});
  const report = [];
  const checked = new Map();
  try {
    for (const width of [1440, 390]) {
      for (const motion of ["no-preference", "reduce"]) {
        const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: motion});
        const errors = [], consoleErrors = [], failedLoads = [];
        page.on("pageerror", e => errors.push(String(e)));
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
        await page.route("https://stocks.nordl.dev/data/company-directory-v1.json",r=>r.fulfill({json:directory,headers:{"access-control-allow-origin":"*"}}));
        await page.route("https://stocks.nordl.dev/data/company-intelligence-v1.json",r=>r.fulfill({json:feed,headers:{"access-control-allow-origin":"*"}}));
        await page.goto(base + "/", {waitUntil: "load"});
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
