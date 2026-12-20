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
test("3R identical reposts retain the earliest source without reordering fresh stories",()=>{
 const original={canonical:"first",indexed:"2026-12-16T16:33:27Z",url:"a",decision:"Fact"};
 const repeat={...original,indexed:"2026-12-16T16:42:14Z",url:"b"};
 const newer={...original,indexed:"2026-12-16T16:40:00Z",url:"c",canonical:"other"};
 for(const input of [[[repeat,newer,original]],[[original],[repeat,newer]],[[repeat],[original,newer]]]){
   const rows=combine(input);
   assert.deepEqual(rows.map(x=>x.url),["c","a"]);
   assert.equal(rows[1].indexed,original.indexed);
   assert.ok(rows.every(x=>!("canonical" in x)));
 }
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
import {britishGrid} from "./source.mjs";
import {toulon,bordeaux} from "./traffic.mjs";
test("GB half hours require matching, complete, non-regressing data",()=>{
  const pair={from:"2026-12-16T07:00Z",to:"2026-12-16T07:30Z"};
  const time=Date.parse(pair.to);
  const mix=Object.entries({wind:52,solar:2,hydro:1,coal:0,gas:17,biomass:6,imports:8,nuclear:13,other:1})
    .map(([fuel,perc])=>({fuel,perc}));
  const read=(m=mix,p={},a=126,t=time,prior)=>britishGrid({data:{...pair,generationmix:m}},
    {data:[{...pair,...p,intensity:{actual:a,forecast:88}}]},t,prior);
  assert.equal(read().mix.wind,52);
  assert.equal(read().forecast,88);
  for(const broken of [mix.slice(1),[...mix.slice(1),mix[1]],[...mix.slice(1),{fuel:"wind",perc:0}]])
    assert.throws(()=>read(broken));
  assert.throws(()=>read(mix,{to:pair.from}));
  assert.throws(()=>read(mix,{},null));
  assert.throws(()=>read(mix,{},126,time-1));
  assert.throws(()=>read(mix,{},126,time,{to:"2026-12-16T08:00Z"}));
});
test("Toulon accepts only the three scheduled maritime lines in the bay",()=>{
  const time=1700000000,encode=v=>v<128?[v]:[128+v%128,...encode(Math.floor(v/128))];
  const msg=(tag,b)=>[tag*8+2,...encode(b.length),...b];
  const f=n=>[...new Uint8Array(new Float32Array([n]).buffer)];
  const boat=(name,lat,status=0,lon=5.93)=>msg(2,msg(4,[...msg(1,[...msg(5,[...new TextEncoder().encode(name)]),32,status]),...msg(2,[13,...f(lat),21,...f(lon)]),40,...encode(time-10)]));
  const b=Uint8Array.from([...msg(1,[24,...encode(time)]),...boat("8M",43.09),...boat("18M",43.1),...boat("28M",43.11),...boat("0018",43.12),...boat("18M",43.13,3),...boat("18M",44)]);
  assert.equal(toulon(b,time*1000).length,3);
  const tbm=Uint8Array.from([...msg(1,[24,...encode(time)]),...boat("951",44.87,0,-.55),
    ...boat("951",44.87,0,-.55),...boat("952",44.86,0,-.54),...boat("953",44.88,0,-.53),
    ...boat("954",44.89,0,-.57),...boat("951",44.84,3,-.55),...boat("953",44.85)]);
  assert.deepEqual(bordeaux(tbm,time*1000).map(p=>p[3]),[13,13,13]);
  assert.equal(bordeaux(b,time*1000).length+toulon(tbm,time*1000).length,0);
  assert.throws(()=>bordeaux(tbm,(time+300)*1000));
  assert.equal(toulon(b,(time+291)*1000).length,0);
  assert.equal(brisbane(b,time*1000).length,0);
});
test("Expanded newsroom verifies the account and keeps local incidents report-only",()=>{
  const desk=desks.find(d=>d[0]==="news.abc.net.au"), did="did:plc:"+desk[2];
  const when=Date.now(),iso=new Date(when).toISOString();
  const read=(text,handle=desk[0])=>posts({feed:[{post:{author:{handle,did},record:{$type:"app.bsky.feed.post",createdAt:iso,text},indexedAt:iso,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desk,when);
  const title="A power outage hits homes in Brisbane";
  assert.equal(read(title)[0].reportOnly,true);
  assert.equal(read(title)[0].decision,"Electricity disruption reported in Brisbane");
  assert.deepEqual(read(title,"example.com"),[]);
  for(const prefix of ["Possible ","False: ","A drill: ","What if "])assert.ok(!read(prefix+title)[0]?.decision);
});

import {shipWeather} from "./traffic.mjs";
import {extractor} from "./facts.mjs";
test("Ship weather rolls across UTC midnight and emits only cell counts",()=>{
  const now=Date.UTC(2026,1,1,1,10);
  const html='<b class="obs-count">2 observations from 01/31/2026 2200 GMT to 02/01/2026 0110 GMT</b>'+
    ["23","00"].map(hour=>'<pre><b class="obs-hour-count">1 ship observation reported for '+hour+'00 GMT</b> HOUR LAT LON\nPRIVATE '+hour+' -11.2 150.7 5\n</pre>').join("");
  assert.deepEqual(shipWeather(html,now).cells,[[-11,151,2,Date.UTC(2026,1,1)]]);
  for(const bad of [html.replace("2 observations","3 observations"),html.replace("150.7","181.7"),html.replace("0110","0111"),html.replace("01/31","01/32")])
    assert.throws(()=>shipWeather(bad,now));
  assert.throws(()=>shipWeather(html,now+7200000));
});
test("Infrastructure reports cannot trigger a country-wide breaking alert",()=>{
  const parse=extractor(["Canada","Spain"]);
  for(const text of ["Rail traffic was halted in Canada","A fire broke out at a gas terminal in Spain","The port was closed to shipping in Spain"])
    assert.equal(parse(text)?.reportOnly,true);
  for(const text of ["Rail traffic was never halted in Canada","A drill in Spain simulated a fire at a gas terminal","A fire broke out at a gas terminal in Canada and Spain","Rail traffic was halted in Canada last year"])
    assert.equal(parse(text),null);
});

test("Only anonymous locations from the last completed hour reach the world layer",()=>{
  const now=Date.UTC(2026,1,1,0,10);
  const html='<b class="obs-count">5 observations from 01/31/2026 2100 GMT to 02/01/2026 0010 GMT</b>'+
    '<pre><b class="obs-hour-count">4 ship observations reported for 2300 GMT</b> HOUR LAT LON\nSHIP 23 -11.2 150.7 5\nSHIP 23 -11.2 150.7 6\nSHIP 23 10.1 -160.1 3\nPRIVATE 23 7.7 8.8 5\n</pre>'+
    '<pre><b class="obs-hour-count">1 ship observation reported for 0000 GMT</b> HOUR LAT LON\nSHIP 00 8.7 11.1 4\n</pre>';
  const report=shipWeather(html,now);
  assert.deepEqual(report.hour,{start:Date.UTC(2026,0,31,23),points:[[-11.2,150.7],[10.1,-160.1]]});
  assert.equal(report.cells.reduce((n,r)=>n+r[2],0),5);
  assert.ok(!JSON.stringify(report).includes("PRIVATE"));
});
test("New international desks require exact account identity and local events remain report-only",()=>{
  assert.equal(desks.length,63);
  assert.equal(new Set(desks.map(d=>d[2])).size,63);
  const stamp=new Date(now).toISOString();
  for(const d of desks.slice(22)){
    const did="did:plc:"+d[2];
    const row=(text,handle=d[0])=>posts({feed:[{post:{author:{handle,did},record:{$type:"app.bsky.feed.post",createdAt:stamp,text},
      indexedAt:stamp,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},d,now)[0];
    const event="A cargo ship ran aground in Ireland";
    assert.equal(row(event).reportOnly,true);
    assert.equal(row(event).area,"Ireland");
    assert.equal(row("JUST IN: A cargo ship sank in Japan").reportOnly,true);
    assert.equal(row("Breaking news: A blackout left thousands without power in Germany").reportOnly,true);
    const notice=row("BREAKING: A new cabinet announcement in London");
    assert.equal(notice.notice,true);
    assert.equal(notice.decision,"");
    assert.ok(!row("BREAKING: A cargo ship could sink in Japan")?.notice);
    assert.ok(!row("CORRECTION: A cargo ship sank in Japan"));
    assert.equal(row(event,"example.com"),undefined);
    assert.equal(row("Typhoon Ling made landfall in Hong Kong").reportOnly,true);
    for(const text of ["A cargo ship ran aground in Ireland and Spain","A cargo ship ran aground in Ireland last year",
      "If a cargo ship ran aground in Ireland","Correction: "+event,"A drill: "+event])assert.ok(!row(text)?.decision);
  }
});

import {bostonFerries} from "./traffic.mjs";
test("Boston requires fresh active MassDOT ferry trips, rounded once, without identities",()=>{
  const entry=(id,route,t,lat=42.34123)=>({id,type:"vehicle",attributes:{updated_at:new Date(t).toISOString(),
    latitude:lat,longitude:-71.03619},relationships:{route:{data:{id:route}},trip:{data:{id:"private"}}}});
  const a=entry("private","Boat-F1",now-1000);
  const inactive=entry("z","Boat-F1",now);inactive.relationships.trip.data=null;
  const data=[a,entry("private","Boat-F1",now-2000),inactive,entry("b","Boat-Lynn",now-300000),
    entry("c","Boat-F10",now+1),entry("d","bus",now),entry("e","Boat-F2H",now,41.9)];
  assert.deepEqual(bostonFerries({data},now),[[42.341,-71.036,now-1000,12]]);
  assert.throws(()=>bostonFerries({data:Array(101)},now));
});

test("Developments explain a completed action and keep speculation and duplicates out",()=>{
  const desk=desks[28],did="did:plc:"+desk[2];
  const scan=(text,id="3klavmfcrpt26")=>posts({feed:[{post:{author:{handle:desk[0],did},record:{$type:"app.bsky.feed.post",createdAt:date,text},
    indexedAt:date,uri:"at://"+did+"/app.bsky.feed.post/"+id}}]},desk,now);
  const event="The Supreme Court agreed to hear President Trump's challenge to a civil judgment.";
  const court=scan("BREAKING: "+event)[0];
  assert.ok(court.reportOnly&&court.why.includes("pending"));
  const named=scan("SCOTUS takes up Trump's appeal over a defamation judgment involving E. Jean Carroll")[0];
  assert.ok(!named.reportOnly&&named.decision.includes("review"));
  assert.equal(scan("Trump's bid to appeal defamation damages for E Jean Carroll will be heard by Supreme Court")[0].decision,named.decision);
  assert.equal(scan("US Supreme Court takes up an appeal about voting rights")[0].reportOnly,true);
  assert.equal(scan("LIVE: India-EU free trade deal signed in Brussels")[0].decision,scan("EU and India signed a trade deal")[0].decision);
  assert.equal(scan("FTSE 100 falls as bank stocks slide")[0].area,"United Kingdom");
  assert.equal(scan("Japan and Canada signed a trade deal")[0].decision,scan("Canada and Japan sign a trade agreement")[0].decision);
  assert.equal(scan("The Bank of Japan kept interest rates steady")[0].topic,"Rates on hold");
  assert.equal(scan("Wall St opens higher on early gains")[0].reportOnly,true);
  assert.equal(scan("France ferme son espace aérien")[0].area,"France");
  assert.equal(scan("España declara el estado de emergencia")[0].reportOnly,true);
  for(const s of ["Commentary: "+event,"Correction: "+event,event+" This was false.",
    "Japan and Canada could sign a trade deal","Japan and Canada signed a trade deal last year",
    "UK and US sign a trade deal?","España podría cerrar su espacio aéreo","France ne ferme pas son espace aérien",
    "The Supreme Court declined to review President Trump's appeal","Wall St opens higher, sources said"])
    assert.ok(!scan(s)[0]?.decision,s);
  const rows=combine([scan("Japan and Canada signed a trade deal example.org/story"),
    scan("JUST IN: Japan and Canada signed a trade deal example.net/other","3klavmfcrpt27")]);
  assert.equal(rows.length,1);
  assert.equal(JSON.stringify(rows).includes("example.org"),false);
});

test("3Q contact, launch and technology reports remain single-source",async()=>{
  const {development}=await import("./developments.mjs");
  const check=text=>development(text,"Reuters");
  for(const [text,area] of [
    ["French parliament approves a spending bill","France"],["FTC sues Amazon over new rules","United States"],
    ["Conflict in Sudan has displaced thousands of people","Sudan"],
    ["Blast injures three aid workers in Syria","Syria"],
    ["Aid trucks entered Gaza","Gaza"],["Des convois humanitaires arrivent au Soudan","Sudan"],
    ["El alto el fuego entra en vigor en Ucrania","Ukraine"],["Die Bundesregierung beschließt den Haushalt","Germany"],
    ["SpaceX launches Falcon 9 carrying satellites","United States"],["Apple unveils iPhone 18 Pro","United States"],
    ["Samsung launches Galaxy S26 Ultra","South Korea"],["Ukraine reports widespread power outages","Ukraine"],
    ["Four US states sue American, Chinese AI giants","United States"]]){
      assert.equal(check(text)?.reportOnly,true,text);
      assert.equal(check(text)?.area,area);
  }
  for(const text of ["SpaceX will launch Falcon 9","SpaceX launches Electron","Apple unveils iPhone 18 cases",
    "Google launches iPhone 18","A ceasefire takes effect in Gaza tomorrow","Des convois humanitaires arrivent au Soudan demain",
    "Rumor: Apple launches iPhone 18","Aid trucks entered Gaza?","SpaceX launches Falcon 9 simulation"])
    assert.ok(!check(text)?.decision,text);
});

test("Announced court review is a sourced fact and never a judgment or a cut-in",()=>{
  const desk=desks.find(d=>d[0]==="nytimes.com"),did="did:plc:"+desk[2];
  const stamp=new Date(now).toISOString();
  const scan=text=>posts({feed:[{post:{author:{handle:desk[0],did},record:{$type:"app.bsky.feed.post",createdAt:stamp,text},
    indexedAt:stamp,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desk,now)[0];
  const lead="Breaking News: The Supreme Court said it would consider a case testing state bans on certain products";
  const item=scan(lead);
  assert.equal(item.reportOnly,true);
  assert.match(item.decision,/state restrictions/);
  assert.ok(!item.notice);
  assert.match(scan("The U.S. Supreme Court announced it will hear an appeal over privacy").decision,/review an appeal/);
  for(const text of [lead+" if the appeal proceeds",lead+"?",lead+" last month",lead+" but reversed course",
    "A lawyer said it would consider a case testing state bans","The Supreme Court could hear an appeal",
    "The Supreme Court said it would consider a case in Canada","Correction: "+lead])
    assert.ok(!scan(text)?.decision,text);
});

test("3R reports include a fact and context, no ship name, route or tactical details",async()=>{
 const {dispatch}=await import("./dispatch.mjs");
 for(const [text,area] of [
  ["A merchant ship was attacked in the Red Sea near a port","Red Sea"],
  ["The Suez Canal reopens to shipping","Suez Canal"],
  ["The prime minister of France resigned.","France"],
  ["Donald Trump met with Emmanuel Macron","United States"],
  ["The attorney general of New York has opened an investigation into Nvidia.","United States"],
  ["Jane Smith, the attorney general of California, has opened an investigation into Google.","United States"],
  ["Des casques bleus blessés en Syrie","Syria"],["Soudan: des membres de l’ONU blessés dans un accident","Sudan"],
  ["A tanker was attacked off the coast of Somalia","Somalia"],
  ["Air France suspends flights to Lebanon","Lebanon"],
  ["The US Senate approved a bill to extend tax credits.","United States"],
  ["France and Germany",""],["Google launches its most powerful cyber AI model","United States"],
  ["EE UU aprueba el primer test de sangre para detectar enfermedades","United States"],
  ["US imposes sanctions on Russia","United States"],["Ukraine resumes peace talks with Russia","Ukraine"],
  ["Replit acquired open-source coding startup Cline for cash","United States"],
  ["A power outage hits parts of Spain","Spain"],["Amazon cuts 1,000 jobs","United States"]
 ]){
  const r=dispatch(text);
  if(!area){assert.ok(!r);continue;}
  assert.equal(r?.area,area,text);assert.equal(r.reportOnly,true);
  assert.ok(r.why.length>=12&&r.why.length<=160&&r.decision.length<=145);
  assert.ok(!JSON.stringify(r).includes("near a port"));
 }
 for(const s of ["A vessel was hit in the Black Sea last week","A ship was attacked in the Red Sea?",
    "A tanker could be seized in the Gulf of Aden","A vessel was attacked in the Red Sea during a drill",
    "The Suez Canal closed to shipping in 2024","Google launches an AI model next year according to sources",
    "Google buys new offices in London","Trump may meet with Macron","Apple acquired a house in Italy",
    "US imposed sanctions on Russia yesterday","A cargo ship was hit in the Black Sea, but the report was false"])
   assert.ok(!dispatch(s),s);
});

test("An identical bulletin after 41 minutes cannot restart the publication clock",async()=>{
 const {editions,suppressRepeats}=await import("./source.mjs");
 const [domain,,key]=desks[0],did="did:plc:"+key;
 const make=(delta,id,body="Japan and Canada signed a trade deal")=>{
   const t=new Date(now-delta).toISOString();
   return {post:{author:{handle:domain,did},record:{$type:"app.bsky.feed.post",createdAt:t,text:body},
     indexedAt:t,uri:"at://"+did+"/app.bsky.feed.post/"+id}};
 };
 const old=make(2494500,"3klavmfcrpt26"),again=make(2000,"3klavmfcrpt27");
 const scan=feed=>({status:"fulfilled",value:editions({feed},desks[0],now)});
 assert.equal(posts({feed:[old]},desks[0],now).length,0);
 const batch=scan([again,old]);
 const keys=await suppressRepeats([batch],undefined,now);
 assert.deepEqual(batch.value,[]);
 assert.equal(keys.length,1);
 assert.match(keys[0][0],/^[a-f0-9]{32}$/);
 assert.equal(keys[0].length,2);
 const next=scan([again,make(1000,"3klavmfcrpt25","Japan and France signed a trade deal")]);
 await suppressRepeats([next,{status:"rejected"}],JSON.parse(JSON.stringify(keys)),now);
 assert.equal(next.value.length,1);
 assert.ok(next.value[0].url.endsWith("pt25"));
 const expired=scan([again]);
 await suppressRepeats([expired],keys,now+6*3600000-60000);
 assert.equal(expired.value.length,0);
 assert.deepEqual(await suppressRepeats([],keys,now+6*3600000),[]);
 const current=scan([again]);
 await suppressRepeats([current],[],now);
 assert.equal(current.value.length,1);
});

test("Reported actions and regional impacts stay attributed, never two-source triggers",async()=>{
 const {dispatch}=await import("./dispatch.mjs");
 for(const [headline,area,topic] of [
  ["Gunmen killed 3 civilians in Pakistan.","Pakistan","Civilian impact"],
  ["Anthropic is in talks with lenders to raise about $5 billion to buy chips from Nvidia.","United States","Business"],
  ["Suez Canal reopens to commercial shipping.","Suez Canal","Maritime"],
  ["Le port de Marseille suspend ses opérations.","France","Maritime"],
  ["El puerto de Barcelona reanuda las operaciones.","Spain","Maritime"],
  ["The Port of Rotterdam suspended container operations.","Netherlands","Maritime"],
  ["Der Hafen von Hamburg stoppt den Betrieb.","Germany","Maritime"],
  ["Un apagón afecta a 5.000 hogares en España.","Spain","Power outages"],
  ["Une panne de courant touche 900 foyers en France.","France","Power outages"]
 ]){
   const result=dispatch(headline);
   assert.equal(result?.reportOnly,true,headline);
   assert.equal(result.area,area);assert.equal(result.topic,topic);
   assert.ok(result.why.length>=12&&result.why.length<=160);
 }
 for(const s of ["Rotterdam suspends operations","Suez Canal closes to commercial traffic?","Suez Canal closed to commercial traffic last year.",
 "Rumour: The Port of Dover halted operations","El puerto de Barcelona reanuda las operaciones mañana","Gunmen kill 3 civilians in Pakistan in 2024",
 "Anthropic may be in talks with lenders to raise $5 billion to buy chips from Nvidia."])
   assert.equal(dispatch(s),undefined,s);
});
test("UK publication metadata excludes incident details, unsafe links, future and stale dates",async()=>{
 const {marineBulletins}=await import("./source.mjs");
 const feed=(time,host="www.gov.uk")=>'<feed><title>Marine Accident Investigation Branch (MAIB)</title><entry><updated>'+
   new Date(time).toISOString()+'</updated><title>Test report published</title><link href="https://'+host+
   '/government/news/test-report-published"/><summary>never repeat this</summary></entry></feed>';
 const good=marineBulletins(feed(now-60000),now);
 assert.deepEqual(good.items,[{type:"report",t:now-60000,url:"https://www.gov.uk/government/news/test-report-published"}]);
 for(const x of [feed(now+1),feed(now-181*86400000),feed(now,"www.gov.uk.example.org"),feed(now).replace("report published","alert"),"<!DOCTYPE>"+feed(now)])
  assert.throws(()=>marineBulletins(x,now));
});

test("3U completed steps are single-source reports with context, never a final outcome",()=>{
  const read=(text,site="globalnews.ca")=>{
    const d=desks.find(d=>d[0]===site),did="did:plc:"+d[2],ts=new Date(now).toISOString();
    return posts({feed:[{post:{author:{handle:d[0],did},indexedAt:ts,
      record:{$type:"app.bsky.feed.post",createdAt:ts,text},uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},d,now)[0];
  };
  const senate="The Senate passed Bill C-15 without amendments by a vote of 61 to 20, with two abstentions, and it now awaits royal assent.";
  const treaty="Japan and the EU on Tuesday inked a trade agreement reached earlier this year";
  const court="US Supreme Court to weigh Oregon privacy law";
  const tax="Ohio homeowners’ property taxes are rising after voters passed a constitutional amendment. But local governments are cutting services such as library hours and scholarship programs.";
  for(const [text,site,topic] of [["UK inflation slowed to 3% in June from 4% the previous month.","reuters.com","Inflation"],[senate+" globalnews.ca/news/12...","globalnews.ca","Legislation"],
    [treaty,"bloomberg.com","Trade"],[court+" reut.rs/abc","reuters.com","Court review"],[tax,"washingtonpost.com","Local government"]]){
    const row=read(text,site);
    assert.ok(row.reportOnly&&row.decision&&row.why&&row.why.length<=160);
    assert.equal(row.topic,topic);
    assert.ok(!row.notice);
    assert.ok(!read("Correction: "+text,site)?.decision);
    assert.ok(!read(text+"?",site)?.decision);
  }
  assert.ok(!read(senate,"reuters.com")?.decision);
  for(const s of ["UK inflation rose to 3% in June from 4% the previous month.",senate.replace("61","10"),senate.replace("61","97"),senate.replace("passed","rejected"),
    treaty+" but talks collapsed",treaty.replace("inked","may sign"),court.replace("to weigh","might weigh"),
    "US Supreme Court to weigh Oregon lifting restrictions",court+" next year",tax.replace("cutting","expanding")])
    assert.ok(!read(s)?.decision,s);
});

test("Regional reports do not establish attribution, damage or confirmation",()=>{
  const desk=desks.find(d=>d[0]==="kyivpost.com"),did="did:plc:"+desk[2];
  const stamp=new Date(now).toISOString();
  const scan=(text,extra={})=>posts({feed:[{...extra,post:{author:{handle:desk[0],did},record:{$type:"app.bsky.feed.post",createdAt:stamp,text},
    indexedAt:stamp,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desk,now)[0];
  const title="Reports of multiple large explosions a short time ago during tonight’s raid on the Crimean Bridge, seen from Kerch.";
  for(const line of [title,"Breaking: Blasts heard near Kerch."]){
    const row=scan(line);
    assert.equal(row.reportOnly,true);
    assert.equal(row.decision,"Explosions reported in the Black Sea region");
    assert.ok(!row.notice);
    assert.match(row.why,/still unclear/);
  }
  assert.equal(scan("Passenger flights suspended in Beirut.").area,"Lebanon");
  assert.equal(scan("Powerful explosions heard in Kyiv.").area,"Ukraine");
  assert.equal(scan(title,{reason:{}}),undefined);
  for(const line of ["No blasts heard in Kyiv","Explosions in Kyiv in 2024","Explosions in Kyiv and Moscow.",
    "Explosions in Kyiv yesterday","Blasts heard in Kyiv?","Blasts in Kyiv denied","Drill: explosions in Kyiv","Explosions in Kyiv during a drill","Blasts in Kyiv, reports from Moscow","Explosions reported in Kyiv, unverified"])
    assert.ok(!scan(line)?.decision,line);
});

test("4A service impacts require a complete assertion and stay attributed",()=>{
 const [domain,,key]=desks[0],did="did:plc:"+key;
 const read=(text,uri)=>posts({feed:[{post:{author:{handle:domain,did},
   record:{$type:"app.bsky.feed.post",createdAt:date,text,embed:uri?{external:{uri}}:undefined},
   indexedAt:date,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desks[0],now)[0];
 for(const [text,area,topic] of [
   ["Cortes de agua potable en México.","Mexico","Civilian impact"],
   ["Alerte : Trafic ferroviaire suspendu en France","France","Transport disruption"],
   ["Evakuierungen wegen Hochwasser in Deutschland","Germany","Flooding"],
   ["Wildfires force evacuations in Australia","Australia","Wildfires"],
   ["Hospitals switch to backup power in Ukraine","Ukraine","Civilian impact"]]){
   const row=read(text);
   assert.equal(row?.area,area);
   assert.equal(row?.topic,topic);
   assert.ok(row.reportOnly&&row.why&&row.decision);
 }
 for(const text of ["Flooding could force evacuations in India","Rail services suspended in Italy last year",
    "Cortes de agua potable en Chile y México","Trinkwasserversorgung unterbrochen in Deutschland?",
    "Trafic ferroviaire suspendu en France demain","Hospitals switch to backup power in Ukraine during drill"])
   assert.ok(!read(text)?.decision,text);
 for(const uri of ["https://apnews.com/story","https://cnn.com.example.org/foo","https://cnn.com/foo?redirect=example.org"]){
   const row=read("Japan closes airspace",uri);
   assert.ok(row?.reportOnly&&row.decision);
   assert.ok(!JSON.stringify(combine([[row]])).includes(uri));
 }
 assert.ok(!read("Japan closes airspace","https://www.cnn.com/article").reportOnly);
 assert.ok(news(feed(item("Japan closes airspace - AFP")),now).items[0].reportOnly);
});

test("4B international service updates never imply full restoration or independent confirmation",()=>{
 const [domain,,key]=desks[0],did="did:plc:"+key;
 const read=text=>posts({feed:[{post:{author:{handle:domain,did},
  record:{$type:"app.bsky.feed.post",createdAt:date,text},indexedAt:date,
  uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desks[0],now)[0];
 for(const [text,area,topic] of [
   ["Urgente: Vuelve la luz a varias zonas de Chile.","Chile","Power outages"],
   ["Les vols reprennent en France","France","Air travel"],
   ["Tausende demonstrieren in Deutschland","Germany","Demonstrations"],
   ["Heavy police presence at Italy student protests","Italy","Demonstrations"],
   ["Schools close due to flooding in Bangladesh","Bangladesh","Flooding"],
   ["Un convoy de ayuda entra en Gaza","Gaza","Civilian impact"],
   ["Authorities order residents to evacuate parts of Japan","Japan","Public safety"],
   ["Hospitals suspend non-emergency care in Italy","Italy","Civilian impact"]]){
   const row=read(text);
   assert.equal(row?.area,area,text);
   assert.equal(row?.topic,topic,text);
   assert.ok(row.reportOnly&&row.why&&row.decision,text);
 }
 for(const text of ["Aid trucks might enter Gaza","Les vols reprennent en France demain",
    "Tausende demonstrieren in Deutschland?","Power restored to parts of Chile last week",
    "Schools close due to flooding in Bangladesh and India","Correction: Protests erupt in Italy"])
   assert.ok(!read(text)?.decision,text);
});

test("4C regional relief, displacement and diplomacy stay attributed",()=>{
  const did="did:plc:"+desks[0][2],date=new Date(now).toISOString();
  const read=text=>posts({feed:[{post:{author:{handle:desks[0][0],did},record:{$type:"app.bsky.feed.post",createdAt:date,text},indexedAt:date,
    uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desks[0],now)[0];
  for(const [text,area,topic] of [
    ["A ceasefire takes effect in Sudan.","Sudan","Diplomacy"],
    ["Se reanudan las conversaciones de alto el fuego en Líbano","Lebanon","Diplomacy"],
    ["Les livraisons d’aide reprennent en Soudan","Sudan","Civilian impact"],
    ["Fighting forces families to flee homes in Myanmar","Myanmar","Civilian impact"],
    ["Hospitals resume emergency care in Gaza","Gaza","Civilian impact"]]){
    const row=read(text);
    assert.ok(row?.reportOnly&&row.why&&row.decision,text);
    assert.equal(row.area,area);assert.equal(row.topic,topic);
  }
  for(const t of ["A ceasefire may take effect in Sudan","A ceasefire takes effect in Sudan tomorrow",
    "Ceasefire talks resume in Lebanon and Syria","Correction: Aid deliveries resumed in Sudan",
    "Hospitals resume emergency care in Gaza?","Fighting forces families to flee homes in Myanmar last year"]){
    assert.ok(!read(t)?.decision,t);
  }
});

test("4C.3 regional attribution and completed actions cannot cast a confirmation vote",()=>{
  const desk=desks.find(d=>d[1]==="Reuters"),did="did:plc:"+desk[2],date="2026-12-20T07:00:24Z";
  const scan=text=>posts({feed:[{post:{author:{handle:desk[0],did},record:{$type:"app.bsky.feed.post",createdAt:date,text},
    indexedAt:date,uri:"at://"+did+"/app.bsky.feed.post/3klavmfcrpt26"}}]},desk,Date.parse(date)+4000)[0];
  const bridge="Russia says Ukraine attacked the Crimean Bridge";
  const delayed="Air strikes in Odesa on Saturday, Dec. 19, killed two people and wounded seven others, Ukrainian officials said.";
  for(const [text,area,word] of [[bridge,"Black Sea","Russia reports"],["Live: Ukraine launches attack on bridge to Crimea, Russia says","Black Sea","Russia reports"],
    [delayed,"Ukraine","19 Dec"],["Flights resumed at Oslo Airport","Norway","resumed"],["Flights suspended at Dubai International Airport due to fog","United Arab Emirates","suspended"],
    ["Congress sends tax package to the White House","United States","president"],
    ["US Senate sends energy bill to Trump reut.rs/abc123","United States","president"],
    ["The Senate confirmed over 30 of President Trump's executive branch nominees","United States","confirmed"],
    ["US Senate has approved a health care bill.","United States","approved"]]){
    const row=scan(text);
    assert.ok(row?.reportOnly,text);assert.equal(row.area,area);assert.ok(row.decision.includes(word),text);
    assert.ok(row.why.length>=12&&row.why.length<=160&&row.decision.length<=145);
    assert.ok(!row.notice);
  }
  for(const text of [bridge+"?",bridge+" but later denied it",delayed.replace("19","12"),delayed.replace("Saturday","Friday"),
     "Correction: "+bridge,"Flights may be suspended at Oslo Airport","Flights suspended at Oslo Airport last year",
     "US Senate could send energy bill to Trump","US Senate rejects energy bill", "Congress sends tax package to the White House in 2024",
     "Canadian Senate approved a tax bill.", "The Senate confirmed 12 of President Trump's executive branch nominees last year",
     "Flights suspended at Oslo Airport and flights resumed in Paris"])
    assert.ok(!scan(text)?.decision,text);
});
