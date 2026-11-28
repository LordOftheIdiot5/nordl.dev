/* Static CipherPost landing page QA and code-rendered social image. No accounts or private data. */
const {chromium}=require(process.env.CIPHERPOST_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const url=process.argv[2]||'http://127.0.0.1:8774/cipherpost.html';
 const output=process.argv[3];
 if(!output||!path.isAbsolute(output))throw Error('Provide an absolute QA output directory');
 if(!['http://127.0.0.1:8774','https://nordl.dev'].includes(new URL(url).origin))throw Error('Unexpected preview origin');
 fs.mkdirSync(output,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CIPHERPOST_CHROMIUM?{executablePath:process.env.CIPHERPOST_CHROMIUM}:{})});
 const reports=[];
 try{
  if(process.argv.includes('--render-share')){
   const source=await browser.newPage({viewport:{width:1200,height:630},reducedMotion:'reduce'});
   await source.goto(url,{waitUntil:'networkidle'});
   const figure=await source.locator('.chat-example').evaluate(e=>e.outerHTML);
   const base=new URL(url).origin;
   await source.setContent(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700&amp;display=swap" rel="stylesheet"><link rel="stylesheet" href="${base}/style.css"><link rel="stylesheet" href="${base}/cipherpost-page.css"><style>
   *{box-sizing:border-box;animation:none!important}html,body{width:1200px;height:630px;margin:0;overflow:hidden}
   body{padding:54px 64px;background:radial-gradient(ellipse at 90% 0%,#123b3a 0%,transparent 60%),#070b16;font-family:"Sora",Arial,sans-serif}
   .share-layout{height:100%;display:grid;grid-template-columns:1.23fr .9fr;align-items:center;gap:64px}
   .share-kicker{color:#3ee0c5;font-size:18px;font-weight:600;letter-spacing:3px;margin:0 0 20px}
   h1{font-size:72px;letter-spacing:-3px;margin:0 0 24px;line-height:1}
   .share-line{font-size:32px;line-height:1.3;margin:0 0 20px;color:#f2f7ff;font-weight:600}
   .share-question{font-size:21px;line-height:1.55;color:#b4c1dc;margin:0 0 24px}
   .share-platforms{font-size:18px;color:#3ee0c5;margin:0 0 26px}
   .share-url{font-size:18px;letter-spacing:1px;color:#9aaccc}
   .chat-preview{box-shadow:0 25px 90px #0006;font-family:"Sora",Arial,sans-serif}.chat-messages{min-height:240px}
   .chat-example figcaption{font-family:"Sora",Arial,sans-serif;font-size:14px;color:#a9bad4}
   </style></head><body><main class="share-layout"><div><p class="share-kicker">NORDL / EARLY BETA</p><h1>CipherPost</h1><p class="share-line">Private messages.<br>Real conversations.</p><p class="share-question">Can you add someone and exchange your first message without help?</p><p class="share-platforms">Android + Windows</p><p class="share-url">nordl.dev/cipherpost.html</p></div>${figure}</main></body></html>`,{waitUntil:'networkidle'});
   await source.evaluate(()=>document.fonts.ready);
   await source.screenshot({path:path.resolve('img/cipherpost-share.png')});
   await source.close();
  }
  for(const [width,height] of [[1440,1000],[900,1100],[768,1024],[390,844],[320,800]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   const response=await page.goto(url,{waitUntil:'networkidle',timeout:30000});
   await page.evaluate(()=>document.fonts.ready);
   const r=await page.evaluate(()=>({
    viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,title:document.title,
    overflow:[...document.querySelectorAll('main a,main section,main figure,main ol,main h1,main h2')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1||r.left< -1}).map(e=>e.tagName+':'+e.textContent.trim().slice(0,60)),
    images:[...document.images].map(i=>({src:i.getAttribute('src'),loaded:i.complete&&i.naturalWidth>0})),
    emails:[...document.querySelectorAll('a[href^="mailto:"]')].map(e=>e.getAttribute('href')),
    downloads:[...document.querySelectorAll('.beta-downloads a')].map(e=>e.href),
    build:Number(document.querySelector('.download-note strong')?.textContent.match(/\d+/)?.[0]),
    steps:document.querySelectorAll('.first-message-steps li').length,
    telegram:document.querySelector('a[href="https://t.me/NordlOfficial"]')!==null,
    previewLabel:document.querySelector('.chat-example figcaption')?.textContent,
    socialImage:document.querySelector('meta[property="og:image"]')?.content,
    anchors:[...document.querySelectorAll('a[href^="#"]')].every(a=>document.getElementById(a.getAttribute('href').slice(1)))
   }));
   // Lazy images are checked after scrolling them into view.
   for(const image of await page.locator('img').all()){await image.scrollIntoViewIfNeeded();await image.evaluate(i=>i.decode());}
   r.images=await page.locator('img').evaluateAll(xs=>xs.map(i=>({src:i.getAttribute('src'),loaded:i.complete&&i.naturalWidth>0})));
   await page.screenshot({path:path.join(output,width+'-full.png'),fullPage:true});
   await page.evaluate(()=>scrollTo(0,0));
   await page.screenshot({path:path.join(output,width+'-hero.png')});
   r.status=response.status();r.errors=errors;reports.push(r);
   await page.close();
  }
 }finally{await browser.close();fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(reports,null,2));}
 console.log(JSON.stringify(reports.map(r=>({width:r.viewport,status:r.status,overflow:r.overflow,imagesLoaded:r.images.every(i=>i.loaded),steps:r.steps,telegram:r.telegram,anchors:r.anchors})),null,2));
 if(reports.some(r=>r.status!==200||r.scrollWidth>r.viewport+1||r.overflow.length||r.errors.length||r.steps!==3||!r.telegram||!r.anchors||r.images.some(i=>!i.loaded)||r.emails.some(e=>!e.startsWith('mailto:vidar@nordl.dev'))||!Number.isSafeInteger(r.build)||r.build<1||r.downloads.some(u=>!new URL(u).pathname.endsWith('build'+r.build+(u.endsWith('.apk')?'.apk':'.zip')))))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
