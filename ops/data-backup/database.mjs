// Nightly copy of a D1 database as SQL text, in small parts stored by content hash.
//
// Only SELECT statements are sent to the database. Every value is written by SQLite's own quote(),
// so numbers and text come back exactly. Rows are read in rowid order in fixed pages, so pages that
// did not change keep their hash and are stored once.
//
// R2 layout (same bucket as the file backup):
//   blobs/<sha256>                                 one part of the SQL text
//   databases/<name>/manifests/<YYYY-MM-DD>.json   {database, date, takenAt, tables, parts: [[sha256, bytes], ...]}
//   databases/<name>/latest.json                   the newest manifest summary
// The parts in order are one SQL file: tables, rows, counters, then indexes, views and triggers.

export const DATABASES = [{ name: "nordl-crypto-research", binding: "CRYPTO_DB" }];

const PAGE_BYTES = 4 * 1024 * 1024, MAX_ROWS = 2048;
const ident = (s) => '"' + String(s).replaceAll('"', '""') + '"';
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const rowsOf = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;

async function schemaOf(db) {
  const all = await rowsOf(db, "SELECT type, name, sql FROM sqlite_master ORDER BY type, name");
  const own = all.filter((x) => x.sql && !/^_cf_/i.test(x.name) && !/^sqlite_/i.test(x.name));
  const tables = own.filter((x) => x.type === "table");
  for (const t of tables) {
    if (/^\s*CREATE\s+VIRTUAL/i.test(t.sql) || /WITHOUT\s+ROWID/i.test(t.sql)) throw Error(`table ${t.name} is of a kind this backup cannot copy`);
  }
  return { tables, later: ["index", "view", "trigger"].flatMap((k) => own.filter((x) => x.type === k)), counters: all.some((x) => x.name === "sqlite_sequence") };
}

// Row counts and newest rowids of every table, plus the schema: used to notice a write during the copy.
async function fingerprint(db, schema) {
  const out = {};
  for (const t of schema.tables) {
    const [r] = await rowsOf(db, `SELECT COUNT(*) AS n, MAX(rowid) AS top FROM ${ident(t.name)}`);
    out[t.name] = [r.n, r.top];
  }
  return { tables: out, schema: JSON.stringify([schema.tables, schema.later]) };
}

async function copyOnce(db, store) {
  const schema = await schemaOf(db), before = await fingerprint(db, schema), parts = [], tables = {};
  const add = async (text) => { parts.push(await store(text)); };
  await add("PRAGMA foreign_keys=OFF;\n" + schema.tables.map((t) => t.sql + ";\n").join(""));
  for (const t of schema.tables) {
    const cols = (await rowsOf(db, `PRAGMA table_info(${ident(t.name)})`)).map((c) => ident(c.name));
    const [s] = await rowsOf(db, `SELECT MAX(${cols.map((c) => `length(quote(${c}))`).join("+")}) AS widest,
      SUM(${cols.map((c) => `(typeof(${c})='text' AND instr(${c},char(0))>0)`).join(" OR ")}) AS nul FROM ${ident(t.name)}`);
    if (s.nul) throw Error(`table ${t.name} has text with a zero character, which SQL text cannot hold`);
    // A power of two, so the page borders stay put when the widest row changes a little.
    const limit = 2 ** Math.floor(Math.log2(Math.max(1, Math.min(MAX_ROWS, PAGE_BYTES / (s.widest || 1)))));
    const page = `SELECT rowid AS r, ${cols.map((c) => `quote(${c})`).join("||','||")} AS v FROM ${ident(t.name)} WHERE rowid>?1 ORDER BY rowid LIMIT ?2`;
    const head = `INSERT INTO ${ident(t.name)}(${cols.join(",")}) VALUES(`;
    let last = Number.MIN_SAFE_INTEGER, count = 0;
    for (;;) {
      const rows = await rowsOf(db, page, last, limit);
      if (!rows.length) break;
      if (rows.some((x) => typeof x.v !== "string" || !Number.isSafeInteger(x.r))) throw Error(`table ${t.name}: a row could not be read exactly`);
      await add(rows.map((x) => head + x.v + ");\n").join(""));
      count += rows.length; last = rows.at(-1).r;
      if (rows.length < limit) break;
    }
    tables[t.name] = count;
  }
  let tail = "";
  if (schema.counters) {
    const seq = await rowsOf(db, "SELECT quote(name)||','||quote(seq) AS v FROM sqlite_sequence ORDER BY name");
    tail += "DELETE FROM sqlite_sequence;\n" + seq.map((x) => `INSERT INTO sqlite_sequence(name,seq) VALUES(${x.v});\n`).join("");
  }
  // Triggers come last, so restoring the rows does not fire them.
  await add(tail + schema.later.map((x) => x.sql + ";\n").join(""));
  const after = await fingerprint(db, await schemaOf(db));
  const steady = JSON.stringify(before) === JSON.stringify(after) && Object.entries(tables).every(([n, c]) => before.tables[n][0] === c);
  return { steady, parts, tables };
}

export async function backupDatabase(spec, env, { now = new Date() } = {}) {
  const db = env[spec.binding], base = `databases/${spec.name}`;
  if (!db) throw Error(`${spec.name}: no ${spec.binding} binding`);
  const known = new Set(); let added = 0, addedBytes = 0;
  const prev = await env.BACKUP.get(`${base}/latest.json`);
  if (prev) { try { const m = await env.BACKUP.get((await prev.json()).manifest); if (m) for (const [s] of (await m.json()).parts) known.add(s); } catch {} }
  const store = async (text) => {
    const body = new TextEncoder().encode(text), sha = hex(await crypto.subtle.digest("SHA-256", body));
    if (!known.has(sha)) {
      if (!(await env.BACKUP.head("blobs/" + sha))) {
        await env.BACKUP.put("blobs/" + sha, body, { customMetadata: { firstPath: base } });
        added++; addedBytes += body.length;
      }
      known.add(sha);
    }
    return [sha, body.length];
  };
  let copy = await copyOnce(db, store);
  if (!copy.steady) copy = await copyOnce(db, store);
  if (!copy.steady) throw Error(`${spec.name}: the database changed during both attempts`);
  const date = now.toISOString().slice(0, 10), manifest = `${base}/manifests/${date}.json`, json = { httpMetadata: { contentType: "application/json" } };
  await env.BACKUP.put(manifest, JSON.stringify({ database: spec.name, date, takenAt: now.toISOString(), tables: copy.tables, parts: copy.parts }), json);
  const summary = {
    database: spec.name, date, takenAt: now.toISOString(), manifest, tables: Object.keys(copy.tables).length,
    rows: Object.values(copy.tables).reduce((a, b) => a + b, 0), bytes: copy.parts.reduce((a, p) => a + p[1], 0), newBlobs: added, newBytes: addedBytes,
  };
  await env.BACKUP.put(`${base}/latest.json`, JSON.stringify(summary), json);
  return summary;
}
