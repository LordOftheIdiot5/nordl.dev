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
  // Count each eligible direct report once, including unseen reports.
  // Never start the publication clock at index time or at confirmation.
  const cohort=new Map();
  function trackDelivery(item,seen){
    const stamp=item.postedAt||item.citations?.filter(c=>NordlWorld.direct(c)).map(c=>c.indexed).sort()[0];
    const start=Date.parse(stamp);
    if(!(start>=performance.timeOrigin&&start<=Date.now())||item.notice||!(item.why||item.meaning))return;
    const key=JSON.stringify([item.place,item.topic,item.title]);
    const entry=cohort.get(key)||{start};
    entry.start=Math.min(entry.start,start);
    if(seen&&!entry.seen)entry.seen=seen;
    if((item.corroborated||["Corroborated","Breaking"].includes(item.status))&&!entry.matched)entry.matched=Date.now();
    cohort.set(key,entry);
    if(cohort.size>100)cohort.delete(cohort.keys().next().value);
  }
  function updateScore(){
    const node=$("deliveryScore");
    if(!node||!cohort.size)return;
    const latest=Array.from(cohort.values()).sort((a,b)=>b.start-a.start).slice(0,20);
    const seconds=latest.filter(r=>r.seen).map(r=>Math.ceil((r.seen-r.start)/1000)).sort((a,b)=>a-b);
    const missed=latest.filter(r=>!r.seen&&Date.now()-r.start>120000).length;
    const pending=latest.length-seconds.length-missed;
    const quantile=q=>seconds[Math.ceil(q*seconds.length)-1];
    const matches=latest.filter(r=>r.matched);
    node.textContent="This tab · "+latest.length+" eligible reports · "+seconds.filter(t=>t<=120).length+" visible within 2 min · "+
      missed+" unseen after 2 min · "+pending+" pending · "+matches.length+" corroborated"+
      (seconds.length?" · Median "+quantile(.5)+" s"+(seconds.length>=10?" · 90th percentile "+quantile(.9)+" s":""):"");
  }
  window.addEventListener("nordl-desk-ready",()=>{
    for(const story of NordlWorld.newsroom())trackDelivery(story);
    updateScore();
  });
    const visible=(element,text)=>{
      const r=element.getBoundingClientRect();
      if(!r.width||!r.height||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth||
        document.hidden||document.querySelector("dialog[open]")||getComputedStyle(element).visibility!=="visible"||
        (getComputedStyle(element).overflowY!=="visible"&&element.scrollHeight>element.clientHeight+1&&element.clientHeight>0)||
        !element.textContent.includes(text))return false;
      const front=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return !!front&&(element.contains(front)||front.contains(element));
    };
  // A small context map accompanies a sourced bulletin without moving
  // the main camera. Track this independently of the text-only result.
  const mapped=new Map();
  function locate(box,item,title,detail){
    const why=item?.meaning||item?.why;
    const at=item?.desk||item?.priority?NordlWorld.locationFor(item.place):null;
    const active=!!at&&!!why&&!item.notice&&!!item.citations?.length;
    box.hidden=!active;
    if(!active){
      if(box.dataset.source){
        delete box.dataset.source;delete box.dataset.place;
        box.removeAttribute("style");box.removeAttribute("aria-label");box.removeAttribute("title");
        box.querySelector("img").onload=null;
      }
      return;
    }
    const [lat,lon]=at;
    const image=box.querySelector("img");
    if(!image.hasAttribute("src"))image.src="day.webp";
    if(box.dataset.source!==item.url||box.dataset.place!==item.place){
      box.dataset.source=item.url;box.dataset.place=item.place;
      box.style.setProperty("--x",(lon+180)/3.6+"%");
      box.style.setProperty("--y",(90-lat)/1.8+"%");
      box.setAttribute("aria-label","Regional context · "+item.place+" · NASA Blue Marble");
      box.title=box.getAttribute("aria-label");
    }
    const first=item.citations.filter(NordlWorld.direct).sort((a,b)=>a.indexed.localeCompare(b.indexed))[0];
    const start=Date.parse(first?.indexed);
    if(!(start>=performance.timeOrigin&&start<=Date.now()))return;
    const key=JSON.stringify([item.place,item.topic,item.title,item.status]);
    if(mapped.has(key))return;
    const record=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const large=box.id==="newsLocator"&&$("focusRegion").textContent===item.place&&
        document.querySelector("#scene-world.on #worldFocus.locator #wideRegion div");
      const map=large&&large.offsetWidth?large:box;
      if(mapped.has(key)||box.hidden||box.dataset.source!==item.url||box.dataset.place!==item.place||
         !image.complete||!image.naturalWidth||!visible(map,"")||!visible(title,item.title)||!visible(detail,why))return;
      const t=Date.now(),seconds=Math.ceil((t-start)/1000);
      if(seconds<0)return;
      const entry=document.createElement("li"),link=document.createElement("a");
      link.href=first.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=item.title;
      entry.dataset.posted=first.indexed;entry.dataset.seen=new Date(t).toISOString();
      entry.dataset.seconds=seconds;entry.dataset.status=item.status;entry.dataset.place=item.place;
      entry.append(link," · "+item.status+" · "+item.place+" · Map + explanation · "+seconds+
        " s · Posted "+first.indexed+" · Visible "+entry.dataset.seen);
      mapped.set(key,t);
      const list=$("mapProof");list.prepend(entry);
      if(mapped.size>100){mapped.delete(mapped.keys().next().value);list.lastChild.remove();}
    }));
    if(image.complete)record();
    else image.onload=record;
  }
  function measure(element,item){
    const why=item.meaning||item.why;
    const detail=element.id==="tvLine"?$("tvWhy"):element.id==="dispatchTitle"?$("dispatchWhy"):
      element.id==="reportPlace"?$("reportContext"):element.parentElement?.querySelector("span");
    if(!why||!detail)return;
    if(item.notice)return;
    const refs=item.citations?.filter(c=>NordlWorld.direct(c)).sort((a,b)=>a.indexed.localeCompare(b.indexed));
    const stamp=refs?.[0]?.indexed||item.postedAt;
    const status=item.status||"Reported",key=status+"|"+item.place+"|"+item.title;
    const start=Date.parse(stamp);
    if(!Number.isFinite(start)||timings.has(key)||!item.url||pending.has(element))return;
    const url=refs?.[0]?.url||item.url,title=item.title;
    pending.set(element,url);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      pending.delete(element);
      if(timings.has(key)||!visible(element,title)||!visible(detail,why))return;
      const seen=Date.now(),seconds=Math.ceil((seen-start)/1000);
      if(seconds<0)return;
      const inSession=start>=performance.timeOrigin;
      timings.set(key,{seconds,inSession,stamp,seen,status});
      if(timings.size>100)timings.delete(timings.keys().next().value);
      const values=[...timings.values()].filter(r=>r.inSession);
      const stats=kind=>{
        const rows=values.filter(r=>r.status===kind);
        return kind+" "+(rows.length?rows.filter(r=>r.seconds<=120).length+"/"+rows.length:"—");
      };
      $("screenDelay").textContent=values.length?"Post to screen · Fact + context within 2 min · "+["Reported","Breaking","Corroborated"].map(stats).join(" · "):
        "Already posted when this tab opened · "+seconds+" s old at first display";
      if(!inSession)return;
      trackDelivery(item,seen);updateScore();
      const arrival=window.NordlBrief?.arrival?.(url);
      const measured=arrival?.posted===start&&arrival.received<=seen;
      const check=measured?arrival.check:Date.parse(item.checked);
      const split=measured?" · Desk "+Math.round((check-start)/1000)+" s · Delivery "+
        Math.round((arrival.received-check)/1000)+" s · Presentation "+Math.round((seen-arrival.received)/1000)+" s":"";
      const li=document.createElement("li"),a=document.createElement("a");
      a.href=url;a.textContent=title;a.target="_blank";a.rel="noopener noreferrer";
      const clock=t=>new Date(t).toISOString().slice(11,19);
      li.append(a,document.createElement("br"),status+" · "+seconds+" s · Post "+clock(stamp)+
        (Number.isFinite(check)?" · Check "+clock(check):"")+" · Screen "+clock(seen)+" UTC"+split);
      const list=$("proofList");list.prepend(li);
      if(list.children.length>100)list.lastChild.remove();
    }));
  }
  let flash,expires=0;
  const flashed=new Set();
  // Keep the main picture and script together. A fresh, different report
  // can use the crawl until the presenter finishes, without spending its turn.
  function incoming(news,paused){
    const bar=$("incoming"),band=$("tvBand");
    if(!bar||!document.body.classList.contains("studio"))return;
    if(innerWidth<1000){bar.hidden=true;return;}
    const now=Date.now();
    const item=!paused&&window.NordlVoice?.active&&news.find(r=>r.priority&&!r.notice&&r.why&&r.postedAt&&
      r.url!==band.dataset.headline&&r.title!==band.dataset.title&&!flashed.has(r.place+"|"+r.title)&&
      now>=Date.parse(r.postedAt)&&now-Date.parse(r.postedAt)<=120000);
    if(!item){bar.hidden=true;bar.removeAttribute("href");return;}
    const source=bar.querySelector("small"),line=bar.querySelector("strong"),why=bar.querySelector("span");
    source.textContent=item.status+" · "+item.citations[0].publisher+" · "+item.postedAt.slice(11,19)+" UTC";
    line.textContent=item.title;why.textContent=item.why;bar.href=item.url;bar.hidden=false;
    if(bar.scrollWidth>bar.clientWidth+1||bar.scrollHeight>bar.clientHeight+1){bar.hidden=true;return;}
    measure(line,item);
  }
  function priority(news,paused){
    const now=Date.now();
    if(paused){flash=null;return;}
    // Do not mark the next alert as shown while the presenter is busy.
    if(window.NordlVoice?.active)return;
    const live=news.filter(x=>x.priority&&x.postedAt&&Date.parse(x.postedAt)<=now&&now-Date.parse(x.postedAt)<=120000)
      .sort((a,b)=>Number(!!a.notice)-Number(!!b.notice)||Date.parse(b.postedAt)-Date.parse(a.postedAt));
    const key=x=>x.notice?x.url:x.place+"|"+x.title;
    if(flash&&now<expires){
      const current=live.find(x=>key(x)===key(flash));
      if(current&&(!current.notice||live[0].notice))return current;
    }
    flash=live.find(x=>!flashed.has(key(x)));
    if(!flash)return;
    expires=now+(flash.notice?6000:17000);
    flashed.add(key(flash));
    if(flashed.size>120)flashed.delete(flashed.values().next().value);
    return flash;
  }
  function wire(brief,paused) {
    const link=$("dispatch"), news=brief.news();
    incoming(news,paused);
    const front=priority(news,paused);
    link.classList.toggle("deskFlash",!!front&&!document.body.classList.contains("studio"));
    link.hidden=!news.length;
    if (!news.length) {locate($("webLocator"),null);link.removeAttribute("href");revision=null;return;}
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
    const extra=item.priority&&item.why?item.why:"";
    if(why.textContent!==extra)why.textContent=extra;
    why.hidden=!extra;
    locate($("webLocator"),item,$("dispatchTitle"),why);
    measure($("dispatchTitle"),item);
    if (revision===item.source+item.url+item.title) return;
    revision=item.source+item.url+item.title;
    link.href=item.url;
    $("dispatchTitle").textContent=item.title;
    $("dispatchSource").textContent="World  /  "+item.source+" ↗";
    link.title=item.title;
  }
  window.NordlReports={locate,priority,measure,reviewed,pick,render,wire};
})();
