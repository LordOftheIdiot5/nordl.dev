/* Nordl Live B01 pilot: scene rotation over data Nordl already publishes.
   Rules: every number shows its source and time; daily data is never called live; a feed that fails keeps
   its last good values and says so; nothing is invented to fill a gap.
   The Earth scene also draws the Nordl Live feeds (layers.js: USGS, NOAA SWPC, NASA EONET, CelesTrak).
   URL options: ?scene=earth|energy|markets|commodities|launches (pin one scene), ?dwell=20 (seconds per scene),
   ?obs=1 (clean output for OBS: no controls), ?motion=0 (no rotation or crawl).
   Layout (Phase 2, 14 Dec 2026): ?obs=1 (or ?layout=fixed) keeps the fixed 1920x1080 broadcast stage, scaled to
   fit. Ordinary /live/ is fluid: the page reflows for phones, tablets and desktops (live.css, body[data-layout]),
   scrolls, and takes touch (tap the scene bars, swipe, the controls). ?quality=high|medium|low overrides the
   GPU-aware tier from earth.js. Feeds render as each arrives; the globe pauses while hidden or off screen. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const P = new URLSearchParams(location.search);
  const webBrief = P.get("obs") !== "1" && P.get("layout") !== "fixed" && window.NordlBrief;
  const LIBRARY = [
    {id: "earth", kicker: "EARTH", title: "Earth now", feeds: ["cboe", "listings", "earthquakes", "space-weather", "natural-events", "satellites"], cards: ["earthMarks", "eqPanel", "swPanel", "evPanel"]},
    {id: "energy", kicker: "ENERGY", title: "Nordic power system", feeds: ["energy", "fingrid2", "fingrid"], cards: ["gRenew", "gRes", "gFin", "gPrice", "flowSvg", "finSvg"]},
    {id: "markets", kicker: "MARKETS", title: "European companies", feeds: ["cboe", "listings"], cards: ["mHero", "mBreadth", "sectorSvg", "upList", "downList"]},
    {id: "commodities", kicker: "COMMODITIES", title: "Oil, gas and fuels", feeds: ["econ"], cards: ["commod"]},
    {id: "launches", kicker: "SPACE", title: "Space launches", feeds: [], cards: ["launchCard", "launchList"]}
  ];
  const worldEnabled=webBrief || (P.get("program")||"").split(",").includes("world") || P.get("scene")==="world";
  if (worldEnabled&&!document.body.classList.contains("production")) LIBRARY.push({id:"world",kicker:"WORLD",title:webBrief?"World in focus":"Storm tracks",
    feeds:webBrief?["world-reports","news-desk","natural-events"]:["natural-events"],cards:["worldFocus"]});
  const network=id=>["grid","air","sea"].includes(id);
  if (webBrief) {
    for (const [id,title,feed] of [["grid","Electricity flows","energy"],["air","Air traffic","oslo-flights"],["sea","Ship positions","baltic-ships"]]){
      LIBRARY.push({id,title,kicker:"MAP",feeds:[feed],cards:["netStat","netRows"]});
    }
    LIBRARY.find(s=>s.id==="launches").feeds.push("launch-schedule","launch-plans");
    LIBRARY.push({id:"industry",kicker:"INDUSTRY",title:"Industry benchmarks",feeds:["industry","segments"],cards:["industryBoard"]});
    LIBRARY.push({id:"leaders",kicker:"MARKETS",title:"Companies to watch",feeds:["cboe","listings"],cards:["leadersBoard"]});
    LIBRARY.push({id:"forecast",kicker:"WEATHER",title:"City forecasts",feeds:["city-forecast","energy"],cards:["forecastBoard"]});
    LIBRARY.push({id:"weather",kicker:"WEATHER",title:"US weather watch",feeds:["us-weather"],cards:["weatherBoard"]});
    LIBRARY.push({id:"brief", kicker:"WORLD", title:"World brief",
      feeds:webBrief.names.filter(n=>!n.startsWith("launch-") && !["oslo-flights","baltic-ships"].includes(n)),
      cards:["worldWire","worldFx","worldInflation","worldWeather","worldVolume"]});
  }
  // A preset orders existing scenes only. Pinning a scene keeps the original controls.
  const order = [...new Set((P.get("program") || "").split(","))];
  const selection = order.map(id => LIBRARY.find(s => s.id === id));
  const SCENES = !P.has("scene") && selection.every(Boolean) ? selection : LIBRARY;
  const DWELL = Math.max(8, Math.min(300, Number(P.get("dwell")) || 20)) * 1000;
  const STILL = P.get("motion") === "0" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const PIN = SCENES.findIndex(s => s.id === P.get("scene"));
  const OBS = P.get("obs") === "1", FIXED = OBS || P.get("layout") === "fixed";
  if (OBS) document.body.classList.add("obs");
  document.body.dataset.layout = document.documentElement.dataset.layout = FIXED ? "fixed" : "fluid";
  if (STILL) document.body.classList.add("still");
  const E = "https://energy.nordl.dev/data/", S = "https://stocks.nordl.dev/data/";
  const FEEDS = {energy: E + "energy.json", fingrid: E + "fingrid-v1.json", fingrid2: E + "fingrid-v2.json", econ: S + "economic-feeds.json", cboe: S + "cboe-eod-closes-v1.json", listings: S + "listing-coverage-v1.json"};
  if(webBrief)Object.assign(FEEDS,{usgrid:E+"us-grid-v1.json",industry:E+"economics-v1.json",segments:S+"company-economic-segments-v1.json"});
  const data = {}, meta = {};
  const stamp = t => typeof t === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(t) &&
    Number.isFinite(Date.parse(t)) && Date.parse(t) <= Date.now() + 60000;
  function status() {
    const state = {...meta, ...window.NordlLayers?.meta, ...webBrief?.meta};
    return SCENES.map(({id, cards, feeds}) => ({id, cards: [...cards],
      feeds: Object.fromEntries(feeds.map(k => [k, !state[k] ? "loading" : state[k].ok ?
        (state[k].carried ? "retained" : "loaded") : (data[k] || window.NordlLayers?.feeds[k] || webBrief?.feeds[k]) ? "retained" : "unavailable"]))}));
  }
  const NS = "http://www.w3.org/2000/svg";

  /* ---------- helpers ---------- */
  const fin = v => typeof v === "number" && Number.isFinite(v);
  const fmt = (v, d = 1) => fin(v) ? v.toLocaleString("en-GB", {minimumFractionDigits: d, maximumFractionDigits: d}) : "—";
  const sign = (v, d = 2) => fin(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), d) : "—";
  const cls = v => !fin(v) || v === 0 ? "" : v > 0 ? "up" : "down";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const hhmm = d => d.toISOString().slice(11, 16);
  const minutes = t => (Date.now() - t.getTime()) / 6e4;
  function ago(t) { const m = minutes(t); return m < 1 ? "just now" : m < 90 ? Math.round(m) + " min ago" : m < 48 * 60 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; }
  function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function freshness(node, kind, time, maxMin, label, retained = false) {
    if (!node) return;
    node.className = "fresh";
    if (!time || isNaN(time)) { node.classList.add("na"); node.textContent = "Unavailable"; return; }
    if (kind === "live") {
      const ok = !retained && minutes(time) >= -1 && minutes(time) <= maxMin;
      node.classList.add(ok ? "live" : "stale");
      node.textContent = (retained ? "Retained · " : ok ? "Live · " : "Stale · ") + ago(time);
    } else { node.classList.add("daily"); node.textContent = label; }
  }
  // Data card (kit v2): every top card gets a Data button that opens the shared data drawer with source,
  // terms, the seven register permissions, archive and lineage. Hidden in ?obs=1 so the broadcast stays clean.
  function addData(node, spec) {
    if (!node || !window.NordlCards) return;
    const button = NordlCards.dataButton(spec, {sourcesUrl: "/kit/v2/sources.json", className: "lv-data"});
    button.setAttribute("aria-label", "Data for " + spec.label);
    node.appendChild(button);
  }
  function isoWeekEnd(year, week) { const j = new Date(Date.UTC(year, 0, 4)), d = (j.getUTCDay() + 6) % 7; j.setUTCDate(j.getUTCDate() - d + (week - 1) * 7 + 6); j.setUTCHours(12); return j.toISOString(); }
  const ENERGY_PIPE = "Nordl Energy collector every 30 minutes, energy.json snapshot";
  function unavailable(node, what) { node.innerHTML = '<h2>' + esc(what) + '</h2><p class="muted">Unavailable right now. The source did not load; nothing is shown in its place.</p>'; }

  /* ---------- data ---------- */
  function validateFeed(k, next, prior=data[k]) {
    if(k==="industry"){
      if(!stamp(next.generated_at)||Date.parse(next.generated_at)<Date.parse(data.industry?.generated_at))throw Error("Invalid industry timestamp");
      const models=NordlIndustry.models(next);
      for(const row of models){
        const prior=data.industry?.overview.models.find(m=>m.model_id===row.id);
        if(row.l.period<prior?.latest?.period)throw Error("Regressed industry period");
      }
      return;
    }
    if(k==="segments"){
      if(next.schema!=="nordl.stockwatch.company-economic-segments.v1"||!dayKey(next.generated)||
        next.generated<data.segments?.generated||!next.companies||Array.isArray(next.companies))
        throw Error("Invalid company mappings");
      return;
    }
    if(k==="usgrid"){
      const day=Date.parse(next.date+"T00:00:00Z");
      const codes=new Set(["CISO","ERCO","NYIS","PJM","ISNE","MISO","SWPP"]);
      if(next.schemaVersion!==1||!next.source?.includes("EIA-930")||!stamp(next.retrievedAt)||
        !Number.isFinite(day)||day+86400000>Date.now()||next.date<data.usgrid?.date||
        Date.parse(next.retrievedAt)<Date.parse(data.usgrid?.retrievedAt))throw Error("Invalid US grid date");
      for(const row of next.authorities.filter(a=>a.coreMarket)){
        const end=Date.parse(row.peakHourEndingUtc);
        if(!codes.delete(row.code)||row.date!==next.date||row.hours!==24||!(end>day&&end<=day+86400000)||
          !fin(row.peakDemandMW)||row.peakDemandMW<=0||row.peakDemandMW>1000000)throw Error("Invalid regional peak");
      }
      if(codes.size)throw Error("Incomplete US grid day");
      return;
    }
    if (k === "cboe") {
      if (!closingRows(next).length || next.session < data.cboe?.session ||
          (next.session === data.cboe?.session && Date.parse(next.generated) < Date.parse(data.cboe.generated)))
        throw Error("Missing or regressed Cboe session");
      return;
    }
    const time = k === "fingrid2" ? "knownAt" : "generated";
    if (!stamp(next?.[time]) || Date.parse(next[time]) < Date.parse(prior?.[time]))
      throw Error("Invalid or regressed snapshot");
    if (k === "listings") {
      if (!Array.isArray(next.records) || !next.records.length ||
          next.records.some(r => !r?.id || !r.name) || new Set(next.records.map(r => r.id)).size !== next.records.length)
        throw Error("Missing or duplicate listing identities");
    } else if (k === "energy") {
      if (!Array.isArray(next.zones) || next.zones.some(z => !z?.zone) || !next.zones.some(z => z.zone === "NO1") ||
          !fin(next.grid?.generation) || next.grid.renewableShare < 0 || next.grid.renewableShare > 100 ||
          !stamp(next.grid?.checkedAt) || !fin(next.grid.renewableShare) || !fin(next.grid.mix?.consumption) ||
          Date.parse(next.grid.checkedAt) < Date.parse(data.energy?.grid?.checkedAt))
        throw Error("Invalid grid snapshot");
    } else if (k === "econ") {
      if (!Array.isArray(next.series) || next.sources?.eia?.status !== "ok") throw Error("Missing EIA update");
      for (const [key] of COMMOD) {
        const matches = next.series.filter(s => s?.key === key);
        const series = matches[0], before = prior?.series.find(s => s.key === key);
        if (matches.length !== 1 || !dayKey(series.period) || !fin(series.value) || !series.unit ||
            series.period < before?.period || (before && series.unit !== before.unit) ||
            !Array.isArray(series.history) || !series.history.some(x => x?.date === series.period && x.value === series.value) ||
            series.history.some(x=>!x||x.date>series.period||(x.date===series.period&&x.value!==series.value)))
          throw Error("Invalid or regressed EIA series");
      }
    } else {
      const pack = finData(k, next);
      if (!pack || (data[k] && (pack.end < finData(k, data[k]).end || pack.paired < finData(k, data[k]).paired))) throw Error("Invalid or regressed Fingrid snapshot");
    }
  }
  async function load(k) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    try {
      if(k==="econ"&&webBrief){
        const results=await Promise.allSettled([FEEDS.econ,E+"economic-reference-v1.json"].map(async(url,i)=>{
          const response=await fetch(url,{cache:"no-cache",signal:ctl.signal});
          if(!response.ok)throw Error("Unavailable EIA view");
          let doc=await response.json();
          if(i)doc={...NordlIndustry.fuel(doc),sources:{eia:{status:"ok"}}};
          validateFeed("econ",doc,null);
          for(const [key] of COMMOD){
            const unit=key==="eia:RNGWHHD"?"USD/MMBtu":key==="eia:RBRTE"||key==="eia:RWTC"?"USD/barrel":"USD/gallon";
            if(doc.series.find(row=>row.key===key).unit!==unit)throw Error("EIA unit mismatch");
          }
          return doc;
        }));
        const current=NordlIndustry.reconcile(results[0].value,results[1].value,data.econ);
        if(!current)throw Error("No valid EIA view");
        const carried=current.series.some(row=>data.econ?.series.includes(row));
        data.econ=current;
        meta.econ={ok:!carried,at:new Date()};
        return;
      }
      const r = await fetch(FEEDS[k], {cache: "no-cache", signal: ctl.signal});
      if (!r.ok) throw new Error("HTTP " + r.status);
      const next = await r.json();
      // Revoked authorization is never an outage fallback.
      if (k === "fingrid2" && next?.publicAuthorized === false) delete data[k];
      validateFeed(k, next);
      data[k] = next; meta[k] = {ok: true, at: new Date()};
    } catch (e) { meta[k] = Object.assign({}, meta[k], {ok: false, error: String(e && e.message || e)}); }
    finally { clearTimeout(timer); }
  }
  // Each feed renders as soon as it arrives; a slow or failed feed holds up nothing else.
  const RENDERS = {industry:()=>[renderIndustry],segments:()=>[renderIndustry],usgrid:()=>[], energy: () => [renderEnergy], fingrid: () => [renderFinland], fingrid2: () => [renderFinland],
    econ: () => [renderCommodities], cboe: () => [renderMarkets, renderEarthPanel], listings: () => [renderMarkets, renderEarthPanel]};
  let crawlTimer = 0, lastRefresh = 0, pending;
  function crawlSoon() { clearTimeout(crawlTimer); crawlTimer = setTimeout(() => { try { renderCrawl(); } catch (e) { console.error(e); } }, 400); }
  function run(fs) { for (const f of fs) { try { f(); } catch (e) { console.error(e); } } }
  function refresh() {
    if (pending) return pending;
    lastRefresh = Date.now();
    const jobs = Object.keys(FEEDS).map(k => load(k).then(() => {
      if(k==="industry"||k==="segments")meta[k].cycle=lastRefresh;
      run(RENDERS[k]()); crawlSoon();
    }));
    if (window.NordlLayers) jobs.push(NordlLayers.refresh(crawlSoon));
    if (webBrief) jobs.push(webBrief.refresh().then(()=>{ if(!report) reports?.wire(webBrief,paused); crawlSoon(); }));
    pending = Promise.all(jobs).finally(() => { pending = null; });
    return pending;
  }
  // Until a feed arrives its card says it is loading (never an empty box, never a guessed value).
  function loading(id, title) { const n = $(id); if (n && !n.innerHTML.trim()) n.innerHTML = "<h2>" + esc(title) + '</h2><p class="muted">Loading…</p>'; }
  [["gRenew", "Renewable share"], ["gRes", "Norway reservoirs"], ["gFin", "Finland self-supply"], ["gPrice", "Oslo price now"],
    ["mHero", "European companies"], ["mBreadth", "Breadth"]].forEach(a => loading(a[0], a[1]));
  if ($("commod") && !$("commod").innerHTML.trim()) $("commod").innerHTML = '<div class="card"><h2>EIA prices</h2><p class="muted">Loading…</p></div>';

  /* ---------- stars ---------- */
  (function stars() {
    const c = $("stars").getContext("2d"); let s = 20261213;
    const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 900; i++) {
      const r = rnd() < 0.94 ? rnd() * 0.9 + 0.2 : rnd() * 1.4 + 0.8;
      c.fillStyle = "rgba(220,232,255," + (0.15 + rnd() * 0.6).toFixed(2) + ")";
      c.beginPath(); c.arc(rnd() * 1920, rnd() * 1080, r, 0, 7); c.fill();
    }
  })();

  /* ---------- earth ---------- */
  const EXCHANGES = {
    "Oslo": [59.91, 10.75], "Stockholm": [59.33, 18.07], "Copenhagen": [55.68, 12.57], "Helsinki": [60.17, 24.94],
    "Amsterdam": [52.37, 4.90], "Brussels": [50.85, 4.35], "Paris": [48.86, 2.35], "LSE": [51.51, -0.09],
    "Milan": [45.46, 9.19], "MCE": [40.42, -3.70], "Irish": [53.35, -6.26], "Lisbon": [38.72, -9.14],
    "XETRA": [50.11, 8.68], "Frankfurt": [50.11, 8.68], "NasdaqGS": [40.76, -73.98], "NYSE": [40.71, -74.01],
    "HKSE": [22.28, 114.16], "KSE": [37.52, 126.93], "NSE": [19.06, 72.86], "Tokyo": [35.68, 139.77],
    "SIX Swiss": [47.37, 8.54], "Vienna": [48.21, 16.37]
  };
  const NAMES = {"SIX Swiss": "Zurich", LSE: "London", MCE: "Madrid", Irish: "Dublin", XETRA: "Frankfurt", NasdaqGS: "New York (Nasdaq)", NYSE: "New York (NYSE)", HKSE: "Hong Kong", KSE: "Seoul", NSE: "Mumbai"};
  // OBS keeps the broadcast settings (full quality, 1920x1080 canvas); ordinary pages get the GPU-aware tier.
  let tier = window.NordlEarth ? (OBS ? NordlEarth.tiers[P.get("quality")] || NordlEarth.tiers.high : NordlEarth.quality(P.get("quality"))) : null;
  let earth = null, exchangeMarks = [];
  try {
    earth = window.NordlEarth && NordlEarth.create($("earth"), Object.assign({day: "day.webp", night: "night.webp", tier, lon: 8, lat: 24, force2d: P.get("globe") === "2d"},
      window.NordlProgramme ? {scale:.41,x:.283,y:.51} : FIXED ? {scale: 0.43, x: 0.38, y: 0.54} : {scale: 0.45, x: 0.5, y: 0.5, atmosphere:true}));
  } catch (e) { console.error(e); earth = null; }   // the scene still shows its panels without a globe
  if (window.NordlLayers && NordlLayers.setQuality) NordlLayers.setQuality(tier);
  const globeBox = $("globeBox");
  let globeVisible = true;
  function sizeGlobe() {
    if (FIXED || !earth || !globeBox) return;
    const r = globeBox.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
    const ratio = Math.min(window.devicePixelRatio || 1, tier.maxRatio);
    earth.resize(r.width, r.height, ratio);
    const fx = $("earthFx"); if (fx) { fx.width = earth.canvas.width; fx.height = earth.canvas.height; }
    for (const m of exchangeMarks) m.w = 0;
  }
  if (!FIXED && globeBox) {
    if (window.ResizeObserver) new ResizeObserver(sizeGlobe).observe(globeBox); else addEventListener("resize", sizeGlobe);
    if (window.IntersectionObserver) new IntersectionObserver(es => { globeVisible = es[es.length - 1].isIntersecting; }).observe(globeBox);
    sizeGlobe();
  }
  const VENUE_KEY = {London: "LSE"};
  function dayKey(s) {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0,10) === s && s <= new Date().toISOString().slice(0,10);
  }
  function closingRows(cb) {
    if (cb?.source !== "Cboe Europe" || !dayKey(cb.session) || !Array.isArray(cb.rows) ||
        !stamp(cb.generated) || cb.generated.slice(0,10) <= cb.session || cb.session >= new Date().toISOString().slice(0,10)) return [];
    const seen = new Set();
    for (const r of cb.rows) {
      if (!r || r.date !== cb.session || !r.listingId || !r.mic || !/^[A-Z]{3}$/.test(r.currency) ||
          !fin(r.close) || r.close <= 0 || seen.has(r.listingId)) return [];
      seen.add(r.listingId);
    }
    if (cb.coverage?.listings != null && cb.coverage.listings !== cb.rows.length) return [];
    const rows = cb.rows.filter(r => dayKey(r.previous?.date) && (!r.previous.currency || r.previous.currency === r.currency) && r.previous.date < r.date &&
      fin(r.previous.close) && r.previous.close>0 && fin(r.changePct) &&
      Math.abs((r.close/r.previous.close-1)*100-r.changePct)<0.011);
    if (cb.coverage?.withChange != null && cb.coverage.withChange !== rows.length) return [];
    return rows.length === cb.rows.filter(r => r.previous != null || r.changePct != null).length ? rows : [];
  }
  function market() {
    const cb = data.cboe, reg = data.listings;
    if (!cb || !reg) return null;
    const by = new Map(reg.records.filter(r=>r?.id && r.name).map(r => [r.id, r]));
    const companies = [];
    for (const r of closingRows(cb)) {
      const l = by.get(r.listingId);
      if (!l || (l.mic && l.mic !== r.mic)) continue;
      companies.push({listingId:r.listingId,name: l.name, exchange: VENUE_KEY[l.venue] || l.venue, sector: l.sector || "Other",
        changePct:r.changePct, close:r.close, previous:r.previous, currency:r.currency, date:r.date});
    }
    const mean = companies.length ? companies.reduce((a, c) => a + c.changePct, 0) / companies.length : null;
    const dates = new Set(companies.map(c=>c.previous.date));
    return {companies, mean, total: cb.rows.length, date: cb.session, prevDate: dates.size===1 ? [...dates][0] : "prior dates vary",
      retained:!meta.cboe?.ok || !meta.listings?.ok, generated: cb.generated, checkedAt: cb.checkedAt};
  }
  function exchangeMoves() {
    const by = Object.create(null), mk = market();
    for (const c of (mk && mk.companies) || []) {
      (by[c.exchange] = by[c.exchange] || []).push(c.changePct);
    }
    return Object.entries(by).map(([ex, v]) => ({ex, name: NAMES[ex] || ex, n: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length, at: EXCHANGES[ex]}))
      .sort((a, b) => b.n - a.n);
  }
  function renderEarthPanel() {
    const list = exchangeMoves(), host = $("earthMarks");
    host.innerHTML = ""; exchangeMarks = [];
    for (const m of list) {
      if (!m.at) continue;
      const d = document.createElement("div"); d.className = "mk " + cls(m.avg);
      d.innerHTML = "<i></i><b>" + esc(m.name) + "</b><span>" + sign(m.avg) + "%</span>";
      host.appendChild(d); exchangeMarks.push({d, at: m.at});
    }
    if(grouped)NordlGlobal.marks(host,exchangeMarks);
    const mk = market(), date = mk && mk.date;
    $("exNote").textContent = list.length ? "Average move on Cboe Europe · " + (mk.retained ? "retained " : "end of day ") + (date || "unknown") + "." : "Exchange moves unavailable right now.";
    const totals=new Map(),registry=new Map((data.listings?.records||[]).map(r=>[r.id,r]));
    for(const row of data.cboe?.rows||[]){
      const l=registry.get(row.listingId);
      if(!l||(l.mic&&l.mic!==row.mic))continue;
      const k=VENUE_KEY[l.venue]||l.venue;
      totals.set(k,(totals.get(k)||0)+1);
    }
    if(!FIXED && list.length)$("exNote").textContent+=" Comparable / available closes by listing market.";
    $("exList").innerHTML = list.map(m => "<li><span>" + esc(m.name) + '</span><span class="' + cls(m.avg) + '">' + sign(m.avg) + '%</span><span class="n">' + m.n + (FIXED?"":"/"+(totals.get(m.ex)||m.n)) + "</span></li>").join("");
    if (earth && earth.night === "unavailable" && earth.kind !== "none") $("earthSrc").textContent = "Imagery: NASA Blue Marble (day). Night lights did not load; the night side is shown dimmed. Historical imagery, not a live picture.";
  }
  function sunText(now) {
    const s = NordlEarth.subsolar(now), la = s.lat * 180 / Math.PI, lo = s.lon * 180 / Math.PI;
    $("sunLine").textContent = "Sun overhead at " + fmt(Math.abs(la), 1) + "°" + (la >= 0 ? "N" : "S") + ", " + fmt(Math.abs(lo), 1) + "°" + (lo >= 0 ? "E" : "W");
    const t = z => now.toLocaleTimeString("en-GB", {timeZone: z, hour: "2-digit", minute: "2-digit"});
    $("sunNote").textContent = "Oslo " + t("Europe/Oslo") + " · London " + t("Europe/London") + " · New York " + t("America/New_York") + " · Tokyo " + t("Asia/Tokyo");
  }
  function drawEarth(now, dt) {
    if (!earth) return;
    if((TV||window.NordlProgramme)&&!STILL&&!paused){
      const t=Math.max(0,Math.min(1,(performance.now()-started)/7200));
      earth.opts.scale=.35+.10*t*t*(3-2*t);
    }
    const region=window.NordlProgramme?.focus();
    if(region){
      const blend=STILL?1:1-Math.exp(-dt/620);
      earth.lon+=(((region.lon-earth.lon)%360+540)%360-180)*blend;
      earth.lat+=(region.lat-earth.lat)*blend;
    }else if (!STILL) earth.lon += dt * 0.004;   // 4° per second
    earth.draw(now);
    if(window.NordlProgramme){
      const lock=region&&earth.ready&&earth.project(region.lat,region.lon);
      $("onAir4").classList.toggle("atEpicentre",!!lock&&lock.z>.99998);
      return;
    }
    const k = earth.pxScale || 1;
    if (window.NordlLayers) { try { NordlLayers.draw(earth, now); } catch (e) { console.error(e); } }
    if(grouped)NordlNetworks.overview(earth,now);
    const kept = [], edge = earth.canvas.width / k;
    for (const m of exchangeMarks) {
      const p = earth.project(m.at[0], m.at[1]);
      if (!p) { m.d.style.opacity = 0; continue; }
      m.d.style.opacity = Math.min(1, (p.z - 0.08) * 4).toFixed(2);
      const x = p.x / k, y = p.y / k;
      m.d.style.left = x + "px"; m.d.style.top = y + "px";
      if (!m.w) m.w = m.d.offsetWidth || 160;
      const box = [x - 8, y - 13, x + m.w, y + 13];
      const hit = box[2] > edge || kept.some(k => box[0] < k[2] && k[0] < box[2] && box[1] < k[3] && k[1] < box[3]);
      m.d.classList.toggle("dot-only", hit);
      if (!hit) kept.push(box);
    }
  }

  /* ---------- energy ---------- */
  function gauge(node, o) {
    const cx = 145, cy = 140, r = 112, a0 = 210, sweep = 240;
    const pt = a => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)];
    const arc = f => { const a = a0 - sweep * Math.max(0, Math.min(1, f)), p0 = pt(a0), p1 = pt(a); return "M" + p0[0].toFixed(1) + " " + p0[1].toFixed(1) + " A" + r + " " + r + " 0 " + (sweep * f > 180 ? 1 : 0) + " 1 " + p1[0].toFixed(1) + " " + p1[1].toFixed(1); };
    let marker = "";
    if (fin(o.marker)) { const a = a0 - sweep * o.marker, p = pt(a), q = [cx + (r + 18) * Math.cos(a * Math.PI / 180), cy - (r + 18) * Math.sin(a * Math.PI / 180)];
      marker = '<line x1="' + p[0].toFixed(1) + '" y1="' + p[1].toFixed(1) + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) + '" stroke="#eaf2ff" stroke-width="3" stroke-linecap="round"/>'; }
    node.innerHTML = "<h2>" + esc(o.title) + ' <span class="fresh"></span></h2>' +
      '<svg viewBox="0 0 290 215" aria-hidden="true"><path d="' + arc(1) + '" stroke="#ffffff14" stroke-width="20" fill="none" stroke-linecap="round"/>' +
      '<path d="' + arc(o.frac) + '" stroke="' + o.color + '" stroke-width="20" fill="none" stroke-linecap="round" style="filter:drop-shadow(0 0 10px ' + o.color + '66)"/>' + marker + "</svg>" +
      '<div class="g-val' + (o.unitBelow ? " below" : "") + '">' + o.value + "<small>" + esc(o.unit) + "</small></div>" +
      '<div class="g-sub">' + o.sub.map(s => "<span>" + esc(s[0]) + " <b>" + s[1] + "</b></span>").join("") + "</div>" +
      '<div class="g-note">' + esc(o.note) + "</div>";
    return node.querySelector(".fresh");
  }
  function priceNow(zone, now) {
    const hours = [];
    for (const t of [zone?.today,zone?.tomorrow]) {
      if (!Array.isArray(t?.hourStartsUtc) || !Array.isArray(t.local) || t.local.length!==t.hourStartsUtc.length) continue;
      t.hourStartsUtc.forEach((s,i)=>{
        const from = new Date(s);
        if (fin(t.local[i]) && fin(from.getTime())) hours.push({v:t.local[i],from,to:new Date(+from+3600e3),min:t.min,max:t.max,day:t});
      });
    }
    const active=hours.filter(x=>now>=x.from && now<x.to);
    if(active.length!==1)return null;
    const p=active[0], prior=hours.filter(x=>+x.to===+p.from);
    return {...p,missingPrior:prior.length===0 && p.day===zone.today && +p.from===Date.parse(p.day.hourStartsUtc[0]),
      previous:prior.length===1?prior[0].v:null};
  }
  // Only keep the previous NO1 interval in this tab. The public file
  // drops yesterday at midnight, including during a running programme.
  let lastOslo;
  function osloPrice(zone, now) {
    const current = priceNow(zone, now);
    if (!webBrief) return current;
    if (!current || zone.zone !== "NO1" || zone.currency !== "NOK") { lastOslo = null; return null; }
    const source = JSON.stringify([zone.zone, zone.currency, zone.displaySource, zone.termsUrl, zone.reuseStatus]);
    const start = +current.from;
    if (!lastOslo || lastOslo.source !== source || lastOslo.start !== start) {
      const prior = lastOslo?.source === source && lastOslo.start === start - 3600e3 ? lastOslo.v : null;
      lastOslo = {source, start, prior};
    }
    lastOslo.v = current.v;
    if (fin(current.previous)) lastOslo.prior = current.previous;
    if (current.missingPrior && fin(lastOslo.prior) && zone.displaySource) {
      return {...current, previous:lastOslo.prior, carried:true};
    }
    return current;
  }
  // Denmark's generation and use come from Energinet, every other country's from Statnett (energy.json, grid.denmark).
  // Cross-border flows are Statnett's alone.
  const gridCredit = (g, long) => (long ? "Statnett driftsdata" : "Statnett") + (g?.denmark && g.byCountry?.DK ? long ? ", Denmark from Energinet" : " + Energinet" : "");
  function renderEnergy() {
    const e = data.energy, now = new Date();
    if (!e) { ["gRenew", "gRes", "gPrice"].forEach(id => unavailable($(id), "Unavailable")); }
    else {
      const g = e.grid || {}, mix = g.mix || {}, checked = g.checkedAt ? new Date(g.checkedAt) : null;
      if (fin(g.renewableShare)) {
        const f = gauge($("gRenew"), {title: "Renewable share", value: fmt(g.renewableShare, 1), unit: "%", frac: g.renewableShare / 100, color: "var(--green)",
          sub: [["Generation", fmt(g.generation / 1000, 1) + " GW"], ["Use", fmt(mix.consumption / 1000, 1) + " GW"]], note: "Nordic and Baltic · " + gridCredit(g, true) + " · " + (checked ? hhmm(checked) + " UTC" : "time unknown")});
        freshness(f, "live", checked, 90, null, !meta.energy?.ok);
        addData($("gRenew"), {label: "Renewable share (Nordic and Baltic)", value: g.renewableShare, unit: "%", digits: 1, observedAt: g.checkedAt, collectedAt: e.generated,
          fresh: {freshHours: 1.5, oldHours: 6}, data: {sourceId: "EN-STATNETT", source: gridCredit(g, true), sourceUrl: "https://www.statnett.no/en/for-stakeholders-in-the-power-industry/data-from-the-power-system/",
            object: {type: "power system", name: "Nordic and Baltic"}, note: "Share of current generation from hydro, wind and other renewables, computed by Nordl from the generation mix." + (g.denmark ? " Denmark: Energinet, Energi Data Service (PowerSystemRightNow), energidataservice.dk." : ""),
            lineage: ["Statnett driftsdata: generation by type per country", ...(g.denmark ? ["Energinet: generation and use in Denmark"] : []), ENERGY_PIPE, "Renewable share computed from the mix", "This card"]}});
      } else unavailable($("gRenew"), "Renewable share");
      const res = e.reservoirs || {}, zs = Object.values(res.zones || {}).filter(z => fin(z.normal) && fin(z.capacityTwh));
      const normal = zs.length ? zs.reduce((a, z) => a + z.normal * z.capacityTwh, 0) / zs.reduce((a, z) => a + z.capacityTwh, 0) : null;
      if (res.national && fin(res.national.fill)) {
        const f = gauge($("gRes"), {title: "Norway reservoirs", value: fmt(res.national.fill * 100, 1), unit: "%", frac: res.national.fill, marker: normal, color: "var(--hydro)",
          sub: [["Stored", fmt(res.national.twh, 1) + " TWh"], ["vs normal", fin(normal) ? sign((res.national.fill - normal) * 100, 1) + " pts" : "—"]],
          note: "NVE · week " + res.week + " " + res.year + " · white tick = capacity-weighted normal"});
        freshness(f, "daily", true, 0, (meta.energy?.ok ? "Weekly · W" : "Retained · W") + res.week);
        addData($("gRes"), {label: "Norway reservoirs, week " + res.week, value: res.national.fill * 100, unit: "% full", digits: 1, observedAt: isoWeekEnd(res.year, res.week), collectedAt: e.generated,
          fresh: {freshHours: 24 * 8, oldHours: 24 * 15}, data: {sourceId: "EN-NVE-RESERVOIR", source: "NVE reservoir statistics (magasinstatistikk)", sourceUrl: "https://www.nve.no/energi/analyser-og-statistikk/magasinstatistikk/",
            termsUrl: "https://data.norge.no/nlod/", object: {type: "country", name: "Norway"}, note: "Normal = capacity-weighted median of past years per area (the white tick).",
            lineage: ["Producers report reservoir levels weekly to NVE", "NVE weekly statistic with historical median", ENERGY_PIPE, "This card"]}});
      } else unavailable($("gRes"), "Norway reservoirs");
      const no1 = (e.zones || []).find(z => z.zone === "NO1"), p = osloPrice(no1, now);
      if (p) {
        const f = gauge($("gPrice"), {title: "Oslo price now", value: fmt(p.v, 2), unit: "NOK/kWh", unitBelow: true, frac: p.max > p.min ? (p.v - p.min) / (p.max - p.min) : 0.5, color: "var(--amber)",
          sub: [["Prev hour", webBrief && !fin(p.previous) ? "n/a" : fmt(p.previous, 2)], ["Day high", fmt(p.max, 2)]], note: "NO1 · " + hhmm(p.from) + "–" + hhmm(p.to) + " UTC · day-ahead, before grid fees and taxes · " + (no1.displaySource || "") +
            (p.carried ? " · Previous hour from this tab" : webBrief && !fin(p.previous) ? " · Previous hour unavailable" : "")});
        freshness(f, "daily", true, 0, (meta.energy?.ok ? "Day-ahead · " : "Retained · ") + p.day.date);
        addData($("gPrice"), {label: "Oslo (NO1) power price now", value: p.v, unit: no1.currency + "/kWh", digits: 2, observedAt: webBrief ? p.from.toISOString() : p.day.retrievedAt, collectedAt: p.day.retrievedAt,
          fresh: {freshHours: 2, oldHours: 26}, data: {sourceId: "EN-DA-NO-HKS", source: no1.displaySource || "hvakosterstrommen.no", sourceUrl: p.day.sourceUrl, termsUrl: "https://www.hvakosterstrommen.no/strompris-api",
            object: {type: "bidding zone", name: "NO1"}, note: "Delivery starts " + p.from.toISOString().slice(0,10) + " at " + hhmm(p.from) + "–" + hhmm(p.to) + " UTC of the day-ahead auction; before grid fees and taxes.",
            lineage: ["Nord Pool day-ahead auction", (no1.displaySource || "hvakosterstrommen.no") + " API", ENERGY_PIPE, "Current hour picked by the clock", "This card"]}});
      } else unavailable($("gPrice"), "Oslo price now");
      renderFlow(g, checked);
    }
    renderFinland();
  }
  function powerRows(host, rows, empty) {
    host.textContent = "";
    if (!rows.length) { host.textContent = empty; return; }
    const max = Math.max(1,...rows.map(r=>r[1]));
    for (const [label, mw, color, time] of rows) {
      const row = document.createElement("div");
      row.innerHTML = "<span>" + esc(label) + "</span><b>" + fmt(mw,0) + " MW</b><i></i>";
      if (time) {
        const stamp = document.createElement("small");
        stamp.textContent = new Date(time).toISOString().slice(5,16).replace("T"," ") + " UTC";
        row.append(stamp);
      }
      Object.assign(row.querySelector("i").style, {width: Math.max(0,mw/max*100) + "%", background:color});
      host.append(row);
    }
  }
  function renderFlow(g, checked) {
    const svg = $("flowSvg"); svg.innerHTML = "";
    const mix = g.mix || {};
    const src = [["hydro", "Hydro", "var(--hydro)"], ["wind", "Wind", "var(--wind)"], ["nuclear", "Nuclear", "var(--nuclear)"], ["thermal", "Thermal", "var(--thermal)"], ["other", "Other", "var(--other)"]].filter(s => fin(mix[s[0]]));
    powerRows($("flowRows"), src.length && fin(mix.consumption) ?
      [...src.map(([key,label,color])=>[label,mix[key],color]), ["Generation",g.generation,"var(--green)"], ["Consumption",mix.consumption,"var(--cyan)"]] : [], "Flow data unavailable.");
    if (!src.length || !fin(mix.consumption)) { svg.innerHTML = '<text x="20" y="40" fill="#8ea3c7" font-size="18">Flow data unavailable right now.</text>'; $("flowSrc").textContent = ""; return; }
    const maxMw = Math.max(...src.map(s => mix[s[0]]), mix.consumption);
    const w = mw => 3 + 15 * Math.sqrt(mw / maxMw);
    const dur = mw => (2.4 + 9 * (1 - mw / maxMw)).toFixed(1) + "s";
    const hub = {x: 400, y: 235, w: 150, h: 110};
    const node = (x, y, wd, label, value, color) => { const gN = el("g", {class: "node"}, svg); el("rect", {x, y, width: wd, height: 64, rx: 12}, gN); el("rect", {x, y: y + 10, width: 4, height: 44, rx: 2, fill: color, style: "stroke:none"}, gN);
      const l = el("text", {x: x + 18, y: y + 24, class: "l"}, gN); l.textContent = label.toUpperCase(); const v = el("text", {x: x + 18, y: y + 51, class: "v"}, gN); v.textContent = value; };
    const line = (x1, y1, x2, y2, mw, color) => { const d = "M" + x1 + " " + y1 + " C" + (x1 + x2) / 2 + " " + y1 + " " + (x1 + x2) / 2 + " " + y2 + " " + x2 + " " + y2;
      el("path", {d, class: "flow-line", stroke: color, "stroke-width": w(mw).toFixed(1), opacity: ".55"}, svg);
      el("path", {d, class: "flow-dash", "stroke-width": Math.max(2, w(mw) * 0.45).toFixed(1), style: "animation-duration:" + dur(mw)}, svg); };
    src.forEach((s, i) => { const y = 14 + i * 90; line(200, y + 32, hub.x, hub.y + 20 + i * 14, mix[s[0]], s[2]); });
    line(hub.x + hub.w, hub.y + hub.h / 2, 640, 150, mix.consumption, "var(--cyan)");
    src.forEach((s, i) => node(10, 14 + i * 90, 190, s[1], fmt(mix[s[0]] / 1000, 1) + " GW", s[2]));
    const gH = el("g", {class: "node"}, svg); el("rect", {x: hub.x, y: hub.y, width: hub.w, height: hub.h, rx: 16, style: "stroke:#41c8ff66"}, gH);
    const t1 = el("text", {x: hub.x + 18, y: hub.y + 34, class: "l"}, gH); t1.textContent = "GENERATION";
    const t2 = el("text", {x: hub.x + 18, y: hub.y + 72, class: "v"}, gH); t2.textContent = fmt(g.generation / 1000, 1) + " GW";
    node(640, 118, 210, "Consumption", fmt(mix.consumption / 1000, 1) + " GW", "var(--cyan)");
    const net = g.generation - mix.consumption;
    node(640, 300, 210, net < 0 ? "Net import" : "Net export", fmt(Math.abs(net) / 1000, 1) + " GW", net < 0 ? "var(--amber)" : "var(--green)");
    const n = el("text", {x: 640, y: 400, fill: "#5d7092", "font-size": "12"}, svg); n.textContent = "Generation minus consumption, 7 countries";
    $("flowSrc").textContent = gridCredit(g, true) + " · " + (checked ? "checked " + hhmm(checked) + " UTC" : "time unknown") + " · line width ∝ MW.";
    freshness($("flowFresh"), "live", checked, 90, null, !meta.energy?.ok);
  }
  /* C09: the eight-feed projection (fingrid-v2.json, public since 14 Dec 2026); fingrid-v1.json is the fallback. */
  function finData(k, doc) {
    const v2 = k === "fingrid2";
    if (doc?.provider !== "fingrid" || doc.schema_version !== (v2 ? 2 : 1)) return null;
    if (v2 && (doc.publicAuthorized !== true || !Array.isArray(doc.feeds) ||
        doc.feeds.some(f => f?.unit !== "MW" || !Array.isArray(f.points)))) return null;
    const rows = v2 ? doc.feeds.flatMap(f => f.points.map(p => ({id:String(f.datasetId), time:p?.time, value:p?.value}))) : doc.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 12000) return null;
    const times = new Map();
    for (const r of rows) {
      if (!stamp(r?.time) || (!fin(r.value) && !(v2 && r.value===null)) || (!v2 && r.unit !== "MW")) return null;
      const t = Date.parse(r.time);
      if (!times.has(t)) times.set(t, new Map());
      const slot = times.get(t);
      if (slot.has(r.id)) return null;
      slot.set(r.id, r.value);
    }
    // A self-supply ratio requires production and consumption in the same 3-minute slot.
    const end = Math.max(...[...times.keys()].filter(t=>[...times.get(t).values()].some(fin)));
    const paired = Math.max(...[...times.keys()].filter(t => fin(times.get(t).get("192")) && times.get(t).get("193") > 0));
    if (!fin(paired)) return null;
    return {v2, rows:rows.filter(r=>fin(r.value)), end, paired, pair:times.get(paired), collected:v2 ? doc.knownAt : doc.generated};
  }
  function finView() {
    const choices = ["fingrid2", "fingrid"].filter(k => data[k]).map(k => ({
      ...finData(k, data[k]), retained: !meta[k].ok
    }));
    return choices.sort((a,b) => b.paired - a.paired || Number(a.retained) - Number(b.retained))[0] || {rows: []};
  }
  const FIN_SRC = "Fingrid open data, CC BY 4.0 · 3-minute source observations · MW";
  function renderFinland() {
    const svg = $("finSvg"); svg.innerHTML = "";
    const {v2, rows, retained, pair, paired, collected} = finView();
    $("finSrc").textContent = FIN_SRC;
    powerRows($("finRows"), [], "Fingrid data unavailable.");
    if (!rows.length) { svg.innerHTML = '<text x="20" y="40" fill="#8ea3c7" font-size="18">Fingrid data unavailable right now.</text>'; unavailable($("gFin"), "Finland self-supply"); freshness($("finFresh"), "live", null); return; }
    const latest = new Date(Math.max(...rows.map(r => Date.parse(r.time))));
    const plotted = [["193", "Consumption", "var(--cyan)"], ["192", "Production", "var(--green)"], ["181", "Wind", "var(--wind)"], ["191", "Hydro", "var(--hydro)"]].concat(v2 ? [["188", "Nuclear", "var(--nuclear)"]] : []);
    // Reserve activations and tie-line updates have their own clocks. Only
    // plotted values can advance the chart, and only a pair can date the ratio.
    const ids = new Set(plotted.map(([id]) => id));
    const chartTime = webBrief ? new Date(Math.max(...rows.filter(r => ids.has(r.id) && fin(r.value)).map(r => Date.parse(r.time)))) : latest;
    const from = chartTime.getTime() - 24 * 3600e3;
    const series = plotted.map(([id, name, color]) => ({id, name, color,
      pts: rows.filter(r => r.id === id && fin(r.value) && Date.parse(r.time) >= from).map(r => [Date.parse(r.time), r.value]).sort((a, b) => a[0] - b[0])}));
    powerRows($("finRows"),series.filter(s=>s.pts.length).map(s=>{
      const [time,mw] = s.pts[s.pts.length-1];
      return [s.name,mw,s.color,time];
    }), "Fingrid data unavailable.");
    const maxV = Math.max(1, ...series.flatMap(s => s.pts.map(p => p[1]))) * 1.08;
    const X = t => 56 + (t - from) / (24 * 3600e3) * 790, Y = v => 360 - v / maxV * 320;
    const ax = el("g", {class: "axis"}, svg);
    for (let k = 0; k <= 4; k++) { const v = maxV / 4 * k; el("line", {x1: 56, x2: 846, y1: Y(v), y2: Y(v)}, ax); const t = el("text", {x: 8, y: Y(v) + 4}, ax); t.textContent = fmt(v / 1000, 0) + " GW"; }
    for (let h = 0; h <= 24; h += 6) { const t = from + h * 3600e3, tx = el("text", {x: X(t) - 18, y: 388}, ax); tx.textContent = hhmm(new Date(t)); }
    for (const s of series) {
      let d = "", prev = null;
      for (const p of s.pts) { d += (prev && p[0] - prev <= (v2?3:10) * 6e4 ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); prev = p[0]; }   // gaps stay gaps
      el("path", {d, fill: "none", stroke: s.color, "stroke-width": s.id === "193" ? 3 : 2, "stroke-linejoin": "round"}, svg);
    }
    const lg = el("g", {class: "legend"}, svg);
    const step = Math.min(160, 790 / series.length);
    series.forEach((s, i) => { el("rect", {x: 66 + i * step, y: 12, width: 14, height: 4, rx: 2, fill: s.color}, lg); const t = el("text", {x: 88 + i * step, y: 19}, lg); const last = s.pts[s.pts.length - 1]; t.textContent = s.name + (last ? " " + fmt(last[1] / 1000, 1) + " GW" : ""); });
    freshness($("finFresh"), "live", chartTime, 90, null, retained);
    const prod = pair.get("192"), use = pair.get("193"), asOf = new Date(paired);
    // Extra feeds: only a value from the newest slot (never an older value standing in for now).
    const now = id => { const r = rows.filter(x => x.id === id && fin(x.value) && Date.parse(x.time) === latest.getTime()); return r.length ? r[r.length - 1].value : null; };
    // 194: Fingrid does not state the sign; checked against production minus consumption, negative = net import.
    const net = v2 ? pair.get("194") : null, nor = v2 ? now("187") : null, peak = v2 ? now("183") : null;
    if (v2) {
      const extra = [];
      if (fin(nor)) extra.push("Finland–Norway line " + fmt(Math.abs(nor), 0) + " MW " + (nor < 0 ? "Norway → Finland" : nor > 0 ? "Finland → Norway" : ""));
      if (fin(peak) && peak >= 1) extra.push("Peak-load reserve activated " + fmt(peak, 0) + " MW (includes winter trial runs)");
      $("finSrc").textContent = FIN_SRC + (extra.length ? " · " + extra.join(" · ") : "");
    }
    if (fin(prod) && fin(use) && use > 0) {
      const fr = gauge($("gFin"), {title: "Finland self-supply", value: fmt(prod / use * 100, 0), unit: "%", frac: Math.min(1, prod / use), color: "var(--cyan)",
        sub: [["Production", fmt(prod / 1000, 1) + " GW"], ["Use", fmt(use / 1000, 1) + " GW"]], note: "Fingrid 3-minute observation · " + hhmm(asOf) + " UTC · " + (fin(net) ? "measured net " + (net < 0 ? "import " : "export ") + fmt(Math.abs(net) / 1000, 1) + " GW" : webBrief ? "net flow unavailable" : "rest is imported")});
      freshness(fr, "live", asOf, 90, null, retained || (!webBrief && paired < +latest));
      addData($("gFin"), {label: "Finland self-supply", value: prod / use * 100, unit: "%", digits: 0, observedAt: asOf.toISOString(), collectedAt: collected,
        fresh: {freshHours: 1.5, oldHours: 6}, data: {sourceId: "EN-FINGRID", source: "Fingrid open data (production 192, consumption 193)", sourceUrl: "https://data.fingrid.fi/en/datasets/192",
          termsUrl: "https://data.fingrid.fi/en/instructions", object: {type: "country grid", name: "Finland"}, note: "Production divided by consumption at the same 3-minute observation.",
          lineage: ["Fingrid open-data API, 3-minute values", "Nordl collector hourly, every revision kept; monthly archive in Cloudflare R2/D1", v2 ? "fingrid-v2 projection (last 24 h)" : "fingrid-v1 fallback", "Ratio computed in this page", "This card"]}});
    } else unavailable($("gFin"), "Finland self-supply");
  }

  /* ---------- markets ---------- */
  function renderMarkets() {
    const mk = market();
    if (!mk || !mk.companies.length) {
      unavailable($("mHero"), "European companies"); unavailable($("mBreadth"), "Breadth");
      for (const id of ["sectorSvg", "sectorList", "upList", "downList", "mSrc"]) $(id).replaceChildren();
      return;
    }
    const cs = mk.companies;
    const date = mk.date || "unknown", gen = mk.generated ? new Date(mk.generated) : null;
    $("mHero").innerHTML = '<h2>Average move <span class="fresh daily">' + (mk.retained ? 'Retained' : Date.now()-Date.parse(date)>48*36e5 ? 'Last available' : 'End of day') + ' · ' + esc(date) + '</span></h2><div class="big ' + cls(mk.mean) + '">' + sign(mk.mean) + '%</div><div class="lbl">' + cs.length + " of " + mk.total + " Cboe closes have a comparable previous close.</div>";
    // The export gives a trading day, not the timestamp of a closing trade.
    // Avoid assigning a file timestamp (or an invented midnight) to prices.
    const mkt = {sourceId: "SW-CBOE-EOD", source: "Cboe Europe end-of-day closes (CEUX order book)", sourceUrl: "https://www.cboe.com/markets/eu/equities/transparency-data/",
      termsUrl: "https://cdn.cboe.com/resources/participant_resources/Cboe_Europe_Data_Policy_August_2026.pdf", object: {type: "company set", name: cs.length + " tracked European companies"},
      note: "Cboe venue closes for the " + date + " session. " + (mk.prevDate==="prior dates vary" ? "Previous dates vary by listing" : "Compared with " + mk.prevDate) + ". The file gives no exact trade time. These are end-of-day venue prices, which can differ from official primary exchange closes.",
      lineage: ["Cboe Europe end-of-day file for the previous completed session", "Stockwatch Cboe collector (cboe-eod-closes-v1.json)", "Names, venues and sectors from the Stockwatch listing registry", "This card"]};
    addData($("mHero"), {label: "Average move, European companies", value: mk.mean, unit: "%", digits: 2, observedAt: webBrief ? undefined : mk.generated, collectedAt: mk.checkedAt,
      data: mkt});
    const up = cs.filter(c => c.changePct > 0).length, down = cs.filter(c => c.changePct < 0).length, flat = cs.length - up - down;
    $("mBreadth").innerHTML = "<h2>Breadth</h2>" + '<div class="breadth-bar"><i style="width:' + (up / cs.length * 100) + '%;background:var(--green)"></i><i style="width:' + (flat / cs.length * 100) + '%;background:#ffffff33"></i><i style="width:' + (down / cs.length * 100) + '%;background:var(--red)"></i></div>' +
      '<div class="breadth"><div><b class="up">' + up + '</b><span>rising</span></div><div><b class="muted">' + flat + '</b><span>flat</span></div><div><b class="down">' + down + "</b><span>falling</span></div></div>" +
      '<p class="src">Compared with prior Cboe closes · ' + esc(date) + ".</p>";
    addData($("mBreadth"), {label: "Breadth: rising vs falling", value: up, unit: "rising of " + cs.length, digits: 0, observedAt: webBrief ? undefined : mk.generated, collectedAt: mk.checkedAt,
      data: mkt});
    const by = Object.create(null);
    for (const c of cs) (by[c.sector] = by[c.sector] || []).push(c.changePct);
    const sec = Object.entries(by).filter(([, v]) => v.length >= 3).map(([s, v]) => [s, v.reduce((a, b) => a + b, 0) / v.length, v.length]).sort((a, b) => b[1] - a[1]);
    const rows = sec.length > 9 ? sec.slice(0, 5).concat(sec.slice(-4)) : sec;
    const svg = $("sectorSvg"); svg.innerHTML = "";
    const m = Math.max(0.5, ...rows.map(r => Math.abs(r[1]))), mid = 590, half = 244;
    // Both presentations use the same matched close pairs, scale and ordering.
    $("sectorList").innerHTML = rows.map(([name, move, count]) =>
      '<li><span>' + esc(name) + ' <small>('+count+')</small></span><b class="' + cls(move) + '">' + sign(move) +
      '%</b><i aria-hidden="true"><span class="' + cls(move) + '" style="width:' +
      (Math.abs(move)/m*50).toFixed(2) + '%"></span></i></li>').join("");
    el("line", {x1: mid, x2: mid, y1: 0, y2: 260, stroke: "#ffffff22"}, svg);
    rows.forEach((r, i) => { const y = 6 + i * 28, wd = Math.abs(r[1]) / m * half;
      const t = el("text", {x: 0, y: y + 16, fill: "#eaf2ff", "font-size": "15"}, svg); t.textContent = r[0] + " (" + r[2] + ")";
      el("rect", {x: r[1] >= 0 ? mid : mid - wd, y: y + 3, width: Math.max(2, wd), height: 18, rx: 4, fill: r[1] >= 0 ? "var(--green)" : "var(--red)", opacity: ".85"}, svg);
      const v = el("text", {x: r[1] >= 0 ? mid + wd + 8 : mid - wd - 8, y: y + 17, fill: "#8ea3c7", "font-size": "14", "text-anchor": r[1] >= 0 ? "start" : "end"}, svg); v.textContent = sign(r[1]) + "%"; });
    const money = n => n.toLocaleString("en-GB",{maximumSignificantDigits:8});
    const list = arr => arr.map((c, i) => '<li style="animation-delay:' + (i * 0.08).toFixed(2) + 's"><span>' + esc(c.name) + "<small>" + esc(c.exchange) + (mk.prevDate==="prior dates vary" ? " · prev "+esc(c.previous.date) : "") + "</small></span>" + '<span class="prior">Prev ' + money(c.previous.close) + '</span>' +
      '<span class="val">' + money(c.close) + " " + esc(c.currency) + '</span><span class="pct ' + cls(c.changePct) + '">' + sign(c.changePct) + "%</span></li>").join("");
    const sorted = cs.slice().sort((a, b) => b.changePct - a.changePct);
    $("upList").innerHTML = list(sorted.slice(0, 8).filter(c => c.changePct > 0));
    $("downList").innerHTML = list(sorted.slice(-8).reverse().filter(c => c.changePct < 0));
    $("mSrc").textContent = "Source: Cboe Europe end-of-day closes (CEUX order book), session " + date + " · " + mk.prevDate + " · Cboe's close for the listing, not the primary exchange's official close · not live quotes · file " + (gen ? gen.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "time unknown") + ".";
  }

  /* ---------- commodities ---------- */
  const COMMOD = [["eia:RBRTE", "Brent crude"], ["eia:RWTC", "WTI crude"], ["eia:RNGWHHD", "Henry Hub gas"], ["eia:EER_EPD2F_PF4_Y35NY_DPG", "Heating oil (NY Harbor)"], ["eia:EER_EPMRU_PF4_Y35NY_DPG", "Gasoline (NY Harbor)"]];
  function area(hist, big) {
    const h = hist.filter(x => fin(x.value)); if (h.length < 2) return "";
    const W = 1000, H = big ? 520 : 200, lo = Math.min(...h.map(x => x.value)), hi = Math.max(...h.map(x => x.value)), sp = hi - lo || 1;
    const pts = h.map((x, i) => [i / (h.length - 1) * W, H - 14 - (x.value - lo) / sp * (H - 40)]);
    const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
    const id = "g" + Math.random().toString(36).slice(2, 8);
    return '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7bff" stop-opacity=".55"/><stop offset="1" stop-color="#2f7bff" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + "L" + W + " " + H + "L0 " + H + 'Z" fill="url(#' + id + ')"/><path d="' + line + '" fill="none" stroke="#41c8ff" stroke-width="' + (big ? 3 : 2.5) + '" vector-effect="non-scaling-stroke"/></svg>';
  }
  // Reuse Live's data, validated previous bars and area chart. The only
  // inputs are public projections. Never infer exposure from geography.
  const namedIssuers=["ASML","Vestas","Airbus","Equinor","Novo Nordisk","Nokia","Yara International",
    "Schneider Electric","Siemens Energy","Ørsted","AstraZeneca","Deutsche Telekom","Volkswagen","Stellantis"];
  // Context for a reported market, never a claim that a story changed company earnings.
  function oilExposure(){
    if(!NordlIndustry.currentMapping(data,meta))return [];
    try{
      const model=NordlIndustry.models(data.industry).find(x=>x.id==="upstream.benchmark_revenue"&&x.fresh);
      if(!model||Date.now()-Date.parse(model.l.period+"-01")>75*86400000)return [];
      return NordlIndustry.linked(model,data.industry.overview,data.segments)
        .slice(0,2).map(c=>[c.id,c.name,model.l.period]);
    }catch{return []}
  }
  function storyEvidence(host,r){
    if(!host||!webBrief)return;
    const eligible=r&&!r.old&&!r.path&&typeof r.title==="string";
    const topics=["Business","Product announcement","Market session","Business and economy","Justice","Trade","Technology"];
    const hits=eligible&&topics.includes(r.topic)?namedIssuers.filter(name=>
      new RegExp("(^|[^\\p{L}\\p{N}])"+name+"(?![\\p{L}\\p{N}])","u").test(r.title)):[];
    const fuel=eligible&&r.topic==="Oil exports"?"eia:RBRTE":"";
    const m=hits.length?market():null;
    const exposure=fuel?oilExposure():[];
    const snapshot=JSON.stringify([hits,fuel,exposure,data.industry?.generated_at,data.segments?.generated,data.listings?.generated,data.cboe?.generated,m?.retained,
      data.econ?.generated,meta.econ?.ok,meta.listings?.ok,data.econ?.series?.find(s=>s.key===fuel)?.period]);
    if(host.dataset.snapshot===snapshot)return;
    host.dataset.snapshot=snapshot;host.hidden=true;host.replaceChildren();
    for(const name of hits.slice(0,2)){
      const reg=data.listings?.records.filter(l=>l.name===name);
      if(reg?.length!==1)continue;
      const rec=reg[0],bar=m?.companies.find(c=>c.listingId===rec.id);
      const row=document.createElement("div");
      const label=document.createElement("b");
      label.textContent=name;row.append(label);
      const note=document.createElement("span");
      note.textContent=bar?(m.retained?"Retained · ":"")+"Cboe Europe · "+bar.date+" · "+fmt(bar.close,bar.close<1?4:2)+" "+bar.currency+
        " · Previous "+fmt(bar.previous.close,bar.previous.close<1?4:2)+" ("+bar.previous.date+")":
        (meta.listings?.ok?"":"Retained · ")+"Stockwatch listing · "+(rec.mic||rec.venue);
      row.append(note);host.append(row);
    }
    if(host.childElementCount){
      const label=document.createElement("small");
      label.textContent="Named in this report · Market context only";
      host.prepend(label);host.hidden=false;
    }else if(fuel){
      fuelCard(host,fuel);
      if(host.hidden||!meta.econ?.ok||!exposure.length)return;
      const note=document.createElement("small");
      note.textContent="Modelled production exposure · "+exposure[0][2]+" benchmark · Mapping dated "+data.segments.generated+" · Company impact unknown";
      host.append(note);
      const credit=document.createElement("a");
      credit.href="https://creativecommons.org/licenses/by/4.0/";
      credit.textContent="World Bank Pink Sheet · Adapted by Nordl · CC BY 4.0";
      credit.rel="noopener noreferrer";credit.target="_blank";
      for(const [id,name] of exposure){
        const link=document.createElement("a");
        link.href="https://energy.nordl.dev/?economics_company="+encodeURIComponent(id)+"#market";
        link.textContent=name+" ↗";link.rel="noopener noreferrer";link.target="_blank";
        host.append(link);
      }
      host.append(credit);
    }
  }
  function fuelCard(host,key){
    const s=data.econ?.series.find(r=>r.key===key);
    if(!s||s.unit!=="USD/barrel")return;
    const hist=s.history.filter(x=>dayKey(x.date)&&x.date<=s.period&&fin(x.value))
      .sort((a,b)=>a.date.localeCompare(b.date)).slice(-20);
    if(hist.length<2||hist.at(-1).value!==s.value||hist.at(-1).date!==s.period||
      new Set(hist.map(x=>x.date)).size!==hist.length)return;
    const name=COMMOD.find(c=>c[0]===key)?.[1];
    if(!name)return;
    const label=document.createElement("small"),caption=document.createElement("b"),chart=document.createElement("div");
    label.textContent=(!meta.econ?.ok?"Retained · ":Date.now()-Date.parse(s.period)>72*36e5?"Last available · ":"")+"EIA spot · "+s.period;
    caption.textContent=name+" · $"+fmt(s.value,2)+" per barrel";
    chart.className="contextTrend";chart.innerHTML=area(hist,false);
    chart.title=hist[0].date+" to "+s.period+" · "+hist.length+" observations";
    host.replaceChildren(label,caption,chart);host.hidden=false;
  }
  function tvEvidence(id,bulletin,front,atlas){
    const host=$("tvEvidence");
    const fuel=!bulletin&&!front&&id==="sea"&&atlas?.layer==="lanes";
    const g=!bulletin&&!front&&id==="grid"&&!atlas?data.energy?.grid:null;
    const stale=g&&(!meta.energy?.ok||minutes(new Date(g.checkedAt))>90);
    const m=!bulletin&&!front&&id==="markets"?market():null;
    const snapshot=JSON.stringify([id,fuel,g?.checkedAt,g?.renewableShare,stale,m?.date,m?.companies.length,
      m&&data.cboe?.generated,m&&data.listings?.generated,m?.retained,fuel&&data.econ?.generated,fuel&&meta.econ?.ok]);
    if(host.dataset.snapshot===snapshot)return;
    host.dataset.snapshot=snapshot;host.hidden=true;host.replaceChildren();
    if(fuel){fuelCard(host,"eia:RBRTE");return;}
    let label,caption,parts;
    if(g){
      label=(stale?"Last valid · ":"")+gridCredit(g)+" · "+new Date(g.checkedAt).toISOString().slice(0,10)+" "+new Date(g.checkedAt).toISOString().slice(11,16)+" UTC";
      caption=fmt(g.renewableShare,1)+"% renewable · Nordic & Baltic";
      parts=[g.renewableShare,100-g.renewableShare];
    }else if(m?.companies.length){
      const gain=m.companies.filter(c=>c.changePct>0).length,loss=m.companies.filter(c=>c.changePct<0).length;
      label=(m.retained?"Retained · ":"")+"Cboe Europe · "+m.date;
      caption=gain+" rose  /  "+loss+" fell";
      parts=[gain,m.companies.length-gain-loss,loss];
    }else return;
    const title=document.createElement("small"),value=document.createElement("b"),strip=document.createElement("div");
    title.textContent=label;value.textContent=caption;strip.className="contextBar";
    for(const n of parts){const bar=document.createElement("i");bar.style.flex=String(n);strip.append(bar);}
    host.replaceChildren(title,value,strip);host.hidden=false;
  }
  function renderCommodities() {
    const ec = data.econ, host = $("commod");
    if (!ec) { host.innerHTML = ""; const d = document.createElement("div"); d.className = "card"; unavailable(d, "EIA prices"); host.appendChild(d); return; }
    host.innerHTML = COMMOD.map(([key, name], i) => {
      const s = (ec.series || []).find(x => x.key === key);
      if (!s || !fin(s.value) || !dayKey(s.period)) return '<div class="card"><h2>' + esc(name) + '</h2><p class="muted">Unavailable right now.</p></div>';
      const hist = (s.history || []).filter(x => fin(x.value) && dayKey(x.date) && x.date<=s.period).sort((a,b)=>a.date.localeCompare(b.date)).slice(-260);
      const previous=hist.filter(x=>x.date<s.period).at(-1), prev=previous?.value;
      const ch = fin(prev) ? s.value - prev : null;
      const lo = Math.min(...hist.map(x => x.value)), hi = Math.max(...hist.map(x => x.value));
      const unit = String(s.unit || "").replace("USD/", "$/");
      return '<div class="card"><h2>' + esc(name) + ' <span class="fresh daily">' + (!meta.econ?.ok ? "Retained " : Date.now()-Date.parse(s.period)>72*36e5?"Last available ":"Trading day ") + esc(s.period) + '</span></h2><div class="cm-val">' + fmt(s.value, s.value < 10 ? 3 : 2) + '<span class="cm-unit">' + esc(unit) + "</span></div>" +
        '<div class="cm-chg ' + cls(ch) + '">' + sign(ch, s.value < 10 ? 3 : 2) + (previous ? " · prev " + fmt(prev, prev<10?3:2) + " (" + esc(previous.date) + ")" : " · prior unavailable") + "</div>" +
        '<div class="range"><i style="left:' + ((s.value - lo) / ((hi - lo) || 1) * 100).toFixed(1) + '%"></i></div><div class="range-lbl"><span>' + fmt(lo, 2) + "</span><span>12-month range</span><span>" + fmt(hi, 2) + "</span></div>" +
        '<div class="cm-chart">' + area(hist, i === 0) + "</div></div>";
    }).join("");
  }

  /* ---------- crawl ---------- */
  function headline() {
    if (report) return;
    const name = SCENES[idx].id;
    let lead = "";
    if (network(name)) lead="Choose a row to highlight the map";
    if (name === "world") lead = webBrief ? "Regional context · Open a source for full reporting" : "NASA EONET · Observed paths";
    if (name === "brief") {
      webBrief.renderSignals();
      lead = "World news · Official updates, markets and weather";
    }
    if (name === "earth") lead = window.NordlLayers?.quakeLead() || "";
    if (name === "launches") lead = NordlLaunches.lead();
    if (name === "energy" && data.energy) {
      const g = data.energy.grid, t = new Date(g.checkedAt);
      lead = (!meta.energy.ok ? "Retained · " : minutes(t) > 90 ? "Stale · " : "") +
        fmt(g.renewableShare,1) + "% renewable power · Nordic & Baltic · " + gridCredit(g) + " " + t.toISOString().slice(0,10) + " " + hhmm(t) + " UTC";
    }
    if (name === "markets") {
      const m = market();
      if (m?.companies.length) lead = (m.retained ? "Retained · " : "") +
        m.companies.filter(c => c.changePct > 0).length + " of " + m.companies.length +
        " comparable listings rose · Cboe Europe · " + m.date;
    }
    if(name==="forecast")lead=NordlForecast.story()?.line||"Checking city forecasts";
    if (name==="leaders"||name==="weather") lead=NordlDeskViews.story()?.line||"Waiting for a dated snapshot";
    if (name === "industry") lead=NordlIndustry.story()?.line||"Industry benchmarks · Nordl Energy";
    if (name === "commodities") {
      const s = data.econ?.series?.find(x => x.key === COMMOD[0][0]);
      if (s && fin(s.value)) lead = (!meta.econ.ok?"Retained · ":Date.now()-Date.parse(s.period)>72*36e5?"Last available · ":"") + "Brent crude " + fmt(s.value,2) + " " + s.unit + " · EIA " + s.period;
    }
    $("leadFact").textContent = lead;
  }

  let priorView, lastLaunchCheck;
  // Public civilian objects only. Never infer a trajectory from a launch pin.
  const orbitNames=["Sites","ISS","Tiangong","Hubble"];
  let orbitIndex=Math.max(0,orbitNames.findIndex(name=>name.toLowerCase()===P.get("orbit"))),orbitChoice=false;
  let orbitSample,orbitFrame="",orbitEntry=0,orbitCycle=0;
  function setOrbit(i){
    orbitIndex=i;
    $("orbitButtons").querySelectorAll("button").forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
    orbitFrame="";orbitSample=null;
  }
  if(!FIXED){
    for(const [i,name] of orbitNames.entries()){
      const b=document.createElement("button");
      b.textContent=name;b.type="button";
      b.onclick=()=>{orbitChoice=true;setOrbit(i);if(!paused)$("pause").click();drawLaunch(new Date(),0);};
      $("orbitButtons").append(b);
    }
    setOrbit(orbitIndex);
  }
  // Three editorial frames, never a simulation of launch status.
  function missionSlate(ctx,w,h,m){
    if(w<298||h<185)return;
    const compact=w<650||h<360;
    const k=compact?Math.min(.83,(w-14)/338):Math.min(1.14,w/860);
    const t=Math.max(0,performance.now()-orbitEntry);
    const dynamic=TV&&!STILL&&!paused;
    const beat=dynamic?Math.min(2,Math.floor(t/3700)):0;
    const chapter=[m.launched?"FLIGHT ARCHIVE":m.scheduled?"TARGET TIME":"MISSION PLAN","LAUNCH VEHICLE","MISSION OBJECTIVE"][beat];
    const line=[m.name,m.vehicle,m.summary][beat];
    ctx.save();ctx.translate(compact?6:20,compact?6:20);ctx.scale(k,k);
    const panel=ctx.createLinearGradient(0,0,320,0);
    panel.addColorStop(0,"#031222f5");panel.addColorStop(1,"#081e34df");
    ctx.fillStyle=panel;ctx.beginPath();ctx.roundRect(0,0,332,compact?61:104,10);ctx.fill();
    ctx.fillStyle="#60ecda";ctx.fillRect(0,8,3,compact?44:86);
    ctx.font="750 12px system-ui";ctx.fillText("0"+(beat+1)+"   /   "+chapter,18,22);
    ctx.font="bold "+(line.length>24?16:21)+"px system-ui";
    ctx.fillStyle="#f1f8ff";ctx.fillText(line,18,49,compact?290:227);
    if(!compact){
      ctx.font="600 13px system-ui";ctx.fillStyle="#bed1ea";
      ctx.fillText(beat===1?m.provider:m.region,18,73,218);
      // Original mission insignia. The arc is a badge, not a trajectory.
      ctx.save();ctx.translate(284,47);ctx.rotate(.55);
      ctx.beginPath();ctx.arc(0,0,34,0,2*Math.PI);ctx.fillStyle="#123e5b";ctx.fill();
      ctx.strokeStyle="#58bfdb";ctx.lineWidth=1.5;ctx.stroke();
      ctx.beginPath();ctx.ellipse(0,0,41,12,-.98,0,Math.PI*2);ctx.strokeStyle="#e5ba64";ctx.stroke();
      ctx.beginPath();ctx.moveTo(-6,13);ctx.quadraticCurveTo(-9,-12,0,-23);ctx.quadraticCurveTo(9,-12,6,13);
      ctx.lineTo(11,21);ctx.lineTo(0,17);ctx.lineTo(-11,21);ctx.closePath();
      ctx.fillStyle="#effbff";ctx.fill();
      ctx.beginPath();ctx.arc(0,-6,3,0,2*Math.PI);ctx.fillStyle="#117cba";ctx.fill();
      ctx.restore();
      for(let j=0;j<3;j++){
        ctx.fillStyle=j<=beat?"#71e6dc":"#35526b";ctx.fillRect(18+70*j,89,64,3);
      }
    }
    ctx.restore();
  }
  function drawOrbit(now,view){
    const c=$("orbitCanvas"),w=globeBox.clientWidth,h=globeBox.clientHeight;
    if(!w||!h)return;
    const k=Math.min(devicePixelRatio||1,2);
    if(c.width!==Math.round(w*k)||c.height!==Math.round(h*k)){c.width=Math.round(w*k);c.height=Math.round(h*k);}
    const moon=!view&&NordlLaunches.mission.lunar;
    const picture=moon?[NordlLaunches.mission.name,w,h,k,TV].join("|"):"";
    if(picture&&c.dataset.picture===picture)return;
    c.dataset.picture=picture;
    const ctx=c.getContext("2d"),project=NordlLayers.projector(earth);
    ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h);
    const dot=(p,r,color)=>{
      ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    };
    if(moon)return lunarView(ctx,w,h-(TV?18:66),NordlLaunches.mission);
    if(!view){
      for(const site of NordlLaunches.sites()){
        const p=project(...site.at);
        if(!p.front||site.region===NordlLaunches.mission.region)continue;
        dot(p,7,"#25cfff45");dot(p,3,"#a4edff");
        if(w>650&&Math.abs(p.y-h/2)>70){
          ctx.font="600 14px system-ui";ctx.fillStyle="#edfbff";ctx.shadowColor="#051428";ctx.shadowBlur=6;
          ctx.fillText(site.region.split(",")[0],p.x+9,p.y+5);
        }
      }
      missionSlate(ctx,w,h,NordlLaunches.mission);
      return;
    }
    for(const ground of [true,false]){
      let last;
      for(const point of view.pts){
        const p=project(point.lat,point.lon,ground?0:point.alt);
        if(p.behind){last=null;continue;}
        if(last){
          ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);
          ctx.lineWidth=ground?1:2.6;ctx.strokeStyle=ground?"#ecf8ff70":point.m<=0?"#29edd9":"#ffcd70";
          ctx.setLineDash(ground?[2,5]:[]);ctx.stroke();
        }
        if(!ground&&point.m%10===0)dot(p,3,"#fff");
        if(!ground&&point.m===10&&w>440&&p.x<w-88&&p.y>40&&p.y<h-70){
          ctx.save();ctx.fillStyle="#08192de6";ctx.fillRect(p.x+7,p.y-13,74,25);
          ctx.fillStyle="#ffdc8a";ctx.font="bold 14px system-ui";ctx.fillText("+10 min",p.x+14,p.y+5);ctx.restore();
        }
        last=p;
      }
    }
    const p=project(view.lat,view.lon,view.alt);
    if(p.behind)return;
    ctx.setLineDash([]);dot(p,17,"#6ae7ff3a");dot(p,9,"#092446");dot(p,5,"#f1ffff");
    // The projected velocity sets the orientation of the schematic, not spacecraft attitude.
    const ahead=project(view.pts[46].lat,view.pts[46].lon,view.pts[46].alt);
    const below=project(view.lat,view.lon,0);
    ctx.save();
    if(below.front){
      ctx.beginPath();ctx.setLineDash([2,4]);ctx.moveTo(p.x,p.y);ctx.lineTo(below.x,below.y);
      ctx.strokeStyle="#b6f3ff";ctx.lineWidth=1;ctx.stroke();ctx.setLineDash([]);
      dot(below,3,"#b6f3ff");
    }
    ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(ahead.y-p.y,ahead.x-p.x)+Math.PI/2);
    ctx.shadowColor="#63e6ff";ctx.shadowBlur=10;
    ctx.fillStyle="#d2edff";ctx.fillRect(-18,-1,36,3);ctx.fillRect(-4,-12,8,24);
    ctx.shadowBlur=0;
    for(const x of [-39,14]){
      ctx.fillStyle="#237dd6";ctx.fillRect(x,-7,25,14);ctx.strokeStyle="#bceaff";ctx.lineWidth=1;
      for(let j=0;j<5;j++)ctx.strokeRect(x+j*5,-7,5,14);
    }
    ctx.restore();
    // Inset using geographic samples at one-minute intervals around the selected instant.
    if(h>300&&w>300){
      const size=Math.min(265,w*.53),x=16,y=16;
      ctx.save();ctx.translate(x,y);
      ctx.fillStyle="#031327df";ctx.fillRect(0,0,size,75);
      ctx.fillStyle="#83ecff";ctx.fillRect(0,0,3,75);
      ctx.font="bold "+(size<220?12:15)+"px system-ui";
      ctx.fillText(orbitNames[orbitIndex].toUpperCase()+"  /  CALCULATED",12,20);
      ctx.fillStyle="#fff";ctx.font="bold "+(size<220?16:21)+"px system-ui";
      ctx.fillText(Math.round(view.alt)+" km above Earth",12,45,size-22);
      ctx.fillStyle="#b8dafa";ctx.font="12px system-ui";
      ctx.fillText("Ground track  ·  ±45 min",12,64,size-20);
      ctx.restore();
    }
  }
  function orbitView(now){
    if(TV&&!orbitChoice&&!paused&&!window.NordlVoice?.active&&performance.now()-orbitEntry>9300&&!orbitIndex)setOrbit(1+orbitCycle%3);
    const frame=orbitIndex+"|"+Math.floor(+now/1000);
    if(orbitFrame===frame)return orbitSample;
    orbitFrame=frame;
    orbitSample=orbitIndex?NordlLayers.orbit(orbitIndex-1,now):null;
    const v=orbitSample,note=$("orbitNote");
    note.hidden=!orbitIndex;
    if(orbitIndex)note.textContent=v?(v.retained?"Retained · ":"")+orbitNames[orbitIndex]+" · "+Math.round(v.alt)+" km · "+
      v.lat.toFixed(1)+"°, "+v.lon.toFixed(1)+"° · Calculated · CelesTrak epoch "+v.epoch.slice(0,16).replace("T"," ")+" UTC":
      "Orbit unavailable · Showing launch sites";
    return v;
  }
  function launchView(on) {
    if (globeBox.parentElement.classList.contains("network")){
      NordlNetworks.leave(earth);
      $("scene-earth").prepend(globeBox);
    }
    if (globeBox.parentElement.id==="scene-world") {
      NordlWorld.leave(earth);
      $("scene-earth").prepend(globeBox);
    }
    if (on) {
      if (!priorView && earth) priorView = [earth.lat, earth.lon,earth.opts.scale];
      orbitEntry=performance.now();
      if(TV){orbitChoice=false;orbitCycle++;setOrbit(0);}
      $("scene-launches").prepend(globeBox);
      globeBox.append($("launchPin"));
      NordlLaunches.enter(() => {
        if(!FIXED){orbitChoice=true;setOrbit(0);}
        if (!paused && !FIXED) $("pause").click();
        if(!TV&&!FIXED&&innerWidth>=950)$("launchCard").scrollIntoView({block:"start",behavior:"instant"});
        headline();
        if (!FIXED && innerWidth < 950) globeBox.scrollIntoView({block:"start", behavior:STILL ? "instant" : "smooth"});
      }, !paused);
      sizeGlobe();
      drawLaunch(new Date(), 0);
    } else if (globeBox.parentElement.id !== "scene-earth") {
      $("scene-launches").prepend($("launchPin"));
      $("scene-earth").prepend(globeBox);
      if (priorView) [earth.lat,earth.lon,earth.opts.scale] = priorView;
      priorView = null;
      sizeGlobe();
      drawEarth(new Date(),0);
    }
  }
  // Original schematic. Surface markings are illustrative, with no projected path.
  function lunarView(ctx,w,h,mission){
    ctx.save();
    const x=w*.5,y=h*.46,r=Math.min(w*.306,h*.30);
    ctx.fillStyle="#040e21";ctx.fillRect(0,0,w,h+66);
    for(let i=1;i<=128;i++){
      ctx.fillStyle=i%4?"#83cfff65":"#f0fcffbb";
      ctx.fillRect((i*i*23.37)%w,(i*71.73)%h,i%3?1:2,1.3);
    }
    const glow=ctx.createRadialGradient(x,y,r*.89,x,y,r*1.35);
    glow.addColorStop(0,"#7da9ec62");glow.addColorStop(1,"#122a5400");
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
    ctx.translate(x,y);
    ctx.strokeStyle="#66dbfb66";ctx.lineWidth=1;
    for(let i=0;i<60;i++){
      const a=i*Math.PI/30;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*r*1.09,Math.sin(a)*r*1.09);
      ctx.lineTo(Math.cos(a)*r*(i%5?1.105:1.15),Math.sin(a)*r*(i%5?1.105:1.15));ctx.stroke();
    }
    ctx.save();ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.clip();
    const ball=ctx.createRadialGradient(-r*.53,-r*.55,0,0,0,r*1.06);
    for(const [k,c] of [[0,"#f3f6fe"],[.56,"#c0cbdf"],[.86,"#72869f"],[1,"#263959"]])ball.addColorStop(k,c);
    ctx.fillStyle=ball;ctx.fillRect(-r,-r,r*2,r*2);
    let seed=594;
    const random=()=>((seed=seed*16807%2147483647)/2147483647);
    for(let i=0;i<340;i++){
      const a=random()*Math.PI*2,d=Math.sqrt(random()),size=(.002+Math.pow(random(),6)*.11)*r;
      ctx.save();ctx.rotate(a);ctx.translate(r*d,0);ctx.scale(Math.max(.12,Math.sqrt(1-d*d)),1);
      ctx.fillStyle="#15274029";ctx.strokeStyle="#fcffff33";
      ctx.beginPath();ctx.arc(0,0,size,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
    }
    const shade=ctx.createLinearGradient(-r,-r,r,r);
    shade.addColorStop(.38,"#00091d00");shade.addColorStop(.65,"#00091dd9");shade.addColorStop(1,"#00091dfe");
    ctx.fillStyle=shade;ctx.fillRect(-r,-r,r*2,r*2);ctx.restore();
    ctx.textAlign="center";ctx.font="700 "+Math.min(28,w/17)+"px system-ui";ctx.fillStyle="#f1fbff";
    ctx.fillText(mission.region,0,h*.411,w*.9);
    ctx.font="600 "+Math.min(16,w/30)+"px system-ui";ctx.fillStyle="#76dfef";
    ctx.fillText("MOON   /   DESTINATION ILLUSTRATION",0,h*.465,w*.9);
    ctx.restore();
  }
  function drawLaunch(now, dt) {
    const pin = $("launchPin");
    if (!earth || earth.kind === "none") { pin.hidden = true; return; }
    const view=FIXED?null:orbitView(now);
    if(!FIXED&&!view&&NordlLaunches.mission.lunar){
      pin.hidden=true;
      drawOrbit(now,null);return;
    }
    const [lat, lon] = view?[view.lat,view.lon-12]:NordlLaunches.mission.at;
    const fly=(TV||!!window.NordlProgramme)&&!STILL&&!paused;
    if(fly){
      const progress=Math.min(1,(performance.now()-orbitEntry)/5200);
      const ease=progress*progress*(3-2*progress);
      const target=view ? .39 : .49;
      earth.opts.scale+=(target-earth.opts.scale)*(1-Math.exp(-dt/950));
      if(!view&&progress<1)earth.opts.scale=.32+.17*ease;
    }
    const f = fly ? 1-Math.exp(-dt/790) : STILL || !dt ? 1 : 1 - Math.exp(-dt/310);
    earth.lon += (((lon - earth.lon) % 360 + 540) % 360 - 180) * f;
    earth.lat += (lat - earth.lat) * f;
    earth.draw(now);
    const p = earth.project(lat,lon);
    if(!FIXED)drawOrbit(now,view);
    pin.hidden = !!view || !p || p.z < .97;
    if (!pin.hidden) {
      const k = earth.pxScale || 1;
      pin.style.left = (p.x / k) + "px";
      pin.style.top = (p.y / k - (FIXED ? 92 : 0)) + "px";
    }
  }

  function generalCrawl() {
    const items = window.NordlLayers ? NordlLayers.crawl() : [];
    const ec = data.econ;
    for (const [key, name] of COMMOD) { const s = ec && (ec.series || []).find(x => x.key === key); if (s && fin(s.value)) items.push("<span><b>" + esc(name) + "</b>" + fmt(s.value, 2) + " " + esc(String(s.unit).replace("USD/", "$/")) + "<em>" + (!meta.econ?.ok?"Retained · ":Date.now()-Date.parse(s.period)>72*36e5?"Last available · ":"") + "EIA " + esc(s.period) + "</em></span>"); }
    const e = data.energy;
    if (meta.energy?.ok && e && e.grid && fin(e.grid.renewableShare) && minutes(new Date(e.grid.checkedAt)) <= 90) items.push("<span><b>Nordic renewable share</b>" + fmt(e.grid.renewableShare, 1) + "%<em>" + gridCredit(e.grid) + " " + hhmm(new Date(e.grid.checkedAt)) + " UTC</em></span>");
    if (meta.energy?.ok && fin(e?.reservoirs?.national?.fill)) items.push("<span><b>Norway reservoirs</b>" + fmt(e.reservoirs.national.fill * 100, 1) + "%<em>NVE W" + e.reservoirs.week + "</em></span>");
    for (const z of (meta.energy?.ok && e?.zones) || []) { const p = priceNow(z, new Date()); if (p) items.push("<span><b>" + esc(z.zone) + " price now</b>" + fmt(p.v, 2) + " " + esc(z.currency) + "/kWh<em>day-ahead</em></span>"); }
    const mk = market();
    const cs = ((mk && mk.companies) || []).slice().sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct)).slice(0, 12);
    for (const c of cs) items.push("<span><b>" + esc(c.name) + '</b><span class="' + cls(c.changePct) + '">' + sign(c.changePct) + "%</span><em>" + (mk.retained ? "Retained · " : "") + "Cboe close " + esc(c.date) + " · " + esc(c.close) + " " + esc(c.currency) + " · prev " + esc(c.previous.close) + "</em></span>");
    return items;
  }
  function renderCrawl() {
    headline();
    const launches = SCENES[idx].id === "launches";
    const items = launches ? [] : generalCrawl();
    if (launches) {
      for (const [name, rocket, time] of NordlLaunches.ticker())
        items.push("<span><b>" + esc(name) + "</b>" + esc(rocket) + "<em>" + esc(time) + "</em></span>");
    }
    const track = $("crawl");
    const one = items.length ? items.join("") : "<span>Data unavailable right now.</span>";
    track.innerHTML = one + one;
    track.style.animationDuration = Math.max(60, track.scrollWidth / 2 / 90) + "s";
  }

  /* ---------- rotation ---------- */
  const defaultWorld = webBrief && !P.has("program") && !P.has("scene");
  let idx = PIN >= 0 ? PIN : defaultWorld ? SCENES.findIndex(s=>s.id==="world") : 0, paused = PIN >= 0, started = performance.now(), pausedAt = 0;
  const dots = $("dots");
  // Keep the existing scene IDs, deep links, keyboard controls and custom playlists.
  const groups=[["World","earth","world","air","sea","forecast","weather","brief"],["Markets","markets","leaders"],["Energy","energy","grid","commodities","industry"],["Space","launches"]];
  const TV=webBrief && P.get("tv")==="1"&&!P.has("program")&&!P.has("scene");
  const grouped=webBrief&&!P.has("program")&&!TV;
  const sceneIndex=id=>SCENES.findIndex(s=>s.id===id);
  const byGroup=id=>groups.find(g=>g.slice(1).includes(id));
  if(grouped){
    document.body.classList.add("grouped");
    for(const g of groups){
      const b=document.createElement("button");
      b.type="button";b.textContent=g[0];b.dataset.group=g[0];
      b.onclick=()=>manual(sceneIndex(g[1]));
      $("sections").append(b);
    }
    const link=document.createElement("a");
    link.href="?tv=1";link.textContent="Watch TV";link.title="Open the TV rehearsal";
    $("sections").append(link);
    $("sections").hidden=false;
    $("dots").setAttribute("aria-label","Views in this section");
  }
  if(TV){
    document.body.classList.add("studio");
    NordlStudio.start(STILL);
    $("exitTV").hidden=false;
    $("voiceSettings").hidden=false;
  }
  function groupNav(id){
    if(!grouped)return;
    const active=byGroup(id);
    for(const button of $("sections").querySelectorAll("button"))
      button.setAttribute("aria-pressed",String(button.dataset.group===active[0]));
    for(const [i,li] of [...dots.children].entries())li.hidden=byGroup(SCENES[i].id)!==active;
    dots.hidden=active.length===2;
  }
  function overview(){
    if(!grouped||SCENES[idx].id!=="earth")return;
    const mk=market(),g=data.energy?.grid;
    const text=(id,v)=>{if($(id).textContent!==v)$(id).textContent=v;};
    const n=mk?.companies?.length;
    text("pulseMarket",n?sign(mk.mean)+"%":"—");
    text("pulseMarketNote",n?(mk.retained?"Retained · ":"")+n+" listings · "+mk.date:"Awaiting comparable closes");
    const top=(g?.flows||[]).filter(r=>fin(r.mw)&&r.mw>0).sort((a,b)=>b.mw-a.mw)[0];
    text("pulsePower",top?Math.round(top.mw).toLocaleString("en-GB")+" MW":"—");
    text("pulsePowerNote",top?top.from+" → "+top.to+" · "+g.checkedAt.slice(5,16).replace("T"," ")+" UTC":"Awaiting grid data");
    const ship=webBrief.liveShips(),west=ship.some(p=>p[3]===9);
    text("pulseSea",ship.length?ship.length+" ships":"Baltic AIS");
    text("pulseSeaNote",ship.length?(ship.some(p=>p[3]>=10)?"Sample · Last 5 min":west?"Nordic waters · Last 5 min":"Near Finland · Last 5 min"):"See grouped observations");
    const next=NordlLaunches.ticker().find(m=>m[2].includes("target"));
    text("pulseSpace",next?.[0]||"Missions");
    text("pulseSpaceNote",next?.[1]||"View launch calendar");
  }
  if(grouped){
    NordlGlobal.mount(()=>{if(!paused)$("pause").click();});
    const side=$("exList").parentNode;
    const details=(id,label,children)=>{
      const box=document.createElement("details"),summary=document.createElement("summary");
      box.id=id;summary.textContent=label;
      box.append(summary,...children);side.append(box);
      box.addEventListener("toggle",()=>{if(box.open&&!paused)$("pause").click();});
    };
    const [sky,exchanges]=side.querySelectorAll(":scope > h2");
    side.insertBefore($("eqPanel"),sky);
    side.insertBefore(exchanges,sky);
    side.insertBefore($("exNote"),sky);
    side.insertBefore($("exList"),sky);
    details("earthDetails","Natural events & daylight",[sky,$("sunLine"),$("sunNote"),$("evPanel")]);
    details("spaceDetails","Space weather",[$("swPanel")]);
    side.append($("earthSrc"));
    $("glance").hidden=false;
    $("globeTraffic").hidden=false;
    $("airCount").onclick=()=>manual(sceneIndex("air"));
    $("shipCount").onclick=()=>manual(sceneIndex("sea"));
    for(const b of $("glance").querySelectorAll("button"))b.onclick=()=>manual(sceneIndex(b.dataset.to));
  }
  const rundown=["world","earth","markets","leaders","grid","sea","launches","energy","air","forecast","weather","commodities","industry"];
  const tvOrder=["world","earth","grid","markets","leaders","sea","world","launches","air","forecast","industry","weather"];
  let tvPos=0, deferredIndustry=false;
  function renderDesk(enter=false){
    const id=$("stage").dataset.scene;
    if(id==="forecast"){
      if(!enter&&TV&&window.NordlVoice?.active)return;
      const before=NordlForecast.story();
      NordlForecast.paint(webBrief.feeds["city-forecast"],webBrief.meta["city-forecast"],data.energy,meta.energy?.ok);
      if(before!==NordlForecast.story())headline();
      return;
    }
    if(id!=="leaders"&&id!=="weather")return;
    if(!enter&&TV&&window.NordlVoice?.active)return;
    const before=NordlDeskViews.story();
    NordlDeskViews.paint({id,market:id==="leaders"?market():null,tw:webBrief.taiwan(),
      s:webBrief.feeds["us-weather"],meta:webBrief.meta["us-weather"],esc,
      advance:enter&&id==="leaders"&&!paused,pause:()=>{if(!paused)$("pause").click();},refresh:()=>renderDesk()});
    if(before!==NordlDeskViews.story())headline();
  }
  function renderIndustry(advance=false){
    if(TV&&$("stage").dataset.scene==="industry"&&window.NordlVoice?.active){
      deferredIndustry=true;
      return;
    }
    deferredIndustry=false;
    NordlIndustry.display({data,meta,area,esc,advance,pause:()=>{if(!paused)$("pause").click();}});
    if($("stage").dataset.scene==="industry")headline();
  }
  function cueLine(id){
    const band=$("tvBand"),flag=$("tvFlag");
    // Hold the lower third through speech and its short tail. A correction or
    // withdrawal invalidates a spoken report immediately, even during a zoom.
    if(!paused&&window.NordlVoice?.active&&band.dataset.scene===id){
      const {headline,title}=band.dataset;
      if(!headline||NordlWorld.newsroom().some(r=>
        r.citations.some(c=>c.url===headline)&&r.title===title&&r.meaning===$("tvWhy").textContent))return;
      window.NordlVoice.stop();
    }
    let worldLead,worldWhy,line=$("sceneTitle").textContent;
    if(id==="report")line=$("reportPlace").textContent;
    else if(id==="world")line=$("focusCopy").querySelector("strong")?.textContent||[$("focusRegion").textContent,$("focusTopic").textContent].join("   /   ");
    else if(id==="earth")line=window.NordlLayers?.quakeLead()||line;
    else if(network(id)&&$("netStat").textContent)line=$("netStat").textContent+"   /   "+$("netDetail").textContent;
    else if(id==="launches"&&$("launchName").textContent)line=$("launchName").textContent+"   /   "+$("launchTime").textContent;
    else if(id==="markets"&&$("leadFact").textContent)line=$("leadFact").textContent;
    let label=id==="report"?$("reportLabel").textContent:"NORDL   /   "+$("sceneKicker").textContent;
    if(network(id)&&NordlAtlas.view){
      label=NordlAtlas.view.title;line=NordlAtlas.view.caption;
    }else if(id==="grid"){
      const gb=webBrief.gbGrid();
      if(gb&&!gb.retained&&Math.floor((performance.now()-started)/7000)%2===1){
        label="GREAT BRITAIN   /   NESO · "+gb.from.slice(11,16)+"–"+gb.to.slice(11,16)+" UTC";
        line="Wind "+gb.mix.wind+"%   /   Gas "+gb.mix.gas+"%   /   Estimated "+gb.actual+" gCO₂/kWh";
      }
    }
    const atlas=network(id)&&NordlAtlas.view;
    if(id==="world"){
      const story=NordlWorld.story();
      if(story)[label,line,worldLead,worldWhy]=story;
    }else if(id==="sea"&&atlas?.layer==="hour"&&atlas.rows.length){
      const region=atlas.rows[0];
      label="NOAA  /  Ship observations  ·  "+atlas.when.slice(-9);
      line=!atlas.focused?
        "Ships reported weather from "+atlas.points.length+" locations worldwide.":
        region.name+" led the selected regions with "+region.value+" reporting locations.";
    }else if(id==="grid"&&atlas?.rows.length){
      const top=atlas.rows[0];
      if(atlas.layer==="usa")line=top.name+" had the largest regional peak at "+top.show+".";
      if(atlas.layer==="mix")line=top.name+" led reported generation at "+top.show+".";
      if(atlas.layer==="plants")line="The 2021 inventory lists "+atlas.rows.length+" European plants rated at least one gigawatt.";
      if(atlas.layer==="gas"||atlas.layer==="hydro")line=atlas.caption.replace(" · "," was ");
    }
    if(id==="sea"&&atlas?.layer==="lanes"){
      const event=atlas.selected?.report||(!atlas.selected&&atlas.rows[0]?.report);
      if(event)worldLead=event;
      label=event?event.status+" / "+event.citations[0].publisher:"Trade routes  /  Schematic";
      line=event?event.title:atlas.selected?.detail||"Suez links Europe and Asia. The longer route around southern Africa avoids the canal.";
    }
    if(id==="launches"&&orbitSample){
      label="Calculated orbit  /  CelesTrak";
      line=orbitNames[orbitIndex]+" is about "+Math.round(orbitSample.alt)+" km above Earth.";
    }
    const front=id!=="report"&&!paused&&NordlReports.priority(webBrief.news(),paused);
    let bulletin=id==="report"&&report?.q.desk?report.q.item:worldLead;
    if(front?.notice){
      bulletin=null;
      line=front.title;
      label=front.publisher+"  /  Posted "+front.postedAt.slice(11,19)+" UTC";
    }else if(front){
      bulletin=front;
    }
    let explanation=bulletin?.meaning||bulletin?.why||(!front&&worldWhy)||"";
    const state=front?.notice?"Source alert":bulletin?.status||"";
    band.dataset.scene=id;
    band.dataset.headline=bulletin?.url||"";
    band.dataset.title=bulletin?.title||"";
    const focus=$("focusCopy").querySelector("strong");
    $("worldFocus").classList.toggle("locator",id==="world"&&!!focus&&$("focusRegion").textContent===bulletin?.place&&
      focus.textContent===bulletin?.title&&!!explanation&&explanation===$("focusCopy").querySelector("span")?.textContent);
    flag.hidden=!state;
    if(band.dataset.bulletin!==state){
      band.dataset.bulletin=state;
      flag.textContent=state;
    }
    const meta={story:bulletin,urgent:id==="report",scene:started,remaining:DWELL-performance.now()+started};
    let voice=front?.notice?"":line;
    if(bulletin){
      line=bulletin.title;
      label=[bulletin.place,bulletin.citations.map(c=>c.publisher).join(" + "),
        bulletin.postedAt?bulletin.postedAt.slice(11,19)+" UTC":"Indexed report"].join("   /   ");
      const who=bulletin.citations[0].publisher;
      const intro=state==="Breaking"?"Breaking news. ":state==="Corroborated"?"Multiple newsrooms now report. ":
        bulletin.topic==="Trade"?"On trade, from "+who+". ":bulletin.topic==="Legislation"?"From "+who+", in Parliament. ":
        bulletin.topic==="Court review"?"A court update from "+who+". ":"According to "+who+", ";
      voice=intro+line+(/[.!?]$/.test(line)?" ":". ")+explanation;

    }else if(!front&&id==="world"){
      meta.briefing=worldWhy!==undefined;
      voice=meta.briefing?line+(worldWhy?" "+worldWhy:""):"";
    }else if(!front&&(id==="leaders"||id==="weather"||id==="forecast")){
      const story=id==="forecast"?(NordlSky.stormStory()||NordlForecast.story()):NordlDeskViews.story();
      voice=story?.voice||"";
      line=story?.line||"Waiting for a dated snapshot";
      explanation=story?.why||"";
      meta.key=story?.key;
    }else if(!front&&id==="industry"){
      if(deferredIndustry)renderIndustry();
      const story=NordlIndustry.story();
      voice=story?.voice||"";
      line=story?.line||"Waiting for complete benchmarks";
      explanation=story?.why||"";
      meta.key=story?.key;
    }else if(!front&&id==="markets"){
      const m=market();
      voice="";
      if(m?.companies.length){
        const up=m.companies.filter(c=>c.changePct>0).length;
        const down=m.companies.filter(c=>c.changePct<0).length;
        const date=new Date(m.date+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",timeZone:"UTC"});
        label=(m.retained?"Retained close":"Cboe Europe close")+"  /  "+m.date;
        line=m.companies.length+" listings on Cboe Europe   /   "+up+" up, "+down+" down, "+(m.companies.length-up-down)+" unchanged";
        const breadth=Math.round(100*Math.max(up,down)/m.companies.length);
        explanation=up===down?"The same number rose as fell. Large companies can still move a weighted index.":
          breadth+"% of the sample "+(up>down?"rose":"fell")+". Each listing counts equally, so this shows how widespread the move was.";
        voice=(m.retained?"From the last available figures. ":"")+"On "+date+", "+up+" listings rose and "+down+" fell in our Cboe Europe sample. "+explanation;
        meta.key="breadth|"+m.date+"|"+up+"|"+down;
      }
    }else if(!front&&(id==="earth"||id==="report")){
      const quake=line.match(/^(?:(Stale|Retained) · )?M([\d.]+) (.+?) · USGS /);
      voice="";
      if(quake||report){
        const magnitude=quake?quake[2]:report.q.mag.toFixed(1);
        const place=quake?quake[3]:report.q.place;
        if(!quake)line="Magnitude "+magnitude+"   /   "+place;
        explanation=quake?"Depth and distance help explain why two places can feel very different levels of shaking.":$("reportContext").textContent;
        const where=place==="earthquake"?"":/^\d+ km /.test(place)?" "+place:" in the area of "+place;
        voice=(quake?.[1]?"From an earlier reading. ":"")+"The U.S. Geological Survey recorded a magnitude "+magnitude+" earthquake"+where+". "+explanation;
        meta.key="quake|"+magnitude+"|"+place;
      }
    }else if(!front&&id==="launches"){
      voice="";
      const m=NordlLaunches.mission;
      if(orbitSample){
        meta.key="orbit|"+orbitIndex;meta.ttl=10*60000;
        const next=orbitSample.pts[55],change=next.lat-orbitSample.lat;
        const direction=Math.abs(change)<1?"near the turn in its ground track":change>0?"farther north":"farther south";
        explanation="In ten minutes, the calculated track takes it "+direction+", near "+Math.abs(next.lat).toFixed(1)+"° "+(next.lat<0?"south":"north")+".";
        if(orbitSample.retained)explanation="Using retained orbital data. "+explanation;
        voice=line+" "+explanation;
      }else if(m){
        line=m.name+"   /   "+m.summary;
        label=(m.launched?"Archive":"Mission plan")+"   /   "+$("launchTime").textContent;
        const purpose=m.detail.split(/(?<=[.!?])\s+/)[0];
        explanation=purpose;
        const summary=m.summary.length<=85&&!m.summary.includes(m.name)?m.summary.replace(/[.!?]$/,"")+". ":"";
        voice=(m.launched?"From the archive. ":"Mission preview. ")+m.name+". "+summary+purpose;
        meta.key="mission|"+m.name+"|"+m.target+"|"+m.scheduled;
      }
    }else if(!front&&network(id)){
      meta.key=id+"|"+(atlas?.layer||"overview")+"|"+(atlas?.focused?atlas.caption:"");
      meta.ttl=4*60000;
      const stat=$("netStat").textContent,detail=$("netDetail").textContent;
      if(!atlas){
        const number=stat.match(/^[\d,]+/)?.[0];
        if(id==="grid"&&label.startsWith("GREAT BRITAIN")){
          explanation="Carbon intensity tells you how much carbon dioxide is produced for each unit of electricity.";
          voice="In Great Britain, "+line.replaceAll("   /   ",", ")+". "+explanation;
        }else if(!number)voice="";
        else if(id==="sea"&&/ ships?$/.test(stat)){
          const cargo=detail.match(/Cargo ([\d,]+)/)?.[1];
          explanation="Coverage varies along the coast. Gaps on the map can mean a lack of reports.";
          voice="We have positions for "+stat+(cargo?", including "+cargo+" cargo vessels":"")+". "+explanation;
        }else if(id==="sea")voice="The Finnish sample covers "+stat+".";
        else if(id==="grid"&&stat.endsWith(" MW")){
          explanation="These links let one region draw on electricity generated in another.";
          voice="The largest flow on this map is "+stat+". "+explanation;
        }
        else if(id==="air"){
          const regions=detail.match(/^(\d+) regions reporting/)?.[1];
          explanation=detail.includes("Oslo Airport")?"These are scheduled routes. Actual departure times can change.":"The number of aircraft we see depends on receiver coverage.";
          voice="The sample covers "+stat+(regions?" across "+regions+" regions":detail.includes("Oslo Airport")?" at Oslo Airport":"")+". "+explanation;
        }
      }

    }
    const detail=$("tvWhy");
    const heading=bulletin||worldWhy?"Why it matters":id==="launches"?"Mission notes":id==="markets"?"Market breadth":"Context";
    tvEvidence(id,bulletin,front,atlas);
    if(detail.dataset.heading!==heading)detail.dataset.heading=heading;
    if(detail.textContent!==explanation)detail.textContent=explanation;
    detail.hidden=!explanation;
    if($("tvLabel").textContent!==label)$("tvLabel").textContent=label;
    if($("tvLine").textContent!==line){
      $("tvLine").textContent=line;
      $("tvLine").classList.toggle("longCue",line.length>88);
      if(!STILL){
        $("tvLine").animate?.([{opacity:.55,transform:"translateY(7px)"},{opacity:1,transform:"none"}],{duration:360,easing:"ease-out"});
        if(explanation)detail.animate?.([{opacity:.55},{opacity:1}],{duration:480,easing:"ease-out"});
      }
    }
    NordlReports.locate($("newsLocator"),bulletin,$("tvLine"),$("tvWhy"));
    if(bulletin)NordlReports.measure($("tvLine"),bulletin);
    band.dataset.script=voice;
    window.NordlVoice?.cue(voice,paused,meta);
    $("tvBand").classList.toggle("voiced",$("narrate").getAttribute("aria-pressed")==="true");
  }
  function tvCue(id){
    if(!TV)return;
    const q=SCENES.find(s=>s.id===tvOrder[(tvPos+1)%tvOrder.length]);
    NordlStudio.mount();
    $("cue").textContent=q.title;
    $("tvBand").hidden=false;
    cueLine(id);
  }
  function following(){
    if(window.NordlProgramme?.due()&&SCENES.some(s=>s.id==="earth"))return sceneIndex("earth");
    if(TV)return sceneIndex(tvOrder[(tvPos+1)%tvOrder.length]);
    if(grouped&&SCENES[idx].id!=="brief")return sceneIndex(rundown[(rundown.indexOf(SCENES[idx].id)+1)%rundown.length]);
    let next=(idx+1)%SCENES.length;
    if (SCENES.length>1 && SCENES[next].id==="brief") next=(next+1)%SCENES.length;
    return next;
  }
  const labels = {forecast:"Forecast",weather:"US alerts",leaders:"Companies",industry:"Industry",grid:"Grid",air:"Air",sea:"Ships",world:"News",earth:"Earth", energy:"Power", markets:"Stocks", commodities:"Fuels", launches:"Space", brief:"Brief"};
  dots.innerHTML = SCENES.map((s, k) => '<li title="' + s.title + '" data-k="' + k + '"><i></i>' + (FIXED ? "" : '<button type="button" aria-label="' + s.title + '">' + labels[s.id] + '</button>') + '</li>').join("");
  // Ordinary pages: a tap on a scene bar, a swipe or the controls changes scene and pauses the rotation, so a
  // reader is not moved on mid-scroll. OBS output has no controls and keeps rotating.
  // Suspend the current scene in place, including the selected mission, camera and dwell time.
  let report=null;
  const reports=webBrief && window.NordlReports;
  let automatic=!!reports && !P.has("scene") && !P.has("program");
  function focusMap(q,auto) {
    if (!earth?.ready || report) return;
    const scene=SCENES[idx];
    $("incoming").hidden=true;
    report={q,auto,entered:performance.now(),parent:globeBox.parentElement,sibling:globeBox.nextSibling,
      scroll:scrollY,lat:earth.lat,lon:earth.lon,scale:earth.opts.scale};
    $("scene-report").classList.toggle("news-report",!!q.desk);
    if(q.desk) NordlWorld.bulletin(q.item);
    else reports.render(q,auto);
    $("scene-"+scene.id).classList.remove("on");
    $("scene-report").prepend(globeBox);
    $("scene-report").classList.add("on");
    $("stage").dataset.scene="report";tvCue("report");
    if(auto&&q.desk&&!TV)window.NordlCoverage?.confirmed();
    $("sceneKicker").textContent=q.desk?"NORDL":"USGS";
    $("sceneTitle").textContent=q.desk?"Breaking news":auto?"Earthquake update":"Map review";
    $("leadFact").textContent=q.place;
    $("dispatch").hidden=true;
    $("reportReturn").textContent="Return to "+scene.title;
    sizeGlobe();
    scrollTo({top:0,behavior:"instant"});
    if (!auto) $("reportReturn").focus({preventScroll:true});
  }
  function returnToScene() {
    if (!report) return;
    if(TV)window.NordlVoice?.stop();
    const r=report, scene=SCENES[idx];
    report=null;
    globeBox.classList.remove("locked");
    r.parent.insertBefore(globeBox,r.sibling);
    earth.lat=r.lat; earth.lon=r.lon; earth.opts.scale=r.scale;
    $("scene-report").classList.remove("on");
    $("scene-"+scene.id).classList.add("on");
    $("stage").dataset.scene=scene.id;
    $("sceneKicker").textContent=scene.kicker;
    $("sceneTitle").textContent=scene.title;
    if (!paused) started+=performance.now()-r.entered;
    if(TV&&scene.id==="world")NordlWorld.display(0,false,!paused);
    tvCue(scene.id);
    sizeGlobe();
    if (scene.id==="earth") drawEarth(new Date(),0);
    if (scene.id==="world") NordlWorld.draw(earth,new Date(),0,STILL);
    if (scene.id==="launches") drawLaunch(new Date(),0);
    headline();
    reports.wire(webBrief,paused);
    if (!r.auto && !$("mapReview").hidden) $("mapReview").focus({preventScroll:true});
    scrollTo({top:r.scroll,behavior:"instant"});
  }
  function drawReport(now,dt) {
    const {lat,lon}=report.q;
    const f=STILL?1:1-Math.exp(-dt/300);
    const delta=((lon-earth.lon)%360+540)%360-180;
    earth.lon+=delta*f;
    earth.lat+=(lat-earth.lat)*f;
    // Establish the globe before a regional close-up, including from a zoomed grid.
    const phase=Math.min(1,Math.max(0,(performance.now()-report.entered-350)/2800));
    const target=report.q.desk&&!STILL ? .42+.82*phase*phase*(3-2*phase):.78;
    earth.opts.scale+=(target-earth.opts.scale)*f;
    earth.draw(now);
    globeBox.classList.toggle("locked",Math.abs(delta*(1-f))+Math.abs(earth.lat-lat)<.1);
  }
  function updateProgramme(t) {
    reports.updateScore();
    const waiting=TV&&window.NordlVoice?.active;
    const rows=reports.reviewed(), btn=$("mapReview");
    btn.hidden=!rows.length || !earth?.ready;
    if (!btn.hidden) btn.textContent="Map · M"+rows[0].mag.toFixed(1)+" quake";
    if (report) {
      const {q,entered,auto}=report;
      if(q.desk) $("nextScene").textContent=waiting&&t-entered>=18000?"Finishing narration":"Resuming in "+Math.max(0,Math.ceil((18000-t+entered)/1000))+"s";
      if(q.desk){
        if(!NordlWorld.nextBulletin(q)||(!waiting&&t-entered>=18000))returnToScene();
        else if(auto && (STILL || (t-entered>=3150 && Math.abs(earth.opts.scale-1.24)<.025)))reports.zoom(q.item,STILL);
        return;
      }
      const current=rows.find(x=>x.id===q.id);
      if (!current || current.updated!==q.updated || current.mag!==q.mag ||
          current.lat!==q.lat || current.lon!==q.lon || (auto && !waiting && t-entered>=18000)) returnToScene();
    } else if (automatic && !waiting && !paused && earth?.ready && !document.hidden && scrollY<=45 &&
               !document.querySelector("dialog[open],.nsm-live[open]")) {
      const q=NordlWorld.nextBulletin()||reports.pick(rows);
      if (q) focusMap(q,true);
    }
    if (!report) reports.wire(webBrief,paused);
    const upcoming=SCENES[following()].title;
    const seconds=ms=>Math.max(0,Math.ceil(ms/1000))+"s";
    const overtime=report?report.auto&&t-report.entered>=18000:t-started>=DWELL;
    $("nextScene").textContent=waiting&&overtime?"Finishing narration":report ? (report.auto?"Resuming in "+seconds(18000-t+report.entered):"Map review") :
      paused?"Paused":"Next · "+upcoming+" · "+seconds(DWELL-t+started);
  }
  if (reports) {
    window.addEventListener("nordl-desk-ready",()=>{
      if(document.hidden||paused)return;
      if(!report)reports.wire(webBrief,false);
      if(TV&&!report)cueLine($("stage").dataset.scene);
    });
    $("programme").hidden=false;
    webBrief.start();
    $("interruptions").hidden=!automatic;
    $("interruptions").onclick=()=>{
      automatic=!automatic;
      $("interruptions").setAttribute("aria-pressed",String(automatic));
      $("interruptions").textContent=automatic?"Map alerts on":"Map alerts off";
      if (!automatic && report?.auto) returnToScene();
    };
    $("mapReview").onclick=()=>{
      const q=reports.reviewed()[0];
      if (!q) return;
      if (!paused) $("pause").click();
      focusMap(q,false);
    };
    $("reportReturn").onclick=returnToScene;
    addEventListener("keydown",e=>{ if(e.key==="Escape" && report) returnToScene(); });
  }
  function manual(i) {
    if (!FIXED && !paused) $("pause").click();
    show(i);
    if (!FIXED) window.scrollTo({top:0,behavior:"instant"});
  }
  dots.addEventListener("click", e => { const li = e.target.closest("li"); if (li) manual(+li.dataset.k); });
  let touch = null;
  $("stage").addEventListener("touchstart", e => { const t = e.touches[0]; touch = e.touches.length === 1 ? {x: t.clientX, y: t.clientY} : null; }, {passive: true});
  $("stage").addEventListener("touchend", e => {
    if (!touch || FIXED) return; const t = e.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y; touch = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 1.6 * Math.abs(dy)) manual(idx + (dx < 0 ? 1 : -1));
  }, {passive: true});
  function productionFrame(){
    if(OBS)window.NordlProgramme?.(SCENES[idx].id,started,paused,DWELL-performance.now()+started,data,meta,market,finView);
  }
  function show(i) {
    returnToScene();
    if(TV&&$("stage").dataset.scene==="earth"&&earth)earth.opts.scale=.45;
    idx = (i + SCENES.length) % SCENES.length; started = performance.now();
    const s = SCENES[idx];
    if (paused) pausedAt = started;
    if(TV){
      const candidate=(tvPos+1)%tvOrder.length;
      tvPos=tvOrder[candidate]===s.id?candidate:Math.max(0,tvOrder.indexOf(s.id));
    }
    groupNav(s.id);
    overview();
    $("pause").textContent = paused ? "▶︎" : "❚❚";
    $("pause").setAttribute("aria-label", paused ? "Resume rotation" : "Pause rotation");
    if (network(s.id)) document.querySelector(".network").id="scene-"+s.id;
    document.querySelectorAll(".scene").forEach(n => n.classList.toggle("on", n.id === "scene-" + s.id));
    $("stage").dataset.scene = s.id; $("sceneKicker").textContent = s.kicker; $("sceneTitle").textContent = grouped&&s.id==="markets"?"World markets":s.title;
    [...dots.children].forEach((d, k) => { d.className = k < idx ? "done" : ""; d.firstChild.style.width = "0"; });
    [...dots.querySelectorAll("button")].forEach((b,k) => b.setAttribute("aria-current", String(k === idx)));
    if (s.id !== "launches" && !$("missionCalendar").hidden) {
      $("missionCalendar").hidden=true;
      $("launchList").hidden=false;
      $("missionLabel").textContent="Selected missions";
      $("calendarButton").setAttribute("aria-expanded","false");
      webBrief?.renderCalendar();
    }
    launchView(s.id === "launches");
    if(network(s.id)){
      $("scene-"+s.id).prepend(globeBox);
      NordlNetworks.enter(s.id,earth,()=>{if(!paused)$("pause").click();});
      sizeGlobe();
    }
    if (s.id==="world"){
      $("scene-world").prepend(globeBox);
      NordlWorld.enter(earth,!paused,()=>{ if (!paused) $("pause").click(); });
      sizeGlobe();
    }
    if(s.id==="industry")renderIndustry(TV);
    renderDesk(true);
    if(s.id==="forecast")NordlSky.tick(TV,paused,STILL);
    tvCue(s.id);
    renderCrawl();
    if (s.id === "markets") run([renderMarkets]);
    if (s.id === "energy" && data.energy) run([renderEnergy, renderFinland]);
    productionFrame();
  }
  // Keep an interactive reader in the current scene until they resume.
  if (webBrief) {
    const hold = () => { if (!paused) $("pause").click(); };
    $("calendarButton").addEventListener("click",hold);
    $("scene-brief").addEventListener("focusin",hold);
    for(const id of ["leaders","weather","forecast"])$("scene-"+id).addEventListener("focusin",hold);
    $("scene-industry").addEventListener("focusin",hold);
    $("scene-world").addEventListener("focusin",hold);
    document.querySelector(".network").addEventListener("focusin",hold);
    window.addEventListener("scroll",()=>{ if (scrollY>45) hold(); },{passive:true});
  }
  $("prev").onclick = () => manual(idx - 1);
  $("next").onclick = () => manual(idx + 1);
  $("pause").onclick = () => { returnToScene(); paused = !paused; if(paused){window.NordlVoice?.stop();$("incoming").hidden=true;} if (paused) pausedAt = performance.now(); else started += performance.now() - pausedAt; $("pause").textContent = paused ? "▶︎" : "❚❚"; $("pause").setAttribute("aria-label", paused ? "Resume rotation" : "Pause rotation"); };
  addEventListener("keydown", e => {
    if($("glView")?.open)return;
    if (e.defaultPrevented || e.target.closest?.("button, input, select, textarea, dialog, a") || document.querySelector("dialog[open]")) return;
    if (e.key === "ArrowRight") manual(idx + 1); else if (e.key === "ArrowLeft") manual(idx - 1); else if (e.key === " ") { e.preventDefault(); $("pause").click(); } });
  // Ordinary pages: the scene controls sit in the sticky footer beside the ticker, so they never cover content.
  if (!FIXED) { const c = document.querySelector(".controls"), f = document.querySelector(".crawl"); if (c && f) f.insertBefore(c, f.firstChild); }
  let scale = 1;
  function fit() {
    if (!FIXED) { $("stage").style.transform = ""; scale = 1; return; }
    scale = Math.min(innerWidth / 1920, innerHeight / 1080); $("stage").style.transform = "scale(" + scale + ")";
  }
  addEventListener("resize", fit); addEventListener("orientationchange", () => { fit(); sizeGlobe(); }); fit();

  let last = performance.now(), lastSec = -1, lastEarth = 0, cost = 0, slowFrames = 0;
  // Ordinary pages step down a tier when the globe costs too much (never in OBS output).
  function adapt(ms) {
    if (FIXED || !tier || tier.name === "low" || P.get("quality")) return;
    cost = cost ? cost * 0.9 + ms * 0.1 : ms;
    slowFrames = cost > (tier.name === "high" ? 14 : 22) ? slowFrames + 1 : 0;
    if (slowFrames > 45) { tier = tier.name === "high" ? NordlEarth.tiers.medium : NordlEarth.tiers.low; earth.tier = tier; slowFrames = 0; cost = 0;
      if (window.NordlLayers && NordlLayers.setQuality) NordlLayers.setQuality(tier); sizeGlobe(); }
  }
  // Day-ahead intervals can change before the next scheduled network refresh.
  let hour = Math.floor(Date.now() / 3600000);
  function frame(t) {
    const now = new Date(), dt = Math.min(100, t - last); last = t;
    const sec = Math.floor(now.getTime() / 1000);
    if (Math.floor(sec / 3600) !== hour) {
      hour = Math.floor(sec / 3600);
      if (data.energy) { run([renderEnergy]); crawlSoon(); }
    }
    if (sec !== lastSec) {
      if(!FIXED&&!report&&SCENES[idx].id==="forecast")NordlSky.tick(TV,paused,STILL);
      productionFrame();
      lastSec = sec; if (reports) updateProgramme(t); if(!report)renderDesk(); if (network(SCENES[idx].id)) NordlNetworks.refresh(); if (SCENES[idx].id==="world" && !report) NordlWorld.display(0,false,!paused); if(TV)cueLine($("stage").dataset.scene); $("clock").textContent = now.toISOString().slice(11, 19); if (SCENES[idx].id === "earth"){sunText(now);overview();} }
    if (!paused && !report) { const f = (t - started) / DWELL; dots.children[idx].firstChild.style.width = Math.min(100, f * 100) + "%"; if (f >= 1 && !((TV||window.NordlProgramme)&&window.NordlVoice?.active) && !document.querySelector("dialog[open]")) show(following()); }
    const launch = SCENES[idx].id === "launches";
    if (launch && sec !== lastLaunchCheck) {
      lastLaunchCheck = sec;
      if (NordlLaunches.expire()) {
        $("launchPin").hidden = true;
        renderCrawl();
      }
    }
    const world=SCENES[idx].id==="world";
    const net=network(SCENES[idx].id);
    if ((report || world || net || launch || SCENES[idx].id === "earth") && globeVisible && (!tier || t - lastEarth >= 1000 / tier.fps - 4)) {
      const a=performance.now(), step=Math.min(250,t-(lastEarth||t));
      if(net&&!report) NordlNetworks.draw(earth,now,step,STILL,(paused?pausedAt:t)-started);
      else if (world&&!report) NordlWorld.draw(earth,now,step,STILL);
      else (report ? drawReport : launch ? drawLaunch : drawEarth)(now,step);
      lastEarth=t; adapt(performance.now()-a);
    }
    requestAnimationFrame(frame);
  }
  window.NordlLive = {data, meta, status, show, finView, market, storyEvidence, scenes: SCENES, quality: () => tier && tier.name, earthKind: () => earth ? earth.kind : "none",
    layout: () => document.body.dataset.layout, get scale() { return scale; }};
  show(idx);
  refresh();
  // Refresh every 5 minutes while the page is visible; a page that comes back after longer refreshes at once.
  setInterval(() => { if (!document.hidden) refresh(); }, 5 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastRefresh > 5 * 60e3) refresh(); });
  requestAnimationFrame(frame);
})();

(function(){
  "use strict";
  const box=document.getElementById("issuer-updates");
  const params=new URLSearchParams(location.search);
  if(!box||params.get("obs")==="1"||params.get("layout")==="fixed"||params.has("program")||params.get("tv")==="1"||document.body.classList.contains("studio"))return;
  box.hidden=false;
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
