/* Q01 / H01: static homepage acceptance with JavaScript disabled.
   Runs against the committed (unbuilt) page, so every live slot must show its honest fallback.
   Optional PLAYWRIGHT_CHROMIUM selects an existing browser executable for local runs. */
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs");
const BASE=process.env.Q01_BASE||"http://127.0.0.1:8767/";
(async()=>{const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM?{executablePath:process.env.PLAYWRIGHT_CHROMIUM}:{});
fs.mkdirSync("q01-evidence",{recursive:true});let results=[];
try{for(const width of [320,390,768,1440,1920]){
 const page=await browser.newPage({viewport:{width,height:900},javaScriptEnabled:false,reducedMotion:"reduce"}),errors=[];
 page.on("pageerror",e=>errors.push(String(e)));
 const response=await page.goto(BASE,{waitUntil:"load"});
 assert.equal(response.status(),200);
 assert.equal(await page.title(),"Nordl — Market, Energy & Risk Intelligence");
 const description=await page.locator('meta[name="description"]').getAttribute("content");
 assert.ok(description.length>=70 && description.length<=160);
 assert.equal(await page.locator('meta[property="og:title"]').getAttribute("content"),await page.title());
 assert.equal(await page.locator('meta[property="og:description"]').getAttribute("content"),description);
 assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"),"https://nordl.dev/");
 assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"),"https://nordl.dev/");
 assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"),"index,follow");
 assert.equal(await page.locator("h1").count(),1);
 assert.ok(await page.evaluate(()=>[...document.styleSheets].some(s=>s.href?.includes("home-v3.css"))),"homepage stylesheet missing");
 assert.ok(await page.evaluate(()=>[...document.styleSheets].some(s=>s.href?.includes("kit/v1/nordl-kit.css"))),"nordl-kit v1 missing");
 // NORDL INTELLIGENCE logo visible and linking home; top menu on desktop, Menu button below 1024px.
 const logo=page.locator(".hp-logo:visible");assert.equal(await logo.count(),1);assert.equal(await logo.getAttribute("href"),"/");
 assert.equal(await logo.getAttribute("aria-label"),"Nordl Intelligence, home");
 const side=await page.locator(".hp-side").isVisible(),menuBtn=await page.locator(".hp-mtop summary").isVisible();
 assert.equal(side,width>=1024);assert.equal(menuBtn,width<1024);
 const nav=page.locator(width>=1024?".hp-side .hp-nav":".hp-menu-panel .hp-nav");
 assert.deepEqual(await nav.locator(".nk-side-title").allTextContents(),["Overview","Platforms","Data","About"]);
 assert.equal(await nav.locator("a").count(),width>=1024?20:19);
 assert.deepEqual(await page.locator(".hp-quick a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["/live/","/intelligence/"]);
 assert.equal(await nav.locator('a[href="/intelligence-map/"]').textContent(),"Intelligence map");
 assert.equal(await page.locator(".nk-fresh:not(.hp-legend .nk-fresh)").count(),0,"freshness dots in an unbuilt page");
 if(width<1024){assert.ok((await page.locator(".hp-mtop summary").boundingBox()).height>=44,"menu button under 44px");}
 assert.equal(await nav.locator('a[href="/live/"]').count(),1);
 assert.equal(await nav.locator('a[href="https://one.nordl.dev/"]').count(),1);
 if(width>=1024)assert.ok((await page.locator(".hp-side").boundingBox()).height<100);
 // Every signal links to its platform and underlying data.
 assert.deepEqual(await page.locator(".hp-signal>a:first-child").evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["https://stocks.nordl.dev/","https://energy.nordl.dev/","https://crypto.nordl.dev/"]);
 assert.equal(await page.locator(".hp-signal .hp-origin").count(),3);
 assert.deepEqual(await page.locator(".hp-start-more a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["#overview","#today","#leads","#globe-title","https://sentinel.nordl.dev/","https://leivro.com/"]);
 // Exactly one link named "Daily intelligence" (the Pages workflow clicks it), and the briefing card.
 assert.equal(await page.getByRole("link",{name:"Daily intelligence",exact:true}).count(),1);
 assert.equal(await page.locator(".hp-brief").getAttribute("href"),"/intelligence/");
 // Five platforms in order.
 assert.deepEqual(await page.locator("#platforms a.hp-platform").evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["https://stocks.nordl.dev/","https://energy.nordl.dev/","https://leivro.com/","https://sentinel.nordl.dev/","https://crypto.nordl.dev/"]);
 // Unbuilt page: honest fallbacks, no figures.
 assert.match(await page.locator("#today").innerText(),/Unavailable/);
 assert.doesNotMatch(await page.locator("#today").innerText(),/NOK\/kWh|\d+(\.\d+)?%/,"Figures in an unbuilt page");
 assert.match(await page.locator(".hp-stamp").textContent(),/Not yet built/);
 // Research directory: six groups, 18 unique platform routes.
 assert.equal(await page.locator(".hp-directory article").count(),6);
 const routes=await page.locator(".hp-directory a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href")));
 assert.equal(routes.length,18);assert.equal(new Set(routes).size,18);
 for(const u of ["https://leivro.com/hardware/pc-builder/","https://leivro.com/smart-home/system-builder/","https://stocks.nordl.dev/real-estate.html","https://stocks.nordl.dev/materials.html","https://stocks.nordl.dev/shipping.html","https://energy.nordl.dev/solar-wind.html"])assert.ok(routes.includes(u),u);
 assert.ok(routes.every(u=>["leivro.com","stocks.nordl.dev","energy.nordl.dev","sentinel.nordl.dev","crypto.nordl.dev"].includes(new URL(u).hostname)));
 // Portfolio: every earlier project kept, plus Trader and Wickerwood.
 const projects=await page.locator(".hp-projects > a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href")));
 for(const u of ["worldpulse.html","navprofit.html","aether-codex.html","cipherpost.html","pc-control-center.html","https://trader.nordl.dev/","https://loti.nordl.dev/"])assert.ok(projects.includes(u),u);
 assert.equal(await page.locator(".hp-project .nk-status").count(),projects.length);
 assert.equal(await page.locator(".hp-project img").count(),2);
 assert.equal(await page.locator("#concepts a").count(),2);
 assert.match(await page.locator(".hp-project",{hasText:"Trader"}).innerText(),/Paper trading paused/);
 // Section order and in-page anchors.
 const order=await page.evaluate(()=>[...document.querySelectorAll("main>section[id]")].map(e=>e.id));
 assert.deepEqual(order,["issuer-updates","today","leads","platforms","datasets","work","research","projects","partnerships","concepts"]);
 // Work with Nordl: six offers, each with proof links, a contact button, and a visible top-bar button.
 assert.equal(await page.locator("#work .hp-offer").count(),6);
 assert.equal(await page.locator("#work .hp-offer .hp-proof a").count()>=8,true);
 assert.equal(await page.locator('#work a.nk-button[href^="mailto:"]').count(),1);
 assert.equal(await page.locator('.hp-bar a[href="#work"]').isVisible(),true);
 // Live map: only on wide screens; unbuilt page shows its fallback note, no zone tiles.
 assert.equal(await page.locator(".hp-map").isVisible(),width>=1600);
 assert.equal(await page.locator(".hp-zone").count(),0);
 for(const href of await page.locator('a[href^="#"]').evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))))assert.equal(await page.locator(href).count(),1,"Missing anchor "+href);
 // Layout: no sideways scroll, 44px targets, first task visible on the first screen.
 const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,
   small:[...document.querySelectorAll("header a,main a,footer a")].filter(a=>{const r=a.getBoundingClientRect();return r.width>0&&r.height<44}).map(a=>a.textContent.trim()),
   firstTaskBottom:document.querySelector(".hp-start-main a").getBoundingClientRect().bottom,
   kpiTop:document.querySelector("#today").getBoundingClientRect().top,globeTop:document.querySelector(".hp-globe").getBoundingClientRect().top}));
 assert.ok(!layout.overflow,"horizontal overflow at "+width);
 assert.deepEqual(layout.small,[],"targets under 44px at "+width);
 if(width>=1024)assert.ok(layout.firstTaskBottom<=900,"first market signal below the first screen");
 // Owner requirement 13 Dec 2026: the Intelligence map globe sits under the hero and every existing section follows it
 // (docs/HOMEPAGE-RELEASE-REQUIREMENTS.md), so the globe, not today's figures, starts on the desktop first screen.
 assert.ok(layout.globeTop<=360,"intelligence map starts below the desktop first screen");
 assert.ok(layout.kpiTop>layout.globeTop,"today's figures must follow the globe");
 assert.deepEqual(errors,[]);
 await page.screenshot({path:"q01-evidence/first-fold-"+width+".png",fullPage:false});
 await page.screenshot({path:"q01-evidence/home-"+width+".png",fullPage:true});
 results.push({width,...layout,small:layout.small.length,directoryRoutes:routes.length,projects:projects.length,jsDisabled:true});await page.close();
 }
 for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:900},colorScheme:"light"});
   await page.route("**/*",route=>route.request().url().startsWith(BASE)?route.continue():route.abort());
   await page.goto(BASE);
   await page.locator('#hp-globe-frame').evaluate(frame=>{
     frame.contentDocument.getElementById('openFull').href='/intelligence-map/?company=EQNR.OL';
   });
   await page.waitForFunction(()=>document.querySelector('#hp-open-map').getAttribute('href')==='/intelligence-map/?company=EQNR.OL');
   await page.locator('#hp-globe-frame').evaluate(frame=>{
     frame.contentDocument.getElementById('openFull').href='https://invalid.example/';
   });
   await page.waitForFunction(()=>document.querySelector('#hp-open-map').getAttribute('href')==='/intelligence-map/');

   const toggle=page.locator(".hp-mode:visible");
   assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
   await toggle.click();
   await page.reload();
   assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const summary=page.locator(width>=1024?".hp-side summary":".hp-menu summary").filter({hasText:width>=1024?"Platforms":"Menu"});
   await summary.press("Enter");
   assert.ok(await page.locator('.hp-nav a[href="https://one.nordl.dev/"]:visible').isVisible());
   await page.keyboard.press("Escape");
   assert.ok(await summary.evaluate(el=>!el.parentElement.open && document.activeElement===el));
   await toggle.click();
   assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
   await page.close();
 }
 const page=await browser.newPage();const robots=await page.request.get(BASE+"robots.txt");const map=await page.request.get(BASE+"sitemap.xml");
 assert.ok(robots.ok()&&map.ok());assert.match(await robots.text(),/Sitemap: https:\/\/nordl.dev\/sitemap.xml/);
 const xml=await map.text();
 const locations=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
 assert.equal(locations.length,7);
 assert.equal(new Set(locations).size,7);
 assert.ok(locations.includes("https://nordl.dev/pc-control-center.html"));
 assert.doesNotMatch(xml,/intelligence(?:-map)?\/|sentinel|crypto|prototype/);
 await page.close();
}finally{await browser.close();fs.writeFileSync("q01-evidence/report.json",JSON.stringify(results,null,2))}
console.log("Q01_HOME "+JSON.stringify(results));
})().catch(e=>{console.error(e);process.exit(1)});
