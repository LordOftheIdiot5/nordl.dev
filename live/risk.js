/* Combine existing public projections. Never feed an inferred relationship
   back into newsroom corroboration or the interrupt scheduler. */
(() => {
  "use strict";
  const categories={conflict:["Conflict","#ff8998"],shipping:["Shipping","#69cfff"],services:["Infrastructure","#ffc578"],
    energy:["Energy","#77e5bc"],people:["Civilian impact","#e1aaff"],policy:["Diplomacy","#9dabff"]};
  function combine(reports,signals){
    const rows=[],seen=new Set();
    for(const r of [...reports,...signals]){
      if(r.old||r.monitor.theme==="reports")continue;
      const item=r.deskEvidence||r;
      const id=item.citations?.[0]?.url||r.sources?.[0]?.[1]||r.key;
      if(seen.has(id))continue;
      seen.add(id);
      const tags=new Set(r.monitor.tags.filter(t=>Object.hasOwn(categories,t)));
      const subject=r.subject;
      if(subject==="commercial shipping")tags.add("shipping");
      if(subject==="civil aviation"||subject==="energy supply")tags.add("services");
      if(subject==="energy supply"||/^(Power outages|Gas exports|Oil exports)$/.test(item.topic))tags.add("energy");
      if(subject==="humanitarian access")tags.add("people");
      if(!tags.size&&r.issuer)tags.add("policy");
      if(!tags.size)continue;
      const layer=["shipping","services","energy","people","policy","conflict"].find(k=>tags.has(k));
      rows.push({...r,layer,monitor:{...r.monitor,tags:[...tags]}});
    }
    return rows.sort((a,b)=>Number(!!(b.desk||b.deskEvidence))-Number(!!(a.desk||a.deskEvidence))||
      Number(!!a.monitor.military)-Number(!!b.monitor.military)||Number(!a.at)-Number(!b.at));
  }
  const clock=t=>new Date(t).toISOString().slice(0,16).replace("T"," ")+" UTC";
  function timeline(r,items,direct){
    if(!r)return [];
    const lines=[],seen=new Set();
    function add(time,label,title,url,key){
      if(!Number.isFinite(time)||seen.has(url))return;
      seen.add(url);lines.push({time,label,title,url,key});
    }
    for(const row of [r,...items]){
      // Related coverage requires both a place and a shared subject.
      // No same-day event ordering is claimed for date-only reports.
      if(row!==r&&(!r.place||r.place!==row.place||r.layer!==row.layer||row.signal&&!row.issuer&&!row.deskEvidence))continue;
      const item=row.deskEvidence||row;
      if(item.desk){
        for(const c of item.citations)add(Date.parse(c.indexed),clock(c.indexed)+(direct(c)?" · Posted":" · Indexed"),c.publisher+" · "+item.title,c.url,row.key);
      }else if(row.issuer)add(row.time,row.when,row.issuer+" · "+row.title,row.sources[0][1],row.key);
      else if(row.day)add(Date.parse(row.day),row.day+" · Daily report",row.title,row.citations[0].url,row.key);
    }
    return lines.sort((a,b)=>b.time-a.time);
  }
  function context(r){
    if(!r)return;
    const topic=r.deskEvidence?.topic||r.topic;
    if(r.layer==="shipping")return ["Shipping & offshore","Freight costs","A diversion can add sailing time and fuel costs. Check port notices before assuming cargo is delayed.","./?scene=sea&layer=lanes"];
    if(r.subject==="civil aviation"||topic==="Air travel"||/\b(?:passenger flights|airspace)\b/i.test(r.title))
      return ["Aviation","Air freight","Rerouting can raise fuel costs and change cargo arrival times. Check operator notices.","./?scene=air"];
    if(r.key==="watch/gas"||r.key.startsWith("watch/eia:")||["Oil exports","Gas exports"].includes(topic))
      return ["Energy producers","Fuel markets","Changes in fuel availability can alter input costs. Contracts and inventories can delay the effect.","./?scene=commodities"];
    if(r.layer==="energy"||r.subject==="energy supply"||topic==="Power outages"||/\b(?:power stations?|power plants?|power grid|electricity|substations?)\b/i.test(r.title))
      return ["Grid & energy","Electricity supply","If supply tightens, grid operators may need to import more power. Check flows and demand together.","./?scene=grid"];
    if(r.layer==="services"||/\b(?:road|highway|railway|rail)\b/i.test(r.title))
      return [null,"Supply chains","A route restriction can delay deliveries. Check for confirmed closures and available alternatives."];
  }
  // A small curated watchlist. Match the directory ID, name and sector,
  // never infer that a specific firm operates at the reported location.
  const examples=new Map([
    ["ref:XOSL:BWLPG","BW LPG"],["registry:XCSE:BBG000BCZ3D1","DFDS A/S"],
    ["ref:XHEL:FORTUM","Fortum"],["ref:XETR:RWE","RWE"],
    ["ref:XOSL:EQNR","Equinor"],["ref:XLON:SHEL","Shell"],
    ["ref:XOSL:NAS","Norwegian Air Shuttle"],["registry:XHEL:BBG000BRP820","FINNAIR OYJ"]
  ]);
  function peers(market,sector,now=Date.now()){
    if(!sector||!market||market.retained||!(now>=Date.parse(market.date)&&now-Date.parse(market.date)<7*86400000))return [];
    const seen=new Set(),out=[];
    for(const c of market.companies){
      if(examples.get(c.listingId)!==c.name||c.sector!==sector||c.date!==market.date||seen.has(c.name)||!Number.isFinite(c.close)||c.close<=0||!c.currency)continue;
      seen.add(c.name);out.push(c);
    }
    return out.sort((a,b)=>a.name.localeCompare(b.name)).slice(0,2);
  }
  const api={categories,combine,context,timeline,peers};
  if(typeof module!=="undefined"){module.exports=api;return;}
  const $=s=>document.getElementById(s);
  function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
  function render(row,items,direct,market){
    const host=$("riskDetail"),map=$("riskOverview");
    host.hidden=!row;map.hidden=!row;
    if(!row){host.replaceChildren();map.replaceChildren();host.dataset.rev="";return;}
    const points=items.filter(x=>x.at),flow=context(row),companies=peers(market,flow?.[0]),lines=timeline(row,items,direct);
    const rev=JSON.stringify([row.key,flow,companies,lines,points.map(x=>[x.key,x.place,x.layer])]);
    if(host.dataset.rev===rev)return;
    host.dataset.rev=rev;
    host.replaceChildren();map.replaceChildren();
    map.hidden=!points.length;
    const drawn=new Set();
    for(const r of [row,...points]){
      if(!r.at||drawn.has(r.place))continue;
      drawn.add(r.place);
      const pin=node("button","");pin.type="button";pin.title=categories[r.layer][0]+" · "+r.place;
      pin.setAttribute("aria-label",pin.title);pin.setAttribute("aria-pressed",String(r===row));
      pin.style.left=(r.at[1]+180)/3.6+"%";pin.style.top=(90-r.at[0])/1.8+"%";
      pin.style.setProperty("--dot",categories[r.layer][1]);
      pin.onclick=()=>Array.from($("monitorList").children).find(b=>b.dataset.item===r.key)?.click();
      map.append(pin);
    }
    if(flow){
      const [sector,name,why,url]=flow;
      const title=node(url?"a":"strong",name+(url?" ↗":""));if(url)title.href=url;
      host.append(title,node("p",why));
      if(companies.length){
        host.append(node("small",sector+" · Sector examples only. Direct exposure is unverified."));
        for(const c of companies)host.append(node("div",c.name+"   ·   "+c.close.toLocaleString("en-GB",{maximumSignificantDigits:7})+" "+c.currency));
        host.append(node("small","Stockwatch · Cboe Europe venue close · "+companies[0].date));
      }
    }
    if(lines.length){
      const heading=node("strong",lines.length===1?"Source timeline":"Coverage timeline");
      host.append(heading);
      if(lines.some(l=>l.key!==row.key))host.append(node("small","Same region and topic. Reports may describe different events."));
      for(const l of lines){
        const a=node("a",l.title+" ↗");a.href=l.url;a.target="_blank";a.rel="noopener noreferrer";
        const entry=node("section","");entry.append(node("small",l.label),a);host.append(entry);
      }
    }
    host.hidden=!host.children.length;
  }
  window.NordlRisk={...api,render};
})();
