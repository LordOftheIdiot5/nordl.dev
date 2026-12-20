import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function load(name,layout="fluid"){
  const el=()=>({children:[],getBoundingClientRect(){return {top:0}},append(...children){this.children.push(...children)},replaceChildren(){this.children=[]},setAttribute(){}});
  const nodes=new Map();
  const document={body:{dataset:{layout}},createElement:el,getElementById(id){
    if(!nodes.has(id))nodes.set(id,el());
    return nodes.get(id);
  }};
  const scope={window:{},document,Date:class extends Date{}};
  vm.runInNewContext(readFileSync(new URL("../live/"+name+".js",import.meta.url),"utf8"),scope);
  return scope;
}
test("Lips close for bilabials and wait for the next word boundary",()=>{
  const {score,pose}=load("articulation").window.NordlArticulation;
  const line=score("Mum waits. Blue skies!");
  assert.equal(pose(line,0,true)[0],0);
  assert.ok(pose(line,120,true)[0]>.25);
  assert.equal(pose(line,line[0].duration+50,true)[0],0);
  assert.equal(line[1].i,4);
  assert.ok(pose(line,line[0].duration+50,false)[0]>0);
  assert.ok(pose(score("oo"),25,true)[1]>pose(score("ee"),25,true)[1]);
  assert.equal(pose(score("…"),25,true)[0],0);
});
test("Cloud legend omits fill and separates full cover from clear",()=>{
  const {cloudBin,times,products}=load("sky").window.NordlSky;
  assert.equal(cloudBin(192,192,192),0);
  assert.equal(cloudBin(255,0,0),16);
  assert.equal(cloudBin(102,0,119),1);
  const now=Date.parse("2026-12-20T03:12:04Z");
  for(const p of Object.values(products)){
    const [a,b,c]=times(p,now);
    assert.equal(b-a,p.step);assert.equal(c-b,p.step);
    assert.ok(c<=now-p.lag&&c>now-p.lag-p.step);
  }
});
test("NASA programme expires independently of launch targets and stays off fixed output",()=>{
  for(const layout of ["fluid","fixed"]){
    const sc=load("launches",layout),launch=sc.window.NordlLaunches;
    sc.Date.now=()=>Date.parse("2026-12-16T12:00:00Z");
    launch.enter(()=>{},false);
    const clock=sc.document.getElementById("launchCountdown");
    assert.match(clock.textContent,/36h 36m/);
    sc.Date.now=()=>Date.parse("2026-12-20T12:00:00Z");
    launch.expire();
    assert.equal(clock.hidden,true);
    assert.equal(Boolean(launch.coverage()),layout==="fluid");
    assert.equal(launch.coverage(Date.parse("2026-12-21T13:00:00Z")),null);
    assert.equal(launch.coverage(Date.parse("2026-12-19T13:00:00Z")),null);
  }
});

test("Regional cameras keep both extremes on screen and avoid a date-line jump",()=>{
  const {regionalView}=load("sky").window.NordlSky;
  const path=[{lat:-14,lon:153},{lat:-28,lon:176}];
  const {x,y,scale}=regionalView({path});
  assert.ok(scale>1);
  for(const p of path){
    const u=(p.lon+180)/360*scale+x/100,v=(90-p.lat)/180*scale+y/100;
    assert.ok(u>=0&&u<=1&&v>=0&&v<=1);
  }
  assert.equal(regionalView({path:[{lat:5,lon:179},{lat:4,lon:-178}]}).scale,1);
});
