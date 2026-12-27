import test from "node:test";
import assert from "node:assert/strict";
import { parseCron, lastSlot, tick, visit, freshness, key } from "./worker.mjs";

const at = (s) => new Date(s);
const env = { GITHUB_DISPATCH_TOKEN: "test" };

// Fake GitHub: runs per job key; records dispatches.
function github(runs = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const m = url.match(/repos\/[^/]+\/([^/]+)\/actions\/workflows\/([^/]+)\/(runs|dispatches)/);
    const k = m[1] + "/" + m[2];
    if (m[3] === "dispatches") { calls.push(k); return new Response(null, { status: 204 }); }
    const since = decodeURIComponent(url.split("created=")[1]).slice(2);
    const list = (runs[k] || []).filter((r) => r.created_at >= since);
    return Response.json({ workflow_runs: list });
  };
  return { fetcher, calls };
}
const run = (created, status = "completed", conclusion = "success", event = "schedule") => ({ created_at: created, status, conclusion, event, html_url: "https://github.com/x" });

test("cron fields and last slot", () => {
  const c = parseCron("5 6-17 * * 1-5");
  assert.deepEqual([...c.hour].sort((a, b) => a - b), [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
  // Monday 7 Dec 2026 12:11 UTC -> 12:05 the same day
  assert.equal(lastSlot(["5 6-17 * * 1-5"], at("2026-12-07T12:11:00Z")).toISOString(), "2026-12-07T12:05:00.000Z");
  // Monday 05:00 -> no slot today yet, weekend has none -> Friday 17:05 is outside the 26 h lookback
  assert.equal(lastSlot(["5 6-17 * * 1-5"], at("2026-12-07T05:00:00Z")), null);
  // daily 06:45 at 06:44 -> yesterday 06:45
  assert.equal(lastSlot(["45 6 * * *"], at("2026-12-07T06:44:00Z")).toISOString(), "2026-12-06T06:45:00.000Z");
  // two lines: the latest wins
  assert.equal(lastSlot(["5 9,15 * * 0,6", "5 6-17 * * 1-5"], at("2026-12-06T16:00:00Z")).toISOString(), "2026-12-06T15:05:00.000Z");
  // steps and day-of-month
  assert.equal(lastSlot(["7,37 * * * *"], at("2026-12-07T12:40:00Z")).toISOString(), "2026-12-07T12:37:00.000Z");
  assert.equal(lastSlot(["40 5 10,25 * *"], at("2026-12-10T06:00:00Z")).toISOString(), "2026-12-10T05:40:00.000Z");
  assert.equal(lastSlot(["*/5 * * * *"], at("2026-12-07T12:13:30Z")).toISOString(), "2026-12-07T12:10:00.000Z");
});

const JOBS = [
  { repo: "stockwatch", workflow: "nordl-briefing.yml", crons: ["45 6 * * *"] },
  { repo: "nordl.dev", workflow: "pages.yml", crons: ["45 6 * * *"], after: "stockwatch/nordl-briefing.yml" },
  { repo: "nordl.dev", workflow: "briefing-archive.yml", crons: ["20 7 * * *"], after: "nordl.dev/pages.yml" },
];

test("starts a job GitHub skipped, never twice for one slot, waits for dependencies", async () => {
  const gh = github({ "nordl.dev/briefing-archive.yml": [run("2026-12-06T07:22:00Z")] });   // yesterday's archive ran
  const state = {};
  // 06:46: inside the grace period -> nothing
  let r = await tick(env, at("2026-12-07T06:46:00Z"), state, { jobs: JOBS, fetcher: gh.fetcher });
  assert.deepEqual(gh.calls, []);
  // 06:50: briefing started; pages waits for it; archive's latest slot is yesterday's (no run) -> started
  r = await tick(env, at("2026-12-07T06:50:00Z"), state, { jobs: JOBS, fetcher: gh.fetcher });
  assert.ok(gh.calls.includes("stockwatch/nordl-briefing.yml"));
  assert.ok(!gh.calls.includes("nordl.dev/pages.yml"));
  assert.equal(r.actions.find((a) => a.job === "nordl.dev/pages.yml").action, "waiting");
  // 06:55: briefing still has no run listed (just dispatched) -> not started again
  const before = gh.calls.length;
  await tick(env, at("2026-12-07T06:55:00Z"), state, { jobs: JOBS, fetcher: gh.fetcher });
  assert.equal(gh.calls.filter((c) => c === "stockwatch/nordl-briefing.yml").length, 1);
  assert.ok(gh.calls.length >= before);
});

test("dependency done -> dependent starts; a run created by anyone counts", async () => {
  const gh = github({ "stockwatch/nordl-briefing.yml": [run("2026-12-07T06:52:00Z", "completed", "success", "workflow_dispatch")],
                      "nordl.dev/briefing-archive.yml": [run("2026-12-06T07:21:00Z")] });
  const state = {};
  const r = await tick(env, at("2026-12-07T07:00:00Z"), state, { jobs: JOBS, fetcher: gh.fetcher });
  assert.equal(state[key(JOBS[0])].done, true);
  assert.deepEqual(gh.calls, ["nordl.dev/pages.yml"]);   // archive's 2026-12-06 slot already ran
  assert.equal(r.actions.find((a) => a.job === "nordl.dev/briefing-archive.yml").action, "ok");
});

test("a failed run is retried once, then reported late once", async () => {
  const job = [{ repo: "stockwatch", workflow: "open-data.yml", crons: ["40 4 * * 1-5"] }];
  const gh = github({ "stockwatch/open-data.yml": [run("2026-12-07T04:41:00Z", "completed", "failure")] });
  const state = {}, alerts = [];
  await tick(env, at("2026-12-07T04:50:00Z"), state, { jobs: job, fetcher: gh.fetcher, alert: async (t) => alerts.push(t) });
  assert.deepEqual(gh.calls, ["stockwatch/open-data.yml"]);
  await tick(env, at("2026-12-07T05:00:00Z"), state, { jobs: job, fetcher: gh.fetcher, alert: async (t) => alerts.push(t) });
  assert.equal(gh.calls.length, 1);                      // no second retry
  await tick(env, at("2026-12-07T05:45:00Z"), state, { jobs: job, fetcher: gh.fetcher, alert: async (t) => alerts.push(t) });
  await tick(env, at("2026-12-07T05:50:00Z"), state, { jobs: job, fetcher: gh.fetcher, alert: async (t) => alerts.push(t) });
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /open-data\.yml/);
});

test("a running or successful run means nothing to do; new slot resets", async () => {
  const job = [{ repo: "stockwatch", workflow: "scan.yml", crons: ["5 6-17 * * 1-5"] }];
  const gh = github({ "stockwatch/scan.yml": [run("2026-12-07T12:06:00Z", "in_progress", null, "workflow_dispatch")] });
  const state = {};
  let r = await tick(env, at("2026-12-07T12:10:00Z"), state, { jobs: job, fetcher: gh.fetcher });
  assert.equal(r.actions[0].action, "running");
  assert.deepEqual(gh.calls, []);
  r = await tick(env, at("2026-12-07T13:10:00Z"), state, { jobs: job, fetcher: gh.fetcher });
  assert.equal(state["stockwatch/scan.yml"].slot, "2026-12-07T13:05:00.000Z");
  assert.deepEqual(gh.calls, ["stockwatch/scan.yml"]);
});

test("freshness flags stale data and fetch errors", async () => {
  const now = at("2026-12-07T12:00:00Z");
  const fetcher = async (url) => url.includes("bad") ? Promise.reject(new Error("down")) : Response.json({ generated: "2026-12-07T06:00:00Z" });
  const out = await freshness(now, fetcher, [{ name: "a", url: "https://a", field: "generated", maxHours: 3 },
                                             { name: "b", url: "https://bad", field: "generated", maxHours: 3 }]);
  assert.equal(out[0].stale, true);
  assert.equal(out[0].hours, 6);
  assert.equal(out[1].stale, true);
});

test("every job in jobs.json has valid cron lines and a known dependency", async () => {
  const { default: jobs } = await import("./jobs.json", { with: { type: "json" } });
  const keys = new Set(jobs.map(key));
  for (const j of jobs) {
    for (const c of j.crons) parseCron(c);
    assert.ok(lastSlot(j.crons, at("2026-12-07T12:00:00Z")) !== undefined);
    if (j.after) assert.ok(keys.has(j.after), j.after);
  }
  assert.ok(jobs.length >= 39);
});

test("Crypto ping follows the 01:00 UTC collector gate, even across year boundaries", async () => {
  const { default: visits } = await import("./visits.json", { with: { type: "json" } });
  const prices = visits.filter(v => v.name === "crypto-daily-prices");
  assert.equal(prices.length, 1);
  const { crons } = prices[0];
  assert.deepEqual(crons, ["30 1 * * *"]);
  assert.equal(lastSlot(crons, at("2027-01-01T00:35:00Z")).toISOString(), "2026-12-31T01:30:00.000Z");
  assert.equal(lastSlot(crons, at("2027-01-01T01:35:00Z")).toISOString(), "2027-01-01T01:30:00.000Z");
});

import { pick, alerts, FEEDS } from "./worker.mjs";
test("feed list is well formed and covers Nordl One's feeds", () => {
  assert.ok(FEEDS.length >= 30);
  const names = new Set();
  for (const f of FEEDS) {
    // the outage file lives on a branch of the energy repo, not on the site; only this one address is allowed besides the sites
    if (f.url !== "https://raw.githubusercontent.com/LordOftheIdiot5/energy/live-outages/outages-live-v1.json")
      assert.match(f.url, /^https:\/\/(energy\.|stocks\.)?nordl\.dev\/data\/[\w/.-]+\.json$/);
    assert.ok(f.field && f.maxHours > 0 && !names.has(f.name)); names.add(f.name);
  }
});
test("paths with negative indexes and numeric stamps", async () => {
  assert.equal(pick({ rows: [{ t: "a" }, { t: "b" }] }, "rows.-1.t"), "b");
  assert.equal(pick({ meta: { generated: "x" } }, "meta.generated"), "x");
  const now = at("2026-12-21T12:00:00Z");
  const out = await freshness(now, async () => Response.json({ rows: [{ s: "2026-12-21T10:00:00Z" }], ms: Date.parse("2026-12-20T00:00:00Z") }),
    [{ name: "rows", url: "https://a", field: "rows.-1.s", maxHours: 3 }, { name: "ms", url: "https://b", field: "ms", maxHours: 24 }]);
  assert.deepEqual(out.map((f) => [f.name, f.hours, f.stale]), [["rows", 2, false], ["ms", 36, true]]);
});
test("alerts once per late episode and reports recovery", () => {
  const alerted = {}, now = at("2026-12-21T12:00:00Z");
  const late = [{ name: "a", stale: true, hours: 40, maxHours: 36 }, { name: "b", stale: true, error: "http 404" }, { name: "c", stale: false }];
  const first = alerts(late, alerted, now);
  assert.equal(first.late.length, 2); assert.match(first.late[0], /a: 40 h old, limit 36 h/);
  assert.equal(alerts(late, alerted, now).late.length, 0);
  const back = alerts([{ name: "a", stale: false }, { name: "b", stale: true }], alerted, now);
  assert.deepEqual(back, { late: [], recovered: ["a"] });
});

import { telegram, RELAY } from "./worker.mjs";
test("alerts: direct with bot secrets, else relayed through the Stockwatch workflow", async () => {
  const calls = [];
  const fetcher = async (url, init) => { calls.push([url, JSON.parse(init.body)]); return new Response(null, { status: url.includes("api.github.com") ? 204 : 200 }); };
  assert.equal(await telegram({ TELEGRAM_BOT_TOKEN: "b", TELEGRAM_CHAT_ID: "1" }, "hi", fetcher), "direct");
  assert.match(calls[0][0], /^https:\/\/api\.telegram\.org\/botb\/sendMessage$/);
  calls.length = 0;
  assert.equal(await telegram({ GITHUB_DISPATCH_TOKEN: "g" }, "x".repeat(5000), fetcher), "relay");
  assert.equal(calls[0][0], `https://api.github.com/repos/LordOftheIdiot5/${RELAY.repo}/actions/workflows/${RELAY.workflow}/dispatches`);
  assert.equal(calls[0][1].ref, "main"); assert.equal(calls[0][1].inputs.text.length, 3500);
  assert.equal(await telegram({}, "x", fetcher), "none");
});

const SUPPLY = [{ name: "supply", url: "https://crypto.nordl.dev/x", crons: ["17 3 * * *"], dayField: "day", okStatus: ["completed", "partial"] }];
test("a daily reading is taken once per day, tried again until stored, and never for another day", async () => {
  const state = {}, answers = [], seen = [];
  const fetcher = async (url) => { seen.push(url); const a = answers.shift(); if (a instanceof Error) throw a; return typeof a === "number" ? new Response("", { status: a }) : Response.json(a); };
  const go = (t, alert) => visit(at(t), state, { visits: SUPPLY, fetcher, alert });
  await go("2026-12-27T00:30:00Z"); await go("2026-12-27T03:15:00Z");          // yesterday's slot: not today's reading
  assert.equal(seen.length, 0);
  answers.push(new Error("offline"), 503, { status: "running", day: "2026-12-27" }, { status: "completed", day: "2026-12-26" }, { status: "completed", day: "2026-12-27" });
  for (const m of ["20", "25", "30", "35"]) { await go(`2026-12-27T03:${m}:00Z`); assert.equal(state.supply.done, false); }
  await go("2026-12-27T03:40:00Z"); assert.equal(state.supply.done, true); assert.equal(state.supply.tries, 5);
  await go("2026-12-27T03:45:00Z"); assert.equal(seen.length, 5);               // stored: not opened again
  const told = []; answers.push({ status: "failed", day: "2026-12-28" }, { status: "failed", day: "2026-12-28" }, { status: "failed", day: "2026-12-28" });
  for (const x of ["03:20", "04:20", "04:25"]) await go(`2026-12-28T${x}:00Z`, async (t) => told.push(t));
  assert.equal(state.supply.done, false); assert.equal(told.length, 1);         // one message after an hour, not one per try
});
test("a price list is stored when it ends on the day before", async () => {
  const v = [{ name: "prices", url: "https://crypto.nordl.dev/y", crons: ["30 1 * * *"], dayField: "assets.bitcoin.latest.day", dayBefore: true }], state = {};
  let day = "2026-12-25"; const fetcher = async () => Response.json({ assets: { bitcoin: { latest: { day } } } });
  await visit(at("2026-12-27T01:35:00Z"), state, { visits: v, fetcher }); assert.equal(state.prices.done, false);
  day = "2026-12-26"; await visit(at("2026-12-27T01:40:00Z"), state, { visits: v, fetcher }); assert.equal(state.prices.done, true);
});

const recovery = { repo: "nordl-sentinel", workflow: "private-recovery-backup.yml", crons: ["30 3 * * 0"] };
const due = at("2026-12-20T05:10:00Z");
const identity = { full_name: "LordOftheIdiot5/nordl-sentinel" };
const scheduled = { ...run("2026-12-20T04:05:00Z"), id: 401, run_attempt: 2, head_sha: "a".repeat(40),
  head_branch: "main", repository: identity, head_repository: identity, path: ".github/workflows/private-recovery-backup.yml" };
const proof = { name: "backup", run_id: scheduled.id, run_attempt: 2, head_sha: scheduled.head_sha,
  head_branch: "main", status: "completed", conclusion: "success",
  steps: [{ name: "Export, restore, archive and verify readback", status: "completed", conclusion: "success" }] };

async function inspectBackup(runs, jobs = [proof], state = {}, total = jobs?.length) {
  const calls = [], alerts = [];
  const fetcher = async (url, opts) => {
    calls.push([url, opts.method || "GET"]);
    if (url.includes("/workflows/")) return runs ? Response.json({ workflow_runs: runs }) : new Response(null, {status: 403});
    return jobs ? Response.json({ total_count: total, jobs }) : new Response(null, {status: 403});
  };
  const { actions } = await tick(env, due, state, { jobs: [recovery], fetcher, alert: msg => alerts.push(msg) });
  assert.ok(calls.every(([,method]) => method === "GET"));
  assert.ok(calls.length <= 2);
  if (calls.length === 2) assert.ok(calls[1][0].endsWith("/nordl-sentinel/actions/runs/401/attempts/2/jobs?per_page=10"));
  return { slot: state[key(recovery)], calls, alerts, actions };
}

test("Sentinel accepts a scheduled export with verified readback even after a later dry run", async () => {
  const state = {};
  const dry = { ...scheduled, id: 402, created_at: "2026-12-20T04:15:00Z", event: "workflow_dispatch" };
  const { slot, actions, alerts, calls } = await inspectBackup([dry, scheduled], [proof, {name:"restore-test"}], state);
  assert.equal(calls.length, 2);
  assert.equal(slot.done, true);
  assert.equal(slot.backupEvidence, "verified");
  assert.equal(actions[0].action, "ok");
  assert.equal(alerts.length, 0);
  assert.equal((await inspectBackup([], [], state)).calls.length, 0);
  assert.ok(!JSON.stringify(state).includes(scheduled.head_sha));
});

test("Sentinel never dispatches an export or credits dispatches, incomplete, failed or mismatched runs", async () => {
  for (const [runs, expected] of [
    [[], "missing schedule"], [null, "unverified"], [[{...scheduled,event:"workflow_dispatch"}], "verification only"],
    [[{...scheduled,conclusion:"failure"}], "unsuccessful"], [[{...scheduled,conclusion:"skipped"}], "skipped"],
    [[{...scheduled,status:"in_progress",conclusion:null}], "running"],
    [[{...scheduled,created_at:"2026-12-19T04:00:00Z"}], "missing schedule"],
    [[{...scheduled,created_at:"2026-12-21T04:00:00Z"}], "missing schedule"],
    [[{...scheduled,head_repository:{full_name:"other/repo"}}], "unverified"],
    [[{...scheduled,path:"other.yml"}], "unverified"], [[{...scheduled,head_branch:"dev"}], "unverified"],
    [[scheduled, {...scheduled, created_at:"2026-12-20T04:16:00Z", conclusion:"failure"}], "unsuccessful"]
  ]) {
    const { slot, calls, alerts } = await inspectBackup(runs);
    assert.equal(slot.backupEvidence, expected);
    assert.equal(slot.done, false);
    assert.equal(calls.length, 1);
    assert.equal(alerts.length, 1);
  }
});

test("Sentinel rejects missing, mismatched and partial job receipts even for green runs", async () => {
  for (const jobs of [null, [], [proof,proof], ...[{run_id:3}, {run_attempt:1}, {head_sha:"b".repeat(40)}, {head_branch:"dev"},
    {name:"restore-test"}, {status:"in_progress"}, {steps:[]}, {conclusion:"failure"},
    {steps:[{...proof.steps[0],conclusion:"skipped"}]}].map(change=>[{...proof,...change}])]) {
    const { slot, calls } = await inspectBackup([scheduled], jobs);
    assert.equal(slot.done, false);
    assert.equal(slot.backupEvidence, "unverified");
    assert.equal(calls.length, 2);
  }
  assert.equal((await inspectBackup([scheduled], [proof], {}, 2)).slot.done, false);
});

test("Sentinel rechecks legacy success, reports a skipped backup once and clears late on proof", async () => {
  const state = { [key(recovery)]: { slot:"2026-12-20T03:30:00.000Z", done:true, late:false } };
  const skipped = [{name:"restore-test",conclusion:"success"}, {...proof, conclusion:"skipped", steps:[]}];
  const {slot, alerts} = await inspectBackup([scheduled], skipped, state);
  assert.equal(slot.done,false);
  assert.equal(slot.backupEvidence,"skipped");
  assert.equal(slot.late,true);
  assert.equal(alerts.length,1);
  assert.equal((await inspectBackup([scheduled],skipped,state)).alerts.length,0);
  assert.equal((await inspectBackup([scheduled],[proof],state)).slot.done,true);
  assert.equal(slot.late,false);
});

test("ordinary Sentinel collectors still show failed retries and a late slot", async () => {
  const job = {...recovery,workflow:"sanctions-lists.yml"};
  const fake = github({[key(job)]: [run(scheduled.created_at,"completed","failure")]});
  const state = {};
  await tick(env,due,state,{jobs:[job],fetcher:fake.fetcher});
  await tick(env,due,state,{jobs:[job],fetcher:fake.fetcher});
  assert.deepEqual(fake.calls,[key(job)]);
  assert.equal(state[key(job)].done,false);
  assert.equal(state[key(job)].late,true);
  assert.equal(state[key(job)].last.conclusion,"failure");
});
