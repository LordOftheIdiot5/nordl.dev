// Browser acceptance for the homepage globe and the Intelligence map (run against a local static server).
// Usage: node scripts/intelligence-map-browser.cjs http://127.0.0.1:8767 [screenshot-dir]
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const base = process.argv[2] || "http://127.0.0.1:8767";
const shots = process.argv[3] || "";
const SECTIONS = ["today", "leads", "platforms", "datasets", "work", "research", "projects", "partnerships", "concepts"];

// Offline mode uses only checked-in public records and deterministic test values.
// A synthetic generation ties directory membership to this test registry.
const offline = process.env.MAP_OFFLINE === '1';
function publicFixtures(){
  const fs=require('node:fs'), path=require('node:path');
  const read=file=>fs.readFileSync(path.join(__dirname,'../intelligence-map',file),'utf8');
  const snapshot=JSON.parse(read('map.js').match(/^const DATA=(.*);$/m)[1]);
  const extra=JSON.parse(read('registry-live.js').split('window.NORDL_REGISTRY_LIVE=')[1].trim().slice(0,-1)).additions;
  const h='1'.repeat(64);
  const added=extra.map(x=>({...x,status:'enabled',mic:x.venue}));
  const records=new Map([...snapshot.records,...extra].map(x=>[x.id,x]));
  const companies=[...records.values()].map(({id,name,kind})=>({
    id,name,kind:kind==='unlisted'?'unlisted':'listed',listingIds:kind==='unlisted'?[]:[id],
    members:extra.some(x=>x.id===id)?[id]:[]
  }));
  const unlisted=companies.filter(x=>x.kind==='unlisted').length;
  const entities=Object.values(snapshot.entities).map(x=>({id:x.id,name:x.name,profileId:x.listing}));
  const relationships=snapshot.edges.map(e=>({id:String(e.id),from:e.source,to:e.target,type:e.type,
    subject:e.subject,status:e.status,disclosedOn:e.date,reviewedOn:'2026-12-16',actualCashFlow:false,
    evidenceStatus:'issuer_disclosed',sourceUrl:e.url,sourceLocator:'Test disclosure'}));
  // The live graph uses venue and code, while the company directory namespaces the listing.
  const vertiv = entities.find(e=>e.id==='vertiv');
  delete vertiv.profileId;
  vertiv.listingId = 'XNYS:VRT';
  Object.assign(relationships.find(e=>e.from==='infineon' && e.to==='vertiv'),
    {id:'infineon-vertiv-power',reviewedOn:'2026-11-18'});
  relationships.push({id:'vertiv-to-nvidia-2025-10-13',from:'vertiv',to:'nvidia',type:'partnership',
    subject:'800 V DC infrastructure collaboration on data centre power systems',status:'announced_collaboration',
    disclosedOn:'2025-10-13',reviewedOn:'2026-12-16',actualCashFlow:false,evidenceStatus:'issuer_disclosed',
    sourceUrl:'https://developer.nvidia.com/blog/building-the-800-vdc-ecosystem-for-efficient-scalable-ai-factories',
    sourceLocator:'NVIDIA technical blog, partner list for data centre power systems'});
  entities.push({id:'investor-ab-test',name:'Investor AB'}, {id:'abb-test',name:'ABB'});
  relationships.push({id:'test-holding',from:'investor-ab-test',to:'abb-test',type:'equity_investment',
    subject:'Reported share capital',status:'historical_holding',eventOn:'2026-09-30',disclosedOn:'2026-10-16',
    reviewedOn:'2026-12-16',actualCashFlow:false,evidenceStatus:'issuer_disclosed',
    sourceUrl:'https://www.investorab.com/sites/investorab/files/2026-10/202610164292-1.pdf#page=4',sourceLocator:'Q3 report, page 4'});
  const day='2026-12-16';
  return {
    'onboarding-registry.json':{schema:1,generation:52,signed:true,payloadHash:h,added},
    'company-directory-v1.json':{schema:1,generation:52,payloadHash:h,companies,
      coverage:{generation:52,total:companies.length,unlisted,listed:companies.length-unlisted}},
    'signals.json':{marketComparisonDate:day,generated:day,companies:['NVDA',...snapshot.records.slice(0,25).map(x=>x.id)]
      .map(ticker=>({ticker,date:day,mic:'XNAS',currency:'USD',priceStatus:'reported',changePct:1,close:10}))},
    'company-relationships.json':{schemaVersion:1,compiledOn:day,entities,relationships},
    'ownership-pilot-v1.json':{schemaVersion:1,links:[{ticker:'NHY.OL',parent:'Norsk Hydro ASA',subsidiary:'Hydro Energi AS',
      orgNumber:'930187240',identitySource:'https://virksomhet.brreg.no/nb/oppslag/enheter/930187240',
      ownershipSource:'https://www.hydro.com/test-report',sourceLocator:'Annual report, note 7',
      sharePct:100,asOf:'2025-12-31',reviewedOn:'2026-11-19'}]}
  };
}
async function newPage(browser,width){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
  if(offline){
    const fixtures=publicFixtures();
    await page.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.origin===new URL(base).origin)return route.continue();
      if(u.origin==='https://stocks.nordl.dev' && u.pathname.startsWith('/data/')){
        const key=u.pathname.slice(6);
        if(Object.hasOwn(fixtures,key))return route.fulfill({json:fixtures[key],headers:{'access-control-allow-origin':'*'}});
      }
      return route.abort();
    });
  }
  return page;
}
async function checkEarlySearch(page, url, clear) {
  // The input is usable while live.js is still loading the company data and renderer.
  const script = "**/intelligence-map/map.js*";
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(script, async route => { await gate; await route.continue(); }, {times: 1});
  const request = page.waitForRequest(script);
  const loading = page.goto(url, {waitUntil: "load"});
  const frame = (await request).frame();
  const input = frame.locator("#search");
  const results = frame.locator("#results");
  try {
    await input.fill("SK hynix");
    if (clear) await input.fill("");
    else await input.evaluate(el => el.setSelectionRange(1, 4));
  } finally {
    release();
  }
  await loading;
  await frame.waitForFunction(() => window.NORDL_MAP_READY === true);
  const query = clear ? "" : "SK hynix";
  assert.equal(await input.inputValue(), query);
  assert.ok(await input.evaluate(el => el === document.activeElement));
  assert.equal(new URL(frame.url()).searchParams.has("company"), false);
  if (clear) {
    assert.ok(await results.isHidden());
    assert.equal(await results.locator("[data-select]").count(), 0);
    return;
  }
  assert.deepEqual(await input.evaluate(el => [el.selectionStart, el.selectionEnd]), [1, 4]);
  assert.ok(await results.isVisible(), "Search entered before map startup was lost");
  const match = results.locator("[data-select]");
  assert.equal(await match.count(), 1);
  assert.match(await match.innerText(), /SK hynix/);
  const id = await match.getAttribute("data-select");
  await input.press("Escape");
  assert.ok(await results.isHidden());
  assert.equal(await input.inputValue(), query);
  assert.equal(await match.count(), 1);
  const initial = await frame.evaluate(() => state.selected);
  assert.notEqual(initial, id);
  await input.press("Enter");
  assert.equal(await frame.evaluate(() => state.selected), initial, "Enter opened a hidden result");
  await input.fill("hynix");
  assert.ok(await results.isVisible());
  await input.press("Enter");
  assert.equal(await frame.evaluate(() => state.selected), id);
  assert.ok(await results.isHidden());
}

async function checkVertiv(page, root) {
  const listing = "grid:XNYS:VRT";
  const url = new URL("/intelligence-map/", root);
  url.searchParams.set("company", listing);
  await page.goto(url.href);
  await page.waitForFunction(() => window.NORDL_MAP_READY === true);
  assert.equal(await page.evaluate(() => state.selected), listing);
  const profile = new URL(await page.locator('#detail a[href*="company-preview"]').evaluate(a => a.href));
  assert.equal(profile.origin, "https://stocks.nordl.dev");
  assert.equal(profile.searchParams.get("id"), listing);
  await page.locator("#cnOpen").press("Enter");
  const cards = page.locator("#cnBody .cn-edge");
  assert.equal(await cards.count(), 2);
  assert.equal(new Set(await cards.locator(".cn-source").evaluateAll(links => links.map(a => a.href))).size, 2);
  for (const [key, peer, direction, date, reviewed, host] of [
    ["infineon-vertiv-power", /Infineon/, /incoming/i, "2026-11-04", "2026-11-18", "www.vertiv.com"],
    ["vertiv-to-nvidia-2025-10-13", /NVIDIA/, /outgoing/i, "2025-10-13", "2026-12-16", "developer.nvidia.com"]
  ]) {
    const card = cards.filter({has:page.locator('.cn-link[href*="disclosure='+key+'"]')});
    assert.match(await card.locator("[data-peer]").innerText(), peer);
    assert.match(await card.locator("..").locator("h3").innerText(), direction);
    assert.ok((await card.innerText()).includes("Disclosed "+date));
    assert.ok((await card.innerText()).includes("Reviewed "+reviewed));
    const source = await card.locator(".cn-source").getAttribute("href");
    assert.equal(new URL(source).hostname, host);
    const local = new URL(await card.locator(".cn-link").evaluate(a => a.href));
    assert.equal(local.searchParams.get("company"), listing);
    assert.equal(new URL(await card.locator(".cn-cross").getAttribute("href")).search, local.search);
    local.searchParams.set("company", "graph:vertiv");
    await page.goto(local.href);
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await page.waitForFunction(() => window.NORDL_MAP_READY === true);
      assert.equal(await page.evaluate(() => state.selected), listing);
      assert.equal(await card.getAttribute("aria-current"), "true");
      assert.equal(await card.locator(".cn-source").getAttribute("href"), source);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
  }
}

async function checkNetwork(page){
  const visit=async id=>{
    await page.goto(base+'/intelligence-map/?company='+encodeURIComponent(id));
    await page.waitForFunction(()=>window.NORDL_MAP_READY===true);
    await page.locator('#cnOpen').press('Enter');
    await page.locator('#cnTitle').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'network exceeds viewport');
  };
  await visit('listing:XNAS:NVDA');
  assert.match(await page.locator('#cnTitle').innerText(),/NVIDIA/);
  assert.ok(await page.locator('#cnBody .cn-edge a.cn-source[href^="https://"]').count()>0);
  const card=page.locator('#cnBody .cn-edge').filter({has:page.locator('[data-peer="graph:micron"]')}).first();
  const source=await card.locator('.cn-source').getAttribute('href');
  const local=new URL(await card.locator('.cn-link').evaluate(a=>a.href));
  const cross=new URL(await card.locator('.cn-cross').getAttribute('href'));
  assert.equal(local.origin,new URL(page.url()).origin);
  assert.equal(cross.origin,'https://stocks.nordl.dev');
  assert.equal(cross.pathname,'/intelligence-map/');
  assert.equal(cross.search,local.search);
  assert.equal(local.searchParams.get('company'),await page.evaluate(()=>state.selected));
  assert.ok(local.searchParams.get('disclosure'));
  const current=page.locator('#cnBody article[aria-current="true"]');
  async function follow(url){
    await page.goto(url.href);
    await page.waitForFunction(()=>window.NORDL_MAP_READY===true);
  }
  for(const [k,v] of [['company','NHY.OL'],['disclosure','no-such-disclosure']]){
    const wrong=new URL(local);
    wrong.searchParams.set(k,v);
    await follow(wrong);
    assert.equal(await current.count(),0);
    assert.equal(await page.locator('#cnSummary').innerText(),'Requested disclosure unavailable for this company.');
    await page.locator('#cnOpen').press('Enter');
    await page.evaluate(()=>render());
    assert.equal(await current.count(),0);
    assert.equal(await page.locator('#cnSummary').innerText(),'Requested disclosure unavailable for this company.');
    await page.locator('#cnReturn').press('Enter');
    assert.equal(await page.locator('#cnSummary').innerText(),'Requested disclosure unavailable for this company.');
  }
  await follow(local);
  assert.equal(await current.count(),1);
  assert.equal(await current.locator('.cn-source').getAttribute('href'),source);
  assert.ok(await current.evaluate(n=>document.activeElement===n));
  assert.equal(await page.locator('#cnOpen').getAttribute('aria-expanded'),'true');
  const summary=page.locator('#cnSummary');
  assert.equal(await summary.getAttribute('role'),'status');
  await page.selectOption('#cnDirection','outgoing');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'cnDirection');
  await page.evaluate(()=>render());
  assert.equal(await current.count(),0);
  assert.match(await summary.innerText(),/hidden by filters/);
  assert.equal(new URL(page.url()).search,local.search);
  await page.locator('#cnReset').press('Enter');
  assert.equal(await current.count(),1);
  assert.ok(await current.evaluate(n=>document.activeElement===n));
  assert.equal(await page.locator('#edgeDirection').inputValue(),'all');
  assert.equal(await page.locator('#cnDirection').inputValue(),'all');
  assert.equal(await current.locator('.cn-source').getAttribute('href'),source);
  assert.equal(await current.locator('.cn-link').evaluate(a=>a.href),local.href);
  assert.equal(await current.locator('.cn-cross').getAttribute('href'),cross.href);
  assert.match(await current.innerText(),/Disclosed 2026-02-25/);
  assert.match(await current.innerText(),/Reviewed 2026-12-16/);
  assert.match(await current.locator('..').locator('h3').innerText(),/incoming/i);
  assert.doesNotMatch(await summary.innerText(),/hidden|unavailable/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.keyboard.press('Escape');
  await page.locator('#cnOpen').press('Enter');
  assert.ok(await current.evaluate(n=>document.activeElement===n));
  await page.selectOption('#cnDirection','incoming');
  assert.equal(await page.locator('#edgeDirection').inputValue(),'incoming');
  assert.equal(await page.locator('#cnBody .cn-lane:last-child .cn-edge').count(),0);
  await page.locator('#cnReset').click();
  await page.locator('#cnBody [data-peer="graph:micron"]').first().press('Enter');
  assert.match(await page.locator('#cnTitle').innerText(),/Micron/);
  assert.equal(new URL(page.url()).searchParams.get('company'),'graph:micron');
  assert.equal(new URL(page.url()).searchParams.has('disclosure'),false);
  assert.equal(await current.count(),0);
  assert.equal(await page.locator('#detail a[href*="company-preview"]').count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'cnTitle');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#cnBody').isVisible(),false);
  assert.equal(await page.evaluate(()=>state.selected),'graph:micron');
  await visit('NHY.OL');
  assert.match(await page.locator('.cn-group').innerText(),/Hydro Energi AS/);
  assert.match(await page.locator('.cn-group').innerText(),/2025-12-31/);
  await page.locator('#cnReturn').click();
  assert.equal(await page.evaluate(()=>state.selected),'NHY.OL');
  await visit('graph:investor-ab-test');
  const text=await page.locator('.cn-edge').innerText();
  assert.match(text,/2026-09-30/);
  assert.match(text,/2026-10-16/);
  const graphLink=new URL(local);
  graphLink.searchParams.set('company','graph:nvidia');
  await follow(graphLink);
  assert.equal(await current.count(),1);
  assert.equal(await current.locator('.cn-source').getAttribute('href'),source);
  const noDirectory='**/data/company-directory-v1.json*';
  await page.route(noDirectory,r=>r.abort());
  await follow(graphLink);
  assert.equal(await current.count(),1);
  assert.equal(await current.locator('.cn-link').count(),1);
  assert.equal(await current.locator('.cn-cross').count(),0);
  await page.unroute(noDirectory);
  const blocked=publicFixtures();
  blocked['company-relationships.json'].relationships[0].requiresReview=true;
  blocked['ownership-pilot-v1.json'].links[0].private=true;
  for(const key of ['company-relationships.json','ownership-pilot-v1.json']){
    await page.route('**/data/'+key,r=>r.fulfill({json:blocked[key],headers:{'access-control-allow-origin':'*'}}));
  }
  await visit('NHY.OL');
  assert.match(await page.locator('#cnBody').innerText(),/Updated disclosures unavailable/);
  assert.equal(await page.locator('#cnBody .cn-link,#cnBody .cn-cross').count(),0);
  assert.equal(await page.locator('.cn-group').count(),0);
  await page.route('**/data/company-relationships.json',r=>r.abort());
  await visit('listing:XNAS:NVDA');
  assert.match(await page.locator('#cnBody').innerText(),/Historical snapshot/);
}

function watch(page, sink) {
  page.on("pageerror", e => sink.errors.push(e.stack || String(e)));
  page.on("console", m => { if (m.type() === "error") sink.console.push(m.text()); });
  page.on("request", r => { const u = new URL(r.url()); if (u.origin !== new URL(base).origin && !/^(data|blob):/.test(r.url())) sink.external.add(u.origin); });
}

(async () => {
  const browser = await chromium.launch();
  const report = [];
  try {
    for (const width of [1440, 390]) {
      // Homepage: globe above the nine existing sections, menu link, frame sized by its content.
      const page = await newPage(browser,width);
      const home = {errors: [], console: [], external: new Set()};
      watch(page, home);
      for (const clear of [false, true]) await checkEarlySearch(page, base + "/", clear);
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
      const g = await newPage(browser,width);
      const globe = {errors: [], console: [], external: new Set()};
      watch(g, globe);
      await g.goto(base + "/intelligence-map/globe.html", {waitUntil: "load"});
      await g.waitForSelector("canvas:visible, svg#map:visible", {timeout: 15000});
      assert.equal(await g.locator(".top").isVisible(), false);
      assert.equal(await g.locator(".market-strip").isVisible(), false);
      assert.deepEqual(globe.errors, [], "globe view errors");
      await g.close();

      // Full Intelligence map: registry additions are searchable.
      const m = await newPage(browser,width);
      const intel = {errors: [], console: [], external: new Set()};
      watch(m, intel);
      for (const clear of [false, true]) await checkEarlySearch(m, base + "/intelligence-map/", clear);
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
      if(offline){await checkVertiv(m,base);await checkNetwork(m);}
      assert.deepEqual(intel.errors, [], "network view errors");
      await m.close();

      assert.deepEqual(home.errors, [], "homepage errors");
      report.push({width, frameHeight, earlySearch: 'passed (home and map, filled and cleared)', sectionsBelowGlobe: SECTIONS.length, registryAdditions: live.length,
        homeExternal: [...home.external].sort(), mapExternal: [...new Set([...intel.external, ...globe.external])].sort(),
        consoleErrors: home.console.length + globe.console.length + intel.console.length,
        offlineMessages: offline?[...new Set([...home.console,...globe.console,...intel.console])].map(s=>s.slice(0,120)):undefined});
    }
    if(offline)for(const width of [320,1024]){
      const page=await newPage(browser,width),errors=[];
      page.on('pageerror',e=>errors.push(String(e)));
      await checkNetwork(page);
      assert.deepEqual(errors,[]);
      await page.close();
      report.push({width,network:'passed'});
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
  await page.evaluate(()=>history.replaceState(null,'',location.search+'&disclosure=unavailable'));
  assert.match(await page.locator('#companyLens').innerText(),/Company unavailable/);
  assert.equal(await page.locator('#detail .companytitle,#network g,#briefs .brief').count(),0);
  const recovered=await page.evaluate(()=>{select(DATA.directory?.ids.get('listing:XNAS:NVDA')||'listing:XNAS:NVDA');return state.selected});
  assert.equal(new URL(page.url()).searchParams.get('company'),recovered);
  assert.equal(new URL(page.url()).searchParams.has('disclosure'),false);
  await page.reload();
  await page.waitForFunction(()=>window.NORDL_MAP_READY===true);
  assert.equal(await page.evaluate(()=>state.selected),recovered);
}
