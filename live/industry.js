/* Web and TV rehearsal only. Reuse public Nordl projections, never the private store. */
(function(){
  "use strict";
  const definitions=[
    ["refining.crack321","Refining spread","USD/bbl","per barrel","brent gasoline heating_oil",
      "How much is left after the cost of crude?",
      "The gap between fuel prices and crude helps refiners cover operating costs. It excludes freight, energy and other expenses."],
    ["airlines.jet_fuel","Jet fuel","USD/bbl","per barrel","jet_fuel",
      "What does jet fuel cost on the US Gulf Coast?",
      "Airlines can lock in prices in advance, so changes in spot prices may take time to reach their fuel bills."],
    ["upstream.benchmark_revenue","Oil and gas production","USD/boe","per barrel of oil equivalent","wb_brent gas_eu",
      "What is a typical mix of oil and gas worth?",
      "The model blends oil and gas prices. A producer selling more gas can see a different result."],
    ["fertiliser.urea_gas","Fertiliser spread","USD/t","per tonne","urea gas_eu",
      "How much of the urea price is left after gas?",
      "Gas is a key input in fertiliser production. A negative spread means the assumed gas cost alone exceeds the urea price."],
    ["mining.metal_basket","Industrial metals","index","index points","copper zinc lead nickel",
      "How have four industrial metals moved together?",
      "The index tracks copper, zinc, lead and nickel. A reading of 100 represents their combined level in January 2025."]
  ];
  const validDay=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&
    new Date(s).toISOString().slice(0,10)===s&&Date.parse(s)<=Date.now();
  function models(doc){
    if(doc?.schema!=="nordl.economics.export.v1"||doc.overview?.schema!=="nordl.economics.overview.v1"||
      !Array.isArray(doc.overview.models)||!Array.isArray(doc.overview.companies))throw Error("Invalid economics overview");
    const result=[];
    for(const [id,title,unit,measure,inputs,question,why] of definitions){
      const matches=doc.overview.models.filter(m=>m?.model_id===id);
      if(matches.length!==1)continue;
      const m=matches[0],daily=id==="refining.crack321"||id==="airlines.jet_fuel";
      const {latest:l,previous:p,spark:h}=m;
      const period=s=>daily?validDay(s):typeof s==="string"&&validDay(s+"-01")&&s<new Date().toISOString().slice(0,7);
      if(m.status!=="ready"||m.coverage!=="complete"||m.version!==1||m.unit!==unit||
        m.frequency!==(daily?"day":"month")||m.kind!==(daily?"observed":"estimated")||
        l?.complete!==true||!Array.isArray(l.inputs)||!Array.isArray(h)||h.length<2||h.length>100||
        !h.every((x,i)=>Array.isArray(x)&&period(x[0])&&Number.isFinite(x[1])&&(!i||x[0]>h[i-1][0]))||
        h.at(-1)[0]!==l.period||h.at(-1)[1]!==l.value||h.at(-2)[0]!==p?.period||h.at(-2)[1]!==p?.value)continue;
      const wanted=new Set(inputs.split(" "));
      if(!l.inputs.every(x=>x&&wanted.delete(x.benchmark)&&Number.isFinite(x.value)&&
        (daily?x.source==="EIA"&&x.licence==="U.S. Energy Information Administration, public domain (attribution requested)":
        x.source==="World Bank"&&x.licence==="World Bank Commodity Price Data (Pink Sheet), CC BY 4.0"))||wanted.size)continue;
      result.push({id,title,unit,measure,question,why,daily,l,p,h,fresh:m.freshness?.state==="current"});
    }
    return result;
  }

  function currentMapping(data,meta){
    const generated=Date.parse(data.industry?.generated_at),now=Date.now();
    return meta.industry?.ok&&meta.segments?.ok&&meta.industry.cycle===meta.segments.cycle&&
      generated<=now&&now-generated<=12*36e5&&validDay(data.segments?.generated)&&
      now-Date.parse(data.segments.generated)<=75*86400000;
  }
  function linked(model,overview,segments){
    const peers=overview?.companies;
    if(!Array.isArray(peers))return [];
    return peers.filter(c=>{
      if(!c||typeof c.id!=="string"||!/^[-A-Za-z0-9._:]{1,140}$/.test(c.id)||peers.filter(a=>a?.id===c.id).length!==1)return false;
      const mirror=segments?.companies?.[c.id];
      return Object.hasOwn(segments?.companies||{},c.id)&&mirror&&typeof c.name==="string"&&c.name.trim()&&c.name===mirror.name&&
        Array.isArray(c.exposures)&&Array.isArray(mirror.segments)&&
        c.exposures.some(e=>e?.model===model.id&&e.status==="ready"&&typeof e.segment==="string"&&
          e.segment.trim()&&(!("unit" in e)||e.unit===model.unit)&&
          c.exposures.filter(x=>x?.model===model.id&&x.segment===e.segment).length===1&&
          mirror.segments.filter(s=>s?.model===model.id&&s.segment===e.segment).length===1&&
          mirror.segments.some(s=>s?.model===model.id&&s.status==="ready"&&s.unit===model.unit&&s.segment===e.segment));
    });
  }

  // Match exact EIA series and units. Keep the two sources separate during
  // validation so a slow request cannot overwrite a more recent market day.
  function fuel(doc){
    const keys={"eia:HEATING-OIL":"eia:EER_EPD2F_PF4_Y35NY_DPG","eia:GASOLINE":"eia:EER_EPMRU_PF4_Y35NY_DPG"};
    return {...doc,series:doc.series.map(s=>{
      const key=keys[s.key]||s.key;
      const unit=key==="eia:RNGWHHD"?"USD/MMBtu":key==="eia:RBRTE"||key==="eia:RWTC"?"USD/barrel":"USD/gallon";
      if(s.provider!=="eia"||s.unit!==unit||!validDay(s.period)||!Number.isFinite(s.value)||
        !s.license?.includes("U.S. Energy Information Administration")||!Array.isArray(s.history)||
        s.history.length<2||!s.history.every((x,i)=>x&&validDay(x.date)&&Number.isFinite(x.value)&&
        (!i||x.date>s.history[i-1].date))||s.history.at(-1).date!==s.period||
        s.history.at(-1).value!==s.value)throw Error("Invalid Energy price history");
      return {...s,key};
    })};
  }
  function reconcile(primary,backup,last){
    const source=primary||backup;
    if(!source)return;
    const series=source.series.map(s=>{
      const before=last?.series.find(r=>r.key===s.key);
      const alt=backup?.series.find(r=>r.key===s.key&&r.unit===s.unit);
      const row=alt&&(alt.period>s.period||(alt.period===s.period&&
        Date.parse(backup.generated)>Date.parse(primary?.generated)))?alt:s;
      return before&&before.period>row.period?before:row;
    });
    return {...source,series,generated:[primary?.generated,backup?.generated].filter(Boolean)
      .sort((a,b)=>Date.parse(b)-Date.parse(a))[0]};
  }

  let selected,turn=0,current;
  const number=v=>v.toLocaleString("en-GB",{minimumFractionDigits:2,maximumFractionDigits:2});
  const amount=(m,v)=>(v<0?"−":"")+(m.unit==="index"?"":"$")+number(Math.abs(v));
  function display({data,meta,area,esc,advance,pause}){
    const host=document.getElementById("industryBoard"),doc=data.industry;
    const rows=doc?models(doc):[];
    if(!rows.length){
      current=null;
      host.textContent="No complete industry benchmarks available. See Energy for source coverage.";
      return;
    }
    if(advance)selected=rows[turn++%rows.length].id;
    const m=rows.find(x=>x.id===selected)||rows[0];
    const {l,p,h}=m,delta=l.value-p.value;
    const unit=m.unit==="index"?"points":m.measure;
    const since=m.daily?l.period:l.period+"-01";
    const old=!m.fresh||Date.now()-Date.parse(since)>(m.daily?7:75)*86400000||Date.now()-Date.parse(doc.generated_at)>12*36e5;
    const state=!meta.industry?.ok?"Retained":old?"Last available":m.daily?"Daily":"Monthly";
    const when=new Date(since).toLocaleDateString("en-GB",{timeZone:"UTC",...(m.daily?{day:"numeric"}:{}),month:"long",year:"numeric"});
    const line=m.title+"   /   "+amount(m,l.value)+" "+unit+"   /   "+l.period;
    const spoken=(l.value<0?"minus ":"")+number(Math.abs(l.value))+(m.unit==="index"?" points":" dollars "+unit);
    current={line,why:m.why,key:m.id+"|"+l.period+"|"+l.value,
      voice:(!meta.industry?.ok||old?"From the last available figures. ":"")+(m.daily?"On ":"In ")+when+", the "+(m.daily?"":"estimated ")+m.title.toLowerCase()+" benchmark was "+spoken+". "+m.why};
    const values=h.map(x=>x[1]),peers=!old&&currentMapping(data,meta)?linked(m,doc.overview,data.segments):[];
    const attribution=m.daily?"US Energy Information Administration · Nordl calculation":
      'World Bank Pink Sheet · Adapted by Nordl · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';
    host.innerHTML='<div class="indMain"><div class="indTag">'+state+' · '+l.period+
      (m.daily?"":" · Modelled")+'</div><h2>'+m.title+'</h2><div class="indPrice">'+amount(m,l.value)+' <span>'+unit+'</span></div>'+
      '<div class="indDelta"><b>'+(delta>0?"+":"")+amount(m,delta)+'</b> from '+amount(m,p.value)+(m.daily?" on ":" in ")+p.period+'</div>'+
      '<div class="indPlot" role="img" aria-label="'+h.length+' readings from '+h[0][0]+' to '+l.period+
      ', minimum '+number(Math.min(...values))+', maximum '+number(Math.max(...values))+'">'+area(h.map(x=>({value:x[1]})),false)+'</div>'+
      '<div class="indScale"><span>'+h[0][0]+'</span><span>Range '+amount(m,Math.min(...values))+' to '+amount(m,Math.max(...values))+'</span><span>'+l.period+'</span></div>'+
      '<div class="indRead"><strong>'+m.question+'</strong><p>'+m.why+'</p></div></div>'+
      '<aside><div class="indTag">Industry benchmarks</div><div class="indPick">'+rows.map(r=>
        '<button type="button" aria-pressed="'+(r===m)+'"><span>'+r.title+'<small>'+r.l.period+' · '+r.unit+
        (r.daily?"":" · Estimate")+'</small></span><b>'+amount(r,r.l.value)+'</b></button>').join("")+'</div>'+
      (peers.length?'<div class="indPeers"><div class="indTag">Related companies</div>'+peers.map(c=>
        '<a href="https://energy.nordl.dev/?economics_company='+encodeURIComponent(c.id)+'#market">'+esc(c.name)+' ↗</a>').join("")+'</div>':"")+
      '</aside><div class="indSource"><span>'+attribution+' · Industry benchmark only, not company results.</span>'+
      '<a href="https://energy.nordl.dev/#market">Energy · Updated '+new Date(doc.generated_at).toISOString().slice(0,16).replace("T"," ")+' UTC ↗</a></div>';
    host.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{
      pause();selected=rows[i].id;
      display({data,meta,area,esc,pause});
      host.querySelectorAll("button")[i].focus({preventScroll:true});
    });
  }
  window.NordlIndustry={models,linked,currentMapping,fuel,reconcile,display,story:()=>current};
})();
