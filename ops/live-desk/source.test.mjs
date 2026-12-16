import {test} from "node:test";
import assert from "node:assert/strict";
import {news,marine} from "./source.mjs";
const now=Date.now(),date=new Date(now).toUTCString();
const item=(t,h="apnews.com")=>"<item><title>"+t+"</title><link>https://"+h+"/feature</link><pubDate>"+date+"</pubDate></item>";
const feed=items=>"<rss><channel><title>GDELT Article List</title><lastBuildDate>"+date+"</lastBuildDate>"+items+"</channel></rss>";
test("Independent URLs, clone rejection, unsupported URLs, clock and reversals",()=>{
 const s=feed(item("Japan closes its airspace")+item("Japan closes its airspace","bbc.com")+item("Japan shuts airspace over outage","reuters.com")+item("Japan shuts its airspace","apnews.com.evil.example"));
 const d=news(s,now);
 assert.equal(d.items.length,2);
 assert.equal(d.items[0].decision,"Airspace closure reported in Japan");
 assert.equal(d.items[1].decision,d.items[0].decision);
 assert.throws(()=>news(s,now+3600000));
 assert.throws(()=>news(s,now-2000));
 assert.throws(()=>news(s.slice(0,-5),now));
 for(const f of ["Japan closes its airspace?","Japan shuts airspace for drill","Japan closes airspace next month","Fed cuts rates by 25 bps, false report"])
   assert.ok(!news(feed(item(f)),now).items[0]?.decision);
 assert.equal(news(feed(item("Fed cuts rates by 25 bps")),now).items[0].topic,"Rate decision");
 assert.equal(news(feed(item("全球經濟市場央行最新消息","cna.com.tw")),now).items[0].topic,"Economy");
});
test("Only recent civil ships, newest position once and no identifiers",()=>{
 const v=(mmsi,t=now)=>({mmsi,properties:{mmsi,timestampExternal:t},geometry:{coordinates:[23.11232,60.46531]}});
 const p={features:[v(1),v(1,now-30),v(2),v(3,now-300000),v(4,now+9000)]};
 const meta=[1,2,3,4].map(mmsi=>({mmsi,shipType:mmsi===2?30:70}));
 assert.deepEqual(marine(p,meta,now),[[60.465,23.112,now,7]]);
 assert.throws(()=>marine(p,[],now));
});