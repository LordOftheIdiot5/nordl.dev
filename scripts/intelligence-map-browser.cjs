// Browser acceptance for the homepage globe and the Intelligence map (run against a local static server).
// Usage: node scripts/intelligence-map-browser.cjs http://127.0.0.1:8767 [screenshot-dir]
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const base = process.argv[2] || "http://127.0.0.1:8767";
const shots = process.argv[3] || "";
const SECTIONS = ["today", "leads", "platforms", "datasets", "work", "research", "projects", "partnerships", "concepts"];

function watch(page, sink) {
  page.on("pageerror", e => sink.errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") sink.console.push(m.text()); });
  page.on("request", r => { const u = new URL(r.url()); if (u.origin !== new URL(base).origin && !/^(data|blob):/.test(r.url())) sink.external.add(u.origin); });
}

(async () => {
  const browser = await chromium.launch();
  const report = [];
  try {
    for (const width of [1440, 390]) {
      // Homepage: globe above the nine existing sections, menu link, frame sized by its content.
      const page = await browser.newPage({viewport: {width, height: 900}});
      const home = {errors: [], console: [], external: new Set()};
      watch(page, home);
      await page.goto(base + "/", {waitUntil: "load"});
      const frameEl = page.locator("#hp-globe-frame");
      assert.equal(await frameEl.count(), 1, "globe frame missing");
      const frame = await (await frameEl.elementHandle()).contentFrame();
      await frame.waitForLoadState("load");
      await frame.waitForSelector("#map", {state: "attached", timeout: 15000});
      await frame.waitForSelector("canvas:visible, svg#map:visible", {timeout: 15000});
      await page.waitForFunction(() => parseInt(getComputedStyle(document.getElementById("hp-globe-frame")).height) > 320);
      const order = await page.evaluate(ids => {
        const g = document.getElementById("hp-globe-frame").getBoundingClientRect().top + scrollY;
        return ids.map(id => { const el = document.getElementById(id); return el ? el.getBoundingClientRect().top + scrollY - g : null; });
      }, SECTIONS);
      assert.ok(order.every(v => v !== null && v > 0), "every existing section must be present below the globe: " + order);
      assert.ok(order.every((v, i) => i === 0 || v > order[i - 1]), "sections out of order");
      // Both menus (desktop side menu and phone menu); the live tile under the globe also links the map.
      assert.equal(await page.locator('.hp-nav a[href="/intelligence-map/"]', {hasText: "Intelligence map"}).count(), 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "homepage overflows horizontally");
      const frameHeight = await page.evaluate(() => parseInt(getComputedStyle(document.getElementById("hp-globe-frame")).height));
      if (shots) await page.screenshot({path: `${shots}/home-${width}.png`, fullPage: false});
      await page.close();

      // Embedded globe view on its own: no hidden-header leaks, renderer runs without errors.
      const g = await browser.newPage({viewport: {width, height: 900}});
      const globe = {errors: [], console: [], external: new Set()};
      watch(g, globe);
      await g.goto(base + "/intelligence-map/globe.html", {waitUntil: "load"});
      await g.waitForSelector("canvas:visible, svg#map:visible", {timeout: 15000});
      assert.equal(await g.locator(".top").isVisible(), false);
      assert.equal(await g.locator(".market-strip").isVisible(), false);
      assert.deepEqual(globe.errors, [], "globe view errors");
      await g.close();

      // Full Intelligence map: registry additions are searchable.
      const m = await browser.newPage({viewport: {width, height: 900}});
      const intel = {errors: [], console: [], external: new Set()};
      watch(m, intel);
      await m.goto(base + "/intelligence-map/", {waitUntil: "load"});
      await m.waitForSelector("canvas:visible, svg#map:visible", {timeout: 15000});
      // live.js reads Stockwatch data first, then starts the renderer; wait until it has.
      await m.waitForFunction(() => window.NORDL_MAP_READY === true, null, {timeout: 30000});
      const live = await m.evaluate(() => window.NORDL_REGISTRY_LIVE && window.NORDL_REGISTRY_LIVE.additions.map(a => a.id));
      assert.ok(live && live.length > 0, "registry-live.js not loaded");
      // A company the scan names by ticker (NVDA) and the map by listing gets its price, with the date beside it.
      const priced = await m.evaluate(() => {
        const id = "listing:XNAS:NVDA", p = DATA.prices[id];
        state.selected = id; renderDetail();
        return {lost: window.NORDL_UNPLACED, date: p && p.date, text: [...document.querySelectorAll(".price")].map(e => e.parentElement.textContent).join(" ")};
      });
      assert.deepEqual(priced.lost, [], "prices that reach no company on the map: " + priced.lost);
      assert.ok(priced.date && priced.text.includes(priced.date), "NVIDIA has no dated price: " + priced.text.slice(0, 200));
      await m.fill("#search", "Consto");
      await m.waitForSelector("#results:not([hidden])", {timeout: 5000});
      assert.match(await m.locator("#results").innerText(), /Consto AS/);
      await m.fill("#search", "Shanghai Electric");
      await m.waitForTimeout(150);
      assert.match(await m.locator("#results").innerText(), /Shanghai Electric/);
      assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "map page overflows");
      if (shots) await m.screenshot({path: `${shots}/intelligence-map-${width}.png`});
      assert.deepEqual(intel.errors, [], "intelligence map errors");

      await checkIssuerFocus(m, base);
      await m.close();

      assert.deepEqual(home.errors, [], "homepage errors");
      report.push({width, frameHeight, sectionsBelowGlobe: SECTIONS.length, registryAdditions: live.length,
        homeExternal: [...home.external].sort(), mapExternal: [...new Set([...intel.external, ...globe.external])].sort(),
        consoleErrors: home.console.length + globe.console.length + intel.console.length});
    }
  } finally { await browser.close(); }
  console.log("NORDL_MAP_BROWSER " + JSON.stringify(report));
})().catch(e => { console.error(e); process.exit(1); });

async function checkIssuerFocus(page,root) {
  async function visit(id) {
    await page.goto(root+'/intelligence-map/?company='+encodeURIComponent(id));
    await page.waitForFunction(()=>window.NORDL_MAP_READY===true);
  }
  await visit('listing:XNAS:NVDA');
  await page.waitForSelector('#companyLens strong');
  assert.match(await page.locator('#companyLens strong').innerText(),/NVIDIA/i);
  await page.evaluate(()=>{const el=document.getElementById('edgeDirection');el.value='incoming';el.dispatchEvent(new Event('change'))});
  assert.match(await page.locator('#companyLens').innerText(),/0 outgoing/);
  const links=await page.locator('#detail .edgecard').count();
  assert.ok(links>0);
  assert.equal(await page.locator('#spotCount').textContent(),String(links));
  assert.equal(await page.locator('#companyMarkerMode').inputValue(),'links');
  assert.equal(await page.locator('#v8LedgerRows [data-evidence-id]').count(),links);
  await visit('missing:never-select-a-default');
  assert.match(await page.locator('#companyLens').innerText(),/Company unavailable/);
  assert.equal(await page.locator('#detail .companytitle,#network g,#briefs .brief').count(),0);
}
