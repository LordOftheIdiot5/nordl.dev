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
    if (!hit) return;                       // no published hour covers now: keep the built tile
    var key = hit.day.date + "#" + hit.i;
    if (key === shownKey) return;
    shownKey = key;
    var v = hit.day.local, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v);
    var res = (data.reservoirs || {}).national, cur = z.currency || "";
    var val = set(".hp-tile-value", v[hit.i].toFixed(2));
    if (val) val.setAttribute("data-state", "live");
    set(".hp-tile-unit", cur + "/kWh at " + hit.day.labels[hit.i] + ", " + day(hit.day.date));
    set(".hp-tile-line", ZONE + " " + (z.label || "") + ": " + lo.toFixed(2) + "–" + hi.toFixed(2) + " today, cheapest at " +
      hit.day.labels[v.indexOf(lo)] + "." + (res && isNum(res.fill) ? " Norway's reservoirs are " + (res.fill * 100).toFixed(1) +
      "% full (NVE week " + data.reservoirs.week + ")." : ""));
    var old = tile.querySelector(".hp-tile-graph");
    if (old) old.replaceWith(graph(v, hit.i, "Hourly day-ahead price in " + ZONE + ", " + day(hit.day.date)));
    var fresh = tile.querySelector(".hp-tile-fresh");
    if (!fresh) { fresh = document.createElement("span"); fresh.className = "hp-tile-fresh"; tile.querySelector(".hp-tile-name").after(fresh); }
    fresh.innerHTML = '<span class="nk-fresh" data-fresh="fresh"><span class="nk-dot"></span>now</span>';
    set(".hp-tile-src", "Nord Pool day-ahead via hvakosterstrommen.no · NVE");
    tile.setAttribute("data-live", "1");
  }
  fetch(SRC, {cache: "no-cache"}).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !Array.isArray(d.zones)) return;
    data = d;
    render();
    setInterval(render, 60e3);
  }).catch(function () { /* keep the built tile */ });
})();
