const test=require("node:test");
const assert=require("node:assert/strict");
const {prepare}=require("../live/conflict.js");
const now=Date.parse("2026-03-15T12:00Z");
const areas={"Black Sea":[43,34],Sudan:[15,30],Bangladesh:[24,90],Romania:[46,25],Spain:[40,-4],Ukraine:[49,32]};
const row=(title,extra={})=>({topic:"Armed conflicts and attacks",title,day:"2026-03-14",citations:[{url:"https://example.org/a"}],...extra});
const get=(...rows)=>prepare(rows,areas,now);
test("Civilian effects overlap without double counting. Dates, missing evidence and corrections",()=>{
 const r=row("Seven people are killed in clashes in Dhaka District, Bangladesh.");
 assert.equal(get(r,r).length,1);
 assert.deepEqual(get(r)[0].monitor.tags,["conflict","people"]);
 assert.equal(get(r)[0].place,"Bangladesh");
 for(const bad of [{day:"2026-03-16"},{day:"2026-03-12"},{citations:[]},{day:null}])
   assert.equal(get({...r,...bad}).length,0);
 assert.equal(get(row("The Security Council discusses an appointment.",{topic:"Politics and elections"})).length,0);
});
test("Use the reported sea or region and withhold ambiguous locations",()=>{
 assert.equal(get(row("Merchant ships attacked in the Black Sea off the coast of Romania."))[0].place,"Black Sea");
 assert.equal(get(row("Clashes in Ukraine and in Sudan."))[0].place,null);
 assert.equal(get(row("Spain announces an investigation."))[0].place,null);
 assert.equal(get(row("Clashes between two groups in a city in North District, East District, Bangladesh."))[0].place,"Bangladesh");
});
test("A service incident carries no inferred cause. Old direct reports disappear.",()=>{
 const r=row("Flights suspended in Sudan.",{topic:"Air travel",place:"Sudan",desk:true,indexed:"2026-03-15T11:59Z"});
 assert.equal(get(r)[0].monitor.unlinked,true);
 assert.equal(get({...r,indexed:"2026-03-15T11:30Z"}).length,0);
 assert.equal(get(row("A ceasefire takes effect in Sudan.",{topic:"Diplomacy"}))[0].place,null);
});
test("Only delayed policy summaries, never movements, future claims or unit data",()=>{
 const a=row("France announces a troop withdrawal from a fictional location.");
 assert.equal(get(a).length,0);
 assert.equal(get({...a,desk:true,indexed:"2026-03-15T11:58Z"}).length,0);
 const old={...a,day:"2026-03-13"};
 const m=get(old)[0];
 assert.equal(m.title,"France announced a troop withdrawal.");
 assert.equal(m.place,null);assert.equal(m.at,undefined);
 const plan=get({...old,title:"The United Nations Security Council approves a plan for the gradual withdrawal of the United Nations Interim Force in Lebanon during 2027."})[0];
 assert.match(plan.title,/approved a plan.*Lebanon/);
 assert.equal(plan.at,undefined);
 assert.ok(!plan.title.includes("2027"));
 assert.ok(m.monitor.military);assert.ok(!JSON.stringify(m).includes("fictional"));
 for(const title of ["France denies a troop withdrawal.","France announces a troop withdrawal but cancels it.","Troops advance in Sudan.","A warship enters the Black Sea.","An army unit moves in Sudan."])
   assert.equal(get({...old,title}).length,0,title);
});
