import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupDatabase, DATABASES } from "./database.mjs";
import { restoreDatabase } from "./restore-database.mjs";
import worker, { runAll } from "./worker.mjs";

const SPEC = { name: "test-db", binding: "DB" };
// D1's prepare().bind().all() on a local SQLite database; records every statement.
function d1(db, hook = () => {}) {
  const sent = [];
  return { sent, prepare: (sql) => ({ bind: (...args) => ({ all: async () => { sent.push(sql); hook(sql, sent.length); return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; } }) }) };
}
function bucket() {
  const m = new Map();
  return {
    m,
    async get(k) { const v = m.get(k); if (!v) return null; const t = Buffer.from(v).toString("utf8"); return { json: async () => JSON.parse(t), body: t }; },
    async head(k) { return m.has(k) ? {} : null; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v.slice()); },
  };
}
// Shaped like the Crypto database: totals kept by triggers, an autoincrement counter, wide documents.
function sample() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE _cf_KV (key TEXT PRIMARY KEY, value BLOB) WITHOUT ROWID;
    CREATE TABLE totals (singleton INTEGER PRIMARY KEY CHECK(singleton=1), n INTEGER NOT NULL);
    CREATE TABLE "d1_migrations"(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
    CREATE TABLE prices (asset TEXT NOT NULL, day TEXT NOT NULL, price REAL, payload TEXT, PRIMARY KEY(asset,day));
    CREATE TABLE documents (path TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE empty_one (a TEXT);
    CREATE TABLE "odd ""name" ("a b" TEXT, "select" BLOB);
    CREATE INDEX prices_day ON prices(day);
    CREATE VIEW newest AS SELECT asset, MAX(day) AS day FROM prices GROUP BY asset;
    CREATE TRIGGER prices_insert AFTER INSERT ON prices BEGIN UPDATE totals SET n=n+1 WHERE singleton=1; END;
    INSERT INTO _cf_KV VALUES('internal', x'01');
    INSERT INTO totals VALUES(1,0);
    INSERT INTO d1_migrations(name) VALUES('one'),('two'),('three'); DELETE FROM d1_migrations WHERE name='three';`);
  const add = db.prepare("INSERT INTO prices VALUES(?,?,?,?)");
  db.exec("BEGIN");
  for (let i = 0; i < 5000; i++) add.run("btc", String(i).padStart(5, "0"), i / 7, JSON.stringify({ i, note: "it's; æøå 日本 🙂\n--x" }));
  db.exec("COMMIT");
  add.run("eth", "a", 0.1 + 0.2, null); add.run("eth", "b", 1e300, ""); add.run("eth", "c", -5e-324, "'");
  const doc = db.prepare("INSERT INTO documents VALUES(?,?)");
  for (let i = 0; i < 5; i++) doc.run("d" + i, String(i).repeat(1_400_000));
  db.prepare('INSERT INTO "odd ""name" VALUES(?,?)').run("x", new Uint8Array([0, 255, 39]));
  db.prepare('INSERT INTO "odd ""name"(rowid,"a b") VALUES(?,?)').run(-5, "negative rowid");
  return db;
}
const dump = (db) => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name").all()
  .map(({ name }) => [name, db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all().map((r) => JSON.stringify(Object.values(r).map((v) => (v instanceof Uint8Array ? ["blob", ...v] : v)))).sort()]));
const schema = (db) => db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY type,name").all().map((r) => ({ ...r }));
const night = (d) => ({ now: new Date(d + "T02:40:00Z") });
function folder(t) { const dir = mkdtempSync(join(tmpdir(), "nordl-test-")); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; }
const reader = (b) => async (k) => { if (!b.m.has(k)) throw Error("missing " + k); return b.m.get(k); };

test("a night's backup restores to an identical database, and only SELECTs are sent", async (t) => {
  const db = sample(), bound = d1(db), env = { DB: bound, BACKUP: bucket() }, dir = folder(t);
  const s = await backupDatabase(SPEC, env, night("2026-12-25"));
  assert.equal(s.tables, 6); assert.equal(s.rows, 1 + 2 + 5003 + 5 + 0 + 2);
  assert.ok(bound.sent.every((q) => /^\s*(SELECT|PRAGMA table_info)/.test(q)));
  const file = join(dir, "r.sqlite");
  assert.equal((await restoreDatabase("test-db", "2026-12-25", file, reader(env.BACKUP))).rows, s.rows);
  const back = new DatabaseSync(file);
  assert.deepEqual(dump(back), dump(db)); assert.deepEqual(schema(back), schema(db));
  assert.equal(back.prepare("SELECT n FROM totals").get().n, 5003);
  back.close();
  await assert.rejects(restoreDatabase("test-db", "2026-12-25", file, reader(env.BACKUP)), /already exists/);
});

test("the next night stores only the changed parts, and the old night still restores", async (t) => {
  const db = sample(), env = { DB: d1(db), BACKUP: bucket() }, dir = folder(t), old = dump(db);
  const first = await backupDatabase(SPEC, env, night("2026-12-25"));
  assert.equal((await backupDatabase(SPEC, env, night("2026-12-26"))).newBlobs, 0);
  db.exec("INSERT INTO prices VALUES('sol','a',1,'new')");
  const third = await backupDatabase(SPEC, env, night("2026-12-27"));
  assert.equal(third.rows, first.rows + 1);
  assert.equal(third.newBlobs, 2); // the last page of prices, and the totals row its trigger changed
  await restoreDatabase("test-db", "2026-12-25", join(dir, "old.sqlite"), reader(env.BACKUP));
  const back = new DatabaseSync(join(dir, "old.sqlite")); assert.deepEqual(dump(back), old); back.close();
});

test("a write during the copy is retried once, then reported without a manifest", async () => {
  const busy = (times) => {
    const db = sample(); let left = times;
    return { DB: d1(db, (sql) => { if (left && /FROM "documents" WHERE rowid/.test(sql)) { left--; db.exec(`INSERT INTO prices VALUES('new','${left}',1,'')`); } }), BACKUP: bucket() };
  };
  const once = busy(1);
  assert.equal((await backupDatabase(SPEC, once, night("2026-12-25"))).rows, 5014);
  const always = busy(1000);
  await assert.rejects(backupDatabase(SPEC, always, night("2026-12-25")), /changed during both attempts/);
  assert.ok(![...always.BACKUP.m.keys()].some((k) => k.includes("manifests")));
});

test("damaged parts and data that cannot be copied exactly are refused", async (t) => {
  const db = sample(), env = { DB: d1(db), BACKUP: bucket() }, dir = folder(t);
  await backupDatabase(SPEC, env, night("2026-12-25"));
  const key = [...env.BACKUP.m.keys()].find((k) => k.startsWith("blobs/"));
  env.BACKUP.m.set(key, Buffer.from("changed"));
  await assert.rejects(restoreDatabase("test-db", "2026-12-25", join(dir, "x.sqlite"), reader(env.BACKUP)), /damaged/);
  db.exec("INSERT INTO empty_one VALUES('a'||char(0)||'b')");
  await assert.rejects(backupDatabase(SPEC, env, night("2026-12-26")), /zero character/);
  const other = new DatabaseSync(":memory:"); other.exec("CREATE TABLE w (a TEXT PRIMARY KEY) WITHOUT ROWID");
  await assert.rejects(backupDatabase(SPEC, { DB: d1(other), BACKUP: bucket() }, night("2026-12-26")), /cannot copy/);
});

test("the nightly run reports databases beside repositories, and status shows no rows", async () => {
  const fetcher = async () => new Response("no", { status: 502 });
  const env = { BACKUP: bucket(), CRYPTO_DB: d1(sample()) };
  const out = await runAll(env, { fetcher });
  assert.deepEqual(out.databases.map((d) => [d.database, d.ok]), [["nordl-crypto-research", true]]);
  assert.ok(out.repos.every((r) => !r.ok));
  const text = await (await worker.fetch(new Request("https://x/status"), env)).text();
  assert.equal(JSON.parse(text).databases[0].rows, 5013); assert.ok(!text.includes("æøå"));
  const none = await runAll({ BACKUP: bucket() }, { fetcher });
  assert.match(none.databases[0].error, /no CRYPTO_DB binding/);
  assert.deepEqual(DATABASES.map((d) => d.name), ["nordl-crypto-research"]);
});
