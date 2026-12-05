/* Q01: staged static first-paint + shared component acceptance. */
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("fs");
(async()=>{const browser=await chromium.launch();fs.mkdirSync("q01-evidence",{recursive:true});let results=[];
try{for(const width of [320,390,768,1440,1920]){
 const page=await browser.newPage({viewport:{width,height:900},javaScriptEnabled:false,reducedMotion:"reduce"}),errors=[];
 page.on("pageerror",e=>errors.push(String(e)));
 const response=await page.goto("http://127.0.0.1:8767/",{waitUntil:"domcontentloaded"});
 assert.equal(response.status(),200);
 assert.equal(await page.locator("h1").count(),1);
 const links=page.locator(".nd-job-links a");assert.equal(await links.count(),3);
 assert.deepEqual(await links.evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["https://leivro.com/","https://stocks.nordl.dev/","https://energy.nordl.dev/"]);
 assert.equal(await page.locator(".nd-work-action a").count(),1);
 assert.equal(await page.locator('.hero-actions a[href="#projects"]').count(),1);
 assert.deepEqual(await page.locator(".projects > a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),["worldpulse.html","navprofit.html","aether-codex.html","cipherpost.html"]);
 assert.equal(await page.locator(".nd-more-work a").count(),2);
 assert.equal(await page.locator("#concepts a").count(),2);
 assert.equal(await page.locator(".project .nd-status").count(),4);
 await page.locator(".nd-job-links").waitFor({state:"visible"});
 const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,visible:[...document.querySelectorAll(".nd-job-links a")].every(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>=44&&r.right<=innerWidth+1&&r.left>=0}),firstActionBottom:document.querySelector(".nd-job-links a").getBoundingClientRect().bottom,stylesheet:[...document.styleSheets].some(s=>s.href?.includes("nordl-foundation-v1.css")),gridColumns:getComputedStyle(document.querySelector(".platform-grid")).gridTemplateColumns.split(" ").length}));
 assert.ok(!layout.overflow&&layout.visible&&layout.stylesheet,JSON.stringify(layout));assert.ok(layout.firstActionBottom<=900,"first task beyond initial viewport");assert.equal(layout.gridColumns,width>740?3:1);
 assert.equal(await page.locator(".hub-start .hub-brief").getAttribute("href"),"/intelligence/");
 assert.equal(await page.locator(".hub-directory-group").count(),6);
 const specialist=["https://sentinel.nordl.dev/","https://crypto.nordl.dev/"];
 for(const selector of [".hub-research-shortcuts a",".hub-specialist-grid>a",".hub-directory-specialists article>a"])assert.deepEqual(await page.locator(selector).evaluateAll(xs=>xs.map(x=>x.getAttribute("href"))),specialist);
 assert.equal(await page.locator(".hub-access-note").count(),2);
 assert.match(await page.locator(".platform.sentinel").innerText(),/Access may require authorization/);
 assert.ok(await page.locator(".hub-research-shortcuts a").evaluateAll(xs=>xs.every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.right<=innerWidth+1&&r.left>=0&&r.bottom<=900})));
 const routes=await page.locator(".hub-directory-group>a").evaluateAll(xs=>xs.map(x=>x.getAttribute("href")));
 assert.equal(routes.length,18);assert.equal(new Set(routes).size,18);
 assert.ok(routes.includes("https://leivro.com/hardware/pc-builder/")&&routes.includes("https://leivro.com/smart-home/system-builder/")&&routes.includes("https://stocks.nordl.dev/real-estate.html")&&routes.includes("https://stocks.nordl.dev/materials.html")&&routes.includes("https://stocks.nordl.dev/shipping.html")&&routes.includes("https://energy.nordl.dev/solar-wind.html"));
 assert.ok(routes.every(u=>["leivro.com","stocks.nordl.dev","energy.nordl.dev","sentinel.nordl.dev","crypto.nordl.dev"].includes(new URL(u).hostname)));
 assert.equal(await page.locator(".hub-project-image img").count(),2);
 const order=await page.evaluate(()=>[...document.querySelectorAll("main>section[id]")].map(e=>e.id));assert.ok(order.indexOf("platforms")<order.indexOf("research")&&order.indexOf("research")<order.indexOf("projects")&&order.indexOf("projects")<order.indexOf("partnerships"));
 const local=await page.locator('a[href^="#"]').evaluateAll(xs=>xs.map(x=>x.getAttribute("href")));for(const href of local)assert.equal(await page.locator(href).count(),1,"Missing anchor "+href);
 const sizing=await page.evaluate(()=>({heroBottom:Math.round(document.querySelector(".hub-hero").getBoundingClientRect().bottom),platformTop:Math.round(document.querySelector("#platforms").getBoundingClientRect().top),firstPlatformBottom:Math.round(document.querySelector(".platform-grid .platform").getBoundingClientRect().bottom),directoryColumns:getComputedStyle(document.querySelector(".hub-directory-grid")).gridTemplateColumns.split(" ").length,taskButtons:[...document.querySelectorAll(".hub-start a")].every(e=>e.getBoundingClientRect().height>=44)}));
 assert.equal(sizing.directoryColumns,width>1050?4:width>740?2:1);assert.ok(sizing.taskButtons);if(width>=1440)assert.ok(sizing.firstPlatformBottom<=900,"Platform cards below desktop first screen: "+JSON.stringify(sizing));
 await page.screenshot({path:"q01-evidence/first-fold-"+width+".png",fullPage:false});
 assert.equal(await page.locator(".platform-grid a").count(),3);assert.equal(await page.locator("#platforms a.platform").count(),5);assert.deepEqual(errors,[]);
 await page.screenshot({path:"q01-evidence/home-"+width+".png",fullPage:true});
 results.push({width,...layout,...sizing,directoryRoutes:routes.length,platformCount:5,jsDisabled:true});await page.close();
 }
 const page=await browser.newPage();const robots=await page.request.get("http://127.0.0.1:8767/robots.txt");const map=await page.request.get("http://127.0.0.1:8767/sitemap.xml");
 assert.ok(robots.ok()&&map.ok());assert.match(await robots.text(),/Sitemap: https:\/\/nordl.dev\/sitemap.xml/);const xml=await map.text();assert.equal((xml.match(/<loc>/g)||[]).length,6);assert.doesNotMatch(xml,/intelligence\/|sentinel|crypto|prototype/);await page.close();
}finally{await browser.close();fs.writeFileSync("q01-evidence/report.json",JSON.stringify(results,null,2))}
console.log("Q01_HOME "+JSON.stringify(results));
})().catch(e=>{console.error(e);process.exit(1)});
