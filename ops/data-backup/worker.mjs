// Nordl data backup: a nightly copy of each public data repository's data/ folder in R2.
//
// Each night it streams each repository's current files from GitHub as one archive (no API calls, no
// token: the repositories are public), keeps every file under data/ and stores it in R2 by content
// hash, so an unchanged file is stored once however many nights it appears. A dated manifest lists
// every file of that night, so any night can be restored. Read-only toward GitHub. It never deletes.
//
// R2 layout (bucket bound as BACKUP):
//   blobs/<sha256>                         file contents
//   repos/<repo>/manifests/<YYYY-MM-DD>.json  {repo, date, commit, files: {path: [sha256, size]}}
//   repos/<repo>/latest.json                the newest manifest summary
//   databases/...                           D1 databases, see database.mjs

import { DATABASES, backupDatabase } from "./database.mjs";

export const OWNER = "LordOftheIdiot5";
// include: folders copied. Private repositories are read with GITHUB_READ_TOKEN (fine-grained, Contents: read).
export const REPOS = [
  { name: "energy", include: ["data/"] },
  { name: "stockwatch", include: ["data/"] },
  { name: "nordl-crypto", include: ["archive/", "public/"], private: true },
  // Sentinel: these five map and statistics files only, read from its public website. Its repository
  // and database are never opened. No investigations, no people: sanctions-lists.json (names of listed
  // people) and data.json are left out on purpose. Do not add a file without the owner's yes.
  { name: "nordl-sentinel", site: "https://sentinel.nordl.dev/", files: ["atlas.json", "atlas-geo.json", "atlas-context.json", "national-statistics.json", "source-monitor.json"] },
];
const UA = "Nordl data backup (+https://nordl.dev/)";
const MAX_FILE = 100 * 1024 * 1024; // GitHub blocks files over 100 MB, so nothing legitimate is larger.

// ---- tar reading (ustar with pax and GNU long names, as GitHub archives use) ----

const dec = new TextDecoder();
const str = (b, o, n) => { const s = dec.decode(b.subarray(o, o + n)); const z = s.indexOf("\0"); return z < 0 ? s : s.slice(0, z); };
const oct = (b, o, n) => { const s = str(b, o, n).trim(); return s ? parseInt(s, 8) : 0; };
function pax(bytes) {
  const out = {}; let i = 0;
  while (i < bytes.length) {
    let sp = i; while (sp < bytes.length && bytes[sp] !== 0x20) sp++;
    const len = parseInt(dec.decode(bytes.subarray(i, sp)), 10);
    if (!(len > 0)) break;
    const rec = dec.decode(bytes.subarray(sp + 1, i + len - 1));
    const eq = rec.indexOf("=");
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

// Reads exactly n bytes from a byte stream, across chunk boundaries.
function reader(stream) {
  const r = stream.getReader(), chunks = []; let have = 0, done = false;
  async function fill(n) {
    while (have < n && !done) {
      const { value, done: d } = await r.read();
      if (d) { done = true; break; }
      if (value.length) { chunks.push(value); have += value.length; }
    }
  }
  // Removes n bytes from the front; copies them out only when asked.
  function drop(n, into) {
    let off = 0;
    while (n > 0) {
      const c = chunks[0], k = Math.min(n, c.length);
      if (into) into.set(c.subarray(0, k), off);
      off += k; n -= k; have -= k;
      if (k === c.length) chunks.shift(); else chunks[0] = c.subarray(k);
    }
  }
  return {
    async take(n) {
      await fill(n);
      if (have < n) throw Error("Archive ended early");
      const out = new Uint8Array(n); drop(n, out); return out;
    },
    async skip(n) {
      while (n > 0) {
        await fill(1);
        if (!have) throw Error("Archive ended early");
        const k = Math.min(n, have); drop(k); n -= k;
      }
    },
    cancel: () => r.cancel().catch(() => {}),
  };
}

// Calls onFile(path, bytes) for each regular file the keep(path) test accepts. Returns {commit}.
export async function readTar(stream, keep, onFile) {
  const rd = reader(stream); let longName = null, local = {}, commit = null;
  try {
    for (;;) {
      const h = await rd.take(512);
      if (h.every((x) => x === 0)) break;
      const size = oct(h, 124, 12), type = String.fromCharCode(h[156] || 48), padded = Math.ceil(size / 512) * 512;
      if (type === "g" || type === "x" || type === "L") {
        const body = (await rd.take(padded)).subarray(0, size);
        if (type === "g") { const p = pax(body); if (/^[0-9a-f]{40}$/.test(p.comment || "")) commit = p.comment; }
        else if (type === "x") local = pax(body);
        else longName = str(body, 0, body.length);
        continue;
      }
      const prefix = str(h, 345, 155), base = str(h, 0, 100);
      let name = local.path || longName || (prefix ? prefix + "/" + base : base);
      local = {}; longName = null;
      const regular = type === "0" || type === "\0" || type === "7";
      // GitHub archives put everything under "<repo>-<sha>/"; paths are kept relative to that.
      const rel = name.slice(name.indexOf("/") + 1);
      if (regular && size <= MAX_FILE && keep(rel)) {
        const body = await rd.take(padded);
        await onFile(rel, body.subarray(0, size));
      } else await rd.skip(padded);
    }
  } finally { rd.cancel(); }
  return { commit };
}

// ---- backup ----

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const keeper = (include) => (p) => include.some((d) => p.startsWith(d)) && !p.includes("/../") && !p.endsWith("/");
export const keepData = keeper(["data/"]);

export async function backupRepo(spec, env, { fetcher = fetch, now = new Date() } = {}) {
  if (typeof spec === "string") spec = { name: spec, include: ["data/"] };
  const repo = spec.name;
  if (spec.site) return backupSite(spec, env, { fetcher, now });
  let url = `https://codeload.github.com/${OWNER}/${repo}/tar.gz/refs/heads/main`, headers = { "User-Agent": UA };
  if (spec.private) {
    if (!env.GITHUB_READ_TOKEN) throw Error(`${repo}: no GITHUB_READ_TOKEN set`);
    // The API answers with a redirect to a short-lived codeload link; the token is not sent on.
    url = `https://api.github.com/repos/${OWNER}/${repo}/tarball/main`;
    headers = { ...headers, Authorization: "Bearer " + env.GITHUB_READ_TOKEN, Accept: "application/vnd.github+json" };
    const hop = await fetcher(url, { headers, redirect: "manual" });
    const to = hop.headers.get("location");
    if (hop.status < 300 || hop.status >= 400 || !to || !to.startsWith("https://codeload.github.com/")) throw Error(`${repo}: archive link HTTP ${hop.status}`);
    url = to; headers = { "User-Agent": UA };
  }
  const res = await fetcher(url, { headers, redirect: "follow" });
  if (res.status !== 200 || !res.body) throw Error(`${repo}: archive HTTP ${res.status}`);
  const { add, finish } = await night(repo, env, now);
  const { commit } = await readTar(res.body.pipeThrough(new DecompressionStream("gzip")), keeper(spec.include), add);
  return finish(commit, `no files under ${spec.include.join(", ")} in the archive`);
}

// Named files from a public website. All of them must arrive, or the night is reported as failed.
async function backupSite(spec, env, { fetcher, now }) {
  const got = [];
  for (const path of spec.files) {
    const res = await fetcher(spec.site + path, { headers: { "User-Agent": UA }, redirect: "manual" });
    if (res.status !== 200) throw Error(`${spec.name}: ${path} HTTP ${res.status}`);
    const body = new Uint8Array(await res.arrayBuffer());
    try { JSON.parse(dec.decode(body)); } catch { throw Error(`${spec.name}: ${path} is not JSON`); }
    got.push([path, body]);
  }
  const { add, finish } = await night(spec.name, env, now);
  for (const [path, body] of got) await add(path, body);
  return finish(null, "no files listed");
}

// One night of one repository: stores new contents by hash, then the dated manifest and the summary.
async function night(repo, env, now) {
  const files = {}; let added = 0, addedBytes = 0, bytes = 0;
  // Blobs already referenced by the previous manifest need no existence check.
  const known = new Set();
  const prev = await env.BACKUP.get(`repos/${repo}/latest.json`);
  if (prev) { try { const p = await prev.json(); const m = await env.BACKUP.get(p.manifest); if (m) for (const [s] of Object.values((await m.json()).files)) known.add(s); } catch {} }
  async function add(path, body) {
    const sha = hex(await crypto.subtle.digest("SHA-256", body));
    files[path] = [sha, body.length]; bytes += body.length;
    if (known.has(sha)) return;
    if (!(await env.BACKUP.head("blobs/" + sha))) {
      await env.BACKUP.put("blobs/" + sha, body, { customMetadata: { firstPath: `${repo}/${path}` } });
      added++; addedBytes += body.length;
    }
    known.add(sha);
  }
  async function finish(commit, whenEmpty) {
    const count = Object.keys(files).length;
    if (!count) throw Error(`${repo}: ${whenEmpty}`);
    const date = now.toISOString().slice(0, 10), manifest = `repos/${repo}/manifests/${date}.json`;
    await env.BACKUP.put(manifest, JSON.stringify({ repo, date, takenAt: now.toISOString(), commit, files }), { httpMetadata: { contentType: "application/json" } });
    const summary = { repo, date, takenAt: now.toISOString(), commit, manifest, files: count, bytes, newBlobs: added, newBytes: addedBytes };
    await env.BACKUP.put(`repos/${repo}/latest.json`, JSON.stringify(summary), { httpMetadata: { contentType: "application/json" } });
    return summary;
  }
  return { add, finish };
}

export async function runAll(env, opts) {
  const out = [], databases = [];
  for (const spec of REPOS) {
    try { out.push({ ok: true, ...(await backupRepo(spec, env, opts)) }); }
    catch (e) { out.push({ ok: false, repo: spec.name, error: String(e.message || e).slice(0, 200) }); }
  }
  for (const spec of DATABASES) {
    try { databases.push({ ok: true, ...(await backupDatabase(spec, env, opts)) }); }
    catch (e) { databases.push({ ok: false, database: spec.name, error: String(e.message || e).slice(0, 200) }); }
  }
  await env.BACKUP.put("status.json", JSON.stringify({ ranAt: new Date().toISOString(), repos: out, databases }), { httpMetadata: { contentType: "application/json" } });
  return { repos: out, databases };
}

export default {
  // Awaited, not waitUntil: work handed to waitUntil is cancelled ~30 s after the handler returns,
  // while an awaited cron handler may run up to 15 minutes. Blobs are content-addressed, so a rerun
  // after an interruption only adds what is missing.
  async scheduled(_event, env) { await runAll(env); },
  // Read-only status: last run per repository and database (no contents).
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method !== "GET" || u.pathname !== "/status") return new Response("Not found", { status: 404 });
    const o = await env.BACKUP.get("status.json");
    return new Response(o ? o.body : JSON.stringify({ ranAt: null, repos: [], databases: [] }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  },
};
