/* Web-only evidence view. Reuse the validated Live projections and the
   daily intelligence report's thresholds. Never create an interruption,
   position history, correlation score or second newsroom vote. */
(() => {
  "use strict";
  const H=3600000,D=24*H,N=Number.isFinite;
  const stamp=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
  const validDay=t=>typeof t==="string"&&/^\d{4}-\d\d-\d\d$/.test(t)&&N(Date.parse(t))&&new Date(t).toISOString().startsWith(t);
  const recent=(t,now,window)=>N(t)&&t<=now&&now-t<=window;
  const signed=(n,k=1)=>(n>0?"+":"")+n.toFixed(k);
  const median=values=>{
    const a=values.slice().sort((x,y)=>x-y),i=Math.floor(a.length/2);
    return a.length%2?a[i]:(a[i-1]+a[i])/2;
  };
  const labels={reports:"Reporting",services:"Disruptions",official:"Official",energy:"Energy"};
  function row(id,theme,place,title,when,why,sources,extra={}){
    return {key:"watch/"+id,title,place,when,why,sources,...extra,
      monitor:{theme,subject:labels[theme],tags:[theme]},signal:true};
  }
  function energy({data={},meta={},finView},now){
    const rows=[],coverage=[];
    const doc=data.energy;
    if(meta.energy?.ok&&recent(Date.parse(doc?.generated),now,6*H)){
      const gas=doc.gasStorage,eu=Array.isArray(gas?.countries)?gas.countries.filter(x=>x?.code==="EU"):[];
      const g=eu[0];
      if(gas?.source==="GIE AGSI"&&!gas.stale&&eu.length===1&&!g.stale&&validDay(g.date)&&recent(Date.parse(g.date),now,4*D)&&
          [g.fullPct,g.changePct,g.fullPct-g.changePct].every(N)&&g.fullPct>=0&&g.fullPct<=100&&g.fullPct-g.changePct>=0&&g.fullPct-g.changePct<=100){
        coverage.push("EU gas");
        if(g.changePct<=-.30)rows.push(row("gas","energy","European Union",
          "Gas storage fell "+Math.abs(g.changePct).toFixed(2)+" percentage points since the previous reading.",g.date+" · Gas day",
          "Storage was "+g.fullPct.toFixed(1)+"% full. A draw of 0.30 points or more meets Nordl’s watch threshold. The prior level is estimated from rounded data. Demand alone can cause a draw.",
          [["GIE AGSI","https://agsi.gie.eu/"],["Storage map","./?scene=grid&layer=gas"]],
          {bars:[["Prior ≈",Math.round((g.fullPct-g.changePct)*10)/10],["Latest",g.fullPct]],unit:"%"}));
      }
      const res=doc.reservoirs;
      if(!res?.stale&&Number.isInteger(res?.year)&&res.year>=2020&&Number.isInteger(res.week)&&res.week>=1&&res.week<=53){
        const jan4=Date.UTC(res.year,0,4);
        const monday=jan4-((new Date(jan4).getUTCDay()+6)%7)*D+(res.week-1)*7*D;
        const zones=Object.entries(res.zones||{}).filter(([z,v])=>/^NO[1-5]$/.test(z)&&v&&!v.stale&&
          [v.fill,v.normal].every(n=>N(n)&&n>=0&&n<=1)&&N(v.vsNormal)&&Math.abs(v.fill-v.normal-v.vsNormal)<.001);
        if(zones.length&&recent(monday+7*D,now,14*D)&&new Date(monday+3*D).getUTCFullYear()===res.year){
          coverage.push("Norway hydro");
          const low=zones.filter(([,v])=>v.vsNormal<=-.10).sort((a,b)=>a[1].vsNormal-b[1].vsNormal);
          if(low.length){
            const [zone,v]=low[0];
            rows.push(row("hydro","energy","Norway",zone+" reservoirs were "+(-100*v.vsNormal).toFixed(1)+" percentage points below the seasonal median.",
              "Week "+res.week+" · "+res.year+" · Weekly hydro",
              "At least 10 percentage points below normal in "+low.map(x=>x[0]).join(", ")+". Lower water reserves can limit flexible generation. Inflows and demand still matter.",
              [["NVE · NLOD via Nordl","https://energy.nordl.dev/#hydro"],["Reservoir map","./?scene=grid&layer=hydro"]],
              {bars:[["Median",100*v.normal],[zone,100*v.fill]],unit:"%"}));
          }
        }
      }
    }
    const f=finView?.();
    if(f&&!f.retained&&recent(f.paired,now,90*60000)&&recent(Date.parse(f.collected),now,90*60000)&&Date.parse(f.collected)>=f.paired){
      const samples=new Map(f.rows.filter(r=>r.id==="193"&&N(r.value)&&r.value>0).map(r=>[Date.parse(r.time),r.value]));
      const values=Array.from({length:6},(_,i)=>samples.get(f.paired-(5-i)*180000));
      if(values.every(N)){
        coverage.push("Finland demand");
        const delta=values[5]-values[0],change=100*delta/values[0];
        if(Math.abs(change)>=8&&Math.abs(delta)>=500&&Math.sign(values[4]-values[0])===Math.sign(delta)&&
           Math.abs(values[4]-values[0])>=Math.abs(delta)*.75)
          rows.push(row("load","energy","Finland","Power demand changed "+signed(change)+"% over 15 minutes.",
            stamp(f.paired)+" · 3-minute readings",
            "The change was "+signed(delta,0)+" MW. This watch requires 8% and 500 MW, with most of the move already visible one reading earlier. Demand can change with weather or working hours.",
            [["Fingrid 193 · CC BY 4.0","https://data.fingrid.fi/en/datasets/193"],["Power","./?scene=energy"]],
            {bars:[["15 min earlier",values[0]],["Latest",values[5]]],unit:" MW"}));
      }
    }
    // Same median and scaled median absolute deviation as intelligence_findings.py.
    if(meta.econ?.ok&&Array.isArray(data.econ?.series)){
      const fuels={"eia:RBRTE":"Brent crude","eia:RWTC":"WTI crude","eia:RNGWHHD":"Henry Hub gas"};
      for(const [key,name] of Object.entries(fuels)){
        const matches=data.econ.series.filter(s=>s?.key===key),s=matches[0];
        if(matches.length!==1||s.provider!=="eia"||s.unit!==(key==="eia:RNGWHHD"?"USD/MMBtu":"USD/barrel")||
           !validDay(s.period)||!recent(Date.parse(s.period),now,7*D)||!Array.isArray(s.history))continue;
        const a=s.history.slice(-252);
        if(a.length<24||a.at(-1)?.date!==s.period||a.at(-1)?.value!==s.value||
          !a.every((x,i)=>validDay(x?.date)&&N(x.value)&&x.value>0&&(!i||x.date>a[i-1].date))||
          Date.parse(s.period)-Date.parse(a.at(-2).date)>5*D)continue;
        coverage.push(name);
        const changes=a.slice(1).map((x,i)=>(x.value/a[i].value-1)*100);
        const move=changes.pop(),mid=median(changes),mean=changes.reduce((x,y)=>x+y,0)/changes.length;
        const scale=median(changes.map(n=>Math.abs(n-mid)))*1.4826||
          Math.sqrt(changes.reduce((x,n)=>x+(n-mean)**2,0)/changes.length);
        if(scale>1e-8&&N(move)&&Math.abs(move-mid)>=2*scale)
          rows.push(row(key,"energy",null,name+" moved "+signed(move,2)+"% between published prices.",
            a.at(-2).date+" to "+s.period+" · "+s.unit,
            "The move was unusually large compared with "+changes.length+" prior changes. A delayed spot price cannot establish a supply interruption.",
            [["US EIA via Nordl","./?scene=commodities"]],{bars:[["Previous",a.at(-2).value],["Latest",s.value]],unit:" USD"}));
      }
    }
    return {rows,coverage};
  }
  function official(brief,now){
    const rows=[],seen=new Set();
    for(const [key,label,host] of [["eu-releases","European Commission","ec.europa.eu"],["uk-diplomacy","UK FCDO","www.gov.uk"]]){
      const f=brief.feeds?.[key];
      if(!brief.meta?.[key]?.ok||f?.status!=="ok"||!recent(Date.parse(f.retrievedAt),now,2*H))continue;
      for(const x of f.data.items){
        const t=Date.parse(x.updated||x.published);
        if(!recent(t,now,72*H)||t>Date.parse(f.retrievedAt)||!x.url.startsWith("https://"+host+"/")||seen.has(x.url))continue;
        const subjects=[
          [/\b(?:commercial vessels?|merchant ships?|commercial shipping)\b/i,"commercial shipping"],
          [/\b(?:UNIFIL|peacekeep\w*)\b/i,"peacekeeping"],
          [/\b(?:sanctions?|embargo)\b/i,"sanctions"],
          [/\b(?:cease[- ]?fire|truce|peace talks)\b/i,"ceasefire or peace talks"],
          [/\b(?:airspace|flight suspensions?)\b/i,"civil aviation"],
          [/\b(?:aid convoys?|humanitarian (?:aid|access|assistance))\b/i,"humanitarian access"],
          [/\b(?:gas supplies|oil supplies|electricity supply|power outages?)\b/i,"energy supply"]
        ].filter(([rx])=>rx.test(x.title));
        if(!subjects.length)continue;
        const region=/\bin the Black Sea\b/i.test(x.title)?"Black Sea":/\bin the Red Sea\b/i.test(x.title)?"Red Sea":null;
        const subject=subjects[0][1],sources=[["Read the original ↗",x.url]];
        rows.push(row(x.url,"official",region,x.title,
          (x.updated?"Updated ":"Published ")+stamp(t),
          "Official statement on "+subject+". Its publication time may be later than the event. It does not independently confirm another report.",sources,{issuer:label,subject,time:t}));
        seen.add(x.url);
      }
    }
    return rows.sort((a,b)=>b.time-a.time).slice(0,8);
  }
  function activity(brief,stories,direct,family,now){
    const s=brief.feeds?.["news-desk"];
    const live=s?.fast&&s.status==="ok"&&brief.meta?.["news-desk"]?.ok&&
      [s.observedAt,s.retrievedAt].every(t=>recent(Date.parse(t),now,125000));
    if(!live)return {rows:[],status:"Minute feed unavailable"};
    const buckets=new Map(),rows=[];
    const clock=Date.parse(s.observedAt);
    // Compare editorial families, not headlines. Missing outlets or a full
    // response cap can manufacture a jump when collection recovers.
    const complete=s.press==="63/63"&&s.data.items.filter(direct).length<64&&s.data.items.length<96;
    if(complete)for(const item of s.data.items){
      const t=Date.parse(item.indexed);
      if(!direct(item)||!item.area||item.area==="Global"||!recent(t,clock,30*60000)||!recent(t,now,30*60000))continue;
      if(!buckets.has(item.area))buckets.set(item.area,[new Map(),new Map()]);
      buckets.get(item.area)[clock-t<15*60000?1:0].set(family(item.publisher),item);
    }
    for(const [place,[before,after]] of buckets){
      if(after.size<3||after.size<2*before.size||after.size-before.size<3)continue;
      rows.push(row("attention/"+place,"reports",place,after.size+" publisher groups mentioned "+place+" in 15 minutes.",
        stamp(clock)+" · Direct posts",
        "Up from "+before.size+" in the preceding 15 minutes of the available sample. Different stories can concern one region. This is a reason to check coverage, not confirmation of an incident.",
        Array.from(after.values()).slice(0,4).map(x=>[x.publisher+" ↗",x.url]),
        {bars:[["Prior 15 min",before.size],["Last 15 min",after.size]],unit:" groups"}));
    }
    for(const r of stories){
      if(!r.desk||!["Civilian impact","Air travel","Maritime","Transport disruption","Power outages","Gas exports","Oil exports","Public safety"].includes(r.topic)||
         !recent(Date.parse(r.indexed),now,30*60000))continue;
      rows.push(row(r.key,"services",r.place,r.title,r.status+" · "+(r.postedAt?"Posted ":"Indexed ")+stamp(r.postedAt||r.indexed),
        r.meaning,r.citations.map(c=>[c.publisher+" ↗",c.url]),{deskEvidence:r}));
    }
    return {rows,status:complete?"63/63 desks reporting":(s.press||"Partial coverage")+" · volume check paused"};
  }
  function build(live,brief,stories,direct,family,regions,now=Date.now()){
    const desk=activity(brief,stories,direct,family,now),power=energy(live,now);
    const entries=[...desk.rows,...official(brief,now),...power.rows];
    const unique=new Map();
    for(const item of entries){
      if(unique.has(item.key))continue;
      unique.set(item.key,{...item,at:regions[item.place]});
    }
    return {items:Array.from(unique.values()),coverage:power.coverage,status:desk.status};
  }
  const api={build,energy,activity,official,labels};
  if(typeof module!=="undefined")module.exports=api;
  else window.NordlSignals=api;
})();
