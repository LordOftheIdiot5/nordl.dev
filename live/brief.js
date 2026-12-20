/* Web presentation over the shared public data/live projections. */
(() => {
  "use strict";
  const by = id => document.getElementById(id);
  const meta = {}, feeds = {};
  const agencies = {
    "uk-diplomacy":"www.gov.uk","eu-releases":"ec.europa.eu",
    "ecb-releases":"www.ecb.europa.eu", "norway-releases":"www.norges-bank.no",
    "space-releases":"www.nasa.gov", "fed-releases":"www.federalreserve.gov"
  };
  const names = [...Object.keys(agencies),"oslo-flights","baltic-ships","news-desk","launch-schedule","launch-plans","world-reports","euro-rates","euro-inflation","us-weather","news-volume","city-forecast"];
  const age = t => (Date.now()-Date.parse(t))/3600000;
  const time = t => t.slice(0,16).replace("T"," ")+" UTC";
  const day = t => /^\d{4}-\d\d-\d\d$/.test(t) && age(t)>=0;
  const recent = t => Number.isFinite(age(t)) && age(t)>=-0.1;
  const safe = (url,host) => {
    try {const u=new URL(url); return u.origin==="https://"+host && !u.username && !u.password;}
    catch {return false;}
  };
  function valid(name,r) {
    if (!r || typeof r!=="object") return false;
    if(name==="oslo-flights") return /^[A-Z]{3}$/.test(r.airport) && [r.departures,r.arrivals].every(n=>Number.isInteger(n)&&n>=0&&n<=500);
    if(name==="baltic-ships") return Number.isInteger(r.count)&&r.count>=3&&r.count<=10000&&
      r.lat>=59&&r.lat<66.5&&r.lat%.5===.25&&r.lon>=18&&r.lon<32&&r.lon%1===.5;
    if(name==="news-desk") return ["publisher","indexed","url","topic","area","decision"].every(k=>typeof r[k]==="string")&&
      recent(r.indexed)&&/^https:\/\/[a-z0-9.-]+\//.test(r.url) && safe(r.url,new URL(r.url).hostname);
    if (name==="world-reports") return (r.addedAt===null||recent(r.addedAt)) && typeof r.title==="string" && r.title.length>=38 && r.title.length<=425 &&
      typeof r.topic==="string" && day(r.day) && safe(r.url,"en.wikipedia.org") &&
      r.url.startsWith("https://en.wikipedia.org/wiki/Portal:Current_events/") &&
      Array.isArray(r.citations) && r.citations.length>0 && r.citations.length<=3 &&
      r.citations.every(c=>typeof c.publisher==="string" && typeof c.url==="string" &&
        /^https:\/\/[a-z0-9.-]+\//.test(c.url) && safe(c.url,new URL(c.url).hostname));
    if (name==="launch-plans") return r.url==="https://public.ksc.nasa.gov/lspeducation/upcoming-missions/" &&
      ["title","window","site","vehicle"].every(k=>typeof r[k]==="string" && r[k].length>0 && r[k].length<=110) &&
      /\b20\d\d\b/.test(r.window);
    if (name==="uk-diplomacy") return typeof r.title==="string" && r.title.length>0 &&
      safe(r.url,agencies[name]) && r.url.startsWith("https://www.gov.uk/government/") && recent(r.updated);
    if (name in agencies || name==="launch-schedule")
      return typeof r.title==="string" && r.title.length>0 && safe(r.url,agencies[name] || "www.nasa.gov") &&
        (name==="launch-schedule" ? typeof r.window==="string" && /\b20\d\d\b/.test(r.window) : recent(r.published));
    if (name==="euro-rates") return /^[A-Z]{3}$/.test(r.currency) && day(r.day) && day(r.previousDay) &&
      r.previousDay<r.day && [r.rate,r.previous].every(n=>Number.isFinite(n)&&n>0);
    if (name==="euro-inflation") return day(r.month+"-01") && Number.isFinite(r.annualPct) && typeof r.flag==="string";
    if(name==="city-forecast")return NordlForecast.valid(r);
    if (name==="us-weather") return typeof r.event==="string" && ["Severe","Extreme"].includes(r.severity) &&
      Number.isInteger(r.count) && r.count>0;
    return recent(r.interval) && Number.isInteger(r.articles) && Number.isInteger(r.total) && r.articles>=0 && r.articles<=r.total;
  }
  async function load(name) {
    if(name==="news-desk"&&feeds[name]?.fast&&fastUntil>Date.now())return;
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const response=await fetch("/data/live/"+name+".json",{cache:"no-cache",signal:controller.signal});
      if (!response.ok) throw Error("HTTP");
      const d=await response.json();
      if (d.use?.web===false) delete feeds[name];
      if(name==="news-desk"&&feeds[name]?.fast&&fastUntil>Date.now())return;
      const s=d.sections?.records, rows=s?.data?.items;
      if (d.use?.web!==true || d.feed!==name || d.schema!=="nordl.live."+name+".v1" ||
          !["ok","carried"].includes(s?.status) || !recent(s.retrievedAt) ||
          (s.observedAt!==null && !recent(s.observedAt)) ||
          !Array.isArray(rows) || (!rows.length && !["us-weather","news-desk"].includes(name)) || rows.length>128 ||
          !rows.every(r=>valid(name,r)) ||
          (feeds[name] && Date.parse(s.retrievedAt)<Date.parse(feeds[name].retrievedAt)) ||
          (name!=="news-desk"&&feeds[name]?.observedAt&&
            (!s.observedAt||Date.parse(s.observedAt)<Date.parse(feeds[name].observedAt))))
        throw Error("Rejected");
      if (["oslo-flights","baltic-ships","news-desk"].includes(name) && !recent(s.observedAt)) throw Error("Missing timestamp");
      feeds[name]={...s,credit:d.attribution,interrupt:d.use.automaticInterrupt===true};
      meta[name]={ok:true,carried:s.status==="carried"};
    } catch { if(!(name==="news-desk"&&feeds[name]?.fast&&fastUntil>Date.now()))meta[name]={ok:false}; }
    finally {clearTimeout(timeout);}
  }
  const rows = name => feeds[name]?.data.items || [];
  const retained = name => !meta[name]?.ok || meta[name].carried ||
    (feeds[name] && age(feeds[name].retrievedAt)>({"us-weather":1,"news-volume":2,"launch-schedule":12,"launch-plans":12,"news-desk":.8,"uk-diplomacy":2,"eu-releases":2,"euro-inflation":36}[name] || 6));
  function node(tag,text,cls) {
    const e=document.createElement(tag);
    if (text!==undefined) e.textContent=text;
    if (cls) e.className=cls;
    return e;
  }
  function link(url,label) {
    const a=node("a",label);
    a.href=url; a.target="_blank"; a.rel="noopener noreferrer";
    return a;
  }
  function note(host,text,warning=false) { host.append(node("p",text,"brief-note"+(warning?" warning":""))); }
  function reset(id) {const host=by(id); host.replaceChildren(); return host;}
  const held = name => retained(name)?"Retained · ":"";
  function renderCalendar() {
    const name="launch-schedule", schedule=feeds[name], list=reset("missionCalendar");
    const button=by("calendarButton");
    const dates=rows(name).filter(r=>Number(r.window.match(/\b20\d\d\b/)[0])>=new Date().getUTCFullYear());
    const plans=rows("launch-plans").filter(r=>+r.window.match(/\b20\d\d\b/)[0]>=new Date().getUTCFullYear());
    const total=dates.length+plans.length;
    button.hidden=!total;
    if (!total) {
      list.hidden=true; by("launchList").hidden=false; button.setAttribute("aria-expanded","false");
      by("missionLabel").textContent="Selected missions";
      return;
    }
    button.textContent=list.hidden?"NASA schedule · "+total:"Featured missions";
    if(plans.length){
      note(list,held("launch-plans")+"NASA Launch Services · "+time(feeds["launch-plans"].retrievedAt),retained("launch-plans"));
      for (const m of plans){
        const a=link(m.url,m.title+" · "+m.vehicle);
        a.className="wire-link"; a.append(node("small",m.window+" · "+m.site)); list.append(a);
      }
    }
    if(!dates.length) return;
    const old=retained(name)||age(schedule.retrievedAt)>12;
    note(list,(old?"Last saved · ":"Checked ")+time(schedule.retrievedAt)+" · Dates are NASA targets and may change.",old);
    for(const m of dates){
      const a=link(m.url,m.title); a.className="wire-link"; a.append(node("small",m.window)); list.append(a);
    }
  }
  by("calendarButton").onclick=()=>{
    const list=by("missionCalendar");
    list.hidden=!list.hidden;
    by("launchList").hidden=!list.hidden;
    by("calendarButton").setAttribute("aria-expanded",String(!list.hidden));
    by("missionLabel").textContent=list.hidden?"Selected missions":"NASA schedule";
    renderCalendar();
  };
  const international = ["uk-diplomacy","eu-releases"];
  function stories(keys) {
    const seen=new Set();
    return keys.flatMap(k=>rows(k).map(r=>({...r,k,date:r.updated||r.published})))
      .sort((a,b)=>b.date.localeCompare(a.date))
      .filter(r=>!seen.has(r.url) && seen.add(r.url));
  }
  function news() {
    const list=stories(international).filter(r=>!retained(r.k) && age(r.date)>=0 && age(r.date)<48);
    // Give both desks a turn even during a run of statements from one publisher.
    const second=list.findIndex(r=>r.k!==list[0].k);
    if (second>1) list.splice(1,0,...list.splice(second,1));
    const lead=NordlWorld.newsroom().map(r=>({priority:true,status:r.status,place:r.place,topic:r.topic,checked:r.checked,citations:r.citations,postedAt:r.postedAt,title:r.title,url:r.url,why:r.meaning,
      source:r.status+" · Nordl via "+r.citations.map(c=>c.publisher).join(" + ")+(NordlWorld.direct(r.citations[0])?" · Posted ":" · Indexed ")+time(r.indexed)}));
    const desk=feeds["news-desk"];
    if(desk?.fast&&fastUntil>Date.now()&&meta["news-desk"]?.ok){
      for(const row of desk.data.items){
        if(!row.notice||!NordlWorld.direct(row)||age(row.indexed)<0||age(row.indexed)>2/60||row.decision||row.summary)continue;
        lead.push({priority:true,notice:true,publisher:row.publisher,postedAt:row.indexed,url:row.url,
          title:row.publisher+" issued a news alert. Details pending verification.",
          source:"Source alert · Posted "+time(row.indexed)});
      }
    }
    // Topic-only links stay in the reading panel. The programme carries
    // actual event descriptions, with the originating publisher and clock.
    const press=NordlWorld.reports().filter(r=>!r.old).slice(0,8);
    if (press.length || lead.length) return lead.concat(press.map(r=>({
      title:r.title, url:r.url, source:(r.recent?"New · ":"")+"Wikipedia contributors · Adapted · CC BY-SA 4.0 · "+r.day})));
    return list.slice(0,8).map(r=>({title:r.title,url:r.url,
      source:feeds[r.k].credit+(r.updated?" · Updated ":" · ")+time(r.date)}));
  }
  let worldOnly=false;
  by("wireFilter").onclick=()=>{
    worldOnly=!worldOnly;
    expanded=false;
    by("wireFilter").setAttribute("aria-pressed",String(worldOnly));
    renderWire();
  };
  let expanded=false;
  function digest(){
    const pulse=reset("deskPulse"), key="news-desk";
    const current=feeds[key] && !retained(key) && age(feeds[key].observedAt)<.8;
    const incoming=current?rows(key).filter(r=>age(r.indexed)>=0 && age(r.indexed)<1):[];
    note(pulse,current?"Recent coverage · Checked "+time(feeds[key].retrievedAt):"Waiting for a fresh news index.");
    const matched=NordlWorld.newsroom();
    for(const item of matched.slice(0,3)){
      const a=link(item.url,item.title);a.className="wire-link";
      const clock=NordlWorld.direct(item.citations[0])?"Posted":"Indexed";
      a.prepend(node("small",item.status+" · "+item.place+" · "+item.citations[0].publisher+" · "+clock+" "+item.indexed.slice(11,19)+" UTC"));
      a.append(node("small",item.meaning));pulse.append(a);
    }
    if(incoming.length){
      note(pulse,"Coverage links by topic. Index times can differ from publication times.");
      for(const r of incoming.filter(r=>!r.decision&&!r.summary).slice(0,4)){
        const a=link(r.url,r.topic+" · "+r.area+" · "+r.publisher+" ↗");
        a.className="desk-link";a.append(node("small",(r.url.startsWith("https://bsky.app/")?"Posted ":"Indexed ")+time(r.indexed)));pulse.append(a);
      }
    }
    pulse.append(link("https://www.gdeltproject.org/","GDELT Project · Article index ↗"));
    const host=reset("worldDigest"), list=NordlWorld.reports();
    if(!list.length){note(host,"No recent reports available.");return;}
    for(const r of list.slice(0,4)){
      const a=link(r.citations[0].url,r.title); a.className="wire-link";
      a.prepend(node("small",(r.old?"Retained · ":"")+r.day+" · "+r.citations[0].publisher+" ↗"));
      host.append(a);
      const credit=node("small","Adapted from ");
      credit.append(link(r.url,"Wikipedia contributors")," · ",link("https://creativecommons.org/licenses/by-sa/4.0/","CC BY-SA 4.0"));
      host.append(credit);
    }
    const all=link("?scene=world","Browse all "+list.length+" reports on the globe →");
    all.target="_self"; all.className="wire-link";host.append(all);
  }
  function renderWire() {
    digest();
    const host=reset("worldWire");
    const releases=stories(worldOnly?international:Object.keys(agencies));
    const seen=new Set();
    for (const r of releases) {
      if(seen.has(r.url) || (!expanded && seen.size>=6)) continue;
      seen.add(r.url);
      const a=link(r.url,r.title); a.className="wire-link";
      a.prepend(node("small",held(r.k)+feeds[r.k].credit+" · "+(r.updated?"Updated ":"")+time(r.date)+" ↗"));
      host.append(a);
    }
    if(releases.length>6) {
      const b=node("button",expanded?"Show fewer releases":"All releases · "+releases.length,"more-releases");
      b.type="button";
      b.setAttribute("aria-expanded",String(expanded));
      b.onclick=()=>{ expanded=!expanded; renderWire(); if (!expanded) by("worldWire").scrollIntoView({block:"start"}); };
      host.append(b);
    }
    if(!seen.size) note(host,"No official releases available.",true);
    const missing=(worldOnly?international:Object.keys(agencies)).filter(k=>!feeds[k]);
    if(missing.length) note(host,missing.length+" release source"+(missing.length===1?"":"s")+" unavailable.",true);
  }
  function renderEconomy() {
    const fx=reset("worldFx"), inf=reset("worldInflation"), list=rows("euro-rates");
    if(list.length) {
      const first=list[0];
      note(fx,held("euro-rates")+"1 EUR · "+first.day+" vs "+first.previousDay);
      const table=node("table");
      const head=table.createTHead().insertRow();
      for(const col of ["Currency","Latest","Previous"]) head.append(node("th",col));
      const body=table.createTBody();
      for(const r of list.slice(0,6)){
        const tr=body.insertRow();
        tr.append(node("td",r.currency),node("td",String(r.rate)),node("td",String(r.previous)));
      }
      fx.append(table,link("https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html","ECB · Free reference data ↗"));
    } else note(fx,"Exchange rates unavailable.");
    const p=rows("euro-inflation")[0];
    if(p){
      inf.append(node("strong",p.annualPct+"% · Euro area inflation"));
      note(inf,held("euro-inflation")+p.month+" · Annual change in consumer prices"+(p.flag?" · "+(p.flag==="e"?"Estimate":"Flag "+p.flag):""));
      inf.append(link("https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=en","Eurostat · EA21 · All items ↗"));
    } else note(inf,"Eurostat data unavailable.");
  }
  function renderSignals() {
    const host=reset("worldWeather"), n="us-weather", s=feeds[n];
    if(s?.observedAt) {
      const old=retained(n)||age(s.observedAt)>1;
      host.append(node("strong",String(rows(n).reduce((v,r)=>v+r.count,0)),"brief-number"));
      note(host,(old?"Past snapshot · ":"Snapshot · ")+time(s.observedAt)+" · Severe and extreme messages",old);
      for (const r of rows(n).slice(0,3)) note(host,r.event+" · "+r.count);
    } else note(host,"No weather snapshot available.");
    host.append(link("https://www.weather.gov/","National Weather Service · Check current warnings ↗"));
    note(host,"Nordl counts messages. Multiple messages may refer to one event.");
    const v=reset("worldVolume"), a=rows("news-volume")[0];
    const layers=window.NordlLayers;
    const current=layers?.feeds["natural-events"]?.sections?.events;
    if(current?.data?.items?.length) {
      const events=current.data.items.slice().sort((x,y)=>y.time.localeCompare(x.time));
      const old=!layers.meta["natural-events"]?.ok || current.status==="carried" || age(current.retrievedAt)>3;
      note(v,(old?"Retained · ":"Checked ")+time(current.retrievedAt)+" · NASA EONET · Open events observed over 30 days",old);
      for (const item of events.slice(0,3)) {
        const entry=node("p",item.title,"event-name");
        entry.prepend(node("small",item.time.slice(0,10)+"  "));
        v.append(entry);
      }
      v.append(link("https://eonet.gsfc.nasa.gov/","NASA EONET ↗"));
    }
    if(a){
      const old=retained("news-volume") || age(a.interval)>2;
      v.append(node("strong",(old?"Last available · ":"")+a.articles+" of "+a.total+" articles","coverage-count"));
      note(v,(old?"Older sample · ":"Sample · ")+time(a.interval)+" · 15-minute interval",old);
      note(v,"Articles matching earthquake, flooding or wildfire in one reported interval. Coverage may have gaps.");
    } else note(v,"No coverage sample available.");
    v.append(link("https://www.gdeltproject.org/","GDELT Project · Article counts ↗"));
  }
  // Refresh only the two fast layers. A slow Pages refresh cannot replace newer signals.
  const fastURL="https://nordl-live-desk.gauchovidar.workers.dev/v1/live";
  let marine=null;
  function shipHour(){
    const report=shipWeather(),hour=report?.hour;
    if(!hour||hour.start!==Math.floor(report.through/3600000)*3600000-3600000||
       Date.now()-hour.start>9000000||!Array.isArray(hour.points)||!hour.points.length||hour.points.length>2500||
       !hour.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&
        Math.abs(p[0])<=90&&Math.abs(p[1])<=180&&(p[0]||p[1])))return null;
    return hour;
  }
  function acceptOcean(x,at){
    if(x&&x.source==="NOAA NDBC"&&Number.isSafeInteger(x.from)&&Number.isSafeInteger(x.through)&&
      x.through<=at&&x.through>=(marine?.through||0)&&x.through-x.from>=10800000&&x.through-x.from<14400000&&
      Array.isArray(x.cells)&&x.cells.length&&x.cells.length<=4500&&x.cells.every(p=>Array.isArray(p)&&p.length===4&&
        p.every(Number.isSafeInteger)&&Math.abs(p[0])<90&&Math.abs(p[1])<180&&p[2]>0&&p[2]<=8000&&p[3]>=x.from&&p[3]<=x.through))marine=x;
  }
  const shipWeather=()=>marine&&Date.now()-marine.through<7200000?marine:null;
  let investigations=null;
  let taiwan=null,air=null,regional=null,ferries=[],brisbane=[],toulon=[],boston=[],gironde=[],britain=null;
  function gridSample(g,at){
    if(!g||g.source!=="NESO"||!Number.isSafeInteger(g.checkedAt)||g.checkedAt>at||
      typeof g.from!=="string"||typeof g.to!=="string"||Date.parse(g.to)-Date.parse(g.from)!==1800000||
      Date.parse(g.to)>g.checkedAt||![g.actual,g.forecast].every(x=>Number.isInteger(x)&&x>=0&&x<=2000))return false;
    const values=["biomass","coal","imports","gas","nuclear","other","hydro","solar","wind"].map(k=>g.mix?.[k]);
    return values.every(n=>Number.isFinite(n)&&n>=0&&n<=100)&&Math.abs(values.reduce((a,b)=>a+b,0)-100)<=.5;
  }
  function gbGrid(){
    if(!britain)return null;
    const lag=elapsedGB(britain.to);
    return {...britain,retained:lag>60||lag<0};
  }
  const elapsedGB=t=>(Date.now()-Date.parse(t))/60000;
  let inFlight=false,lastAt=0,lastPress=0,ships=[],fastUntil=0;
  // Retain first arrival, not a later re-check. Only public IDs and timings
  // for visible reports in this tab, never post bodies or browsing history.
  const arrivals=new Map();
  function noteArrivals(items,check,received){
    for(const [url,t] of arrivals)if(received-t.received>1800000)arrivals.delete(url);
    for(const item of items){
      if(!item.decision&&!item.summary||!NordlWorld.direct(item))continue;
      if(arrivals.has(item.url))continue;
      const posted=Date.parse(item.indexed);
      if(posted<=check&&check<=received)arrivals.set(item.url,{check,received,posted});
    }
    while(arrivals.size>256)arrivals.delete(arrivals.keys().next().value);
  }
  function mark(){
    const host=by("deskClock"), feed=feeds["news-desk"];
    if(!host)return;
    const minutes=Math.floor(age(feed?.observedAt)*60);
    const live=fastUntil>Date.now() && meta["news-desk"]?.ok && feed?.fast;
    host.textContent=Number.isFinite(minutes)&&minutes>=0?
      (live?"Desk · ":"Last index · ")+(minutes<1?"<1m":minutes+"m")+" ago":"Index unavailable";
    if(live && feed.press)host.textContent=feed.press+" desks · Checked "+feed.retrievedAt.slice(11,19)+" UTC";
    host.classList.toggle("delayed",!live||minutes>=5);
    host.title=(live?"One-minute checks. ":"Fast updates unavailable. ")+"Index time can lag publication.";
  }
  async function poll(){
    if(document.hidden || inFlight)return;
    inFlight=true;
    try{
      const response=await fetch(fastURL,{signal:AbortSignal.timeout(9500),credentials:"omit",referrerPolicy:"no-referrer"});
      if(!response.ok)throw Error("Desk offline");
      const v=await response.json(), now=Date.now();
      if(v.version!==1 || !Number.isSafeInteger(v.at) || v.at<lastAt || v.at>now+10000 || now-v.at>125000)throw Error("Old snapshot");
      if(v.marineOK && Array.isArray(v.ships) && v.ships.length<=1200 && v.ships.every(p=>
        Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&p[0]>=59&&p[0]<66.5&&p[1]>=18&&p[1]<32&&p[2]<=v.at&&[6,7,8].includes(p[3])))ships=v.ships;
      else ships=[];
      const fresh=t=>Number.isSafeInteger(t)&&t<=v.at&&t>0;
      const notices=v.maib;
      if(notices&&fresh(notices.checked)&&notices.checked>=(investigations?.checked||0)&&
        Array.isArray(notices.items)&&notices.items.length>0&&notices.items.length<=3&&
        notices.items.every(i=>i&&fresh(i.t)&&i.t<=notices.checked&&["report","assessment"].includes(i.type)&&
          /^https:\/\/www\.gov\.uk\/government\/news\/[a-z0-9-]+$/.test(i.url)))investigations=notices;
      const good=(r,n,s,w,e)=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&fresh(r[2])&&
        r[0]>=s&&r[0]<=n&&r[1]>=w&&r[1]<=e;
      ferries=Array.isArray(v.boats)&&v.boats.length<=400&&v.boats.every(p=>good(p,72,57,4,32)&&p[3]===9)?v.boats:[];
      brisbane=Array.isArray(v.queensland)&&v.queensland.length<=150&&
        v.queensland.every(p=>good(p,-26.5,-28.1,152.7,153.7)&&p[3]===10)?v.queensland:[];
      toulon=Array.isArray(v.provence)&&v.provence.length<=150&&
        v.provence.every(p=>good(p,43.15,43.02,5.85,6.01)&&p[3]===11)?v.provence:[];
      boston=Array.isArray(v.boston)&&v.boston.length<=100&&
        v.boston.every(p=>good(p,42.475,42.215,-71.075,-70.865)&&p[3]===12)?v.boston:[];
      gironde=Array.isArray(v.gironde)&&v.gironde.length<=150&&
        v.gironde.every(p=>good(p,44.922,44.79,-.587,-.493)&&p[3]===13)?v.gironde:[];
      acceptOcean(v.marineWeather,v.at);
      if(gridSample(v.britain,v.at)&&(!britain||v.britain.to>=britain.to))britain=v.britain;
      const f=v.flightSamples;
      regional=f?.source==="FlyItalyADSB"&&Array.isArray(f.areas)&&f.areas.length<=24&&
        f.areas.every(a=>Array.isArray(a)&&typeof a[0]==="string"&&a[0].length<=24&&Number.isInteger(a[1])&&a[1]>0&&a[1]<=140)&&
        Array.isArray(f.points)&&f.areas.reduce((n,a)=>n+a[1],0)===f.points.length&&
        f.points.every(p=>good(p,90,-90,-180,180)&&Number.isInteger(p[3])&&p[3]>=-1&&p[3]<360)?f:null;
      const a=v.aircraft;
      air=a&&["A320","B738","A20N","A21N"].includes(a.model)&&Array.isArray(a.points)&&a.points.length<=3500&&
        a.points.every(p=>good(p,90,-90,-180,180)&&Number.isInteger(p[3])&&p[3]>=-1&&p[3]<360)?a:null;
      if(window.NordlGlobal?.update(v.tw)&&(!taiwan||v.tw.session>=taiwan.session))taiwan=v.tw;
      const pressAt=v.pressAt??v.at;
      if(!Number.isSafeInteger(pressAt)||pressAt>now+10000||pressAt<lastPress)return;
      const name="news-desk",press=[28,38,48,60,63].includes(v.pulse?.total)?v.pulse:[38,48,60,63].includes(v.worldPress?.total)?v.worldPress:v.globalPress?.total===28?v.globalPress:v.international?.total===22?v.international:v.press;
      let s=v.desk, direct="";
      if(now-pressAt<=125000&&press?.count>0 && Number.isInteger(press.count)&&press.count<=press.total&&[16,22,28,38,48,60,63].includes(press.total)&&
        Array.isArray(press.items)&&press.items.length<=64&&press.items.every(r=>valid(name,r)&&NordlWorld.direct(r)&&
          Date.parse(r.indexed)<=pressAt && pressAt-Date.parse(r.indexed)<1850000)){
        direct=press.count+"/"+press.total;
        const rows=v.ok&&s&&recent(s.observedAt)&&age(s.observedAt)<.75&&recent(s.retrievedAt)&&age(s.retrievedAt)<=125/3600&&
          Array.isArray(s.items)&&s.items.length<=96&&s.items.every(r=>valid(name,r)&&Date.parse(r.indexed)<=Date.parse(s.observedAt))?s.items:[];
        const stamp=new Date(Math.max(v.at,pressAt)).toISOString();
        s={observedAt:stamp,retrievedAt:stamp,items:[...press.items,...rows]
          .sort((a,b)=>Number(!!(b.decision||b.summary))-Number(!!(a.decision||a.summary))||b.indexed.localeCompare(a.indexed)).slice(0,96)};
      }
      if((!v.ok&&!direct) || !s || !recent(s.observedAt)||!recent(s.retrievedAt)||age(s.retrievedAt)>125/3600 ||
        Date.parse(s.observedAt)>Date.parse(s.retrievedAt)||!Array.isArray(s.items)||s.items.length>96 ||
        !s.items.every(r=>valid(name,r)&&Date.parse(r.indexed)<=Date.parse(s.observedAt)))throw Error("Bad sample");
      if(v.at===lastAt&&pressAt===lastPress&&feeds[name]?.fast&&meta[name]?.ok)return;
      if(!feeds[name]?.press&&Date.parse(feeds[name]?.observedAt)>Date.parse(s.observedAt))return;
      if(direct)noteArrivals(press.items,pressAt,now);
      lastAt=v.at;lastPress=pressAt;fastUntil=(direct?pressAt:v.at)+125000;
      feeds[name]={status:"ok",fast:true,press:direct,interrupt:true,observedAt:s.observedAt,retrievedAt:s.retrievedAt,data:{items:s.items}};
      meta[name]={ok:true,carried:false};
      digest();
      // Repaint on receipt instead of waiting for the clock tick.
      window.dispatchEvent(new Event("nordl-desk-ready"));
    }catch{
      fastUntil=0;
      if(feeds["news-desk"]?.fast){meta["news-desk"]={ok:false};feeds["news-desk"].interrupt=false;}
    }finally{mark();inFlight=false;}
  }
  function liveShips(){
    const now=Date.now();
    return ships.concat(ferries,brisbane,toulon,boston,gironde).filter(p=>p[2]<=now && now-p[2]<300000).sort((a,b)=>b[2]-a[2]);
  }
  function liveAir(){
    const now=Date.now();
    if(regional){
      const points=[],regions=[];
      let i=0;
      for(const [name,count] of regional.areas){
        const group=regional.points.slice(i,i+count).filter(p=>p[2]<=now&&now-p[2]<300000);
        if(group.length){
          regions.push([name,group.length]);
          for(const p of group)points.push([...p,name]);
        }
        i+=count;
      }
      if(points.length)return {model:"Regional",regions,points:points.sort((a,b)=>b[2]-a[2])};
    }
    return {model:air?.model||"",points:air?.points.filter(p=>p[2]<=now&&now-p[2]<300000)||[]};
  }
  function start(){
    poll();
    let interval=setInterval(poll,15000);
    // Align once with the actual publisher frame. Keep the 15 s cadence,
    // delaying the next check slightly rather than adding an extra request.
    const align=()=>{
      if(!lastPress||!feeds["news-desk"]?.press)return;
      window.removeEventListener("nordl-desk-ready",align);
      const shift=((lastPress+3500-Date.now())%15000+15000)%15000;
      if(shift<1200)return;
      clearInterval(interval);
      setTimeout(()=>{poll();interval=setInterval(poll,15000);},15000+shift);
    };
    window.addEventListener("nordl-desk-ready",align);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll();});
  }
  window.NordlBrief={arrival:url=>arrivals.get(url),investigations:()=>investigations&&Date.now()-investigations.checked<86400000?investigations:null,taiwan:()=>taiwan,meta,feeds,names,news,start,liveShips,liveAir,gbGrid,shipWeather,shipHour,renderCalendar,renderSignals,
    async refresh() {
      await Promise.all(names.map(load));
      const fresh = name => retained(name) ? null : feeds[name];
      window.NordlLaunches.updatePlans(fresh("launch-plans"),fresh("launch-schedule"));
      renderCalendar(); renderWire(); renderEconomy(); renderSignals(); mark();
    }};
})();
