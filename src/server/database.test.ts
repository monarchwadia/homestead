import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "./database.ts";

// d~start(+server_database_migrations_test, :server.database)
test("migrations run in order, a failure rolls back and can be retried, and finished versions are not rerun", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-db-"));
  try {
    const failing = () => {
      let calls = 0;
      const migrations = [
        (db: DatabaseSync) => { db.exec("CREATE TABLE first_step (value TEXT)"); },
        (db: DatabaseSync) => {
          calls += 1;
          db.exec("CREATE TABLE second_step (value TEXT)");
          throw new Error("migration crashed half way");
        },
      ];
      assert.throws(() => openDatabase(dir, migrations), /migration crashed half way/);
      assert.equal(calls, 1);
      const db = new DatabaseSync(path.join(dir, "homestead.sqlite"));
      assert.equal((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 1);
      assert.equal((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'first_step'").get() as { name?: string } | undefined)?.name, "first_step");
      assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'second_step'").get(), undefined);
      db.close();
      const retried = openDatabase(dir, [
        (db: DatabaseSync) => { db.exec("CREATE TABLE should_not_run (value TEXT)"); },
        (db: DatabaseSync) => { db.exec("CREATE TABLE second_step (value TEXT)"); },
      ]);
      retried.close();
      const check = new DatabaseSync(path.join(dir, "homestead.sqlite"));
      assert.equal((check.prepare("PRAGMA user_version").get() as { user_version: number }).user_version, 2);
      assert.equal(check.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'should_not_run'").get(), undefined);
      assert.equal((check.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'second_step'").get() as { name?: string } | undefined)?.name, "second_step");
      check.close();
    };
    failing();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_database_migrations_test)

test("legacy import tolerates corrupt or unexpected JSON files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-db-"));
  try {
    fs.writeFileSync(path.join(dir, "users.json"), "not json");
    fs.writeFileSync(path.join(dir, "apps.json"), JSON.stringify([{ id: 4 }]));
    fs.mkdirSync(path.join(dir, "states", "alice"), { recursive: true });
    fs.writeFileSync(path.join(dir, "states", "alice", "bad.json"), "not json");
    fs.writeFileSync(path.join(dir, "states", "alice", "list.json"), JSON.stringify([1, 2, 3]));
    fs.mkdirSync(path.join(dir, "capabilities", "alice"), { recursive: true });
    fs.writeFileSync(path.join(dir, "capabilities", "alice", "null.json"), "null");
    fs.writeFileSync(path.join(dir, "capabilities", "alice", "bad.json"), "[");
    const store = openDatabase(dir);
    assert.deepEqual(store.listApps(), []);
    assert.equal(store.getUserHash("alice"), undefined);
    store.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
