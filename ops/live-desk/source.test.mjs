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
