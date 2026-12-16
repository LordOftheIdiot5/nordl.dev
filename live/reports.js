/* Web-only editorial selection. No live alert can be created by a headline or a schedule. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const source="https://earthquake.usgs.gov/earthquakes/";
  const stamp=t=>typeof t==="string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(t) ? Date.parse(t) : NaN;
  const time=t=>t.slice(0,16).replace("T"," ")+" UTC";
  const seen=new Map();
  let last=-Infinity, previous=[], feed, revision;
  function reviewed() {
    const now=Date.now(), layers=window.NordlLayers;
    const s=layers?.feeds.earthquakes?.sections?.m25Day;
    if (!layers?.meta.earthquakes?.ok || s?.status!=="ok" ||
        s.source?.url!==source+"feed/v1.0/summary/2.5_day.geojson" ||
        s.source?.name!=="USGS Earthquake Hazards Program" ||
        ![s.observedAt,s.retrievedAt].every(t=>stamp(t)<=now && now-stamp(t)<=45*60000)) return [];
    if (feed!==s) {
      feed=s;
      const ids=new Set();
      previous=s.data.items.filter(q=>{
        if (ids.has(q.id) || !/^[a-z0-9_-]{4,32}$/i.test(q.id) ||
            q.url!==source+"eventpage/"+q.id || q.status!=="reviewed" ||
            typeof q.place!=="string" || !q.place.trim() || q.place.length>180 ||
            ![q.mag,q.lat,q.lon].every(Number.isFinite) || Math.abs(q.lat)>90 || Math.abs(q.lon)>180 ||
            q.mag<2.5 || q.mag>10 || !(stamp(q.time)<=stamp(q.updated) && stamp(q.updated)<=stamp(s.observedAt))) return false;
        ids.add(q.id);
        return true;
      }).sort((a,b)=>b.mag-a.mag || stamp(b.time)-stamp(a.time));
    }
    return previous.filter(q=>now-stamp(q.time)<=86400000);
  }
  function pick(rows) {
    const now=Date.now();
    if (now-last<180000) return null;
    for(const q of rows) {
      if (q.mag<6.5 || now-stamp(q.time)>90*60000) continue;
      const old=seen.get(q.id);
      if (!old || (q.updated>old.updated && Math.abs(q.mag-old.mag)>=0.3)) return q;
    }
    return null;
  }
  function render(q,auto) {
    const old=seen.get(q.id);
    $("reportLabel").textContent=auto?(old?"Revised magnitude":"Major earthquake"):"Earthquake review";
    $("reportPlace").textContent=q.place;
    $("reportMagnitude").textContent="M"+q.mag.toFixed(1);
    $("reportWhen").textContent="Occurred "+time(q.time);
    $("reportDepth").textContent=Number.isFinite(q.depthKm) && q.depthKm>=0 ?
      "Depth "+q.depthKm.toFixed(1)+" km" : "Depth unavailable";
    $("reportSource").href=q.url;
    $("reportSource").textContent="USGS · Reviewed · Updated "+time(q.updated)+" ↗";
    $("reportContext").textContent=old && old.mag!==q.mag ?
      "USGS revised the magnitude from "+old.mag.toFixed(1)+" to "+q.mag.toFixed(1)+"." :
      "Magnitude measures the size of the earthquake. Local shaking also depends on depth, distance and ground conditions.";
    if (auto) last=Date.now();
    seen.set(q.id,{mag:q.mag,updated:q.updated});
    if (seen.size>256) seen.delete(seen.keys().next().value);
  }
  let turn=0, changed=0;
  let lastLead="";
  // Measure only a rendered, visible headline carrying an original post time.
  // Never substitute discovery/index time. Samples stay in this tab.
  const timings=new Map(),pending=new WeakMap();
  function measure(element,item){
    if(item.notice)return;
    const stamp=item.postedAt||(item.citations?.[0]&&NordlWorld.direct(item.citations[0])?item.indexed:null);
    const start=Date.parse(stamp);
    if(!Number.isFinite(start)||timings.has(item.url)||!item.url||pending.has(element))return;
    const url=item.url,title=item.title;
    pending.set(element,url);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      pending.delete(element);
      const rect=element.getBoundingClientRect();
      if(timings.has(url)||document.hidden||!element.textContent.includes(title)||!rect.width||!rect.height||
        rect.bottom<=0||rect.top>=innerHeight||rect.left>=innerWidth||rect.right<=0||
        getComputedStyle(element).visibility!=="visible"||document.querySelector("dialog[open]"))return;
      const seen=Date.now(),seconds=Math.ceil((seen-start)/1000);
      if(seconds<0)return;
      const inSession=start>=performance.timeOrigin;
      timings.set(url,{seconds,inSession,stamp,seen});
      if(timings.size>100)timings.delete(timings.keys().next().value);
      const values=[...timings.values()].filter(r=>r.inSession);
      const text=values.length?"Post to screen · Latest "+values.at(-1).seconds+" s · "+
        values.filter(r=>r.seconds<=120).length+" of "+values.length+" within 2 min this session":
        "Already posted when this tab opened · "+seconds+" s old at first display";
      $("screenDelay").textContent=text;
      $("screenDelay").title="Direct newsroom posts only. Includes verification, rotation and time off screen.";
    }));
  }
  let flash,expires=0;
  const flashed=new Set();
  function priority(news,paused){
    const now=Date.now();
    if(paused){flash=null;return;}
    const live=news.filter(x=>x.priority&&x.postedAt&&Date.parse(x.postedAt)<=now&&now-Date.parse(x.postedAt)<=120000)
      .sort((a,b)=>Number(!!a.notice)-Number(!!b.notice)||Date.parse(b.postedAt)-Date.parse(a.postedAt));
    const key=x=>x.url+"|"+x.title;
    if(flash&&now<expires){
      const current=live.find(x=>key(x)===key(flash));
      if(current&&(!current.notice||live[0].notice))return {...current,contextTurn:expires-now<5500};
    }
    flash=live.find(x=>!flashed.has(key(x)));
    if(!flash)return;
    expires=now+14000;
    flashed.add(key(flash));
    if(flashed.size>120)flashed.delete(flashed.values().next().value);
    return flash;
  }
  function wire(brief,paused) {
    const link=$("dispatch"), news=brief.news();
    const front=priority(news,paused);
    link.classList.toggle("deskFlash",!!front&&!document.body.classList.contains("studio"));
    link.hidden=!news.length;
    if (!news.length) {link.removeAttribute("href");revision=null;return;}
    // Let fresh reports lead immediately instead of waiting an entire rotation.
    const free=!paused && !link.matches(":hover,:focus");
    const lead=news[0].priority?news[0].source+news[0].url:"";
    if(free && lead && lead!==lastLead){
      turn=0;changed=Date.now();
    } else if (free && Date.now()-changed>=15000) {
      if (changed) turn++;
      changed=Date.now();
    }
    if(free)lastLead=lead;
    const item=front&&free?front:news[turn%news.length];
    const why=$("dispatchWhy");
    const extra=item.why&&front&&free?item.why:"";
    if(why.textContent!==extra)why.textContent=extra;
    why.hidden=!extra;
    measure($("dispatchTitle"),item);
    if (revision===item.source+item.url+item.title) return;
    revision=item.source+item.url+item.title;
    link.href=item.url;
    $("dispatchTitle").textContent=item.title;
    $("dispatchSource").textContent="World  /  "+item.source+" ↗";
    link.title=item.title;
  }
  window.NordlReports={priority,measure,reviewed,pick,render,wire};
})();
