// First visit uses dark colours. A visitor's explicit preference stays on this origin.
(function () {
  const root = document.documentElement;
  const switches = document.querySelectorAll(".hp-mode");
  function display(theme) {
    root.dataset.theme = theme;
    const next = theme === "light" ? "Dark" : "Light";
    switches.forEach(button => {
      button.hidden = false;
      button.textContent = next;
      button.setAttribute("aria-label", "Switch to " + next.toLowerCase() + " mode");
    });
  }
  display(root.dataset.theme === "light" ? "light" : "dark");
  for (const button of switches) button.addEventListener("click", () => {
    display(root.dataset.theme === "light" ? "dark" : "light");
    try { localStorage.setItem("nordl.theme", root.dataset.theme); } catch { /* Session only. */ }
  });

  // Plain details keep both menus usable with scripts off.
  const groups = document.querySelectorAll(".hp-side details, .hp-mtop details");
  function closeOutside(target) {
    groups.forEach(menu => {
      if (menu.open && !menu.contains(target)) menu.open = false;
    });
  }
  document.addEventListener("focusin", event => closeOutside(event.target));
  document.addEventListener("click", event => {
    closeOutside(event.target);
    if (event.target.closest("header a")) closeOutside(null);
  });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    for (const menu of groups) if (menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
})();

/* Homepage live tiles: the build (scripts/build_home_pulse.py) writes every tile once a day; this keeps the
   Energy tile on the current hour. It reads Nordl Energy's public file (CORS *) and changes nothing if that
   read fails, so the built, dated figure stays. Same rules as the build: one zone, published hours only. */
(function () {
  "use strict";
  var tile = document.querySelector('.hp-tile[data-tile="energy"]');
  if (!tile || !window.fetch) return;
  var ZONE = "NO1", SRC = "https://energy.nordl.dev/data/energy.json";
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function day(iso) { var p = String(iso).slice(0, 10).split("-"); return (+p[2]) + " " + MON[+p[1] - 1] + " " + p[0]; }
  function isNum(x) { return typeof x === "number" && isFinite(x); }

  function hourly(z) {
    var out = [];
    ["today", "tomorrow"].forEach(function (k) {
      var b = z[k] || {}, v = b.local || [], s = b.hourStartsUtc || [], l = b.hourLabels || [];
      if (v.length >= 20 && v.length === s.length && v.length === l.length && v.every(isNum)) out.push({date: b.date, local: v, starts: s, labels: l});
    });
    return out;
  }
  function at(days, now) {
    for (var d = 0; d < days.length; d++) for (var i = 0; i < days[d].starts.length; i++) {
      var t = Date.parse(days[d].starts[i]);
      if (t <= now && now < t + 3600e3) return {day: days[d], i: i};
    }
    return null;
  }
  function graph(vals, mark, label) {
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), span = (hi - lo) || 1, n = Math.max(1, vals.length - 1);
    var pts = vals.map(function (v, i) { return [i / n * 100, 30 - (v - lo) / span * 26 - 1]; });
    var line = pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ");
    var m = pts[mark];
    var el = document.createElement("span");
    el.className = "hp-tile-graph";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", label);
    el.innerHTML = '<svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="M0,32 L' +
      line.split(" ").join(" L") + ' L100,32 Z"/><polyline points="' + line + '" vector-effect="non-scaling-stroke"/></svg>' +
      '<i class="hp-tile-pulse" style="left:' + m[0].toFixed(1) + "%;top:" + (m[1] / 32 * 100).toFixed(1) + '%"></i>';
    return el;
  }
  function set(sel, text) { var el = tile.querySelector(sel); if (el) el.textContent = text; return el; }

  var data = null, shownKey = "";
  function render() {
    var z = (data.zones || []).filter(function (x) { return x.zone === ZONE; })[0];
    if (!z) return;
    var hit = at(hourly(z), Date.now());
    if (!hit) {
      const badge=tile.querySelector(".nk-fresh");
      if(badge){badge.dataset.fresh="old";badge.textContent="Last available";}
      return;
    }
    var key = hit.day.date + "#" + hit.i;
    if (key === shownKey) return;
    shownKey = key;
    var v = hit.day.local, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    var res = (data.reservoirs || {}).national, cur = z.currency || "";
    var val = set(".hp-tile-value", v[hit.i].toFixed(2));
    if (val) val.setAttribute("data-state", "live");
    set(".hp-tile-unit", cur + "/kWh at " + hit.day.labels[hit.i] + ", " + day(hit.day.date));
    const previous=at(hourly(z),Date.parse(hit.day.starts[hit.i])-3600e3);
    const prior=previous?"Prev hour "+previous.day.local[previous.i].toFixed(2)+". ":"";
    set(".hp-tile-line", prior + ZONE + " " + (z.label || "") + ": " + lo.toFixed(2) + "–" + hi.toFixed(2) + " on " + day(hit.day.date) + ", cheapest at " +
      hit.day.labels[v.indexOf(lo)] + "." + (res && isNum(res.fill) ? " Norway's reservoirs are " + (res.fill * 100).toFixed(1) +
      "% full (NVE week " + data.reservoirs.week + ")." : ""));
    var old = tile.querySelector(".hp-tile-graph");
    if (old) old.replaceWith(graph(v, hit.i, "Hourly day-ahead price in " + ZONE + ", " + day(hit.day.date)));
    var fresh = tile.querySelector(".hp-tile-fresh");
    if (!fresh) { fresh = document.createElement("span"); fresh.className = "hp-tile-fresh"; tile.querySelector(".hp-tile-name").after(fresh); }
    fresh.innerHTML = '<span class="nk-fresh" data-fresh="fresh"><span class="nk-dot"></span>now</span>';
    set(".hp-tile-src", "Nord Pool day-ahead · NO1 · updated "+day(data.generated)+" "+new Date(data.generated).toISOString().slice(11,16)+" UTC");
    tile.setAttribute("data-live", "1");
  }
  async function updateEnergy() {
    if (document.hidden) return;
    try {
      const response=await fetch(SRC,{cache:"no-cache",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error();
      const d=await response.json();
      const z=d.zones?.find(x=>x.zone===ZONE);
      if(!z || !at(hourly(z),Date.now()) || !Number.isFinite(Date.parse(d.generated)) ||
         Date.parse(d.generated)>Date.now() || Date.parse(d.generated)<Date.parse(data?.generated))throw Error();
      data=d;
      shownKey="";
      render();
    } catch {
      const badge=tile.querySelector(".nk-fresh");
      if(badge){badge.dataset.fresh="old";badge.textContent="Last available";}
    }
  }
  updateEnergy();
  setInterval(updateEnergy,300000);
  setInterval(()=>{if(data&&!document.hidden)render();},60000);
  document.addEventListener("visibilitychange",updateEnergy);
})();

// Keep the dated morning build as a fallback. Replace a whole card only after
// checking its observation date, including on tabs left open through the close.
(function () {
  "use strict";
  const latest = {};
  const day = iso => new Date(iso).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const valid = s => typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10)===s && Date.parse(s)<=Date.now();
  // Some scan prices are binary32 values expanded to JavaScript doubles.
  // Use the shortest decimal that converts back to the identical source value.
  function displayPrice(n) {
    if (Math.fround(n) === n) {
      for (let digits = 1; digits <= 9; digits++) {
        const candidate = Number(n.toPrecision(digits));
        if (Math.fround(candidate) === n) return candidate;
      }
    }
    return n;
  }
  const number = n => displayPrice(n).toLocaleString("en-GB",{maximumSignificantDigits:9});
  const dollars = n => n.toLocaleString("en-US",{style:"currency",currency:"USD"});
  const signed = n => (n>0?"+":"")+n.toFixed(2)+"%";
  const positive = n => Number.isFinite(n) && n>0;
  const tag = (name, text, cls="") => {
    const node=document.createElement(name);
    node.className=cls; node.textContent=text; return node;
  };
  // Match build_home_pulse.peer_move. A comparison is descriptive, not a cause.
  function peerMove(rows,date,stamp) {
    const dayMs=86400000, end=Date.parse(date);
    const age=Math.floor(stamp/dayMs)-end/dayMs;
    if(age<0||age>7)return;
    const label=x=>typeof x==="string" && x.trim().length>0;
    const seen=new Set(), candidates=[], groups=new Map();
    for(const r of rows){
      const {ticker,sector,exchange,currency,previous,changePct,volume,medianVolume,rvol}=r;
      if(!label(ticker)||seen.has(ticker.trim().toUpperCase()))return;
      seen.add(ticker.trim().toUpperCase());
      if(r.sessionComplete!==true||r.priceStatus!=="reported"||r.thin!==false||
         !label(sector)||/^(unknown|original ten|unclassified)$/i.test(sector.trim())||
         !label(exchange)||/^unknown$/i.test(exchange.trim())||
         !valid(previous?.date)||previous.date>=date||end-Date.parse(previous.date)>7*dayMs||
         !positive(previous.close)||("currency" in previous && previous.currency!==currency)||
         Math.abs(100*(r.close/previous.close-1)-changePct)>.0051)continue;
      const key=JSON.stringify([exchange,sector,currency,previous.date]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(r);
      if(label(r.name)&&Math.abs(changePct)>=2&&positive(rvol)&&rvol>1&&positive(volume)&&
         positive(medianVolume)&&Math.abs(volume/medianVolume-rvol)<=.01)candidates.push({r,key});
    }
    candidates.sort((a,b)=>b.r.rvol-a.r.rvol||(a.r.ticker<b.r.ticker?-1:1));
    for(const {r,key} of candidates){
      const peers=groups.get(key).filter(x=>x!==r).map(x=>x.changePct).sort((a,b)=>a-b);
      if(peers.length<3)continue;
      const m=peers.length>>1, mid=peers.length%2?peers[m]:(peers[m-1]+peers[m])/2;
      const digits=Math.abs(mid*100-Math.round(mid*100))>.0001?3:2;
      const fmt=n=>(n>=0?"+":"")+n.toFixed(digits);
      const box=tag("span","","hp-move"),head=tag("span",r.name+" ","hp-move-head");
      head.append(tag("em",signed(r.changePct)));
      box.append(head,tag("span",r.exchange+" · "+r.sector),
        tag("span",peers.length+" other listings · median "+fmt(mid)+"%"),
        tag("span",fmt(r.changePct-mid)+" percentage points vs median · "+r.rvol.toFixed(2)+"× 20-day median volume"),
        tag("span",r.ticker+" · "+day(r.previous.date)+" → "+day(date)));
      return box;
    }
  }
  function stocks(d) {
    const stamp=Date.parse(d.generated);
    if(!Array.isArray(d.companies)||!Number.isFinite(stamp)||stamp>Date.now()||
       typeof d.generated!=="string"||!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(d.generated)||
       new Date(d.generated.slice(0,10)).toISOString().slice(0,10)!==d.generated.slice(0,10))return;
    const scanDay=new Date(stamp).toISOString().slice(0,10);
    const rows=d.companies.filter(r=>r && valid(r.date) && r.date<=scanDay &&
      ["reported","retained"].includes(r.priceStatus) && Number.isFinite(r.changePct) &&
      positive(r.close) && typeof r.currency==="string" && /^[a-zA-Z]{3}$/.test(r.currency) && r.ticker);
    const dates=new Map();
    for(const r of rows) dates.set(r.date,(dates.get(r.date)||0)+1);
    const date=[...dates.keys()].sort().reverse().find(day=>dates.get(day)>=Math.max(20,rows.length*.3));
    if(!date)return;
    const group=rows.filter(r=>r.date===date), n=group.length;
    if(new Set(group.map(r=>r.ticker)).size!==n)return;
    const up=group.filter(r=>r.changePct>0).length,down=group.filter(r=>r.changePct<0).length;
    const saved=group.filter(r=>r.priceStatus==="retained").length;
    const avg=group.reduce((a,r)=>a+r.changePct,0)/n;
    const lead=group.filter(r=>r.previous && positive(r.previous.close) && valid(r.previous.date) &&
      r.previous.date<date && (!r.previous.currency || r.previous.currency===r.currency))
      .sort((a,b)=>Math.abs(b.changePct)-Math.abs(a.changePct))[0];
    const sample=lead ? lead.ticker+" "+number(lead.close)+" "+lead.currency+(lead.priceStatus==="retained"?" retained":"")+
      " · prev "+number(lead.previous.close)+" ("+day(lead.previous.date)+")" : "";
    const counts=up+" up · "+down+" down · "+(n-up-down)+" flat"+(saved?" · "+saved+" retained":"");
    const label=day(date)+" · scan "+new Date(stamp).toISOString().slice(11,16)+" UTC, "+day(stamp);
    return {date,stamp,label,points:[down,n-up-down,up],value:signed(avg),note:counts,sample,
      move:peerMove(group,date,stamp),
      tile:group.filter(r=>Math.abs(r.changePct)>=2).length,unit:"listings moved 2% or more · "+day(date),
      line:"Average "+signed(avg)+" across "+n+" listings. "+counts,src:"Market scan · "+day(stamp)+" "+new Date(stamp).toISOString().slice(11,16)+" UTC",
      metric:up+" ▲ "+down+" ▼",detail:n+" listings · "+day(date)};
  }
  function bitcoin(d) {
    const asset=d.assets?.bitcoin, q=asset?.latest;
    if(d.schemaVersion!==1 || d.currency!=="USD" || d.interval!=="1d" || d.provider!=="Alchemy Prices API" ||
       asset?.symbol!=="BTC" || !Array.isArray(asset.days))return;
    const ok=x=>x && positive(x.close) && valid(x.day) && Date.parse(x.asOf)===Date.parse(x.day)+864e5 && Date.parse(x.asOf)<=Date.now();
    if(!ok(q))return;
    const prev=asset.days.filter(x=>ok(x)&&Date.parse(x.asOf)===Date.parse(q.day));
    const price=dollars(q.close),label=day(q.day)+" close · UTC";
    const note=prev.length===1?"Prev "+dollars(prev[0].close)+" · "+day(prev[0].day)+" · "+signed(100*(q.close/prev[0].close-1)):"Previous close unavailable";
    return {date:q.day,points:asset.days.filter(ok).slice(-30).map(x=>x.close),stamp:Date.parse(q.asOf),label,value:price,note,tile:price,unit:"Bitcoin · "+label,
      line:note,src:"Alchemy · closed "+day(q.asOf)+" 00:00 UTC",metric:price,detail:"Bitcoin · "+label};
  }
  async function update(key,url,parse) {
    const card=document.querySelector('.hp-signal[data-topic="'+key+'"]');
    if(!card)return;
    const slot=card.querySelector("small");
    const platform=key==="btc"?"crypto":"stocks";
    const tile=document.querySelector('.hp-tile[data-tile="'+platform+'"]');
    try {
      const response=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error();
      const r=parse(await response.json());
      const saved=latest[key],built=slot.querySelector("[data-session]");
      if(!r || r.date<(saved?.date||built?.dataset.session||"") ||
        r.stamp<(saved?.stamp||Number(built?.dataset.stamp)||0))throw Error();
      latest[key]=r;
      slot.replaceChildren(tag("b",r.value),tag("span",r.note,"hp-description"),tag("span",r.label,"hp-asof"));
      if(r.move)slot.append(r.move);
      else if(r.sample)slot.append(tag("span",r.sample,"hp-description"));
      if(key==="btc")card.querySelector(".hp-origin").href=url;
      const metric=document.querySelector('.hp-platform[data-accent="'+platform+'"] .hp-live');
      if(metric)metric.replaceChildren(tag("b",r.metric),tag("small",r.detail));
      if(!tile)return;
      const existing=tile.querySelector(".hp-news-scan")?.textContent;
      for(const [k,v] of Object.entries({value:r.tile,unit:r.unit,line:r.line,src:r.src})){
        const el=tile.querySelector(".hp-tile-"+k);
        if(el)el.textContent=v;
      }
      const source=tile.querySelector(".hp-tile-src");
      if(source && existing)source.prepend(tag("span",existing,"hp-news-scan"));
      let badge=tile.querySelector(".hp-tile-fresh");
      if(!badge){
        badge=tag("span","","hp-tile-fresh");
        tile.querySelector(".hp-tile-name").after(badge);
      }
      if (key==="stocks") trackingMark(tile,r.stamp,"Scan");
      else {
        const current = new Date(r.stamp).toISOString().slice(0,10) === new Date().toISOString().slice(0,10);
        const mark=tag("span",current?"Latest close":day(r.date),"nk-fresh");
        mark.dataset.day=new Date(r.stamp).toISOString().slice(0,10);
        mark.dataset.fresh=current?"fresh":"old";
        mark.prepend(tag("span","","nk-dot"));
        badge.replaceChildren(mark);
      }
      const amount=tile.querySelector(".hp-tile-value");
      if(amount)amount.dataset.state="live";
      const graph=tile.querySelector(".hp-tile-graph");
      if(graph){
        const chart=tag("span","","hp-tile-graph");
        chart.setAttribute("role","img");
        chart.setAttribute("aria-label",key==="stocks"?r.note:"Bitcoin daily closing prices · USD");
        const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
        svg.setAttribute("viewBox","0 0 100 32");
        svg.setAttribute("preserveAspectRatio","none");
        const pts=r.points;
        if(key==="stocks"){
          let x=0;
          pts.forEach((v,i)=>{
            const rect=document.createElementNS(svg.namespaceURI,"rect");
            const width=v*100/pts.reduce((a,b)=>a+b,0);
            for(const [attr,value] of Object.entries({x,y:11,width,height:10,fill:["#d88350","#8996a8","#3490de"][i]}))rect.setAttribute(attr,value);
            rect.style.fill=rect.getAttribute("fill");
            rect.style.opacity=1;
            svg.append(rect);x+=width;
          });
        }else if(pts.length>1){
          const low=Math.min(...pts),span=Math.max(...pts)-low||1;
          const line=document.createElementNS(svg.namespaceURI,"polyline");
          line.setAttribute("points",pts.map((v,i)=>(100*i/(pts.length-1))+","+(30-28*(v-low)/span)).join(" "));
          svg.append(line);
        }
        chart.append(svg);
        graph.replaceWith(chart);
      }
    } catch {
      if(!slot.querySelector(".hp-retained") && slot.querySelector("b"))
        slot.append(tag("span","Refresh unavailable · last reading","hp-retained"));
      const badge=tile?.querySelector(".nk-fresh");
      if(badge){badge.dataset.fresh="old";badge.textContent="Last available";}
    }
  }
  function trackingMark(tile, stamp, label) {
    const badge = tile.querySelector(".hp-tile-fresh");
    if (!badge) return;
    const iso = new Date(stamp).toISOString().slice(0,10);
    const current = iso === new Date().toISOString().slice(0,10);
    const mark = tag("span",label+" "+(current?"today":day(iso).split(" ").slice(0,2).join(" ")),"nk-fresh");
    mark.dataset.day = iso;
    mark.dataset.fresh = current ? "fresh" : "old";
    mark.prepend(tag("span","","nk-dot"));
    badge.replaceChildren(mark);
  }
  async function refreshResearch() {
    const tile=document.querySelector('[data-tile="map"]');
    const chart=tile?.querySelector("[data-directory]");
    if (!chart || tile.querySelector('[data-state="last-good"]')) return;
    try {
      const response=await fetch("https://stocks.nordl.dev/data/news-universe/index.json",
        {cache:"no-cache",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw Error();
      const d=await response.json(), stamp=Date.parse(d.generated), data=d.official;
      const total=Number(chart.dataset.total);
      if(!Number.isFinite(stamp)||stamp>Date.now()||stamp<Number(chart.dataset.reading)||
        !data?.payloadHash||data.payloadHash!==chart.dataset.directory||
        data.generation!==Number(chart.dataset.generation)||!data.records||Array.isArray(data.records)||
        Object.keys(data.records).length!==total||!Number.isInteger(d.companiesWithNews7d)||
        d.companiesWithNews7d<0||d.companiesWithNews7d>total)throw Error();
      const iso = new Date(stamp).toISOString();
      if (!Number.isInteger(d.listings)||!d.checked||Array.isArray(d.checked)||
          typeof d.checked!=="object"||Object.keys(d.checked).length>d.listings||d.companiesWithNews7d>d.listings)throw Error();
      const searches=Object.values(d.checked).filter(raw=>{
        const t=Date.parse(raw);
        if(!Number.isFinite(t)||t>Date.now()||Math.floor(t/1000)>Math.floor(stamp/1000))throw Error();
        return new Date(t).toISOString().slice(0,10)===iso.slice(0,10);
      }).length;
      let count=0;
      for(const row of Object.values(data.records)){
        if(!row.attempted)continue;
        const t=Date.parse(row.attempted);
        if(!Number.isFinite(t)||t>Date.now()||Math.floor(t/1000)>Math.floor(stamp/1000))throw Error();
        if(new Date(t).toISOString().slice(0,10)===iso.slice(0,10))count++;
      }
      const market=document.querySelector('[data-tile="stocks"] .hp-tile-src');
      if(market && !market.closest(".hp-tile").querySelector('[data-state="last-good"]')){
        const label=searches+" listings checked for news · "+day(stamp);
        market.querySelector(".hp-news-scan")?.remove();
        market.prepend(tag("span",label,"hp-news-scan"));
      }
      chart.dataset.reading=stamp;
      trackingMark(tile,stamp,"Index");
      tile.querySelector(".hp-tile-line").textContent="Research attempted for "+count+" companies on "+day(stamp)+". "+
        d.companiesWithNews7d+" tickers with news references in 7 days.";
      tile.querySelector(".hp-tile-src").textContent="News index · "+day(stamp)+" "+iso.slice(11,16)+" UTC";
    } catch {
      const mark=tile.querySelector(".nk-fresh");
      if(mark){mark.dataset.fresh="old";mark.textContent="Last index";}
    }
  }
  function ageLabels(){
    const today = new Date().toISOString().slice(0,10);
    document.querySelectorAll(".nk-fresh[data-day]").forEach(mark=>{
      if(mark.dataset.day<today && mark.dataset.fresh==="fresh" && /today|latest close/i.test(mark.textContent)){
        mark.dataset.fresh="old";
        mark.textContent=mark.textContent.replace(/today/i,day(mark.dataset.day)).replace(/latest close/i,"Last close");
      }
    });
  }
  function refresh(){
    if(document.hidden)return;
    ageLabels();
    update("stocks","https://stocks.nordl.dev/data/signals.json",stocks);
    // The archive allows the public Nordl origins only. Previews use the built daily figure.
    if(["https://nordl.dev","https://www.nordl.dev"].includes(location.origin))
      update("btc","https://crypto.nordl.dev/api/daily-prices",bitcoin);
  }
  ageLabels();
  refresh();
  if(!document.hidden)refreshResearch();
  setInterval(()=>{if(!document.hidden)refreshResearch();},900000);
  setInterval(ageLabels,60000);
  setInterval(refresh,300000);
  document.addEventListener("visibilitychange",refresh);
})();

// Carry the globe selection into the homepage action, never an arbitrary URL.
(function () {
  const globe = document.getElementById("hp-globe-frame");
  const link = document.getElementById("hp-open-map");
  if (!globe || !link) return;
  let observer;
  function connect() {
    observer?.disconnect();
    link.href = "/intelligence-map/";
    const control = globe.contentDocument?.getElementById("openFull");
    if (!control) return;
    function sync() {
      const company = new URL(control.href, location.href).searchParams.get("company");
      link.href = company && company.length <= 180 && !["null","undefined"].includes(company)
        ? "/intelligence-map/?company=" + encodeURIComponent(company) : "/intelligence-map/";
    }
    observer = new MutationObserver(sync);
    observer.observe(control, {attributes:true, attributeFilter:["href"]});
    sync();
  }
  globe.addEventListener("load", connect);
  connect();
})();

(function(){
  "use strict";
  const box=document.getElementById("issuer-updates");
  if(!box)return;
  const origin="https://stocks.nordl.dev/data/";
  const status=box.querySelector("p"), list=box.querySelector("ul"), filters=box.querySelector("nav");
  let current=null, kind="issuer_disclosure", busy=false;
  function companyUpdates(feed, directory, now=Date.now()) {
  const validDay=s=>typeof s==="string" && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
  const digest=s=>typeof s==="string" && /^[\da-f]{64}$/i.test(s);
  if (!feed || feed.schema!==1 || directory?.schema!==1 ||
      !Number.isInteger(feed.generation) || feed.generation!==directory.generation ||
      !digest(feed.payloadHash) || feed.payloadHash!==directory.payloadHash ||
      !Array.isArray(directory.companies) || directory.coverage?.total!==directory.companies.length ||
      !Array.isArray(feed.items) || !validDay(feed.fromDate) || !validDay(feed.throughDate) ||
      Date.parse(feed.throughDate)-Date.parse(feed.fromDate)!==6*86400000 ||
      Date.parse(feed.throughDate)>now || now-Date.parse(feed.throughDate)>=2*86400000) return null;
  const names=new Map();
  for (const c of directory.companies) {
    if (!c || typeof c.name!=="string" || !c.name.trim() || typeof c.id!=="string" || !c.id || names.has(c.id)) return null;
    names.set(c.id,c.name);
  }
  const sources=Object.values(feed.inputs||{});
  if (!sources.some(s=>s?.status==="available" && digest(s.sha256))) return null;
  const seen=new Set(), rows=[];
  for(const item of feed.items){
    if (!item || !/^[a-f0-9]{32}$/.test(item.id) || !names.has(item.companyId) ||
        !["issuer_disclosure","named_mention"].includes(item.kind) ||
        Object.keys(item).some(k=>!["id","companyId","kind","topic","file","row","published"].includes(k)) ||
        typeof item.topic!=="string" || typeof item.published!=="string" ||
        !validDay(item.published.slice(0,10)) || !/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d(?:\.\d+)?Z)?$/.test(item.published) ||
        item.published<feed.fromDate || item.published.slice(0,10)>feed.throughDate ||
        !(Date.parse(item.published)<=now) || !Number.isSafeInteger(item.row) || item.row<0 ||
        !/^(?:news-(?:store|universe)\/\d{4}-\d\d|unlisted-news-(?:latest|reviewed)-n41)\.json$/.test(item.file) ||
        feed.inputs[item.file]?.status!=="available" || !digest(feed.inputs[item.file].sha256) || seen.has(item.id)) return null;
    seen.add(item.id);
    rows.push({...item,name:names.get(item.companyId)});
  }
  rows.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  return {rows,date:feed.throughDate,partial:feed.truncated===true||sources.some(s=>s?.status!=="available")};
}
  function paint(){
    list.replaceChildren();
    filters.hidden=!current;
    if(!current){status.textContent="Company updates unavailable · Check Stockwatch for dated reports.";return}
    const disclosure=kind==="issuer_disclosure", used=new Set();
    for(const button of filters.querySelectorAll("button"))button.setAttribute("aria-pressed",String(kind===button.dataset.kind));
    status.textContent="Seven days through "+current.date+" UTC"+(current.partial?" · Partial coverage":"")+
      (disclosure?" · Latest per company":" · Mentions alone do not confirm events");
    for(const row of current.rows){
      if(row.kind!==kind||used.has(row.companyId))continue;
      used.add(row.companyId);
      const li=document.createElement("li"), link=document.createElement("a");
      link.href="/intelligence-map/?company="+encodeURIComponent(row.companyId);
      const name=document.createElement("strong"), topic=document.createElement("span"), when=document.createElement("time");
      name.textContent=row.name;
      topic.textContent=row.topic==="Other"?(disclosure?"Issuer disclosure":"Named mention"):row.topic;
      when.dateTime=row.published;
      when.textContent=new Date(row.published).toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"});
      link.append(name,topic,when);li.append(link);list.append(li);
      if(used.size===3)break;
    }
    if(!used.size)status.textContent+=" · No matching records";
  }
  filters.onclick=e=>{if(e.target.dataset.kind){kind=e.target.dataset.kind;paint()}};
  async function refresh(){
    if(busy||document.hidden)return;
    busy=true;
    try{
      const data=await Promise.all(["company-intelligence-v1","company-directory-v1"].map(async file=>{
        const r=await fetch(origin+file+".json",{cache:"no-cache",credentials:"omit",signal:AbortSignal.timeout(12000)});
        if(!r.ok)throw Error("Unavailable");
        return r.json();
      }));
      current=companyUpdates(...data);
    }catch{current=null}
    finally{busy=false;paint()}
  }
  refresh();
  setInterval(refresh,900000);
  document.addEventListener("visibilitychange",refresh);
})();
