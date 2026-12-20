// Run with node --test scripts/live_industry.test.mjs. Public schema fixtures only.
import test from "node:test";
import assert from "node:assert/strict";
globalThis.window={};
await import("../live/industry.js");
const {models,linked,fuel,reconcile}=window.NordlIndustry;
const row={model_id:"airlines.jet_fuel",version:1,unit:"USD/bbl",kind:"observed",status:"ready",
  coverage:"complete",frequency:"day",spark:[["2025-01-02",95],["2025-01-03",96]],
  previous:{period:"2025-01-02",value:95},latest:{complete:true,value:96,period:"2025-01-03",
    inputs:[{source:"EIA",benchmark:"jet_fuel",value:96,licence:"U.S. Energy Information Administration, public domain (attribution requested)"}]}};
const sample=(...models)=>({schema:"nordl.economics.export.v1",overview:{schema:"nordl.economics.overview.v1",companies:[],models}});
test("Only approved, complete and internally consistent benchmarks",()=>{
  assert.equal(models(sample(row)).length,1);
  assert.deepEqual(models(sample(row,row)),[]);
  for(const change of [{unit:"EUR/MWh"},{status:"blocked"},{status:"partial"},{kind:"estimated"},
    {version:2},{latest:{...row.latest,inputs:[]}},{latest:{...row.latest,value:1234}},
    {latest:{...row.latest,inputs:[{...row.latest.inputs[0],licence:"restricted"}]}},
    {spark:[["2025-01-03",96],["2025-01-02",95]]},{model_id:"power.capture_price"}]){
    assert.deepEqual(models(sample({...row,...change})),[]);
  }
});
test("A company requires matching directory ID, name, model, segment and unit",()=>{
  const [m]=models(sample(row)),e={model:m.id,unit:m.unit,segment:"Transport",status:"ready"};
  const a={name:"Test",id:"a",exposures:[e]},b={name:"Test",segments:[e]};
  const directory={companies:[a]},match={companies:{a:b}};
  assert.deepEqual(linked(m,directory,match),[a]);
  assert.deepEqual(linked(m,{companies:[a,a]},match),[]);
  assert.deepEqual(linked(m,directory,{companies:{other:b}}),[]);
  assert.deepEqual(linked(m,directory,{companies:{a:{...b,name:"Test 2"}}}),[]);
  assert.deepEqual(linked(m,directory,{companies:{a:{...b,segments:[{...e,unit:"index"}]}}}),[]);
});
test("Price history remains paired by product and trade day on outages",()=>{
  const gas={key:"eia:GASOLINE",unit:"USD/gallon",provider:"eia",license:"U.S. Energy Information Administration",
    value:2,period:"2025-01-03",history:[{date:"2025-01-02",value:1},{date:"2025-01-03",value:2}]};
  const e=fuel({series:[gas]}),s={series:[{...e.series[0],period:"2025-01-02",value:1}]};
  assert.equal(e.series[0].key,"eia:EER_EPMRU_PF4_Y35NY_DPG");
  const latest=reconcile(s,e);
  assert.equal(latest.series[0],e.series[0]);
  assert.equal(reconcile(s,null,latest).series[0],e.series[0]);
  assert.equal(reconcile(null,e).series[0],e.series[0]);
  for(const change of [{unit:"USD/barrel"},{value:99},{provider:"other"},{history:[]},{period:"2099-12-01"}])
    assert.throws(()=>fuel({series:[{...gas,...change}]}));
});
