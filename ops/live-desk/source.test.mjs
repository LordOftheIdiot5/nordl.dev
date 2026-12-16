import {test} from "node:test";
import assert from "node:assert/strict";
import {news,marine,posts,desks,combine,taiwan} from "./source.mjs";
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
test("Direct stories require original posts, pinned author, ID, timestamp and source",()=>{
 const [domain,publisher,key]=desks[0],did="did:plc:"+key;
 const row={post:{author:{handle:domain,did},record:{$type:"app.bsky.feed.post",createdAt:date,text:"BREAKING: Japan shuts its airspace"},indexedAt:date,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}};
 const scan=(r,time=now)=>posts({feed:[r]},desks[0],time);
 const checked=combine([scan(row),scan(row)]);
 assert.equal(checked.length,1);
 assert.equal(checked[0].publisher,publisher);
 assert.equal(checked[0].decision,"Airspace closure reported in Japan");
 assert.equal(checked[0].url,"https://bsky.app/profile/cnn.com/post/3klavmfcrpt26");
 assert.deepEqual(Object.keys(checked[0]).sort(),["area","decision","indexed","publisher","topic","url"]);
 for(const patch of [{labels:["sensitive"]},{author:{handle:domain,did:"bad"}},{author:{handle:"clone",did}},{uri:"https://example.org"},{record:{...row.post.record,text:"Correction: Japan shuts airspace"}},{record:{...row.post.record,reply:{}}}])assert.deepEqual(scan({post:{...row.post,...patch}}),[]);
 assert.deepEqual(scan({...row,reason:{}}),[]);
 assert.deepEqual(scan(row,now+1800000),[]);
 assert.deepEqual(scan(row,now-1000),[]);
 assert.equal(scan({post:{...row.post,record:{...row.post.record,text:"Japan shuts airspace? Officials deny reports"}}})[0]?.decision||"","");
});
test("TWSE rejects mixed, partial, duplicate and regressing sessions",()=>{
 const t=Date.parse("2026-12-15T08:00:00Z");
 const rows=["2330","2308","2317","2303","2454","2412",...Array.from({length:500},(_,i)=>String(i))].map(Code=>({Code,Date:"1151215",ClosingPrice:"75.25"}));
 assert.deepEqual(taiwan(rows,t).prices[0],{code:"2330",name:"TSMC",close:75.25});
 for(const patch of [{Code:"2308"},{ClosingPrice:"0"},{ClosingPrice:""},{Date:"1151216"},{Date:"1151232"}])assert.throws(()=>taiwan([{...rows[0],...patch},...rows.slice(1)],t));
 assert.throws(()=>taiwan(rows,t,{session:"2026-12-16"}));
 assert.throws(()=>taiwan(rows,t-4*3600000));
});

import {ferries,flights} from "./traffic.mjs";
test("Ferry snapshot, one per location, expiry and no identifiers",()=>{
 const v={VehicleMode:["ferry"],Monitored:true,VehicleRef:{value:"a"},VehicleLocation:{Latitude:62.12349,Longitude:6.5}};
 const row={MonitoredVehicleJourney:v,RecordedAtTime:date,ValidUntilTime:new Date(now+30000).toISOString()};
 const data={Siri:{ServiceDelivery:{ResponseTimestamp:date,VehicleMonitoringDelivery:[{VehicleActivity:[row,row,{...row,MonitoredVehicleJourney:{...v,VehicleMode:["bus"]}},{...row,RecordedAtTime:"invalid"}]}]}}};
 assert.deepEqual(ferries(data,now),[[62.123,6.5,Date.parse(date),9]]);
 assert.throws(()=>ferries(data,now+300000));
});
test("Airliner type, positive airline code, age, private flags and numeric coordinates",()=>{
 const v={type:"adsb_icao",t:"A320",flight:"SAS123  ",hex:"ab1234",lat:61.234,lon:-9.104,track:83.8,seen_pos:1.1,alt_baro:20000};
 const list=[{}, {dbFlags:1},{dbFlags:2},{dbFlags:4},{flight:"UNKNOWN"},{type:"other"},{seen_pos:61},{lon:null},{lat:92},{alt_baro:"ground"},{t:"A21N"}];
 const doc={ac:list.map((p,i)=>({...v,hex:"abc1"+String(i).padStart(2,"0"),...p})),now:now/1000};
 assert.deepEqual(flights(doc,"A320",now),[[61.23,-9.1,Math.floor(doc.now*1000-1100),83]]);
 assert.throws(()=>flights(doc,"A320",now+100000));
});

test("Nordl summaries do not turn broad incident matches into breaking events",()=>{
 const make=t=>news(feed(item(t)),now).items[0];
 const f=make("Train derails in Japan");
 assert.equal(f.decision,"A train derailment was reported in Japan");
 assert.equal(f.reportOnly,true);
 assert.equal(make("Japan has closed its airspace").decision,"Airspace closure reported in Japan");
 assert.equal(make("Minnesota prosecutors charged a Border Patrol agent").reportOnly,true);
 for(const t of ["Train derails in Japan and Canada","Train could derail in Japan","Japan has closed its airspace to only two flights","Train derails in Japan?","Japan has closed its airspace for a drill","Train derails in Japan last year","Authorities in Japan deny that a train derailed","Japan closes its airspace to one airline"]){
   assert.ok(!make(t)?.decision,t);
 }
});
import {regional,regionalBatch,publicAir,hubs} from "./traffic.mjs";
test("Airline samples remove identifiers, out-of-region, non-civil and old data",()=>{
 const now=Date.now();
 const v={type:"adsb_icao",t:"B738",flight:"BAW123  ",lat:51.444,lon:-.465,track:314.5,seen_pos:1,alt_baro:12500};
 const list=[{}, {dbFlags:1},{dbFlags:2},{dbFlags:4},{flight:"UNKNOWN"},{type:"other"},{seen_pos:61},{lon:null},{lat:42},{alt_baro:"ground"},{t:"C172"},{military:true}];
 const doc={ac:list.map((p,i)=>({...v,hex:"abc1"+String(i).padStart(2,"0"),...p})),now:now/1000};
 const rows=regional(doc,0,now);
 assert.equal(rows.length,1);
 assert.deepEqual(rows[0],[51.44,-.47,Math.floor((doc.now-1)*1000),314]);
 assert.deepEqual(regional(doc,1,now),[]);
 assert.throws(()=>regional({...doc,now:now-100},0,now));
 assert.equal(publicAir({areas:[{at:now,zone:0,points:rows}]},now+300000),null);
});
test("Four minute rotation respects six requests per minute, key isolation and cooldown",async()=>{
 const called=new Set();
 let count=0,now=Date.now(),batch;
 const get=async(url,key)=>{
   count++;called.add(url);
   assert.equal(key,'test-only');
   assert.equal(new URL(url).hostname,"api.flyitalyadsb.com");
   return {now:now/1000,ac:[]};
 };
 assert.equal(await regionalBatch(null,"",()=>now,get),null);
 for(let i=0;i<4;i++){
   batch=await regionalBatch(batch,'test-only',()=>now,get);
   batch=await regionalBatch(batch,'test-only',()=>now,get);
   assert.equal(count,6*(i+1));now+=60000;
 }
 assert.equal(called.size,hubs.length);
 assert.equal(batch.areas.length,24);
 assert.ok(!JSON.stringify(batch).includes("test-only"));
 const error=async()=>{count++;throw Object.assign(Error("429"),{limited:true,retry:now+600000})};
 batch=await regionalBatch(null,"test-only",()=>now,error);
 await regionalBatch(batch,"test-only",()=>now+60000,error);
 assert.equal(count,25);
});
import {brisbane} from "./traffic.mjs";
test("Ferry-only GTFS positions enforce bounds, timestamps and complete fields",()=>{
 const time=1700000000,encode=v=>v<128?[v]:[128+v%128,...encode(Math.floor(v/128))];
 const msg=(tag,b)=>[tag*8+2,...encode(b.length),...b];
 const f=n=>[...new Uint8Array(new Float32Array([n]).buffer)];
 const ferry=(lat,t)=>msg(2,msg(4,[...msg(2,[13,...f(lat),21,...f(153.1)]),40,...encode(t)]));
 const b=Uint8Array.from([...msg(1,[24,...encode(time)]),...ferry(-27.5,time-1),...ferry(-27.55,time-300),...ferry(34,time)]);
 assert.deepEqual(brisbane(b,time*1000),[[-27.5,153.1,(time-1)*1000,10]]);
 assert.throws(()=>brisbane(b.slice(0,-1),time*1000));
 assert.throws(()=>brisbane(b,time*1000+300000));
});