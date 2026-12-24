// Rebuilds one night's database backup as a local SQLite file, and checks it.
//   node restore-database.mjs nordl-crypto-research 2026-12-25 restored.sqlite
// Reads R2 through wrangler (must be logged in). Changes nothing in Cloudflare.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

// get(key) returns the object's bytes. Every part is checked against its hash before use.
export async function restoreDatabase(name, date, file, get) {
  if (!/^[a-z0-9-]+$/.test(name) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Give a database name and a date like 2026-12-25");
  if (existsSync(file)) throw Error(`${file} already exists; choose a new name`);
  const m = JSON.parse(Buffer.from(await get(`databases/${name}/manifests/${date}.json`)).toString("utf8"));
  const wanted = [...new Set(m.parts.map(([sha]) => sha))], parts = new Map();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let sha; (sha = wanted.shift());) {
      const body = Buffer.from(await get("blobs/" + sha));
      if (createHash("sha256").update(body).digest("hex") !== sha) throw Error(`Part ${sha} is damaged`);
      parts.set(sha, body.toString("utf8"));
    }
  }));
  const db = new DatabaseSync(file);
  try {
    db.exec("BEGIN");
    for (const [sha] of m.parts) db.exec(parts.get(sha));
    db.exec("COMMIT");
    const ok = db.prepare("PRAGMA integrity_check").get().integrity_check;
    if (ok !== "ok") throw Error("Integrity check: " + ok);
    for (const [t, n] of Object.entries(m.tables)) {
      const got = db.prepare(`SELECT COUNT(*) AS n FROM "${t.replaceAll('"', '""')}"`).get().n;
      if (got !== n) throw Error(`Table ${t} has ${got} rows, expected ${n}`);
    }
  } finally { db.close(); }
  return { takenAt: m.takenAt, tables: Object.keys(m.tables).length, rows: Object.values(m.tables).reduce((a, b) => a + b, 0) };
}

function fromR2(dir) {
  let n = 0;
  return (key) => new Promise((done, fail) => {
    const out = join(dir, String(n++));
    // Keys are built from checked names, dates and hashes only, so they are safe in a shell.
    const p = spawn(`npx wrangler@4 r2 object get nordl-data-backup/${key} --remote --file "${out}"`, { shell: true, stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; p.stderr.on("data", (x) => { err += x; });
    p.on("error", fail);
    p.on("close", (code) => (code ? fail(Error(`${key}: ${err.trim().slice(-300)}`)) : done(readFileSync(out))));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [name, date, file] = process.argv.slice(2);
  if (!file) { console.error("Usage: node restore-database.mjs <database> <YYYY-MM-DD> <new file>"); process.exit(1); }
  const dir = mkdtempSync(join(tmpdir(), "nordl-restore-"));
  try { console.log(JSON.stringify(await restoreDatabase(name, date, file, fromR2(dir)))); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}
