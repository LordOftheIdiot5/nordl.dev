import test from "node:test";
import assert from "node:assert/strict";
import desk from "../live/desk-views.js";
const now=Date.parse("2026-12-20T01:58:00Z");
const base={name:"Equinor",listingId:"ref:XOSL:EQNR",currency:"NOK",close:110,
  date:"2026-12-18",previous:{date:"2026-12-17",close:100},changePct:10};
function europe(...companies){
  return desk.select(0,{date:base.date,companies},null,now);
}
test("Quotes require matching identity, unit, session, change and a dated prior",()=>{
  assert.equal(europe(base).lead.close,110);
  assert.equal(europe(base,base).lead,undefined);
  for(const patch of [{date:"2026-12-17"},{listingId:"EQNR"},{currency:"USD"},{previous:{date:base.date,close:100}},
    {changePct:20},{name:"Other"},{close:0}]){
    assert.equal(europe({...base,...patch}).session,null);
  }
  assert.equal(desk.select(0,{date:base.date,companies:[base],retained:true},null,now).older,true);
});
test("Taiwan uses daily prices with an exact code and no inferred prior",()=>{
  const tw={session:base.date,prices:[{name:"TSMC",code:"2330",close:101}]};
  const get=()=>desk.select(1,null,tw,now).lead;
  assert.equal(get().currency,"TWD");
  assert.equal(get().prior,undefined);
  tw.prices[0].name="Other";
  assert.equal(get(),undefined);
  tw.prices[0].name="TSMC";tw.session="2027-01-02";
  assert.equal(get(),undefined);
});
test("36 distinct selections and no imported prices for profiles",()=>{
  const groups=[0,1,2,3,4,5].map(i=>desk.select(i,null,null,now));
  assert.equal(new Set(groups.flatMap(g=>g.rows.map(r=>r.name))).size,36);
  for(const i of [2,3])assert.ok(groups[i].rows.every(r=>!r.close&&r.why));
});
test("Weather distinguishes counts from hazards and rejects reversed clocks",()=>{
  const s={observedAt:"2026-12-20T01:30:00Z",retrievedAt:"2026-12-20T01:40:00Z",status:"ok",
    data:{items:[{event:"Wind",severity:"Severe",count:9},{event:"Flood",severity:"Extreme",count:2}]}};
  const get=(patch={},meta={ok:true})=>desk.weather({...s,...patch},meta,now);
  assert.equal(get().count,11);
  assert.equal(get().rows[0].event,"Flood");
  assert.equal(get().old,false);
  assert.equal(get({},{ok:false}).old,true);
  assert.equal(get({status:"carried"}).old,true);
  assert.equal(get({observedAt:"2026-12-20T00:30:00Z"}).old,true);
  assert.equal(get({observedAt:"2026-12-20T01:41:00Z"}),null);
  assert.equal(get({observedAt:null}),null);
  assert.equal(get({data:{items:[]}}).count,0);
});
