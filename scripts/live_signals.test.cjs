const test=require("node:test");
const assert=require("node:assert/strict");
const {build,energy,activity,official}=require("../live/signals.js");
const now=Date.parse("2026-03-15T12:00Z");
const iso=minutes=>new Date(now-minutes*60000).toISOString();
const energyDoc=()=>({
  data:{energy:{generated:iso(5),gasStorage:{source:"GIE AGSI",countries:[{code:"EU",fullPct:56,changePct:-.3,date:"2026-03-13"}]},
    reservoirs:{year:2026,week:10,zones:{NO3:{fill:.44,normal:.55,vsNormal:-.11}}}}},
  meta:{energy:{ok:true}}
});
test("Daily gas and seasonal hydro use the report thresholds and calendars",()=>{
 const doc=energyDoc(),a=energy(doc,now);
 assert.deepEqual(a.rows.map(x=>x.key),["watch/gas","watch/hydro"]);
 assert.equal(a.rows[0].bars[0][1],56.3);
 const en=doc.data.energy;
 en.gasStorage.countries[0].changePct=-.299;
 en.reservoirs.zones.NO3.vsNormal=-.09;
 assert.equal(energy(doc,now).rows.length,0);
});
test("Future, invalid, stale, withdrawn and ambiguous energy data cannot flag",()=>{
 for(const patch of [{stale:true},{date:"2026-03-17"},{date:"2026-02-31"},{date:"2026-03-09"},{changePct:-55},{fullPct:102}]){
   const doc=energyDoc(),en=doc.data.energy;
   Object.assign(en.gasStorage.countries[0],patch);
   en.reservoirs.week=18;
   assert.deepEqual(energy(doc,now).rows,[]);
 }
 const d=energyDoc();
 d.meta.energy.ok=false;
 assert.equal(energy(d,now).rows.length,0);
 d.meta.energy.ok=true;d.data.energy.generated=iso(361);
 assert.equal(energy(d,now).rows.length,0);
});
test("A 15-minute Finnish demand change needs continuity, a preceding shift and a current observation",()=>{
 const f={paired:now,rows:[7000,7100,7300,7400,7600,7700].map((value,i)=>({time:iso(15-i*3),value,id:"193"})),collected:iso(0)};
 const run=()=>energy({finView:()=>f},now).rows.length;
 assert.equal(run(),1);
 f.rows[4].value=7050;assert.equal(run(),0);
 f.rows[4].value=7600;f.retained=true;assert.equal(run(),0);
 f.retained=false;f.rows.splice(2,1);assert.equal(run(),0);
});
test("EIA compares the latest published move against prior changes, respecting dates and units",()=>{
 const a=Array.from({length:36},(_,i)=>({date:iso((36-i)*1440).slice(0,10),value:80+i%3}));
 a.at(-1).value=95;
 const s={key:"eia:RBRTE",provider:"eia",unit:"USD/barrel",value:95,period:a.at(-1).date,history:a};
 const d={meta:{econ:{ok:true}},data:{econ:{series:[s]}}};
 assert.equal(energy(d,now).rows.length,1);
 s.unit="USD/gallon";assert.equal(energy(d,now).rows.length,0);
 s.unit="USD/barrel";s.history[4].date=s.history[3].date;assert.equal(energy(d,now).rows.length,0);
});
const brief=()=>({meta:{"news-desk":{ok:true}},feeds:{"news-desk":{status:"ok",fast:true,observedAt:iso(0),retrievedAt:iso(0),press:"63/63",data:{items:["A","B","C","A"].map((publisher,i)=>({publisher,indexed:iso(i),area:"France",url:"https://example.org/"+i}))}}}});
test("Regional attention counts publisher families once and never marks events corroborated",()=>{
 const b=brief(),d=b.feeds["news-desk"],read=(family=x=>x)=>activity(b,[],()=>true,family,now).rows;
 assert.equal(read().length,1);assert.equal(read()[0].corroborated,undefined);
 assert.equal(read(x=>x==="B"?"A":x).length,0);
 d.press="62/63";assert.equal(read().length,0);
 d.press="63/63";d.data.items.push({area:"France",publisher:"D",indexed:iso(19)});
 assert.equal(read().length,0);
 d.data.items.pop();d.observedAt=iso(3);assert.equal(read().length,0);
});
test("Notices require a current official feed, matching origin and valid release date",()=>{
 const x={title:"Statement on commercial shipping in the Black Sea",published:iso(40),url:"https://ec.europa.eu/commission/presscorner/detail/en/1"};
 const f={status:"ok",retrievedAt:iso(4),data:{items:[x,x]}};
 const b={meta:{"eu-releases":{ok:true}},feeds:{"eu-releases":f}};
 assert.equal(official(b,now).length,1);
 assert.equal(official(b,now)[0].place,"Black Sea");
 f.status="carried";assert.equal(official(b,now).length,0);
 f.status="ok";x.url="https://ec.europa.eu.invalid/";assert.equal(official(b,now).length,0);
});
test("A repeated disruption is one review item and disappears on a failed check",()=>{
 const b=brief(),r={key:"a",place:"Japan",topic:"Air travel",title:"Flights suspended",desk:true,status:"Reported",meaning:"Check the carrier",citations:[{publisher:"Test",url:"https://example.org"}],indexed:iso(4)};
 const run=()=>build({},b,[r,r],()=>false,x=>x,{Japan:[37,139]},now).items;
 assert.equal(run().length,1);assert.equal(run()[0].deskEvidence.status,"Reported");
 b.meta["news-desk"].ok=false;assert.equal(run().length,0);
});
