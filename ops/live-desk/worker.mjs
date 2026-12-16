import {DurableObject} from "cloudflare:workers";
import {news,marine,desks,posts,combine,taiwan} from "./source.mjs";
const rss="https://data.gdeltproject.org/gdeltv3/gal/feed.rss";
const ais="https://meri.digitraffic.fi/api/ais/v1/";
const headers={"User-Agent":"NordlLive/3I (+https://nordl.dev/live/)","Digitraffic-User":"NordlLive/nordl.dev"};
async function read(url,max,etag){
  const requestHeaders={...headers,Accept:url===rss?"application/rss+xml, application/xml, */*":"application/json","Accept-Encoding":"gzip"};
  const res=await fetch(url,{headers:etag?{...requestHeaders,"If-None-Match":etag}:requestHeaders,redirect:"manual",signal:AbortSignal.timeout(12000)});
  if(res.status===304&&etag)return null;
  if(!res.ok)throw Error(url.slice(url.lastIndexOf("/")+1)+" upstream "+res.status);
  const parts=[],reader=res.body.getReader();
  let n=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    n+=value.byteLength;
    if(n>max){await reader.cancel();throw Error("size");}
    parts.push(value);
  }
  return {body:await new Blob(parts).text(),etag:res.headers.get("etag")};
}
export class Desk extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);
    ctx.blockConcurrencyWhile(async()=>{this.snap=await ctx.storage.get("public");});
  }
  async refresh(){
    const now=Date.now();
    if(this.busy || now-(this.snap?.at||0)<30000)return;
    this.busy=true;
    try{
      const prev=this.snap;
      const checkTW=!prev?.twAttempt||now-prev.twAttempt>=(prev.tw?6*3600:3600)*1000;
      const [head,sea,wire,market]=await Promise.allSettled([
        read(rss,16000000,prev?.etag).then(x=>{
          if(!x)return {desk:{...prev.desk,retrievedAt:new Date().toISOString()},etag:prev.etag};
          const desk=news(x.body,Date.now());
          if(prev?.desk && desk.observedAt<prev.desk.observedAt)throw Error("regression");
          return {desk,etag:x.etag};
        }),
        Promise.all(["locations","vessels"].map(k=>read(ais+k,3000000).then(x=>JSON.parse(x.body)))).then(([p,s])=>marine(p,s,Date.now())),
        Promise.allSettled(desks.map(async desk=>{
          const res=await read("https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor="+desk[0]+"&limit=10&filter=posts_no_replies",1200000);
          return posts(JSON.parse(res.body),desk,Date.now());
        })),
        checkTW?read("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL",2400000)
          .then(x=>taiwan(JSON.parse(x.body),Date.now(),prev?.tw)):prev.tw
      ]);
      for(const item of [head,sea,market])if(item.status==="rejected")console.warn("Live source failed",String(item.reason?.message).slice(0,90));
      const at=Date.now();
      const update=head.status==="fulfilled"?head.value:{desk:prev?.desk||null,etag:prev?.etag};
      const ok=head.status==="fulfilled" && at-Date.parse(update.desk.observedAt)<45*60000;
      // Instances can hibernate between ticks. Replace one anonymous frame in
      // the existing cache, never append samples or store vessel identifiers.
      const ships=sea.status==="fulfilled"?sea.value:[];
      const fresh=wire.status==="fulfilled"?wire.value.filter(r=>r.status==="fulfilled"):[];
      const press={total:desks.length,count:fresh.length,items:combine(fresh.map(r=>r.value))};
      const tw=market.status==="fulfilled"?market.value:prev?.tw;
      const state={...update,at,ok,press,tw:tw||null,twAttempt:checkTW?now:prev.twAttempt,marineOK:ships.length>0,ships};
      await this.ctx.storage.put("public",state);
      this.snap=state;
    }finally{this.busy=false;}
  }
  snapshot(){
    const {desk,at,ok,press,tw,marineOK,ships=[]}=this.snap||{};
    return {version:1,press,tw,at:at||0,ok:!!ok,desk:desk||null,marineOK:!!marineOK&&!!ships.length,ships:ships.filter(p=>Date.now()-p[2]<300000)};
  }
}
const desk=env=>env.DESK.get(env.DESK.idFromName("world"));
export default {
  async scheduled(_,env){await desk(env).refresh();},
  async fetch(req,env,ctx){
    const url=new URL(req.url);
    if(req.method!=="GET"||url.pathname!=="/v1/live"||url.search)return new Response("Not found",{status:404});
    const cached=await caches.default.match(req);
    if(cached)return cached;
    const value=await desk(env).snapshot();
    const response=Response.json(value,{headers:{"Access-Control-Allow-Origin":"https://nordl.dev","Cache-Control":"public, max-age=0, s-maxage=10","X-Content-Type-Options":"nosniff"}});
    ctx.waitUntil(caches.default.put(req,response.clone()));
    return response;
  }
};
