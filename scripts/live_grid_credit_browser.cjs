/* Nordl Live names the source of its Nordic power figures (Chromium, 1200 + 390).
   node scripts/live_grid_credit_browser.cjs http://127.0.0.1:8773 energy.json [shotdir]
   energy.json is a saved copy of https://energy.nordl.dev/data/energy.json. Its reading time is set to now.
   Denmark's figures come from Energinet (grid.denmark), the others from Statnett. Without a Danish reading the page
   must name Statnett alone. */
const {chromium} = require("playwright"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const [BASE, FILE, SHOTS] = process.argv.slice(2);
(async () => {
  const saved = JSON.parse(fs.readFileSync(FILE, "utf8")), browser = await chromium.launch(), out = [];
  assert.ok(saved.grid.denmark && saved.grid.byCountry.DK, "the saved file has no Danish reading");
  try {
    for (const width of [1200, 390]) for (const danish of [true, false]) {
      const doc = structuredClone(saved);
      doc.grid.checkedAt = new Date().toISOString();
      if (!danish) { delete doc.grid.denmark; delete doc.grid.byCountry.DK; }
      const page = await browser.newPage({viewport: {width, height: 900}}), errors = [];
      page.on("pageerror", e => errors.push(String(e)));
      await page.route("**/data/energy.json*", r => r.fulfill({json: doc, headers: {"access-control-allow-origin": "*"}}));
      await page.goto(BASE + "/live/?scene=energy", {waitUntil: "domcontentloaded"});
      await page.waitForFunction(() => document.querySelector("#flowSrc")?.textContent && document.querySelector("#gRenew .g-note"), null, {timeout: 20000});
      const got = await page.evaluate(() => ({
        flow: document.querySelector("#flowSrc").textContent, gauge: document.querySelector("#gRenew .g-note").textContent,
        wide: ["#flowSrc", "#gRenew .g-note"].some(s => { const e = document.querySelector(s); return e.scrollWidth > e.clientWidth + 1; }),
        overflow: document.documentElement.scrollWidth > innerWidth + 1}));
      for (const k of ["flow", "gauge"]) {
        assert.match(got[k], /Statnett/, k);
        assert.equal(got[k].includes("Denmark from Energinet"), danish, `${k} at ${width}: ${got[k]}`);
      }
      assert.ok(!got.wide && !got.overflow, "text does not fit at " + width);
      // the headline and the ticker carry the short form, with the time of the reading
      const short = danish ? "Statnett + Energinet " : "Statnett ";
      await page.waitForFunction(t => new RegExp(t.replace("+", "[+]") + "[0-9]{2}").test(document.body.innerText), short, {timeout: 15000})
        .catch(() => { throw new Error("no short credit '" + short + "' at " + width); });
      if (!danish) assert.ok(!(await page.locator("body").innerText()).includes("Energinet"), "Energinet named without a Danish reading");
      if (SHOTS && danish) await page.screenshot({path: path.join(SHOTS, `live-credit-${width}.png`)});
      await page.goto(BASE + "/live/?scene=grid&layer=mix", {waitUntil: "domcontentloaded"});
      await page.waitForFunction(() => /Largest source|[0-9] MW/.test(document.querySelector("#atlasPanel")?.textContent || ""), null, {timeout: 20000});
      assert.equal((await page.locator("#atlasPanel").textContent()).includes("Energinet · Denmark"), danish, "generation map credit at " + width);
      assert.deepEqual(errors, [], "page errors");
      out.push({width, danish, flow: got.flow, gauge: got.gauge});
      await page.close();
    }
  } finally { await browser.close(); }
  console.log("NORDL_LIVE_GRID_CREDIT " + JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
