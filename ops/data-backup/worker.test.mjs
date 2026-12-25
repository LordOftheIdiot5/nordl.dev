import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { readTar, backupRepo, runAll, keepData, REPOS } from "./worker.mjs";
import worker from "./worker.mjs";

// ---- a tiny tar writer shaped like GitHub's archives ----
const enc = new TextEncoder();
function header(name, size, type = "0") {
  const h = new Uint8Array(512);
  const put = (s, o, n) => h.set(enc.encode(s).subarray(0, n), o);
  put(name, 0, 100); put("0000644\0", 100, 8); put("0000000\0", 108, 8); put("0000000\0", 116, 8);
  put(size.toString(8).padStart(11, "0") + "\0", 124, 12); put("00000000000\0", 136, 12);
  put("        ", 148, 8); h[156] = type.charCodeAt(0); put("ustar\0", 257, 6); put("00", 263, 2);
  const sum = h.reduce((a, b) => a + b, 0); put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}
const pad = (b) => { const p = new Uint8Array(Math.ceil(b.length / 512) * 512); p.set(b); return p; };
function paxRecord(k, v) { let s = ` ${k}=${v}\n`, n = s.length; n += String(n + String(n).length).length; return enc.encode(n + s); }
function tar(entries, commit = "a".repeat(40)) {
  const parts = [];
  const g = paxRecord("comment", commit); parts.push(header("pax_global_header", g.length, "g"), pad(g));
  for (const [name, body] of entries) {
    const b = typeof body === "string" ? enc.encode(body) : body, full = "repo-abc/" + name;
    if (full.length > 99) { const x = paxRecord("path", full); parts.push(header("PaxHeader", x.length, "x"), pad(x)); }
    if (name.endsWith("/")) { parts.push(header(full, 0, "5")); continue; }
    parts.push(header(full.slice(0, 99), b.length), pad(b));
  }
  parts.push(new Uint8Array(1024));
  const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return gzipSync(all);
}
// Streams in small uneven chunks to exercise reads across chunk edges.
const streamOf = (bytes, step = 777) => new ReadableStream({
  start(c) { for (let i = 0; i < bytes.length; i += step) c.enqueue(bytes.subarray(i, i + step)); c.close(); },
});
function bucket() {
  const m = new Map(); let puts = 0;
  return {
    m, get puts() { return puts; },
    async get(k) { const v = m.get(k); if (!v) return null; const t = typeof v === "string" ? v : new TextDecoder().decode(v); return { json: async () => JSON.parse(t), body: t }; },
    async head(k) { return m.has(k) ? {} : null; },
    async put(k, v) { puts++; m.set(k, v instanceof Uint8Array ? v.slice() : v); },
  };
}
const longPath = "data/observations/" + "x".repeat(120) + ".json";
const big = new Uint8Array(3 * 1024 * 1024).map((_, i) => i % 251);
const files = [["README.md", "skip"], ["data/", ""], ["data/a.json", '{"a":1}'], ["data/sub/b.json", '{"b":2}'], [longPath, "long"], ["data/big.bin", big], ["scripts/x.py", "skip"]];
const sha = (b) => createHash("sha256").update(typeof b === "string" ? enc.encode(b) : b).digest("hex");

test("tar reader keeps only data files, long paths, commit, across chunk edges", async () => {
  const seen = {};
  const { commit } = await readTar(new Blob([tar(files)]).stream().pipeThrough(new DecompressionStream("gzip")), keepData, async (p, b) => { seen[p] = sha(b); });
  assert.equal(commit, "a".repeat(40));
  assert.deepEqual(Object.keys(seen).sort(), ["data/a.json", "data/big.bin", "data/sub/b.json", longPath].sort());
  assert.equal(seen["data/big.bin"], sha(big));
  const small = {};
  await readTar(streamOf(gunzipSync(tar(files))), keepData, async (p, b) => { small[p] = sha(b); });
  assert.deepEqual(small, seen);
});

test("backup stores each blob once and writes a dated manifest", async () => {
  const env = { BACKUP: bucket() }, archive = tar(files);
  const fetcher = async (url) => { assert.match(url, /^https:\/\/codeload\.github\.com\/LordOftheIdiot5\/energy\/tar\.gz\/refs\/heads\/main$/); return new Response(archive); };
  const day1 = await backupRepo("energy", env, { fetcher, now: new Date("2026-12-21T02:40:00Z") });
  assert.equal(day1.files, 4); assert.equal(day1.newBlobs, 4); assert.equal(day1.commit, "a".repeat(40));
  const m = JSON.parse(env.BACKUP.m.get("repos/energy/manifests/2026-12-21.json"));
  assert.deepEqual(m.files["data/a.json"], [sha('{"a":1}'), 7]);
  assert.ok(env.BACKUP.m.has("blobs/" + sha(big)));
  // Next night: one file changed, the rest are reused without new writes.
  const changed = files.map(([p, b]) => (p === "data/a.json" ? [p, '{"a":2}'] : [p, b]));
  const archive2 = tar(changed, "b".repeat(40));
  const day2 = await backupRepo("energy", env, { fetcher: async () => new Response(archive2), now: new Date("2026-12-22T02:40:00Z") });
  assert.equal(day2.newBlobs, 1); assert.equal(day2.newBytes, 7);
  // The old night is still complete.
  const old = JSON.parse(env.BACKUP.m.get("repos/energy/manifests/2026-12-21.json"));
  for (const [s] of Object.values(old.files)) assert.ok(env.BACKUP.m.has("blobs/" + s));
});

test("a failed or empty archive writes no manifest and does not stop other repos", async () => {
  const env = { BACKUP: bucket() };
  const { repos: out } = await runAll(env, { fetcher: async (url) => (url.includes("/energy/") ? new Response("no", { status: 502 }) : new Response(tar([["README.md", "x"]]))) });
  assert.deepEqual(out.map((r) => [r.repo, r.ok]), REPOS.map((r) => [r.name, false]));
  assert.match(out.find((r) => r.repo === "nordl-crypto").error, /no GITHUB_READ_TOKEN/);
  assert.ok(![...env.BACKUP.m.keys()].some((k) => k.includes("/manifests/")));
  assert.ok(env.BACKUP.m.has("status.json"));
});

test("status is read-only and nothing else is served", async () => {
  const env = { BACKUP: bucket() };
  assert.equal((await worker.fetch(new Request("https://x/status"), env)).status, 200);
  assert.equal((await worker.fetch(new Request("https://x/blobs/abc"), env)).status, 404);
  assert.equal((await worker.fetch(new Request("https://x/status", { method: "POST" }), env)).status, 404);
});

test("private repository: token only to the API, archive from the codeload link, own folders", async () => {
  const env = { BACKUP: bucket(), GITHUB_READ_TOKEN: "t0ken" }, seen = [];
  const archive = tar([["archive/2026/x.json", "{}"], ["public/index.html", "<p>"], ["data/no.json", "skip"], ["scripts/a.py", "skip"]]);
  const fetcher = async (url, init) => {
    seen.push([url, init.headers.Authorization || null]);
    if (url.startsWith("https://api.github.com/")) return new Response(null, { status: 302, headers: { location: "https://codeload.github.com/x/nordl-crypto/legacy.tar.gz/refs/heads/main?token=short" } });
    return new Response(archive);
  };
  const r = await backupRepo(REPOS.find((x) => x.name === "nordl-crypto"), env, { fetcher, now: new Date("2026-12-21T02:40:00Z") });
  assert.equal(r.files, 2);
  assert.deepEqual(seen.map(([u, a]) => [u.split("?")[0], a]), [
    ["https://api.github.com/repos/LordOftheIdiot5/nordl-crypto/tarball/main", "Bearer t0ken"],
    ["https://codeload.github.com/x/nordl-crypto/legacy.tar.gz/refs/heads/main", null]]);
  const bad = async () => new Response(null, { status: 302, headers: { location: "https://evil.example/x" } });
  await assert.rejects(backupRepo(REPOS.find((x) => x.name === "nordl-crypto"), env, { fetcher: bad }), /archive link/);
});

test("Sentinel: only the five public files, from its website, never its repository", async () => {
  const spec = REPOS.find((x) => x.name === "nordl-sentinel"), env = { BACKUP: bucket(), GITHUB_READ_TOKEN: "t0ken" }, seen = [];
  assert.deepEqual([...spec.files].sort(), ["atlas-context.json", "atlas-geo.json", "atlas.json", "national-statistics.json", "source-monitor.json"]);
  const fetcher = async (url, init) => { seen.push(url); assert.equal(init.headers.Authorization, undefined); return new Response('{"from":"' + url + '"}'); };
  const r = await backupRepo(spec, env, { fetcher, now: new Date("2026-12-26T02:40:00Z") });
  assert.equal(r.files, 5); assert.equal(r.commit, null);
  assert.deepEqual(seen, spec.files.map((f) => "https://sentinel.nordl.dev/" + f));
  const m = JSON.parse(env.BACKUP.m.get("repos/nordl-sentinel/manifests/2026-12-26.json"));
  assert.deepEqual(Object.keys(m.files).sort(), [...spec.files].sort());
  const again = await backupRepo(spec, env, { fetcher, now: new Date("2026-12-27T02:40:00Z") });
  assert.equal(again.newBlobs, 0);
});

test("Sentinel: a missing file, a redirect or a web page instead of data writes nothing", async () => {
  const spec = REPOS.find((x) => x.name === "nordl-sentinel");
  for (const answer of [() => new Response("", { status: 404 }), () => new Response(null, { status: 302, headers: { location: "https://login.example/" } }), () => new Response("<html>")]) {
    const env = { BACKUP: bucket() };
    await assert.rejects(backupRepo(spec, env, { fetcher: async (url) => (url.endsWith("source-monitor.json") ? answer() : new Response("{}")) }), /source-monitor/);
    assert.equal(env.BACKUP.m.size, 0);
  }
});
