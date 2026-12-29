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
  // A direct publication and its actual fast-desk receipt are required.
  // Fix the first observed source at registration, even if a later
  // confirmation adds an older citation. Reuse its original arrival.
  const cohort=new Map(),pending=new WeakMap();
  function trackDelivery(item){
    if(item.notice||!item.title||!(item.why||item.meaning)||!item.url)return;
    const key=JSON.stringify([item.place,item.topic,item.title]);
    let row=cohort.get(key);
    const direct=item.citations?.filter(NordlWorld.direct)||[];
    if(row){
      // A headline alone is not evidence that the measured source is still present.
      if(!direct.some(c=>c.url===row.first.url&&Date.parse(c.indexed)===row.start))return;
    }else{
      const first=direct.sort((a,b)=>Date.parse(a.indexed)-Date.parse(b.indexed))[0];
      if(!first)return;
      const start=Date.parse(first.indexed),arrival=window.NordlBrief?.arrival?.(first.url);
      if(!(start>=performance.timeOrigin&&arrival?.posted===start&&start<=arrival.check&&
           arrival.check<=arrival.received&&arrival.received<=Date.now()))return;
      row={start,first,arrival,located:!!NordlWorld.locationFor(item.place)};
      cohort.set(key,row);
      if(cohort.size>100)cohort.delete(cohort.keys().next().value);
    }
    if(item.corroborated||["Corroborated","Breaking"].includes(item.status))row.matched=true;
    return row;
  }
  function score(rows,field){
    const now=Date.now();
    const shown=rows.filter(r=>r[field]).map(r=>r[field]-r.start).sort((a,b)=>a-b);
    const timely=shown.filter(t=>t<=120000).length;
    const missed=rows.filter(r=>!r[field]&&now-r.start>120000).length;
    const seconds=q=>Math.ceil(shown[Math.ceil(q*shown.length)-1]/1000);
    return timely+"/"+rows.length+" within 2 min · "+(shown.length-timely)+" late · "+missed+
      " unseen after 2 min · "+(rows.length-shown.length-missed)+" pending"+
      (shown.length?" · Median "+seconds(.5)+" s"+(shown.length>=10?" · 90th percentile "+seconds(.9)+" s":""):"");
  }
  // The player calls this every second, even while the desk is offline.
  function updateScore(){
    if(!cohort.size)return;
    const latest=Array.from(cohort.values()).sort((a,b)=>b.start-a.start).slice(0,20);
    const located=latest.filter(r=>r.located);
    const write=(id,value)=>{const node=$(id);if(node&&node.textContent!==value)node.textContent=value;};
    write("deliveryScore","This tab · "+latest.length+(latest.length===1?" eligible report · ":" eligible reports · ")+latest.filter(r=>r.matched).length+" corroborated");
    write("screenDelay","First known post to screen · Explanation · "+score(latest,"seen"));
    write("mapDelay","Map + explanation · "+(located.length?score(located,"mapped"):"No located reports"));
  }
  window.addEventListener("nordl-desk-ready",()=>{
    for(const story of NordlWorld.newsroom())trackDelivery(story);
    updateScore();
  });
  function record(row,item,kind,t=Date.now()){
    const field=kind==="Explanation"?"seen":kind.startsWith("Globe ")?"zoom":"mapped";
    if(row[field])return;
    const {start,arrival,first}=row;
    if(t<arrival.received)return;
    row[field]=t;
    if(field==="zoom"&&!row.mapped)row.mapped=t;
    if(field!=="seen"&&!row.seen)record(row,item,"Explanation",t);
    const seconds=Math.ceil((t-start)/1000);
    const entry=document.createElement("li"),link=document.createElement("a");
    link.href=first.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=item.title;
    entry.dataset.posted=first.indexed;entry.dataset.seen=new Date(t).toISOString();
    entry.dataset.seconds=seconds;entry.dataset.status=item.status;entry.dataset.place=item.place;
    entry.dataset.kind=kind;
    const delta=ms=>(ms/1000).toFixed(1)+" s";
    entry.append(link," · "+item.status+" · "+item.place+" · "+kind+" · "+seconds+
      " s · First known post "+first.indexed+" · Visible "+entry.dataset.seen+
      " · Desk "+delta(arrival.check-start)+" · Delivery "+delta(arrival.received-arrival.check)+
      " · Presentation "+delta(t-arrival.received));
    const list=$(field==="seen"?"proofList":"mapProof");list.prepend(entry);
    if(list.children.length>100)list.lastChild.remove();
    updateScore();
  }
  function visible(element,text){
    const r=element.getBoundingClientRect();
    if(element.checkVisibility && !element.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
    if(!r.width||!r.height||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth||
      document.hidden||document.querySelector("dialog[open]")||getComputedStyle(element).visibility!=="visible"||
      (getComputedStyle(element).overflowY!=="visible"&&element.scrollHeight>element.clientHeight+1&&element.clientHeight>0)||
      (getComputedStyle(element).overflowX!=="visible"&&element.scrollWidth>element.clientWidth+1&&element.clientWidth>0)||
       !element.textContent.includes(text))return false;
    const front=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return !!front&&(element.contains(front)||front.contains(element));
  }
  // A small context map accompanies a sourced bulletin without moving
  // the main camera. Track this independently of the text-only result.
  function locate(box,item,title,detail){
    const why=item?.meaning||item?.why;
    const at=item?.desk||item?.priority?NordlWorld.locationFor(item.place):null;
    const active=!!at&&!!why&&!item.notice&&!!item.citations?.length;
    box.hidden=!active;
    if(!active)pending.delete(box);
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
    const row=trackDelivery(item);
    if(!row||row.mapped){pending.delete(box);return}
    pending.set(box,row);
    const recordMap=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const large=box.id==="newsLocator"&&$("focusRegion").textContent===item.place&&
        document.querySelector("#scene-world.on #worldFocus.locator #wideRegion div");
      const map=large&&large.offsetWidth?large:box;
      if(pending.get(box)!==row||box.hidden||box.dataset.source!==item.url||box.dataset.place!==item.place||
         !image.complete||!image.naturalWidth||!visible(map,"")||!visible(title,item.title)||!visible(detail,why))return;
      record(row,item,map===box?"Regional inset":"Regional map");
    }));
    if(image.complete)recordMap();
    else image.onload=recordMap;
  }
  // An inset is not proof of an automatic camera move. Wait for the
  // actual globe to settle, then recheck the same report after paint.
  function zoom(item,still){
    const row=trackDelivery(item),box=$("globeBox");
    if(!row||row.zoom||!box.classList.contains("locked")){pending.delete(box);return}
    pending.set(box,row);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(pending.get(box)!==row||!document.querySelector("#scene-report.on.news-report #globeBox.locked")||
         !visible(box,"")||!visible($("reportPlace"),item.title)||!visible($("reportContext"),item.meaning))return;
      record(row,item,still?"Globe focus":"Globe zoom");
    }));
  }
  function measure(element,item){
    const row=trackDelivery(item);
    if(!row||row.seen){pending.delete(element);return}
    if(pending.get(element)?.row===row)return;
    const why=item.meaning||item.why;
    const detail=element.id==="tvLine"?$("tvWhy"):element.id==="dispatchTitle"?$("dispatchWhy"):
      element.id==="reportPlace"?$("reportContext"):element.parentElement?.querySelector("span");
    if(!detail){pending.delete(element);return}
    const request={row};
    pending.set(element,request);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(pending.get(element)!==request)return;
      pending.delete(element);
      if(visible(element,item.title)&&visible(detail,why))record(row,item,"Explanation");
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
  window.NordlReports={locate,updateScore,zoom,priority,measure,reviewed,pick,render,wire};
})();
