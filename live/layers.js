/* Nordl Live B01 · Earth scene layers over the four Nordl Live feeds (data/live/, written by scripts/live_feeds.py):
   USGS earthquakes and NASA EONET open events as markers, NOAA SWPC space weather in the side panel, and station
   orbits computed here in the browser from CelesTrak GP elements with satellite.js (vendored, pinned 7.2.0).
   Rules kept: every value shows source and time; "Live" only for observations under the threshold; a carried
   (last good) section says so; a missing feed says "Unavailable" and draws nothing.
   Uses only the public state of the NordlEarth renderer (lon, lat, radius, cx, cy), so earth.js is untouched. */
(function () {
  "use strict";
  const BASE = "../data/live/";
  const NAMES = ["earthquakes", "space-weather", "natural-events", "satellites"];
  const feeds = {}, meta = {};
  const $ = id => document.getElementById(id);
  const fin = v => typeof v === "number" && Number.isFinite(v);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fmt = (v, d = 1) => fin(v) ? v.toLocaleString("en-GB", {minimumFractionDigits: d, maximumFractionDigits: d}) : "—";
  const hhmm = t => Number.isFinite(Date.parse(t)) ? new Date(t).toISOString().slice(11, 16) : "--:--";
  const mins = t => (Date.now() - Date.parse(t)) / 6e4;
  function ago(t) { const m = mins(t); return !fin(m) ? "time unknown" : m < 1 ? "just now" : m < 90 ? Math.round(m) + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago"; }
  const day = t => new Date(t).toLocaleDateString("en-GB", {day: "numeric", month: "short", timeZone: "UTC"});

  /* ---------- data ---------- */
  const sections = {
    earthquakes: ["m25Day","significantWeek"], "natural-events": ["events"],
    "space-weather": ["kp","kpEstimated","solarWind","magneticField","xray","flare","scales","alerts"],
    satellites: ["visual","stations"]
  };
  const timestamp = t => typeof t === "string" && /(?:Z|[+-]\d\d:\d\d)$/.test(t) && fin(mins(t)) && mins(t) >= -1;
  function validSection(key, s) {
    const d = s?.data;
    if (!["ok","carried"].includes(s?.status) || !d || !timestamp(s.retrievedAt)) return false;
    if (key === "alerts") return Array.isArray(d.items) && d.items.every(a => timestamp(a?.time));
    if (key === "events") return Array.isArray(d.items) && d.items.every(e => fin(e?.lat) && fin(e.lon));
    if (key === "m25Day" || key === "significantWeek")
      return timestamp(s.observedAt) && Array.isArray(d.items) && d.items.every(q => q?.id && timestamp(q.time) &&
        fin(q.mag) && fin(q.lat) && Math.abs(q.lat) <= 90 && fin(q.lon) && Math.abs(q.lon) <= 180);
    if (key === "visual" || key === "stations") return Array.isArray(d.elements) && d.elements.length > 0 && d.elements.every(o => o?.EPOCH);
    if (!timestamp(s.observedAt)) return false;
    const point = key === "kpEstimated" ? d : d.latest;
    if (["kp","kpEstimated","solarWind","magneticField","xray"].includes(key) && !timestamp(point?.time)) return false;
    if (key === "kp" || key === "kpEstimated") return fin(point.kp) && point.kp >= 0 && point.kp <= 9;
    if (key === "solarWind") return fin(point.speedKms);
    if (key === "flare") return !d.max || timestamp(d.max);
    return true;
  }
  function accept(name, doc) {
    const prev = feeds[name];
    if (doc?.schema !== "nordl.live." + name + ".v1" || doc.feed !== name || !doc.sections ||
        !timestamp(doc.retrievedAt) || Date.parse(doc.retrievedAt) < Date.parse(prev?.retrievedAt))
      throw Error("Invalid or regressed feed");
    const next = {};
    for (const key of sections[name]) {
      const s = doc.sections[key], old = prev?.sections[key];
      if (validSection(key,s) && !(Date.parse(s.retrievedAt) < Date.parse(old?.retrievedAt)) &&
          !(Date.parse(s.observedAt) < Date.parse(old?.observedAt))) next[key] = s;
      else if (old) next[key] = {...old, status:"carried"};
    }
    if (!Object.keys(next).length) throw Error("Missing feed data");
    feeds[name] = {...doc, sections:next};
    meta[name] = {ok:true, at:new Date(), carried:Object.values(next).some(s => s.status === "carried")};
  }
  async function load(name) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(BASE + name + ".json", {cache: "no-cache", signal: ctl.signal});
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      accept(name, d);
    } catch (e) { meta[name] = Object.assign({}, meta[name], {ok: false, error: String(e && e.message || e)}); }
    finally { clearTimeout(timer); }
  }
  // A section's data only when the file and section exist; "carried" sections are returned with their old times.
  function sec(feed, key) {
    const s = feeds[feed] && feeds[feed].sections && feeds[feed].sections[key];
    return s && !meta[feed]?.ok ? {...s,status:"carried"} : s || null;
  }
  // Freshness chip: "Live" only when the observation is younger than maxMin; otherwise "Stale"; no time = Unavailable.
  function chip(time, maxMin, other, retained = false) {
    if (!time) return '<span class="fresh na">Unavailable</span>';
    if (retained) return '<span class="fresh stale">Retained · ' + esc(ago(time)) + "</span>";
    if (other) return '<span class="fresh daily">' + esc(other) + "</span>";
    return mins(time) <= maxMin ? '<span class="fresh live">Live · ' + esc(ago(time)) + "</span>" : '<span class="fresh stale">Stale · ' + esc(ago(time)) + "</span>";
  }
  const na = what => '<p class="muted lv-na">' + esc(what) + " unavailable right now. Nothing is shown in its place.</p>";

  /* ---------- earthquakes ---------- */
  function quakes() {
    const a = sec("earthquakes", "m25Day"), b = sec("earthquakes", "significantWeek");
    const by = new Map();
    for (const q of (a && a.data.items) || []) by.set(q.id, Object.assign({}, q, {day: true}));
    for (const q of (b && b.data.items) || []) by.set(q.id, Object.assign({}, by.get(q.id) || q, {significant: true}));
    return {a, b, list: [...by.values()].filter(q => fin(q.lat) && fin(q.lon) && fin(q.mag))};
  }
  function renderQuakes() {
    const host = $("eqPanel"); if (!host) return;
    const {a, b, list} = quakes();
    const head = "<h2>Earthquakes · past 24 h " + chip(a && a.observedAt, 60, null, [a,b].some(s => s?.status === "carried")) + "</h2>";
    if (!a) { host.innerHTML = head + na("USGS earthquake feed"); return; }
    const day = list.filter(q => q.day), top = day.slice().sort((x, y) => y.mag - x.mag)[0];
    const sig = (b && b.data.items) || [];
    host.innerHTML = head +
      '<div class="lv-row"><div class="lv-big">' + day.length + '<small>at M2.5+</small></div>' +
      (top ? '<div class="lv-top"><b>M' + fmt(top.mag, 1) + "</b> " + esc(top.place || "") + '<span class="muted">' + esc(ago(top.time)) + (fin(top.depthKm) ? " · depth " + fmt(top.depthKm, 0) + " km" : "") + "</span></div>" : "") + "</div>" +
      '<p class="lv-sub">' + (b ? "Significant this week: " + (sig.length ? sig.slice(0, 2).map(q => "M" + fmt(q.mag, 1) + " " + esc(q.place || "")).join("; ") : "none") : "Significant-week list unavailable") + "</p>" +
      '<p class="src">USGS Earthquake Hazards Program, public domain · feed generated ' + hhmm(a.observedAt) + " UTC" + (a.status === "carried" ? " · last good copy, source failed since" : "") + "</p>";
  }

  /* ---------- space weather ---------- */
  const G_COL = ["var(--green)", "#d9e85a", "var(--amber)", "#ff8a4c", "var(--red)", "#ff3df0"];
  function kpGauge(kp, g) {
    const cx = 60, cy = 58, r = 46, a0 = 210, sweep = 240;
    const pt = a => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)];
    const arc = (f0, f1) => { const p0 = pt(a0 - sweep * f0), p1 = pt(a0 - sweep * f1); return "M" + p0[0].toFixed(1) + " " + p0[1].toFixed(1) + " A" + r + " " + r + " 0 " + (sweep * (f1 - f0) > 180 ? 1 : 0) + " 1 " + p1[0].toFixed(1) + " " + p1[1].toFixed(1); };
    let segs = "";
    [[0, 5, 0], [5, 6, 1], [6, 7, 2], [7, 8, 3], [8, 9, 4]].forEach(([lo, hi, gi]) => { segs += '<path d="' + arc(lo / 9, hi / 9) + '" stroke="' + G_COL[gi] + '" stroke-opacity=".28" stroke-width="9" fill="none"/>'; });
    const f = Math.max(0.004, Math.min(1, kp / 9));
    return '<svg viewBox="0 0 120 96" aria-hidden="true">' + segs + '<path d="' + arc(0, f) + '" stroke="' + G_COL[g] + '" stroke-width="9" fill="none" stroke-linecap="round"/>' +
      '<text x="60" y="64" text-anchor="middle" class="kp-v">' + fmt(kp, 1) + '</text><text x="60" y="84" text-anchor="middle" class="kp-l">Kp · G' + g + "</text></svg>";
  }
  function renderSpace() {
    const host = $("swPanel"); if (!host) return;
    const kp = sec("space-weather", "kp"), est = sec("space-weather", "kpEstimated"), wind = sec("space-weather", "solarWind"),
      mag = sec("space-weather", "magneticField"), xr = sec("space-weather", "xray"), fl = sec("space-weather", "flare"),
      sc = sec("space-weather", "scales"), al = sec("space-weather", "alerts");
    const oldest = [est, wind, xr].filter(Boolean).map(s => s.observedAt).sort((a,b) => Date.parse(a)-Date.parse(b))[0];
    const head = "<h2>Space weather " + chip(oldest, 30, null, [est,wind,xr,mag,kp,fl,sc,al].some(s => s?.status === "carried")) + "</h2>";
    if (!kp && !est && !wind && !xr) { host.innerHTML = head + na("NOAA SWPC space weather"); return; }
    const k = est ? est.data : kp && kp.data.latest;
    const w = wind && wind.data.latest, m = mag && mag.data.latest, x = xr && xr.data.latest;
    const tile = (title, body, t, max) => '<div class="lv-tile"><span class="lv-t">' + title + "</span>" + body + '<span class="lv-time' + (t && mins(t) <= max ? "" : " stale") + '">' + (t ? hhmm(t) + " UTC" : "unavailable") + "</span></div>";
    const alert = al && al.data.items[0];
    const flare = fl && fl.data.maxClass
      ? (fl.status === "carried" ? "Last good flare " : "Last flare ") + esc(fl.data.maxClass) +
        (fl.data.max ? " · " + day(fl.data.max) + " " + hhmm(fl.data.max) + " UTC" : " · time unknown")
      : "Flare unavailable";
    host.innerHTML = head + '<div class="lv-sw">' +
      tile("Geomagnetic", k ? kpGauge(k.kp, k.g) : '<div class="lv-v">—</div>', k && k.time, est ? 30 : 200) +
      tile("Solar wind", w ? '<div class="lv-v">' + fmt(w.speedKms, 0) + "<small>km/s</small></div><div class=\"lv-s\">" + fmt(w.densityPcm3, 1) + " p/cm³" + (m && fin(m.bzGsmNt) ? " · Bz " + (m.bzGsmNt > 0 ? "+" : "") + fmt(m.bzGsmNt, 1) + " nT" : "") + "</div>" : '<div class="lv-v">—</div>', w && w.time, 30) +
      tile("Solar X-ray", x ? '<div class="lv-v">' + esc(x.class || "—") + "<small>class</small></div><div class=\"lv-s\">" + flare + "</div>" : '<div class="lv-v">—</div>', x && x.time, 30) +
      "</div>" +
      '<p class="lv-sub">' + (sc ? "NOAA scales now: R" + (sc.data.R ?? "–") + " · S" + (sc.data.S ?? "–") + " · G" + (sc.data.G ?? "–") : "NOAA scales unavailable") +
      (alert ? ' · <span class="muted">' + esc(alert.kind || "Message") + " " + hhmm(alert.time) + ": " + esc(alert.headline) + "</span>" : "") + "</p>" +
      '<p class="src">NOAA SWPC, public domain · Kp ' + (kp ? "3-hour " + hhmm(kp.data.latest.time) + " UTC" : "unavailable") + (est ? ", estimated " + hhmm(est.data.time) : "") +
      " · wind " + (w ? esc(w.spacecraft || "") + " " + hhmm(w.time) : "unavailable") + " · " + (x ? esc(x.satellite || "GOES") + " " + hhmm(x.time) : "X-ray unavailable") + " UTC" +
      ([kp, est, wind, xr].some(s => s && s.status === "carried") ? " · some values are a last good copy" : "") + "</p>";
  }

  /* ---------- natural events ---------- */
  const CAT = {wildfires: ["Wildfires", "#ff8a4c"], volcanoes: ["Volcanoes", "#ff5b6e"], severeStorms: ["Severe storms", "#41c8ff"], seaLakeIce: ["Sea and lake ice", "#cfe6ff"],
    floods: ["Floods", "#3b9dff"], earthquakes: ["Earthquakes", "#ffb547"], landslides: ["Landslides", "#c49a6c"], dustHaze: ["Dust and haze", "#d9c38c"], snow: ["Snow", "#ffffff"],
    drought: ["Drought", "#e0a84a"], tempExtremes: ["Temperature extremes", "#ff6fae"], manmade: ["Manmade", "#b68cff"], waterColor: ["Water colour", "#4fe3c1"]};
  const cat = id => CAT[id] || [id, "#8ea3c7"];
  function events() { const s = sec("natural-events", "events"); return {s, list: ((s && s.data.items) || []).filter(e => fin(e.lat) && fin(e.lon))}; }
  function renderEvents() {
    const host = $("evPanel"); if (!host) return;
    const {s} = events();
    const head = "<h2>Open natural events " + chip(s && s.retrievedAt, 0, s ? "Daily · checked " + hhmm(s.retrievedAt) + " UTC" : null, s?.status === "carried") + "</h2>";
    if (!s) { host.innerHTML = head + na("NASA EONET"); return; }
    const counts = Object.entries(s.data.byCategory || {}).sort((a, b) => b[1] - a[1]);
    host.innerHTML = head + '<div class="lv-cats">' + counts.map(([id, n]) => '<span><i class="g-' + esc(id) + '" style="--c:' + cat(id)[1] + '"></i><b>' + n + "</b> " + esc(cat(id)[0].toLowerCase()) + "</span>").join("") + "</div>" +
      '<p class="src">NASA EONET v3, public domain · open events seen in the last 30 days, dated by day' + (s.status === "carried" ? " · last good copy" : "") + "</p>";
  }

  /* ---------- satellites (computed in the browser) ---------- */
  const sat = window.satellite;
  let recs = null, lastSatCalc = 0, satDots = [], tracks = [], satEveryMs = 1000;
  function satRecords() {
    if (recs || !sat) return recs;
    const out = [];
    const add = (key, style) => { const s = sec("satellites", key); for (const o of (s && s.data.elements) || []) { try { out.push({o, rec: sat.json2satrec(o), style, key}); } catch (e) { /* bad element set: skip */ } } };
    add("visual", "visual"); add("stations", "station");
    if (out.length) recs = out;
    return recs;
  }
  function geo(rec, t) {
    const pv = sat.propagate(rec, t);
    if (!pv || !pv.position) return null;
    const g = sat.eciToGeodetic(pv.position, sat.gstime(t));
    return {lat: sat.degreesLat(g.latitude), lon: sat.degreesLong(g.longitude), alt: g.height};
  }
  const TRACKED = [[25544, "ISS"], [48274, "Tiangong"]];
  function updateSatellites(now) {
    const list = satRecords(); if (!list) return;
    satDots = [];
    for (const r of list) { const p = geo(r.rec, now); if (p && fin(p.lat)) satDots.push(Object.assign(p, {style: r.style, name: r.o.OBJECT_NAME, id: r.o.NORAD_CAT_ID})); }
    tracks = [];
    for (const [id, label] of TRACKED) {
      const r = list.find(x => x.o.NORAD_CAT_ID === id); if (!r) continue;
      const pts = [];
      for (let m = -45; m <= 45; m += 1) { const p = geo(r.rec, new Date(now.getTime() + m * 6e4)); if (p) pts.push(Object.assign(p, {m})); }
      tracks.push({label, pts, epoch: r.o.EPOCH});
    }
  }

  /* ---------- drawing ---------- */
  function projector(e) {
    const k = e.pxScale || 1, ecx = e.cx / k, ecy = e.cy / k, er = e.radius / k;
    const a = e.lon * Math.PI / 180, b = e.lat * Math.PI / 180, ca = Math.cos(-a), sa = Math.sin(-a), cb = Math.cos(b), sb = Math.sin(b);
    return function (lat, lon, altKm) {
      const k = 1 + (altKm || 0) / 6371, la = lat * Math.PI / 180, lo = lon * Math.PI / 180;
      let x = Math.cos(la) * Math.sin(lo) * k, y = Math.sin(la) * k, z = Math.cos(la) * Math.cos(lo) * k;
      [x, z] = [ca * x + sa * z, -sa * x + ca * z];                       // rotY(-lon0), as earth.js
      [y, z] = [cb * y - sb * z, sb * y + cb * z];                        // rotX(+lat0)
      const behind = z < 0 && x * x + y * y < 1;
      return {x: ecx + x * er, y: ecy - y * er, z, behind, front: z >= 0.08};
    };
  }
  const STYLE = {visual: "rgba(234,242,255,.8)", station: "#ffd34d"};
  let ctx = null;
  function draw(earth, now) {
    const cv = $("earthFx"); if (!cv || !earth || !earth.ready) return;
    if (!ctx || ctx.canvas !== cv) ctx = cv.getContext("2d");
    const k = earth.pxScale || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(k, 0, 0, k, 0, 0);
    const P = projector(earth), t = now.getTime(), pulse = (t % 2000) / 2000, still = document.body.classList.contains("still");
    // natural events: tracks first, then glyphs
    for (const e of events().list) {
      const c = cat(e.category)[1];
      if (e.track && e.track.length > 1) {
        ctx.strokeStyle = c; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5; ctx.beginPath(); let pen = false;
        for (const q of e.track) { const p = P(q.lat, q.lon, 0); if (!p.front) { pen = false; continue; } pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); pen = true; }
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      const p = P(e.lat, e.lon, 0); if (!p.front) continue;
      ctx.globalAlpha = Math.min(1, (p.z - 0.08) * 4); ctx.fillStyle = c; ctx.strokeStyle = "#030814"; ctx.lineWidth = 1;
      ctx.beginPath();
      if (e.category === "wildfires" || e.category === "volcanoes") { ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x + 5, p.y + 4); ctx.lineTo(p.x - 5, p.y + 4); ctx.closePath(); }
      else if (e.category === "seaLakeIce") { ctx.moveTo(p.x, p.y - 6); ctx.lineTo(p.x + 5, p.y); ctx.lineTo(p.x, p.y + 6); ctx.lineTo(p.x - 5, p.y); ctx.closePath(); }
      else if (e.category === "severeStorms") { ctx.arc(p.x, p.y, 6, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.fillStyle = "#030814"; ctx.arc(p.x, p.y, 2.2, 0, 7); }
      else ctx.rect(p.x - 4, p.y - 4, 8, 8);
      ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    }
    // earthquakes: ring size by magnitude, colour by age; the newest hour pulses
    const {list} = quakes(), labels = [];
    for (const q of list.slice().sort((a, b) => a.mag - b.mag)) {
      const p = P(q.lat, q.lon, 0); if (!p.front) continue;
      const age = (t - Date.parse(q.time)) / 36e5, r = 2.5 + Math.pow(Math.max(0, q.mag - 2), 1.55) * 1.7;
      const col = age < 1 ? "255,91,110" : age < 6 ? "255,138,76" : age < 24 ? "255,181,71" : "182,140,255";
      ctx.globalAlpha = Math.min(1, (p.z - 0.08) * 4);
      ctx.fillStyle = "rgba(" + col + ",.35)"; ctx.strokeStyle = "rgba(" + col + ",.95)"; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill(); ctx.stroke();
      if (age < 1 && !still) { ctx.strokeStyle = "rgba(" + col + "," + (1 - pulse).toFixed(2) + ")"; ctx.beginPath(); ctx.arc(p.x, p.y, r + pulse * 18, 0, 7); ctx.stroke(); }
      if (q.significant) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p.x, p.y, r + 4, 0, 7); ctx.stroke(); }
      if (q.mag >= 4.5 || q.significant) labels.push({p, q});
      ctx.globalAlpha = 1;
    }
    const width = cv.width/k, height = cv.height/k;
    const compact = width < 650;
    const occupied = [];
    ctx.font = "600 " + (compact ? 13 : 17) + "px Inter, Segoe UI, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    for (const {p,q} of labels.sort((a,b)=>b.q.mag-a.q.mag).slice(0, compact ? 2 : 4)) {
      if (p.z < .19) continue;
      const place = String(q.place || "").replace(/^.* of /,"");
      const text = "M" + fmt(q.mag,1) + " " + (place.length > 25 ? place.slice(0,24) + "…" : place);
      const w = ctx.measureText(text).width + 16;
      const left = p.x+16+w > width ? p.x-16-w : p.x+16;
      if (left < 0 || left+w > width || p.y < 16 || p.y > height-16 ||
          occupied.some(r=>Math.abs(p.y-r.y) < 32 && r.left < left+w && r.right > left)) continue;
      occupied.push({left, right:left+w, y:p.y});
      ctx.globalAlpha = Math.min(1, (p.z-.16)*5);
      ctx.fillStyle = "#030b1de6"; ctx.fillRect(left,p.y-14,w,28);
      ctx.fillStyle = "#ffb547"; ctx.fillRect(left,p.y-14,3,28);
      ctx.fillStyle = "#ffffff"; ctx.fillText(text,left+8,p.y);
      ctx.globalAlpha = 1;
    }
    // satellites, computed from elements once a second
    if (sat && t - lastSatCalc > (satEveryMs || 1000)) { lastSatCalc = t; try { updateSatellites(now); } catch (e) { console.error(e); } }
    for (const d of satDots) {
      if (d.style === "station") continue;
      const p = P(d.lat, d.lon, d.alt); if (p.behind) continue;
      ctx.fillStyle = STYLE[d.style]; ctx.fillRect(p.x - 1.25, p.y - 1.25, 2.5, 2.5);
    }
    for (const tr of tracks) {
      ctx.lineWidth = 2; let prev = null;
      for (const q of tr.pts) {
        const p = P(q.lat, q.lon, q.alt);
        if (prev && !p.behind && !prev.behind) { ctx.strokeStyle = q.m <= 0 ? "rgba(255,211,77,.85)" : "rgba(255,211,77,.35)"; ctx.setLineDash(q.m <= 0 ? [] : [5, 6]); ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
        prev = p;
      }
      ctx.setLineDash([]);
      const nowPt = tr.pts.find(q => q.m === 0); if (!nowPt) continue;
      const p = P(nowPt.lat, nowPt.lon, nowPt.alt); if (p.behind) continue;
      ctx.fillStyle = "#ffd34d"; ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = "#ffd34d66"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, 7); ctx.stroke();
      const s = tr.label + " · " + fmt(nowPt.alt, 0) + " km";
      ctx.fillStyle = "#000a"; ctx.fillText(s, p.x + 15, p.y + 1); ctx.fillStyle = "#ffe9a6"; ctx.fillText(s, p.x + 14, p.y);
    }
  }

  /* ---------- legend under the globe ---------- */
  function renderKey() {
    const host = $("layerKey"); if (!host) return;
    const {a} = quakes(), {s} = events(), st = sec("satellites", "stations"), vis = sec("satellites", "visual");
    const rows = [];
    rows.push('<li><i class="k-eq"></i><span>Earthquakes M2.5+, 24 h, ring = magnitude · ' + (a ? "USGS " + (a.status === "carried" ? "retained " : "") + hhmm(a.observedAt) + " UTC" : "unavailable") + "</span></li>");
    rows.push('<li><i class="k-ev"></i><span>Open natural events · ' + (s ? "NASA EONET, " + (s.status === "carried" ? "retained " : "checked ") + hhmm(s.retrievedAt) + " UTC" : "unavailable") + "</span></li>");
    const epoch = st && st.data.elements.find(o => o.NORAD_CAT_ID === 25544);
    rows.push('<li><i class="k-iss"></i><span>' + (st && sat ? (st.status === "carried" ? "Retained elements · " : "") + "ISS and Tiangong now, ±45 min: computed here from CelesTrak elements (ISS epoch " + day(epoch ? epoch.EPOCH + "Z" : st.observedAt) + ")" : "Station orbits unavailable") + "</span></li>");
    rows.push('<li><i class="k-sat"></i><span>' + (vis && sat ? (vis.status === "carried" ? "Retained elements · " : "") + vis.data.kept + " brightest satellites now, computed from CelesTrak elements" : "Satellites unavailable") + "</span></li>");
    host.innerHTML = rows.join("");
  }

  /* ---------- crawl items (used by b01.js) ---------- */
  function crawl() {
    const out = [];
    const est = sec("space-weather", "kpEstimated"), w = sec("space-weather", "solarWind"), x = sec("space-weather", "xray");
    if (est?.status === "ok" && mins(est.observedAt) <= 30) out.push("<span><b>Geomagnetic Kp</b>" + fmt(est.data.kp, 1) + " (G" + est.data.g + ")<em>NOAA SWPC est. " + hhmm(est.data.time) + " UTC</em></span>");
    if (w?.status === "ok" && mins(w.observedAt) <= 30) out.push("<span><b>Solar wind</b>" + fmt(w.data.latest.speedKms, 0) + " km/s<em>" + esc(w.data.latest.spacecraft || "") + " " + hhmm(w.data.latest.time) + " UTC</em></span>");
    if (x?.status === "ok" && mins(x.observedAt) <= 30 && x.data.latest.class) out.push("<span><b>Solar X-ray</b>" + esc(x.data.latest.class) + "<em>" + esc(x.data.latest.satellite || "GOES") + " " + hhmm(x.data.latest.time) + " UTC</em></span>");
    const {list,a} = quakes(), top = list.filter(q => q.day).sort((a, b) => b.mag - a.mag)[0];
    if (top && a?.status === "ok" && mins(a.observedAt) <= 60 && mins(top.time) <= 1440) out.push("<span><b>Largest quake, 24 h</b>M" + fmt(top.mag, 1) + " " + esc(top.place || "") + "<em>USGS " + hhmm(top.time) + " UTC</em></span>");
    return out;
  }

  // Each feed renders as soon as it arrives (no waiting on the slowest); onFeed(name) lets b01.js update the crawl.
  const RENDER = {"space-weather": [renderSpace], "earthquakes": [renderQuakes], "natural-events": [renderEvents], "satellites": []};
  function refresh(onFeed) {
    return Promise.all(NAMES.map(name => load(name).then(() => {
      if (name === "satellites") recs = null;   // new elements (daily): rebuild the SGP4 records
      for (const f of RENDER[name].concat([renderKey])) { try { f(); } catch (e) { console.error(e); } }
      if (onFeed) try { onFeed(name); } catch (e) { console.error(e); }
    })));
  }
  function setQuality(tier) { satEveryMs = (tier && tier.satEveryMs) || 1000; }
  function quakeLead() {
    const {list,a} = quakes();
    const q = list.filter(q=>q.day).sort((a,b)=>b.mag-a.mag)[0];
    if (!q || !a) return "";
    const old = a.status === "carried" ? "Retained · " : mins(a.observedAt)>60 || mins(q.time)>1440 ? "Stale · " : "";
    return old + "M" + fmt(q.mag,1) + " " + (q.place || "earthquake") + " · USGS " + q.time.slice(0,10) + " " + hhmm(q.time) + " UTC";
  }
  function orbit(index,now){
    const id=[25544,48274,20580][index];
    const r=satRecords()?.find(x=>x.o.NORAD_CAT_ID===id);
    if(!r)return null;
    const epoch=r.o.EPOCH.replace(/Z$/,"")+"Z",age=now-Date.parse(epoch);
    if(!(age>=0&&age<72*3600000))return null;
    const pts=[];
    try{
      for(let m=-45;m<=45;m++){
        const p=geo(r.rec,new Date(+now+m*60000));
        if(!p||![p.lat,p.lon,p.alt].every(fin)||p.alt<100||p.alt>1000)return null;
        pts.push({...p,m});
      }
    }catch{return null;}
    return {...pts[45],pts,epoch,retained:!meta.satellites?.ok||sec("satellites",r.key)?.status!=="ok"};
  }
  window.NordlLayers = {orbit, projector, quakeLead, refresh, draw, crawl, feeds, meta, setQuality};
})();
