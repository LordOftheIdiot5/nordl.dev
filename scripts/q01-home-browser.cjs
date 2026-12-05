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
 assert.equal(await page.locator(".platform-grid a").count(),3);assert.deepEqual(errors,[]);
 await page.screenshot({path:"q01-evidence/home-"+width+".png",fullPage:true});
 results.push({width,...layout,jsDisabled:true});await page.close();
 }
 const page=await browser.newPage();const robots=await page.request.get("http://127.0.0.1:8767/robots.txt");const map=await page.request.get("http://127.0.0.1:8767/sitemap.xml");
 assert.ok(robots.ok()&&map.ok());assert.match(await robots.text(),/Sitemap: https:\/\/nordl.dev\/sitemap.xml/);const xml=await map.text();assert.equal((xml.match(/<loc>/g)||[]).length,6);assert.doesNotMatch(xml,/intelligence\/|sentinel|crypto|prototype/);await page.close();
}finally{await browser.close();fs.writeFileSync("q01-evidence/report.json",JSON.stringify(results,null,2))}
console.log("Q01_HOME "+JSON.stringify(results));
})().catch(e=>{console.error(e);process.exit(1)});
