import {DurableObject} from "cloudflare:workers";
import {bostonFerries,shipWeather,ferries,flights,families,regionalBatch,publicAir,brisbane,toulon,bordeaux} from "./traffic.mjs";
import {news,marine,marineBulletins,desks,editions,suppressRepeats,combine,taiwan,britishGrid} from "./source.mjs";
const maibURL="https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=marine-accident-investigation-branch&order=updated-newest";
const shipsURL="https://www.ndbc.noaa.gov/ship_obs.php?time=3";
const rss="https://data.gdeltproject.org/gdeltv3/gal/feed.rss";
const ais="https://meri.digitraffic.fi/api/ais/v1/";
const headers={"User-Agent":"NordlLive/3R (+https://nordl.dev/live/)","Digitraffic-User":"NordlLive/nordl.dev"};
async function read(url,max,etag,key,binary=false,timeout=12000){
  const requestHeaders={...headers,Accept:url===rss?"application/rss+xml, application/xml, */*":"application/json","Accept-Encoding":"gzip"};
  if(url.startsWith("https://api.entur.io/"))requestHeaders["ET-Client-Name"]="nordl-live";
  if(url===maibURL)requestHeaders.Accept="application/atom+xml";
  if(url===shipsURL)requestHeaders.Accept="text/html";
  if(binary)requestHeaders.Accept="application/x-protobuf, application/octet-stream, */*";
  if(key){
    if(new URL(url).origin!=="https://api.flyitalyadsb.com")throw Error("Bad provider origin");
    requestHeaders["X-Api-Key"]=key;
  }
  const res=await fetch(url,{headers:etag?{...requestHeaders,"If-None-Match":etag}:requestHeaders,redirect:"manual",signal:AbortSignal.timeout(key?5000:timeout)});
  if(res.status===429){
    const error=Error("rate limit"),retry=res.headers.get("Retry-After");
    error.retry=retry&&/^\d+$/.test(retry)?Date.now()+Number(retry)*1000:Date.parse(retry);
    error.limited=true;
    throw error;
  }
  if(res.status===304&&etag)return null;
  if(key&&[401,403].includes(res.status))throw Object.assign(Error("Provider declined"),{denied:true});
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
  const blob=new Blob(parts);
  return {body:binary?new Uint8Array(await blob.arrayBuffer()):await blob.text(),etag:res.headers.get("etag")};
}
// Both groups run on the existing minute tick. No browser contacts an
// upstream feed. Parse all posts in memory and persist only the public projection.
const samplePress=(group,timeout)=>Promise.allSettled(group.map(async desk=>{
  const res=await read("https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor="+desk[0]+"&limit=10&filter=posts_no_replies",1200000,null,null,false,timeout);
  return editions(JSON.parse(res.body),desk,Date.now());
}));
export class Desk extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);
    ctx.blockConcurrencyWhile(async()=>{this.snap=await ctx.storage.get("public");});
  }
  // Run the two bounded groups concurrently, each in its original
  // request budget. Only parsed candidates cross the internal RPC.
  async firstEdition(){
    return (await samplePress(desks.slice(0,28),7500)).map(r=>r.value??null);
  }
  async refresh(candidates){
    const now=Date.now();
    if(this.busy || now-(this.snap?.at||0)<30000)return;
    this.busy=true;
    try{
      const prev=this.snap;
      const checkTW=!prev?.twAttempt||now-prev.twAttempt>=(prev.tw?6*3600:3600)*1000;
      const checkAir=now>=(prev?.nextAir||0);
      const model=families[(prev?.airStep||0)%families.length];
      const checkGB=now>=(prev?.nextGB||0);
      const checkFR=now>=(prev?.nextFR||0);
      const checkBoston=now>=(prev?.nextBoston||0);
      const checkOcean=now>=(prev?.nextOcean||0);
      // Share the UK request slot. A report update is never an alert.
      const checkMAIB=!checkGB&&now>=(prev?.nextMAIB||0);
      const checkTBM=now>=(prev?.nextTBM||0);
      // Start the publishers first. Readers can use a finished press frame
      // while slower transport feeds are pending, without re-dating those feeds.
      const direct=(async()=>{
        const results=candidates.map(value=>value?{status:"fulfilled",value}:{status:"rejected"});
        const fingerprints=await suppressRepeats(results,prev?.fingerprints,Date.now());
        const assemble=n=>{
          const fresh=results.slice(0,n).filter(r=>r.status==="fulfilled");
          return {total:n,count:fresh.length,items:combine(fresh.map(r=>r.value))};
        };
        const frame={fingerprints,pressAt:Date.now(),press:assemble(16),international:assemble(22),globalPress:assemble(28),worldPress:assemble(desks.length)};
        if(frame.worldPress.count)this.flash=frame;
        return frame;
      })();
      const [head,sea,wire,market,norway,air,regions,aus,fr,gb,ocean,ma,tbm,uk]=await Promise.allSettled([
        read(rss,16000000,prev?.etag).then(x=>{
          if(!x)return {desk:{...prev.desk,retrievedAt:new Date().toISOString()},etag:prev.etag};
          const desk=news(x.body,Date.now());
          if(prev?.desk && desk.observedAt<prev.desk.observedAt)throw Error("regression");
          return {desk,etag:x.etag};
        }),
        Promise.all(["locations","vessels"].map(k=>read(ais+k,3000000).then(x=>JSON.parse(x.body)))).then(([p,s])=>marine(p,s,Date.now())),
        direct,
        checkTW?read("https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL",2400000)
          .then(x=>taiwan(JSON.parse(x.body),Date.now(),prev?.tw)):prev.tw,
        now>=(prev?.nextFerry||0)?read("https://api.entur.io/realtime/v1/rest/vm",3500000)
          .then(r=>ferries(JSON.parse(r.body),Date.now())):[],
        checkAir?read("https://api.adsb.lol/v2/type/"+model,8500000)
          .then(r=>({model,points:flights(JSON.parse(r.body),model,Date.now())})):prev.sky,
        regionalBatch(prev?.regions,this.env.FLYITALY_API_KEY,Date.now,
          async(url,key)=>JSON.parse((await read(url,3500000,null,key)).body)),
        now>=(prev?.nextAus||0)?read("https://gtfsrt.api.translink.com.au/api/realtime/SEQ/VehiclePositions/Ferry",
          500000,null,null,true).then(r=>brisbane(r.body,Date.now())):[],
        checkFR?read("https://feed-rdtpm-toulon.ratpdev.com/VehiclePosition/GTFS-RT",500000,null,null,true)
          .then(r=>toulon(r.body,Date.now())):null,
        checkGB?Promise.all(["generation","intensity"].map(k=>read("https://api.carbonintensity.org.uk/"+k,18000)
          .then(r=>JSON.parse(r.body)))).then(([g,c])=>britishGrid(g,c,Date.now(),prev?.britain)):null,
        checkOcean?read(shipsURL,2700000).then(r=>shipWeather(r.body,Date.now())):null,
        checkBoston?read("https://api-v3.mbta.com/vehicles?filter%5Broute_type%5D=4",150000)
          .then(r=>bostonFerries(JSON.parse(r.body),Date.now())):null,
        checkTBM?read("https://bdx.mecatran.com/utw/ws/gtfsfeed/vehicles/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt",500000,null,null,true)
          .then(r=>bordeaux(r.body,Date.now())):null,
        checkMAIB?read(maibURL,250000,null,null,false,5000).then(r=>marineBulletins(r.body,Date.now())):null
      ]);
      for(const item of [head,sea,market,ocean])if(item.status==="rejected")console.warn("Live source failed",String(item.reason?.message).slice(0,90));
      if(regions.value?.failed)console.warn("Regional samples unavailable",regions.value.failed,regions.value.retry||0);
      if(aus.status==="rejected")console.warn("Ferry feed unavailable");
      const at=Date.now();
      const update=head.status==="fulfilled"?head.value:{desk:prev?.desk||null,etag:prev?.etag};
      const ok=head.status==="fulfilled" && at-Date.parse(update.desk.observedAt)<45*60000;
      // Instances can hibernate between ticks. Replace one anonymous frame in
      // the existing cache, never append samples or store vessel identifiers.
      const ships=sea.status==="fulfilled"?sea.value:[];
      const {pressAt,press,international,globalPress,worldPress}=wire.value||{};
      const tw=market.status==="fulfilled"?market.value:prev?.tw;
      // One global aircraft type per four minutes at most. Honour longer
      // Retry-After windows and pause a full day on unspecified rate limits.
      const backoff=(r,normal)=>r.reason?.limited?Math.max(at+normal,r.reason.retry||at+86400000):at+normal;
      const nextAir=checkAir?backoff(air,air.status==="fulfilled"?216000:900000):prev.nextAir;
      const nextFerry=Math.max(prev?.nextFerry||0,backoff(norway,0));
      const airStep=(prev?.airStep||0)+(checkAir?1:0);
      if(air.status==="rejected")console.warn("Air sample failed",air.reason?.message);
      const sample=air.status==="fulfilled"?air.value:prev?.sky;
      const sky=sample?.points.length&&sample.points[0][2]>at-300000?sample:null;
      const boats=norway.status==="fulfilled"?norway.value:[];
      const nextAus=Math.max(prev?.nextAus||0,backoff(aus,aus.status==="rejected"?900000:0));
      const queensland=aus.status==="fulfilled"?aus.value:(prev?.queensland||[]).filter(p=>at-p[2]<300000);
      const nextFR=checkFR?backoff(fr,fr.status==="fulfilled"?0:900000):prev.nextFR;
      const provence=fr.value??(prev?.provence||[]).filter(p=>at-p[2]<300000);
      const britain=gb.value||prev?.britain||null;
      const nextGB=checkGB?backoff(gb,gb.value?Math.max(240000,Date.parse(gb.value.to)+1800000-at):240000):prev.nextGB;
      const marineWeather=ocean.value&&ocean.value.through>=(prev?.marineWeather?.through||0)?ocean.value:prev?.marineWeather||null;
      const nextOcean=checkOcean?backoff(ocean,900000):prev.nextOcean;
      const nextBoston=checkBoston?backoff(ma,ma.status==="fulfilled"?0:900000):prev.nextBoston;
      const boston=ma.value??(prev?.boston||[]).filter(p=>at-p[2]<300000);
      const nextTBM=checkTBM?backoff(tbm,tbm.status==="fulfilled"?0:900000):prev.nextTBM;
      const gironde=tbm.value??(prev?.gironde||[]).filter(p=>at-p[2]<300000);
      const nextMAIB=checkMAIB?backoff(uk,uk.status==="fulfilled"?21600000:3600000):prev?.nextMAIB||0;
      const maib=uk.value&&uk.value.items[0].t>=(prev?.maib?.items[0].t||0)?uk.value:prev?.maib||null;
      const state={...update,maib,nextMAIB,fingerprints:wire.value?.fingerprints??prev?.fingerprints??[],pressAt,gironde,nextTBM,boston,nextBoston,marineWeather,nextOcean,at,ok,press,globalPress,worldPress,international,provence,nextFR,britain,nextGB,queensland,nextAus,regions:regions.status==="fulfilled"?regions.value:null,sky:sky||null,boats,nextAir,nextFerry,airStep,tw:tw||null,twAttempt:checkTW?now:prev.twAttempt,marineOK:ships.length>0,ships};
      await this.ctx.storage.put("public",state);
      this.snap=state;
    }finally{this.flash=null;this.busy=false;}
  }
  snapshot(){
    const {desk,at,ok,press,tw,sky,boats=[],queensland=[],marineOK,ships=[]}=this.snap||{};
    // Older players ignore summary, so a local incident can never be
    // promoted into their two-source breaking alert path.
    const project=feed=>feed&&({...feed,items:feed.items.map(row=>row.reportOnly?
      {...row,summary:row.decision,decision:""}:row)});
    const current=row=>Date.now()-row[2]<300000;
    const flightSamples=publicAir(this.snap?.regions,Date.now());
    const aircraft=sky?{model:sky.model,points:sky.points.filter(current)}:null;
    const {globalPress,international,boston=[],provence=[],britain}=this.snap||{};
    const pulse=this.flash?project(this.flash.worldPress):null;
    return {version:1,maib:this.snap?.maib||null,worldPress:project(this.snap?.worldPress),pressAt:this.flash?.pressAt||this.snap?.pressAt||at||0,pulse,
      gironde:(this.snap?.gironde||[]).filter(current),boston:boston.filter(current),marineWeather:this.snap?.marineWeather||null,globalPress:project(globalPress),international:project(international),provence:provence.filter(current),britain:britain||null,queensland:queensland.filter(current),flightSamples,press:project(press),tw,boats:boats.filter(current),aircraft,at:at||0,ok:!!ok,desk:project(desk)||null,marineOK:!!marineOK&&!!ships.length,ships:ships.filter(p=>Date.now()-p[2]<300000)};
  }
}
const desk=env=>env.DESK.get(env.DESK.idFromName("world"));
export default {
  async scheduled(_,env){
    // Leave the Durable Object at its existing 47 maximum external fetches.
    // These 32 are bounded so a slow outlet cannot stall the normal refresh.
    const [main,extra]=await Promise.all([
      desk(env).firstEdition().catch(()=>Array(28).fill(null)),
      samplePress(desks.slice(28),3500)
    ]);
    await desk(env).refresh(main.concat(extra.map(result=>result.value??null)));
  },
  async fetch(req,env,ctx){
    const url=new URL(req.url);
    if(req.method!=="GET"||url.pathname!=="/v1/live"||url.search)return new Response("Not found",{status:404});
    const cached=await caches.default.match(req);
    if(cached)return cached;
    const value=await desk(env).snapshot();
    // Avoid re-caching the previous minute for another full ten seconds
    // just as a new desk frame is due. No extra upstream polling.
    const ttl=value.pulse?3:value.pressAt?Math.min(8,Math.max(2,Math.ceil((value.pressAt+56000-Date.now())/1000))):10;
    const response=Response.json(value,{headers:{"Access-Control-Allow-Origin":"https://nordl.dev","Cache-Control":"public, max-age=0, s-maxage="+ttl,"X-Content-Type-Options":"nosniff"}});
    ctx.waitUntil(caches.default.put(req,response.clone()));
    return response;
  }
};
