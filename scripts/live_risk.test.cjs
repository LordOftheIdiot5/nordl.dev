const test=require("node:test"),assert=require("node:assert/strict");
const {combine,context,timeline,peers}=require("../live/risk.js");
const sea={key:"s",title:"A merchant ship was attacked",day:"2026-12-18",place:"Black Sea",citations:[{url:"first"}],monitor:{tags:["conflict","shipping"],theme:"shipping"}};
const release={key:"o",issuer:"EC",title:"Agency statement",time:Date.parse("2026-12-19"),when:"Published today",signal:true,place:"Black Sea",subject:"commercial shipping",sources:[["EC","second"]],monitor:{theme:"official",tags:["official"]}};
test("separates measurements and official statements from confirmation",()=>{
 const rows=combine([sea],[release]);
 assert.equal(rows.length,2);
 assert.ok(rows.every(r=>r.layer==="shipping"&&!r.corroborated));
 assert.deepEqual(timeline(rows[0],rows).map(x=>x.url),["second","first"]);
 assert.equal(context(rows[0])[0],"Shipping & offshore");
});
test("no retained, volume or duplicate disruption rows",()=>{
 assert.equal(combine([{...sea,old:true}],[{...release,monitor:{theme:"reports"}}]).length,0);
 assert.equal(combine([sea],[{...release,deskEvidence:sea}]).length,1);
});
test("no timeline join on place alone or without geography",()=>{
 for(const r of [{...release,place:"Red Sea"},{...release,subject:"energy supply"}]){
  const rows=combine([sea],[r]);assert.equal(timeline(rows[0],rows).length,1);
 }
 const rows=combine([{...sea,place:null}],[{...release,place:null}]);assert.equal(timeline(rows[0],rows).length,1);
});
test("keeps the original source times, distinguishes indexing",()=>{
 const row={...sea,desk:true,citations:[{url:"one",publisher:"A",indexed:"2026-12-19T00:01:00Z"},{url:"two",publisher:"B",indexed:"2026-12-19T00:02:00Z"}]};
 const lines=timeline(row,[row],c=>c.publisher==="A");
 assert.equal(lines.length,2);assert.match(lines[0].label,/Indexed/);assert.match(lines[1].label,/Posted/);
});
test("no market inference from a country or an unverified sector match",()=>{
 assert.equal(context({...sea,layer:"people"}),undefined);
 const date="2026-12-18",sector="Shipping & offshore",now=Date.parse(date)+86400000;
 const c={sector,date,name:"BW LPG",listingId:"ref:XOSL:BWLPG",currency:"NOK",close:120};
 const market={date,companies:[c,c,{...c,name:"wrong",listingId:"bad"},{...c,date:"2026-12-17"}]};
 assert.deepEqual(peers(market,sector,now),[c]);
 assert.deepEqual(peers(market,"Aviation",now),[]);
 assert.deepEqual(peers({...market,retained:true},sector,now),[]);
 assert.deepEqual(peers(market,sector,now+7*86400000),[]);
});
test("gas and power use different chains",()=>{
 assert.equal(context({key:"watch/gas",layer:"energy",title:""} )[0],"Energy producers");
 assert.equal(context({key:"watch/hydro",layer:"energy",title:""} )[0],"Grid & energy");
});