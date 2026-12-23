// Private deterministic playback tests. These fixtures are never a latency sample.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const live = name => fs.readFileSync(require.resolve("../live/"+name+".js"), "utf8");

function oslo() {
  const script = live("b01");
  const prices = script.slice(script.indexOf("  function priceNow("), script.indexOf("  function renderEnergy("));
  return vm.runInNewContext(prices+"\nosloPrice", {webBrief:true,fin:Number.isFinite});
}
const midnight = Date.parse("2026-12-20T23:00:00Z");
const at = n => new Date(midnight+n*3600000);
const day = (offset, ...local) => ({local, hourStartsUtc:local.map((_,i)=>at(i+offset).toISOString())});
const zone = {zone:"NO1",currency:"NOK",displaySource:"test",today:day(0,1.7)};

test("Oslo keeps only an adjacent same-source price across midnight",()=>{
  const read=oslo();
  read({...zone,today:day(-1,-0.01)},at(-1));
  assert.equal(read(zone,at(0)).previous,-0.01);
  assert.equal(read(zone,at(0)).carried,true);
  assert.equal(read({...zone,displaySource:"another"},at(0)).previous,null);
  assert.equal(read({...zone,currency:"EUR"},at(0)),null);
});

test("No Oslo comparison across gaps, duplicate slots or a cold start",()=>{
  assert.equal(oslo()(zone,at(0)).previous,null);
  const read=oslo();
  read({...zone,today:day(-2,1.3)},at(-2));
  assert.equal(read(zone,at(0)).previous,null);
  assert.equal(read({...zone,tomorrow:day(0,2)},at(0)),null);
  const next={...zone,today:day(-1,0),tomorrow:day(0,1.7)};
  assert.equal(read(next,at(0)).previous,0);
  assert.equal(read(zone,at(0)).previous,0);
});

function desk() {
  let now=2000;
  const nodes={},arrivals=new Map(),paint=[];
  const node=()=>({textContent:"",dataset:{},children:[],append(){},prepend(li){this.children.unshift(li);}});
  const get=id=>nodes[id]??=node();
  const element=Object.assign(get("tvLine"),{id:"tvLine",textContent:"Closure reported",contains:()=>true,
    getBoundingClientRect:()=>({width:200,height:20,left:0,right:200,top:0,bottom:20})});
  Object.assign(get("tvWhy"),element,{textContent:"Services disrupted"});
  const world={locationFor:()=>[1,2],direct:r=>r.direct,newsroom:()=>[]};
  const context={window:{NordlBrief:{arrival:url=>arrivals.get(url)},addEventListener(_,fn){this.update=fn;}},
    NordlWorld:world,performance:{timeOrigin:500},Date:class extends Date {static now(){return now;}},
    document:{getElementById:get,createElement:node,querySelector:()=>null,elementFromPoint:()=>element},
    innerHeight:720,innerWidth:1280,getComputedStyle:()=>({visibility:"visible"}),
    requestAnimationFrame:fn=>paint.push(fn)};
  vm.runInNewContext(live("reports"),context);
  const api=context.window.NordlReports;
  const direct={direct:true,indexed:new Date(1000).toISOString(),url:"post"};
  const story={url:"post",title:element.textContent,meaning:get("tvWhy").textContent,place:"Japan",topic:"Transport",
    status:"Reported",citations:[direct]};
  return {story,get,arrivals,accept(rows){world.newsroom=()=>rows;context.window.update();},
    time(t){now=t;api.updateScore();},show(row){api.measure(element,row);while(paint.length)paint.shift()();}};
}
const receipt={posted:1000,check:1200,received:1500};
test("Links, alerts, pre-tab posts and missing or impossible receipts cannot qualify",()=>{
  const d=desk(),s=d.story;
  d.accept([s]);
  d.arrivals.set("post",{...receipt,received:1100});d.accept([s]);
  d.arrivals.set("post",receipt);
  d.arrivals.set("old",{posted:400,check:500,received:600});
  d.accept([{...s,notice:true},{...s,meaning:""},{...s,citations:[{direct:false}]},
    {...s,citations:[{direct:true,indexed:new Date(400).toISOString(),url:"old"}]}]);
  assert.equal(d.get("deliveryScore").textContent,"");
});
test("A confirmation cannot restart the publication clock or turn text into a map",()=>{
  const d=desk(),s=d.story;
  d.arrivals.set("post",receipt);d.accept([s]);
  d.time(121000);d.show(s);
  d.time(122000);d.show({...s,status:"Breaking"});
  assert.match(d.get("screenDelay").textContent,/1\/1 within 2 min/);
  assert.match(d.get("mapDelay").textContent,/0\/1 within 2 min · 0 late · 1 unseen/);
  assert.equal(d.get("proofList").children.length,1);
  assert.equal(d.get("mapProof").children.length,0);
});
test("A late explanation changes unseen to late even without another desk event",()=>{
  const d=desk(),s=d.story;
  d.arrivals.set("post",receipt);d.accept([s]);
  assert.match(d.get("screenDelay").textContent,/1 pending/);
  d.time(121001);
  assert.match(d.get("screenDelay").textContent,/1 unseen/);
  d.show(s);
  assert.match(d.get("screenDelay").textContent,/0\/1 within 2 min · 1 late · 0 unseen/);
});
