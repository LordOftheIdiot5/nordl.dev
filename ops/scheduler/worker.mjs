import {runScheduledHealth} from './health-dispatch.mjs';
// Nordl scheduler: starts every platform's scheduled GitHub workflows on time.
//
// GitHub's own cron is best effort: firings run hours late or are dropped. This Worker runs every five
// minutes on Cloudflare (which keeps time), works out each job's latest scheduled slot from the same
// cron lines the workflows declare, and starts the workflow only when GitHub has not run it since that
// slot. Dependent jobs wait for their dependency (briefing -> nordl.dev deploy -> archive). A failed run
// is retried once; a job still missing an hour after its slot is reported as late (and alerted, when a
// Telegram bot is configured). The GitHub cron lines stay in place as a fallback; a job is never started
// twice for one slot because a run created after the slot, by anyone, counts.
//
// Secrets (set with `wrangler secret put`, never in source): GITHUB_DISPATCH_TOKEN (fine-grained,
// Actions: read and write on the listed repositories); optional TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.
import JOBS from "./jobs.json" with { type: "json" };
import FEEDS from "./feeds.json" with { type: "json" };
import VISITS from "./visits.json" with { type: "json" };

export const OWNER = "LordOftheIdiot5";
const GRACE_MIN = 3;          // let an on-time GitHub firing start first
const LATE_MIN = 60;          // report a job that still has no successful run after this
const DEP_WAIT_MIN = 90;      // start a dependent job anyway after waiting this long
const MAX_LOOKBACK_H = 26;
const API = "https://api.github.com";

/* ---------- cron: "m h dom mon dow", with *, lists, ranges and steps ---------- */
function field(spec, lo, hi) {
  const out = new Set();
  for (const part of spec.split(",")) {
    const [range, stepS] = part.split("/");
    const step = stepS ? Number(stepS) : 1;
    let a = lo, b = hi;
    if (range !== "*") { const [x, y] = range.split("-").map(Number); a = x; b = y === undefined ? (stepS ? hi : x) : y; }
    if (![a, b, step].every(Number.isInteger) || step < 1 || a < lo || b > hi) throw new Error("bad cron field " + spec);
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}
export function parseCron(expr) {
  const p = expr.trim().split(/\s+/);
  if (p.length !== 5) throw new Error("bad cron " + expr);
  const dow = field(p[4].replace(/\b7\b/g, "0"), 0, 6);
  return { min: [...field(p[0], 0, 59)].sort((a, b) => b - a), hour: [...field(p[1], 0, 23)].sort((a, b) => b - a),
           dom: field(p[2], 1, 31), mon: field(p[3], 1, 12), dow, domAny: p[2] === "*", dowAny: p[4] === "*" };
}
/** Latest time <= now (UTC) that matches any of the cron lines, within MAX_LOOKBACK_H; or null. */
export function lastSlot(crons, now) {
  let best = null;
  for (const expr of crons) {
    const c = parseCron(expr);
    for (let back = 0; back <= 2; back++) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - back));
      const domOk = c.dom.has(d.getUTCDate()), dowOk = c.dow.has(d.getUTCDay());
      const dayOk = c.mon.has(d.getUTCMonth() + 1) && (c.domAny || c.dowAny ? domOk && dowOk : domOk || dowOk);
      if (!dayOk) continue;
      let found = null;
      for (const h of c.hour) {
        for (const m of c.min) {
          const t = new Date(d.getTime() + (h * 60 + m) * 60000);
          if (t <= now) { found = t; break; }
        }
        if (found) break;
      }
      if (found) { if (!best || found > best) best = found; break; }
    }
  }
  return best && now - best <= MAX_LOOKBACK_H * 3600000 ? best : null;
}

/* ---------- GitHub ---------- */
async function gh(env, path, init = {}, fetcher = fetch) {
  if (!env.GITHUB_DISPATCH_TOKEN) throw new Error("missing GITHUB_DISPATCH_TOKEN");
  const r = await fetcher(API + path, { ...init, redirect: "manual", headers: { Authorization: "Bearer " + env.GITHUB_DISPATCH_TOKEN,
    Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "nordl-scheduler", "Content-Type": "application/json" } });
  if (r.status >= 300 && r.status < 400) throw new Error("github redirect " + r.status);
  return r;
}
export async function runsSince(env, job, since, fetcher = fetch) {
  const q = `/repos/${OWNER}/${job.repo}/actions/workflows/${job.workflow}/runs?branch=main&per_page=10&created=%3E%3D${since.toISOString().slice(0, 19)}Z`;
  const r = await gh(env, q, {}, fetcher);
  if (!r.ok) throw new Error(`runs ${job.repo}/${job.workflow}: http ${r.status}`);
  const d = await r.json();
  return (d.workflow_runs || []).map((w) => {
    const run = { status: w.status, conclusion: w.conclusion, created: w.created_at, url: w.html_url, event: w.event };
    if (recoveryJob(job) && w.head_branch === "main" && w.path === ".github/workflows/" + job.workflow &&
        [w.repository, w.head_repository].every(repo => repo?.full_name?.toLowerCase() === (OWNER + "/" + job.repo).toLowerCase()) &&
        Number.isSafeInteger(w.id) && w.id > 0 && Number.isSafeInteger(w.run_attempt) && w.run_attempt > 0 &&
        typeof w.head_sha === "string" && /^[a-f0-9]{40}$/.test(w.head_sha)) {
      run.receipt = { id: w.id, attempt: w.run_attempt, sha: w.head_sha };
    }
    return run;
  });
}

// DB04's default dispatch is only a restore test. Even a green scheduled
// workflow can skip its backup job. Never request remote writes here.
const recoveryJob = job => job.repo === "nordl-sentinel" && job.workflow === "private-recovery-backup.yml";
async function recoveryEvidence(env, runs, slot, now, fetcher) {
  const current = runs.filter(r => Date.parse(r.created) >= +slot && Date.parse(r.created) <= +now);
  const scheduled = current.filter(r => r.event === "schedule").sort((a,b) => Date.parse(b.created) - Date.parse(a.created));
  const run = scheduled[0];
  if (!run) return current.some(r => r.event === "workflow_dispatch") ? "verification only" : "missing schedule";
  if (!run.receipt || scheduled[1]?.created === run.created) return "unverified";
  if (run.status !== "completed") return "running";
  if (run.conclusion !== "success") return run.conclusion === "skipped" ? "skipped" : "unsuccessful";
  const { id, attempt, sha } = run.receipt;
  const response = await gh(env, '/repos/' + OWNER + '/nordl-sentinel/actions/runs/' + id + '/attempts/' + attempt + '/jobs?per_page=10', {}, fetcher);
  if (!response.ok) return "unverified";
  const { jobs, total_count } = await response.json();
  if (!Array.isArray(jobs) || jobs.length > 10 || jobs.length !== total_count) return "unverified";
  const backups = jobs.filter(j => j?.name === "backup");
  const job = backups[0];
  if (backups.length !== 1 || job.run_id !== id || job.run_attempt !== attempt || job.head_sha !== sha ||
      job.head_branch !== "main" || job.status !== "completed") return "unverified";
  if (job.conclusion === "skipped") return "skipped";
  const steps = job.steps?.filter(s => s?.name === "Export, restore, archive and verify readback");
  return job.conclusion === "success" && steps?.length === 1 && steps[0].status === "completed" &&
    steps[0].conclusion === "success" ? "verified" : "unverified";
}
export async function dispatch(env, job, fetcher = fetch) {
  const r = await gh(env, `/repos/${OWNER}/${job.repo}/actions/workflows/${job.workflow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) }, fetcher);
  if (r.status !== 204) throw new Error(`dispatch ${job.repo}/${job.workflow}: http ${r.status}`);
}

/* ---------- one tick ---------- */
export const key = (j) => j.repo + "/" + j.workflow;
/**
 * Decide and act for every job. `state` maps job key -> {slot, done, dispatched, retried, late, last}.
 * Returns {state, actions}. Pure apart from the injected GitHub calls.
 */
export async function tick(env, now, state, { jobs = JOBS, fetcher = fetch, alert = async () => {} } = {}) {
  const actions = [];
  const byKey = new Map(jobs.map((j) => [key(j), j]));
  for (const job of jobs) {
    if (job.disabled) continue;
    const k = key(job), slot = lastSlot(job.crons, now);
    if (!slot) continue;
    const slotIso = slot.toISOString();
    let s = state[k];
    if (!s || s.slot !== slotIso) s = state[k] = { slot: slotIso, done: false, dispatched: null, retried: false, late: false, last: s?.last || null };
    // Re-evaluate old success flags saved before readback proof was required.
    const recovery = recoveryJob(job);
    if (s.done && (!recovery || s.backupEvidence === "verified")) continue;
    if (recovery) s.done = false;
    const minutes = (now - slot) / 60000;
    if (minutes < GRACE_MIN) continue;
    if (recovery) {
      s.backupEvidence = "unverified";
      try {
        const runs = await runsSince(env, job, slot, fetcher);
        const latest = runs[0];
        s.last = latest ? { status: latest.status, conclusion: latest.conclusion, created: latest.created, event: latest.event } : null;
        s.backupEvidence = await recoveryEvidence(env, runs, slot, now, fetcher);
      } catch {
        // A missing receipt is never proof of a completed backup.
      }
      s.done = s.backupEvidence === "verified";
      if (s.done) s.late = false;
      actions.push({ job: k, action: s.done ? "ok" : s.backupEvidence === "running" ? "running" : "unverified", detail: s.backupEvidence });
      if (!s.done && !s.late && minutes >= LATE_MIN) {
        s.late = true;
        actions.push({ job: k, action: "late", detail: s.backupEvidence });
        await alert("Nordl scheduler: " + k + " scheduled backup is unconfirmed (" + s.backupEvidence + ") for " + slotIso);
      }
      continue;
    }
    let runs;
    try { runs = await runsSince(env, job, slot, fetcher); }
    catch (e) { actions.push({ job: k, action: "error", detail: String(e.message || e) }); continue; }
    const newest = runs[0] || null;
    if (newest) s.last = newest;
    const success = runs.find((r) => r.conclusion === "success");
    const active = runs.find((r) => r.status !== "completed");
    if (success) { s.done = true; actions.push({ job: k, action: "ok", detail: success.event }); continue; }
    if (active) { actions.push({ job: k, action: "running" }); continue; }
    // A dependency must have succeeded since its own latest slot before this job starts (bounded wait).
    if (job.after && !s.dispatched) {
      const dep = byKey.get(job.after), depState = dep && state[key(dep)];
      if (dep && !(depState && depState.done) && minutes < DEP_WAIT_MIN) { actions.push({ job: k, action: "waiting", detail: job.after }); continue; }
    }
    const failed = runs.find((r) => r.status === "completed" && r.conclusion && r.conclusion !== "success");
    const shouldStart = !runs.length ? !s.dispatched : failed && !s.retried;
    if (shouldStart) {
      try {
        await dispatch(env, job, fetcher);
        if (failed) s.retried = true;
        s.dispatched = now.toISOString();
        actions.push({ job: k, action: failed ? "retried" : "started" });
      } catch (e) { actions.push({ job: k, action: "error", detail: String(e.message || e) }); }
      continue;
    }
    if (minutes >= LATE_MIN && !s.late) {
      s.late = true;
      actions.push({ job: k, action: "late", detail: failed ? "failed after retry" : "no successful run" });
      await alert(`Nordl scheduler: ${k} has no successful run for its ${slotIso.slice(0, 16)}Z slot (${failed ? "failed after one retry" : "not completed"}). ${s.last?.url || ""}`);
    }
  }
  return { state, actions };
}

/* ---------- daily readings that need no GitHub ---------- */
/**
 * Opens an address that makes one of our own sites take its daily reading. Works while GitHub is blocked.
 * The site files the reading under the current UTC day, so a slot is only acted on during its own day.
 * Tried every five minutes until the answer says the day is stored; the site itself reads its source only once.
 * `state` maps visit name -> {slot, done, tries, late, at, detail}.
 */
export async function visit(now, state, { visits = VISITS, fetcher = fetch, alert = async () => {} } = {}) {
  const actions = [];
  for (const v of visits) {
    const slot = lastSlot(v.crons, now), today = now.toISOString().slice(0, 10);
    if (!slot || slot.toISOString().slice(0, 10) !== today) continue;
    const slotIso = slot.toISOString();
    let s = state[v.name];
    if (!s || s.slot !== slotIso) s = state[v.name] = { slot: slotIso, done: false, tries: 0, late: false, at: null, detail: null };
    if (s.done) continue;
    s.tries++; s.at = now.toISOString();
    try {
      const r = await fetcher(v.url, { headers: { "Cache-Control": "no-cache", "User-Agent": "nordl-scheduler" }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error("http " + r.status);
      const d = await r.json(), got = pick(d, v.dayField);
      s.detail = [d.status, got].filter(Boolean).join(" ").slice(0, 60) || "no day in the answer";
      const wanted = v.dayBefore ? new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10) : today;
      s.done = got === wanted && (!v.okStatus || v.okStatus.includes(d.status));
    } catch (e) { s.detail = String(e.message || e).slice(0, 60); }
    actions.push({ job: "visit/" + v.name, action: s.done ? "ok" : "again", detail: s.detail });
    if (!s.done && !s.late && now - slot >= LATE_MIN * 60000) {
      s.late = true;
      await alert(`Nordl scheduler: the daily reading ${v.name} is not stored for ${today} (${s.detail}).`);
    }
  }
  return actions;
}

/* ---------- freshness of the public sites ---------- */
export const CHECKS = [
  { name: "stockwatch-scan", url: "https://stocks.nordl.dev/data/signals.json", field: "generated", maxHours: 3, weekdaysOnly: true },
  { name: "stockwatch-news", url: "https://stocks.nordl.dev/data/news-universe/index.json", field: "generated", maxHours: 6, weekdaysOnly: true },
  { name: "energy", url: "https://energy.nordl.dev/data/energy.json", field: "generated", maxHours: 3 },
  { name: "nordl-live-feeds", url: "https://nordl.dev/data/live/index.json", field: "generatedAt", maxHours: 2 },
  { name: "crypto-daily", url: "https://crypto.nordl.dev/api/daily-prices", field: "generatedAt", maxHours: 30 },
];
// Every published feed Nordl One reads, with a limit set from its collector's cadence. Checked hourly
// (a full pass reads ~20 MB, so every five minutes would waste GitHub Pages bandwidth).
export { FEEDS };
// Dotted path with negative array indexes, e.g. "rows.-1.snapshot_generated".
export function pick(doc, path) {
  let v = doc;
  for (const part of path.split(".")) {
    if (v == null) return undefined;
    v = Array.isArray(v) && /^-?\d+$/.test(part) ? v.at(Number(part)) : v[part];
  }
  return v;
}
export async function freshness(now, fetcher = fetch, checks = CHECKS) {
  const out = [];
  const weekday = now.getUTCDay() >= 1 && now.getUTCDay() <= 5;
  for (const c of checks) {
    try {
      const r = await fetcher(c.url, { headers: { "Cache-Control": "no-cache", "User-Agent": "nordl-scheduler" } });
      const d = await r.json();
      const raw = pick(d, c.field), t = typeof raw === "number" ? raw : Date.parse(raw), hours = (now - t) / 3600000;
      const stale = !Number.isFinite(t) || (hours > c.maxHours && (!c.weekdaysOnly || (weekday && now.getUTCHours() >= 8 && now.getUTCHours() <= 19)));
      out.push({ name: c.name, updated: Number.isFinite(t) ? new Date(t).toISOString() : null, hours: Number.isFinite(hours) ? Math.round(hours * 10) / 10 : null, maxHours: c.maxHours, stale });
    } catch (e) { out.push({ name: c.name, error: String(e.message || e), stale: true }); }
  }
  return out;
}

// One alert per late episode; a recovery note when it is fresh again. Mutates alerted.
export function alerts(results, alerted, now) {
  const late = [], recovered = [];
  for (const f of results) {
    if (f.stale && !alerted[f.name]) {
      alerted[f.name] = now.toISOString();
      late.push(`- ${f.name}: ${f.error ? "unreadable (" + f.error.slice(0, 60) + ")" : (f.hours ?? "?") + " h old" + (f.maxHours ? ", limit " + f.maxHours + " h" : "")}`);
    }
    if (!f.stale && alerted[f.name]) { delete alerted[f.name]; recovered.push(f.name); }
  }
  return { late, recovered };
}
// Alerts go straight to Telegram when this Worker has the bot secrets; otherwise through the Stockwatch
// workflow "Nordl alert relay", which holds the same secrets, so they are never copied between systems.
export const RELAY = { repo: "stockwatch", workflow: "nordl-alert.yml" };
export async function telegram(env, text, fetcher = fetch) {
  text = String(text).slice(0, 3500);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    await fetcher(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }) }).catch(() => {});
    return "direct";
  }
  if (!env.GITHUB_DISPATCH_TOKEN) return "none";
  try {
    const r = await gh(env, `/repos/${OWNER}/${RELAY.repo}/actions/workflows/${RELAY.workflow}/dispatches`,
      { method: "POST", body: JSON.stringify({ ref: "main", inputs: { text } }) }, fetcher);
    return r.status === 204 ? "relay" : "relay-failed " + r.status;
  } catch { return "relay-failed"; }
}

/* ---------- Durable Object keeps the per-job state between ticks ---------- */
export class Scheduler {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const url = new URL(request.url);
    const now = new Date();
    if (url.pathname === "/tick") {
      const state = (await this.ctx.storage.get("state")) || {};
      const alerted = (await this.ctx.storage.get("staleAlerted")) || {};
      const visits = (await this.ctx.storage.get("visits")) || {};
      const visited = await visit(now, visits, { alert: (t) => telegram(this.env, t) });
      if (visited.length) await this.ctx.storage.put("visits", visits);
      const result = await tick(this.env, now, state, { alert: (t) => telegram(this.env, t) });
      result.actions.push(...visited);
      const fresh = await freshness(now);
      // Feed watchdog: once an hour, in the first tick of the hour; the last result is kept between passes.
      let feeds = (await this.ctx.storage.get("feeds")) || null;
      if (!feeds || now.getUTCMinutes() < 5 || now - Date.parse(feeds.at) > 3900000) {
        feeds = { at: now.toISOString(), results: await freshness(now, fetch, FEEDS) };
        await this.ctx.storage.put("feeds", feeds);
      }
      const { late, recovered } = alerts([...fresh, ...feeds.results], alerted, now);
      if (late.length) await telegram(this.env, "Nordl watchdog: late data\n" + late.join("\n"));
      if (recovered.length) await telegram(this.env, "Nordl watchdog: back to normal: " + recovered.join(", "));
      await this.ctx.storage.put({ state: result.state, staleAlerted: alerted, lastTick: { at: now.toISOString(), actions: result.actions, freshness: fresh, feeds } });
      return Response.json({ actions: result.actions });
    }
    // Read-only status: job states and site freshness. No secrets.
    const [state, lastTick, visits] = await Promise.all([this.ctx.storage.get("state"), this.ctx.storage.get("lastTick"), this.ctx.storage.get("visits")]);
    return Response.json({ generated: now.toISOString(), lastTick: lastTick || null, jobs: state || {}, visits: visits || {} }, { headers: { "Cache-Control": "no-store" } });
  }
}

const stub = (env) => env.SCHEDULER.get(env.SCHEDULER.idFromName("nordl"));
export default {
  async scheduled(controller, env, ctx) { ctx.waitUntil(stub(env).fetch("https://scheduler/tick")); ctx.waitUntil(runScheduledHealth(env,controller.scheduledTime)); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.pathname !== "/status") return new Response("Not found", { status: 404 });
    return stub(env).fetch("https://scheduler/status");
  },
};
