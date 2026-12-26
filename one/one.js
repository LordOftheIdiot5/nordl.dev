
function layoutModel({ catalog, templates: templates2, starts = ["pulse", "power", "world", "desk"] }) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const sizes = { 4: "One third", 6: "Half", 8: "Two thirds", 12: "Full width" };
  const makeWidget = (kind) => ({ kind, width: catalog[kind].width, option: Object.keys(catalog[kind].options)[0], title: "" });
  const defaults = (template) => templates2[template][1].map(makeWidget);
  const board = (s) => s.boards.find((b) => b.id === s.active);
  function initial() {
    return { version: 1, active: "b4", boards: starts.map((template, i) => ({
      id: "b" + (i || 4),
      name: templates2[template][0],
      template,
      widgets: defaults(template)
    })) };
  }
  function exact(obj, fields) {
    return !!obj && typeof obj === "object" && !Array.isArray(obj) && fields.length === Object.keys(obj).length && fields.every((k) => own(obj, k));
  }
  const label = (v) => typeof v === "string" && v === v.trim() && v.length <= 40 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
  const fold = (v) => v.normalize("NFKC").toLowerCase();
  function validWidget(w) {
    return exact(w, ["kind", "width", "option", "title"]) && typeof w.kind === "string" && own(catalog, w.kind) && typeof w.option === "string" && own(catalog[w.kind].options, w.option) && Number.isInteger(w.width) && own(sizes, w.width) && label(w.title);
  }
  function valid(s) {
    if (!exact(s, ["version", "active", "boards"]) || s.version !== 1 || !Array.isArray(s.boards) || !s.boards.length || s.boards.length > 12) return false;
    const ids = /* @__PURE__ */ new Set(), names = /* @__PURE__ */ new Set();
    for (const b of s.boards) {
      if (!exact(b, ["id", "name", "template", "widgets"]) || typeof b.id !== "string" || !/^b[1-9]\d?$/.test(b.id) || ids.has(b.id) || !label(b.name) || !b.name || names.has(fold(b.name)) || typeof b.template !== "string" || !own(templates2, b.template) || !Array.isArray(b.widgets) || b.widgets.length > 16 || !b.widgets.every(validWidget)) return false;
      ids.add(b.id);
      names.add(fold(b.name));
    }
    return ids.has(s.active);
  }
  function change3(state2, action) {
    const s = structuredClone(state2), b = board(s), list = b.widgets;
    const { op, index, delta, template, widget } = action;
    if (["configure", "remove", "move"].includes(op) && (!Number.isInteger(index) || !list[index])) throw Error("Select a widget.");
    if (["create", "duplicate", "rename"].includes(op)) {
      const name = action.name.trim();
      if (!label(name) || !name) throw Error("Use a name between 1 and 40 characters.");
      if (s.boards.some((x) => (op !== "rename" || x !== b) && fold(x.name) === fold(name))) throw Error("That dashboard name is taken.");
      if (op === "rename") b.name = name;
      else {
        if (s.boards.length === 12) throw Error("This browser already has 12 dashboards.");
        let n = 1;
        while (s.boards.some((x) => x.id === "b" + n)) n++;
        s.active = "b" + n;
        const base = op === "duplicate" ? structuredClone(b) : { template, widgets: defaults(template) };
        s.boards.push({ ...base, id: s.active, name });
      }
    } else switch (op) {
      case "select":
        s.active = action.id;
        break;
      case "reset":
        b.widgets = defaults(b.template);
        break;
      case "delete":
        if (s.boards.length === 1) throw Error("Keep at least one dashboard.");
        s.boards.splice(s.boards.indexOf(b), 1);
        s.active = s.boards[0].id;
        break;
      case "add":
        if (list.length === 16) throw Error("Remove a widget before adding another. The limit is 16 per dashboard.");
        list.push(structuredClone(widget));
        break;
      case "configure":
        list[index] = structuredClone(widget);
        break;
      case "remove":
        list.splice(index, 1);
        break;
      case "move": {
        const target = index + delta;
        if (![-1, 1].includes(delta) || !list[target]) throw Error("Cannot move beyond the layout.");
        [list[target], list[index]] = [list[index], list[target]];
        break;
      }
      default:
        throw Error("Unknown dashboard action.");
    }
    if (!valid(s)) throw Error("Check the widget settings and dashboard name.");
    return s;
  }
  return { initial, valid, change: change3, makeWidget, board, sizes };
}


var NAMES = { 181: "Wind power production", 191: "Hydro power production", 192: "Electricity production", 193: "Electricity consumption" };
var STEP = 18e4;
var timestamp = (s) => typeof s === "string" && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s)) ? Date.parse(s) : NaN;
function adaptFingrid(doc, { authorized = false } = {}) {
  if (!authorized || doc?.schema_version !== 1 || doc.provider !== "fingrid" || doc.license !== "https://creativecommons.org/licenses/by/4.0/" || typeof doc.attribution !== "string" || !doc.attribution.trim() || !Number.isFinite(timestamp(doc.generated)) || !Array.isArray(doc.rows) || doc.rows.length > 4e4) throw Error("Authorized Fingrid v1 export required");
  const groups = new Map(Object.keys(NAMES).map((k) => [Number(k), /* @__PURE__ */ new Map()])), conflicts = /* @__PURE__ */ new Set(), rejected = [];
  for (const row of doc.rows) {
    const id = row?.datasetId, t = timestamp(row?.time), end = timestamp(row?.endTime), retrieved = timestamp(row?.retrievedAt);
    if (!groups.has(id) || row.name !== NAMES[id] || row.unit !== "MW" || !Number.isFinite(t) || t % STEP !== 0 || end - t !== STEP || !Number.isFinite(retrieved) || retrieved < end || retrieved > timestamp(doc.generated) || row.value !== null && !Number.isFinite(row.value)) {
      rejected.push({ id: id ?? null, reason: "invalid row" });
      continue;
    }
    const group = groups.get(id), key2 = id + ":" + t;
    if (conflicts.has(key2)) continue;
    if (group.has(t)) {
      if (group.get(t).value !== row.value) {
        group.delete(t);
        conflicts.add(key2);
        rejected.push({ id, reason: "conflicting duplicate interval" });
      }
      continue;
    }
    group.set(t, { time: t, endTime: end, value: row.value, retrievedAt: row.retrievedAt });
  }
  const series = [...groups].map(([id, map]) => ({ id, label: NAMES[id], points: [...map.values()].sort((a, b) => a.time - b.time) }));
  return { scope: "Finland", unit: "MW", generated: doc.generated, attribution: doc.attribution, license: doc.license, series, rejected };
}


function validDay(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
}
function adaptMacro(doc, { authorized = false } = {}) {
  if (!authorized || !doc || !Array.isArray(doc.series) || doc.series.length > 200 || typeof doc.generated !== "string" || !Number.isFinite(Date.parse(doc.generated))) throw new TypeError("Authorized economic-feeds export required");
  const seen = /* @__PURE__ */ new Set(), series = [], rejected = [];
  for (const s of doc.series) {
    if (!s || typeof s.key !== "string" || !s.key || seen.has(s.key) || !["label", "unit", "provider", "frequency", "license", "sourceUrl", "observedAt"].every((k) => typeof s[k] === "string" && s[k].trim()) || !/^https:\/\/[a-z0-9.-]+(?:\/[^\s]*)?$/i.test(s.sourceUrl) || !Number.isFinite(Date.parse(s.observedAt)) || Date.parse(s.observedAt) > Date.parse(doc.generated) || !validDay(s.period) || !Array.isArray(s.history) || s.history.length > 1e4 || s.value !== null && !Number.isFinite(s.value)) {
      rejected.push({ key: s?.key ?? null, reason: "invalid metadata" });
      continue;
    }
    let prev2 = "", bad = false;
    const points = [];
    for (const h of s.history) {
      if (!h || !validDay(h.date) || h.date <= prev2 || h.date > s.period || h.value !== null && !Number.isFinite(h.value)) {
        bad = true;
        break;
      }
      prev2 = h.date;
      points.push({ time: Date.parse(h.date), value: h.value });
    }
    if (bad || !points.length || points.at(-1).time !== Date.parse(s.period) || points.at(-1).value !== s.value) {
      rejected.push({ key: s.key, reason: "invalid history or latest mismatch" });
      continue;
    }
    seen.add(s.key);
    series.push({ key: s.key, label: s.label, unit: s.unit, provider: s.provider, frequency: s.frequency, license: s.license, sourceUrl: s.sourceUrl, observedAt: s.observedAt, period: s.period, value: s.value, points });
  }
  return { generated: doc.generated, series, rejected };
}
function chartWindow(points, range) {
  if (!Array.isArray(points) || !["3M", "1Y", "5Y", "ALL"].includes(range)) throw new TypeError("Unsupported range");
  if (!points.length || range === "ALL") return points.slice();
  const end = new Date(points.at(-1).time), months = range === "3M" ? 3 : range === "1Y" ? 12 : 60;
  const cutoff = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months, 1));
  const lastDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate();
  cutoff.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return points.filter((p) => p.time >= cutoff.getTime());
}


var urls = { grid: "https://energy.nordl.dev/data/fingrid-v1.json", market: "https://stocks.nordl.dev/data/economic-feeds.json" };
var mk = (name, width, color, unit, labels, ids) => ({
  name,
  width,
  color,
  unit,
  labels,
  ids,
  ...unit === "MW" ? { group: "grid", desk: "Nordl Energy", source: "Fingrid", base: "dispatch", options: { "6h": "6h", "1h": "1h", "3h": "3h", "24h": "24h" } } : { group: "market", desk: "Stockwatch", source: "U.S. EIA", options: { "3M": "3M", "1Y": "1Y", ALL: "All" } }
});
var boards = {
  dispatch: mk("Finland power balance", 8, "#38d9bb", "MW", ["Production", "Consumption"], [192, 193]),
  renewables: mk("Wind and hydro", 6, "#86afff", "MW", ["Wind", "Hydro"], [181, 191]),
  balance: mk("Finland generation gap", 6, "#f6bc67", "MW", ["Production minus consumption"], [192, 193]),
  crude: mk("Crude oil", 6, "#ffba68", "USD/barrel", ["Brent", "WTI"], ["eia:RBRTE", "eia:RWTC"]),
  gas: mk("Henry Hub gas", 4, "#c2a0ff", "USD/MMBtu", ["Natural gas"], ["eia:RNGWHHD"]),
  fuels: mk("New York Harbor fuels", 6, "#86afff", "USD/gallon", ["Heating oil", "Gasoline"], ["eia:EER_EPD2F_PF4_Y35NY_DPG", "eia:EER_EPMRU_PF4_Y35NY_DPG"])
};
var templates = { overview: ["Daily overview", ["dispatch", "gas", "crude", "renewables"]], electricity: ["Nordic electricity", ["dispatch", "balance", "renewables"]], oil: ["Oil and gas", ["crude", "fuels", "gas"]], blank: ["Blank", []] };
var model = layoutModel({ catalog: boards, templates, starts: ["overview", "electricity", "oil"] });
function age(group, t, now) {
  if (t > now || !Number.isFinite(t)) return "Unavailable";
  if (group === "market") return now - t > 4 * 864e5 ? "Stale" : "Daily";
  return now - t > 75 * 6e4 ? "Stale" : now - t > 6e5 ? "Delayed" : "Recent";
}
var check = (ok) => {
  if (!ok) throw Error("Unverified data revision");
};
function dataFor(group, doc, now) {
  const fi = group === "grid", step = 18e4;
  check(fi || group === "market");
  const src = fi ? adaptFingrid(doc, { authorized: true }) : adaptMacro(doc, { authorized: true });
  const published = Date.parse(src.generated);
  check(!src.rejected.length && published <= now && (!fi || src.attribution === "Fingrid / data.fingrid.fi"));
  const result = {};
  for (const [k, w] of Object.entries(boards)) {
    if (w.group !== group) continue;
    const sets = w.ids.map((id) => {
      const s = src.series.find((x) => fi ? x.id === id : x.key === id);
      check(s && s.points.length > 1);
      if (!fi) check(s.unit === w.unit && s.provider === "eia" && s.frequency === "business_day" && s.sourceUrl === "https://www.eia.gov/opendata/" && s.license === "Source: U.S. Energy Information Administration (EIA); attribution required");
      return new Map(s.points.map((p) => {
        check((fi ? p.endTime : p.time) <= published && (!fi || p.value === null || p.value >= 0));
        return [p.time, p.value];
      }));
    });
    let times = [...new Set(sets.flatMap((s) => [...s.keys()]))].sort((a, b) => a - b);
    if (fi) {
      const last = times.at(-1), len = Math.min(480, (last - times[0]) / step + 1);
      times = Array.from({ length: len }, (_, i) => last - (len - i - 1) * step);
    }
    const rows = times.map((t) => {
      const vs = sets.map((s) => s.get(t) ?? null);
      return k === "balance" ? [t, vs.every(Number.isFinite) ? vs[0] - vs[1] : null] : [t, ...vs];
    });
    const counts = Object.fromEntries(Object.keys(w.options).map((opt) => {
      const n = fi ? Math.min(rows.length, parseInt(opt, 10) * 20) : chartWindow(times.map((time) => ({ time })), opt).length;
      check(n > 1);
      return [opt, n];
    }));
    result[k] = { published, rows, counts, unit: w.unit };
  }
  return result;
}
function applyRevision(current, next) {
  for (const [k, n] of Object.entries(next)) {
    const old = current[k];
    if (!old) continue;
    check(n.published >= old.published && n.rows.at(-1)[0] >= old.rows.at(-1)[0]);
    if (n.published === old.published) check(JSON.stringify(n.rows) === JSON.stringify(old.rows));
  }
  return { ...current, ...next };
}


function inspect(def, option) {
  if (!Object.hasOwn(def.options, option)) throw Error("Unknown time window");
  if (def.views) return def.views[option];
  return { rows: def.rows.slice(-def.counts[option]), labels: def.labels, unit: def.unit };
}
function average(values, n = 7) {
  if (!Number.isInteger(n) || n < 1) throw Error("Invalid period");
  let sum = 0, count = 0;
  return values.map((v, i) => {
    if (Number.isFinite(v)) {
      sum += v;
      count++;
    }
    if (i >= n && Number.isFinite(values[i - n])) {
      sum -= values[i - n];
      count--;
    }
    return count === n ? sum / n : null;
  });
}
function segments(rows, index) {
  const runs = [];
  let run;
  for (const row of rows) {
    if (!Number.isFinite(row[index])) {
      run = null;
      continue;
    }
    if (!run) {
      run = [];
      runs.push(run);
    }
    run.push([row[0], row[index]]);
  }
  return runs;
}


var text = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var num = (v, n = 2) => Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: n, minimumFractionDigits: n }) : "\u2014";
var prec = (k) => ({ gas: 2, fuels: 3, generation: 1, dispatch: 0 })[k] ?? 2;
var fmt = (v, k) => num(v, prec(k));
var when = (t, k, short = false) => {
  if (typeof t === "string") return text(t);
  const d = new Date(t);
  if (k === "generation") return String(d.getUTCFullYear());
  const time = d.toISOString().slice(11, 16);
  if (k === "dispatch" && short) return time;
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: short ? void 0 : "numeric" }) + (k === "dispatch" ? " " + time + " UTC" : "");
};
var tones = (def, i) => [def.color, def.color === "#86afff" ? "#43d7b8" : "#80adff", "#e798e3", "#f6bc67"][i];
var svgline = (d, c, w = 2) => `<path d="${d}" stroke="${c}" fill="none" stroke-width="${w}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
function change(k, a, b) {
  if (!Number.isFinite(b) || !Number.isFinite(a) || a === 0) return "";
  const bp = k === "treasury", delta = (b - a) * (bp ? 100 : 100 / Math.abs(a));
  return `<span class="delta ${delta < 0 ? "negative" : ""}">${delta > 0 ? "+" : ""}${num(delta, bp ? 0 : 2)}${bp ? " bp" : "%"}</span>`;
}
function stats(k, def, s, i) {
  const r = s.rows[i];
  const delta = change(k, s.rows[0][1], r[1]);
  const since = when(s.rows[0][0], k).replace(" UTC", "");
  return `<div class="figure"><strong>${fmt(r[1], k)}</strong><span class="unit">${s.unit}</span>${delta}${delta ? `<small class="since">from ${since}</small>` : ""}</div>
    <div class="legend">${s.labels.map((l, j) => `<span><svg width="9" height="9" aria-hidden="true"><circle cx="4.5" cy="4.5" r="4" fill="${tones(def, j)}"/></svg>${l}${j === 0 ? "" : " <b>" + fmt(r[j + 1], k) + "</b>"}</span>`).join("")}
    <time>${when(r[0], k)}</time></div>`;
}
function bars(def, s) {
  const fill = s.unit === "%", digits = s.unit === "TWh" ? 2 : fill ? 1 : 0;
  const max = fill ? 100 : Math.max(1, ...s.rows.map((r) => r[1] ?? 0));
  return `<div class="figure"><strong>${num(s.total, digits)}</strong><span class="unit">${s.unit}</span></div>
    <div class="legend">${def.views.Fill ? "Norway \xB7 national" : "Seven countries \xB7 total"} ${fill ? " \xB7 marker shows normal" : ""}</div>
    <div class="ranks">${s.rows.map(([id, v, m]) => `<div class="bar"><b>${id}</b>
      <svg viewBox="0 0 100 8" aria-hidden="true" preserveAspectRatio="none"><rect width="100" height="8" rx="2" class="track"/>
      ${Number.isFinite(v) ? `<rect width="${100 * v / max}" height="8" fill="${def.color}" rx="2"/>` : ""}
      ${Number.isFinite(m) ? `<path d="M${m},0v8" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>` : ""}</svg>
      <strong>${num(v, digits)}${fill ? "%" : ""}</strong></div>`).join("")}</div>`;
}
function dataTable(k, def, option) {
  k = def.base || k;
  const s = inspect(def, option);
  return `<p>${text(def.source)} \xB7 ${def.when} \xB7 ${s.unit}</p><p>${text(def.detail)}</p>
    <div class="scroll" tabindex="0"><table><caption>Values in ${s.unit} \xB7 \u2014 indicates unavailable</caption>
    <thead><tr><th>${def.views ? "Area" : k === "generation" ? "Year" : "Date"}</th>${s.labels.map((l) => `<th>${l}</th>`).join("")}</tr></thead>
    <tbody>${[...s.rows].reverse().map(([t, ...vs]) => `<tr><th>${when(t, k)}</th>${vs.map((v) => `<td>${num(v, k === "dispatch" ? 1 : def.views ? 2 : prec(k))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function draw(host, k, def, option, id, big = false) {
  k = def.base || k;
  const original = inspect(def, option);
  if (def.views) {
    host.innerHTML = bars(def, original);
    return;
  }
  const base = original.rows.length;
  let length = base, start2 = 0, ma = false, playing;
  const stop = () => {
    clearInterval(playing);
    playing = null;
  };
  function paint() {
    stop();
    const end = start2 + length;
    const rows = original.rows.slice(start2, end).map((r) => [...r]);
    const labels = [...original.labels];
    if (ma) {
      const means = average(original.rows.map((r) => r[1]));
      labels.push("MA 7");
      rows.forEach((r, i) => r.push(means[start2 + i]));
    }
    const s = { ...original, rows, labels };
    const values = rows.flatMap((r) => r.slice(1)).filter(Number.isFinite);
    if (!values.length) {
      host.textContent = "No readings in this window.";
      return;
    }
    const first = rows[0][0], last = rows.at(-1)[0];
    const low = Math.min(...values), high = Math.max(...values), pad = (high - low) * 0.09 || 1;
    const min = low >= 0 ? Math.max(0, low - pad) : low - pad, max = high + pad, W = 800, H = 190;
    const x = (t) => +(W * (t - first) / (last - first)).toFixed(2), y = (v) => +(H * (max - v) / (max - min)).toFixed(2);
    const ticks = [0, 1, 2, 3, 4];
    const lines = labels.map((_, j) => segments(rows, j + 1).map((run) => {
      const d = run.map(([t, v], n) => (n ? "L" : "M") + x(t) + " " + y(v)).join("");
      if (run.length === 1) return `<circle cx="${x(run[0][0])}" cy="${y(run[0][1])}" r="2" fill="${tones(def, j)}"/>`;
      const area = `<path fill="url(#${id})" d="${d} L${x(run.at(-1)[0])} ${H} L${x(run[0][0])} ${H} Z"/>`;
      return (j === 0 ? area : "") + svgline(d, tones(def, j), j ? 1.65 : 2.1);
    }).join("")).join("");
    const axis = ticks.map((i) => {
      const t = first + (last - first) * i / 4;
      return `<span>${k === "generation" ? Math.round(new Date(first).getUTCFullYear() + i * (rows.length - 1) / 4) : last - first > 1460 * 864e5 ? new Date(t).getUTCFullYear() : last - first > 300 * 864e5 ? new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", year: "2-digit" }) : when(t, k, true)}</span>`;
    }).join("");
    const control = (a, label, symbol, disabled = false) => `<button type="button" data-chart="${a}" title="${label}" aria-label="${label}" ${disabled ? "disabled" : ""}>${symbol}</button>`;
    host.innerHTML = `<div class="readout"></div>
      <div class="axis"><div class="plot" tabindex="0" role="slider" aria-label="${text(def.name)} reading" aria-valuemin="1" aria-valuemax="${length}">
        <svg aria-hidden="true" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        <defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${def.color}" stop-opacity=".24"/><stop offset="1" stop-color="${def.color}" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map((i) => `<path class="guide" d="M0 ${i * H / 4}h${W}"/>`).join("")}${lines}<g class="cursor"></g></svg>
        </div><div class="ticks">${ticks.map((i) => `<span>${num(max - i * (max - min) / 4, max > 999 ? 0 : 2)}</span>`).join("")}</div>
        <div class="times">${axis}</div></div>
      ${big ? `<div class="zoom">${control("before", "Pan earlier", "\u2190", !start2)}${control("in", "Zoom in", "+", length < 6)}${control("out", "Zoom out", "\u2212", length === base)}${control("after", "Pan later", "\u2192", end === base)}
      ${control("all", "Reset chart", "Reset")}${control("ma", "Toggle seven-point moving average", ma ? "Hide MA 7" : "MA 7", base < 7)}
      ${control("play", "Replay observations", "\u25B6 Replay")}</div>
      <p>${length} observations \xB7 ${when(first, k)} to ${when(last, k)}. Change is measured from the first value shown. ${ma ? "MA 7 follows the first series and requires seven consecutive readings." : ""}</p>` : ""}`;
    const plot = host.querySelector(".plot"), cursor = plot.querySelector(".cursor");
    let index = length - 1;
    function move(i) {
      index = Math.max(0, Math.min(i, length - 1));
      const r = rows[index], cx = x(r[0]);
      host.querySelector(".readout").innerHTML = stats(k, def, s, index);
      plot.setAttribute("aria-valuenow", index + 1);
      plot.setAttribute("aria-valuetext", when(r[0], k) + " " + labels.map((l, j) => l + " " + fmt(r[j + 1], k) + " " + s.unit).join(", "));
      cursor.innerHTML = `<path d="M${cx},0V${H}" stroke="currentColor" opacity=".5" stroke-dasharray="4 5"/>` + r.slice(1).map((v, j) => !Number.isFinite(v) ? "" : `<circle cx="${cx}" cy="${y(v)}" r="4" fill="${tones(def, j)}" stroke="var(--panel)" stroke-width="1.5"/>`).join("");
    }
    move(index);
    const pause = () => {
      stop();
      const b = host.querySelector("[data-chart=play]");
      if (b) b.textContent = "\u25B6 Replay";
    };
    plot.onpointerdown = plot.onpointermove = (e) => {
      if (playing) pause();
      const rect = plot.getBoundingClientRect(), t = first + (last - first) * (e.clientX - rect.left) / rect.width;
      let a = 0, b = length - 1;
      while (b - a > 1) {
        const mid = a + b >> 1;
        if (rows[mid][0] > t) b = mid;
        else a = mid;
      }
      move(t - rows[a][0] <= rows[b][0] - t ? a : b);
    };
    plot.onpointerleave = (e) => {
      if (e.pointerType === "mouse" && !playing) move(length - 1);
    };
    plot.onkeydown = (e) => {
      const keys = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: length - 1 };
      if (Object.hasOwn(keys, e.key)) {
        e.preventDefault();
        pause();
        move(keys[e.key]);
      }
    };
    if (!big) return;
    host.querySelector(".zoom").onclick = (e) => {
      const op = e.target.dataset.chart;
      if (!op) return;
      if (op === "play") {
        if (playing) return pause();
        if (index === length - 1) move(0);
        e.target.textContent = "Pause";
        playing = setInterval(() => {
          if (!plot.isConnected || !plot.closest("dialog[open]") || index === length - 1) return pause();
          move(index + 1);
        }, 145);
        return;
      }
      const step = Math.max(1, Math.floor(length / 3));
      if (op === "ma") ma = !ma;
      if (op === "all") {
        start2 = 0;
        length = base;
        ma = false;
      }
      if (op === "before") start2 = Math.max(0, start2 - step);
      if (op === "after") start2 = Math.min(base - length, start2 + step);
      if (op === "in" || op === "out") {
        length = op === "in" ? Math.ceil(length / 2) : Math.min(base, length * 2);
        start2 = Math.max(0, end - length);
      }
      paint();
      host.querySelector("[data-chart=" + op + "]:not(:disabled)")?.focus();
    };
  }
  paint();
}


var $ = (s) => document.querySelector(s);
var dialog = $("dialog");
var key = "nordl-one-guest-v1";
var state = model.initial();
var prev = null;
var editing = false;
var data = {};
var saved = null;
var dirty = false;
var timer;
var pending = false;
var report = "Checking published data\u2026";
var failed = [];
var active = () => model.board(state);
var options = (obj, value) => Object.entries(obj).map(([v, l]) => `<option value="${text(v)}" ${v === String(value) ? "selected" : ""}>${text(l)}</option>`).join("");
var button = (op, label, extra = "") => `<button type="button" data-op="${op}" ${extra}>${text(label)}</button>`;
var flash = (m) => {
  $("#notice").textContent = m;
  clearTimeout(timer);
  timer = setTimeout(() => $("#notice").textContent = "", 4200);
};
var theme = (light) => {
  document.body.classList.toggle("light", light);
  $("#theme").textContent = light ? "Dark mode" : "Light mode";
};
try {
  const raw = localStorage.getItem(key);
  if (raw !== null) {
    const entry = raw.length < 65536 ? JSON.parse(raw) : null;
    if (!entry || !model.valid(entry.layout) || typeof entry.light !== "boolean") throw Error();
    saved = raw;
    state = entry.layout;
    theme(entry.light);
  }
} catch {
  flash("Could not read saved layouts. Working in this tab only.");
}
function modal(title, body, confirm, run, large = false) {
  dialog.className = large ? "large" : "";
  dialog.innerHTML = `<div class="d-head"><h2 id="dialog-title">${text(title)}</h2>${button("close", "Close")}</div>
 <form>${body}<div class="error" role="alert"></div>${confirm ? `<div class="end"><button type="submit" class="primary">${text(confirm)}</button></div>` : ""}</form>`;
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    try {
      run?.(Object.fromEntries(new FormData(e.currentTarget)));
      dialog.close();
    } catch (err) {
      dialog.querySelector(".error").textContent = err.message;
    }
  };
  dialog.showModal();
}
function card(w, i) {
  const d = boards[w.kind], s = data[w.kind], name = w.title || d.name;
  const t = s?.rows.at(-1)[0], fresh = s ? age(d.group, t, Date.now()) : "Unavailable";
  const note = failed.includes(d.group) && s ? s.snapshot ? "Saved snapshot \xB7 " : "Last checked \xB7 " : "";
  const status = s ? `${note}${fresh} \xB7 ${when(t, d.base || w.kind)}` : pending ? "Loading\u2026" : "Unavailable";
  return `<article class="w${w.width}" data-i="${i}">
 ${editing ? `<div class="editbar">${button("up", "Move earlier", i ? "" : "disabled")}${button("down", "Move later", i < active().widgets.length - 1 ? "" : "disabled")}${button("widget", "Settings")}${button("remove", "Remove widget", 'class="danger"')}</div>` : ""}
 <div class="card-head"><div><span class="desk">${d.desk}</span><h2>${text(name)}</h2></div>
 <select aria-label="Window for ${text(name)}">${options(d.options, w.option)}</select></div>
 <div class="drawing">${s ? "" : `<p>${pending ? "Checking the source\u2026" : "No verified readings available. Try refreshing later."}</p>`}</div>
 <footer><span class="${fresh === "Stale" || note ? "stale" : ""}">${status}</span><div class="actions">${button("data", "Data & source")}${button("expand", "Expand", s ? "" : "disabled")}</div></footer></article>`;
}
function render() {
  const b = active();
  $("#boards").innerHTML = state.boards.map((x) => button("select", x.name, `data-id="${x.id}" ${b === x ? 'aria-current="page"' : ""}`)).join("") + button("new", "New dashboard");
  $("#save").textContent = saved && !dirty ? "Forget layout" : "Save on device";
  $("#desk").innerHTML = `<div class="crumb">MY DASHBOARDS</div><div class="title"><h1>${text(b.name)}</h1>
 <div class="actions">${prev ? button("undo", "Undo") : ""}${editing ? button("rename", "Rename") + button("delete", "Delete dashboard", state.boards.length === 1 ? "disabled" : "") : ""}
 ${button("edit", editing ? "Done" : "Edit layout")}${button("add", "Add widget", 'class="primary"')}</div></div>
 <div class="meta">${b.widgets.length} ${b.widgets.length === 1 ? "widget" : "widgets"} <i></i> ${saved ? dirty ? "Unsaved changes" : "Saved on this browser" : "This tab only"}${saved && dirty ? button("forget", "Forget layout") : ""}</div>
 <div class="cards">${b.widgets.map(card).join("") || '<div class="empty"><h2>Choose your first widget</h2><p>Use Add widget to start with a chart from Energy or Stockwatch.</p></div>'}</div>`;
  document.querySelectorAll("article").forEach((el, i) => {
    const w = b.widgets[i], s = data[w.kind];
    if (s) draw(el.querySelector(".drawing"), w.kind, { ...boards[w.kind], ...s }, w.option, "g" + i);
  });
  $("#status").textContent = report;
}
function change2(action) {
  const n = model.change(state, action);
  if (action.op !== "select") prev = state;
  else prev = null;
  state = n;
  dirty = true;
  render();
}
function setup(index) {
  const old = active().widgets[index];
  const choice = Object.fromEntries(Object.entries(boards).map(([k, v]) => [k, v.name]));
  const fields = (w) => `<label>Title<input maxlength="40" name="title" placeholder="${boards[w.kind].name}" value="${text(w.title)}"></label>
 <label>Window<select name="option">${options(boards[w.kind].options, w.option)}</select></label>
 <label>Width on a large screen<select name="width">${options(model.sizes, w.width)}</select></label>`;
  modal(old ? "Widget settings" : "Add widget", `<label>Chart<select name="kind">${options(choice, old?.kind || "dispatch")}</select></label>
 <div id="fields">${fields(old || model.makeWidget("dispatch"))}</div>`, old ? "Apply" : "Add to dashboard", (f) => change2({ op: old ? "configure" : "add", index, widget: { ...f, width: Number(f.width), title: f.title.trim() } }));
  $("dialog select[name=kind]").onchange = (e) => $("#fields").innerHTML = fields(model.makeWidget(e.target.value));
}
function study(w, expand) {
  const k = w.kind, d = boards[k], s = data[k], fi = d.group === "grid", title = w.title || d.name;
  const info = fi ? "Fingrid / data.fingrid.fi \xB7 CC BY 4.0. Three-minute intervals, shown at their start. Consumption is calculated. " + (k === "balance" ? "Generation minus consumption is a calculated difference, not measured trade." : "") : "U.S. Energy Information Administration (EIA). Spot prices on published dates. Missing values are left blank.";
  const full = { ...s, ...d, detail: info, when: s ? "Published " + new Date(s.published).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "" };
  const link = fi ? "https://data.fingrid.fi/en/" : "https://www.eia.gov/opendata/";
  const source = `<p><a href="${link}">${d.source} \u2197</a> \xB7 <a href="${urls[d.group]}">Nordl data file \u2197</a></p>`;
  modal(title, expand ? '<div id="study"></div>' + source : source + (s ? dataTable(k, full, w.option) : `<p>${text(info)}</p>`), null, null, true);
  if (expand) draw($("#study"), k, full, w.option, "study-chart", true);
}
function save(remove) {
  modal(remove ? "Forget this layout?" : "Save on this device?", remove ? "<p>Remove the saved copy on this browser. Your dashboards stay open in this tab.</p>" : "<p>This browser will keep your dashboard names, widget choices, active dashboard and theme. Anyone using this browser profile can see them. Avoid personal information. Changes are saved only when you choose Save on device.</p>", remove ? "Delete saved copy" : "Save layout", () => {
    if (localStorage.getItem(key) !== saved) throw Error("The saved copy changed in another tab. Reload before saving.");
    const raw = JSON.stringify({ layout: state, light: document.body.classList.contains("light") });
    if (remove) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
    saved = remove ? null : raw;
    dirty = false;
    render();
    flash(remove ? "Saved copy deleted" : "Saved on this browser");
  });
}
$("#theme").onclick = () => {
  theme(!document.body.classList.contains("light"));
  dirty = true;
  render();
};
$("#save").onclick = () => save(saved && !dirty);
$("main").onclick = (e) => {
  const target = e.target.closest("button[data-op]");
  if (!target) return;
  const op = target.dataset.op, index = Number(target.closest("article")?.dataset.i);
  try {
    switch (op) {
      case "select":
        editing = false;
        change2({ op, id: target.dataset.id });
        break;
      case "new":
        modal("New dashboard", `<label>Name<input name="name" required maxlength="40" autofocus></label><label>Start with<select name="template">${options(Object.fromEntries(Object.entries(templates).map(([k, [v]]) => [k, v])), "blank")}</select></label>`, "Create", (f) => {
          editing = false;
          change2({ op: "create", ...f });
        });
        break;
      case "rename":
        modal("Rename dashboard", `<label>Name<input name="name" required value="${text(active().name)}" maxlength="40"></label>`, "Rename", (f) => change2({ op, ...f }));
        break;
      case "delete":
        modal("Delete dashboard?", `<p>Remove ${text(active().name)} from this tab?</p>`, "Remove dashboard", () => change2({ op }));
        break;
      case "add":
        setup();
        break;
      case "widget":
        setup(index);
        break;
      case "expand":
      case "data":
        study(active().widgets[index], op === "expand");
        break;
      case "up":
      case "down":
        change2({ op: "move", index, delta: op === "up" ? -1 : 1 });
        break;
      case "remove":
        change2({ op, index });
        break;
      case "edit":
        editing = !editing;
        render();
        break;
      case "undo":
        if (prev) {
          state = prev;
          prev = null;
          dirty = true;
          render();
        }
        break;
      case "forget":
        save(true);
        break;
    }
  } catch (err) {
    flash(err.message);
  }
};
$("#desk").onchange = (e) => {
  if (!e.target.matches("article select")) return;
  const index = Number(e.target.closest("article").dataset.i);
  change2({ op: "configure", index, widget: { ...active().widgets[index], option: e.target.value } });
  document.querySelectorAll("article select")[index].focus();
};
async function get(url) {
  const r = await fetch(url, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", cache: "no-cache", signal: AbortSignal.timeout(9e3) });
  if (r.status !== 200 || r.redirected || r.url !== new URL(url, location.href).href || !/^application\/json(?:\s*;|$)/i.test(r.headers.get("content-type") || "") || Number(r.headers.get("Content-Length")) > 15e5) throw Error();
  const reader = r.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  let count = 0, body = "";
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > 15e5) throw Error();
      body += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    await reader.cancel().catch(() => {
    });
    throw err;
  }
  return JSON.parse(body + decoder.decode());
}
async function refresh() {
  if (pending) return;
  pending = true;
  $("#refresh").disabled = true;
  $("#status").textContent = "Checking published data\u2026";
  const results = await Promise.allSettled(Object.entries(urls).map(async ([group, url]) => {
    const doc = await get(url);
    data = applyRevision(data, dataFor(group, doc, Date.now()));
  }));
  failed = Object.keys(urls).filter((_, i) => results[i].status === "rejected");
  pending = false;
  $("#refresh").disabled = false;
  report = failed.length ? "Refresh unavailable for " + failed.map((k) => k === "market" ? "Stockwatch" : "Energy").join(" and ") + ". Showing the last verified readings where available." : "Checked both published feeds at " + (/* @__PURE__ */ new Date()).toISOString().slice(11, 16) + " UTC. Each chart shows its observation date.";
  render();
}
$("#refresh").onclick = refresh;
async function start() {
  pending = true;
  $("#refresh").disabled = true;
  render();
  try {
    const snapshot = await get("./snapshot.json");
    for (const k of Object.keys(boards)) {
      const v = snapshot[k];
      if (!v || !Number.isSafeInteger(v.published) || v.published > Date.now() || !Array.isArray(v.rows) || v.rows.length < 2 || v.rows.length > 1e4 || !v.rows.every((row, i) => Array.isArray(row) && row.length === boards[k].labels.length + 1 && Number.isSafeInteger(row[0]) && row[0] <= v.published && (!i || v.rows[i - 1][0] < row[0]) && row.slice(1).every((n) => n === null || Number.isFinite(n))) || !Object.keys(boards[k].options).every((o) => Number.isInteger(v.counts[o]) && v.counts[o] >= 2 && v.counts[o] <= v.rows.length)) continue;
      data[k] = { rows: v.rows, counts: v.counts, published: v.published, snapshot: true };
    }
  } catch {
  }
  pending = false;
  render();
  refresh();
}
setInterval(() => {
  if (!document.hidden && !dialog.open && !editing && !document.querySelector("article:focus-within") && !pending) refresh();
}, 6e5);
start();
