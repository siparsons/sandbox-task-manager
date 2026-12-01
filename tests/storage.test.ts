import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { SqlDatabase } from "../server/database";
import {
  saveAttachmentFile,
  readAttachmentFile,
  deleteAttachmentFile,
} from "../server/files";

function temporaryDirectory(): string {
  return mkdtempSync(join(tmpdir(), "health-workspace-test-"));
}
function removeTemporaryDirectory(directory: string): void {
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()));
  assert.ok(basename(directory).startsWith("health-workspace-test-"));
  rmSync(directory, { recursive: true, force: true });
}

test("migrations run once and task changes survive a database restart", async () => {
  const directory = temporaryDirectory();
  const filename = join(directory, "test.sqlite");
  let db = new SqlDatabase(filename);
  try {
    await db
      .prepare(
        "INSERT INTO tasks (workspace_id,id,version,data) VALUES (?,?,?,?)",
      )
      .bind("visitor", "task", 1, JSON.stringify({ title: "Persisted task" }))
      .run();
    db.close();
    db = new SqlDatabase(filename);
    const saved = await db
      .prepare("SELECT data FROM tasks WHERE workspace_id = ? AND id = ?")
      .bind("visitor", "task")
      .first<{ data: string }>();
    assert.equal(JSON.parse(saved!.data).title, "Persisted task");
    const migrations = await db
      .prepare("SELECT COUNT(*) AS count FROM schema_migrations")
      .first<{ count: number }>();
    assert.equal(migrations?.count, 2);
  } finally {
    db.close();
    removeTemporaryDirectory(directory);
  }
});

test("a failed statement rolls back every change in a batch", async () => {
  const directory = temporaryDirectory();
  const db = new SqlDatabase(join(directory, "test.sqlite"));
  try {
    await db
      .prepare(
        "INSERT INTO tasks (workspace_id,id,version,data) VALUES ('visitor','task',1,'original')",
      )
      .run();
    await assert.rejects(
      db.batch([
        db.prepare(
          "UPDATE tasks SET data='changed', version=2 WHERE id='task'",
        ),
        db.prepare("UPDATE tasks SET data=NULL WHERE id='task'"),
      ]),
      /NOT NULL/,
    );
    const saved = await db
      .prepare("SELECT data,version FROM tasks WHERE id='task'")
      .first<{ data: string; version: number }>();
    assert.equal(saved?.data, "original");
    assert.equal(saved?.version, 1);
  } finally {
    db.close();
    removeTemporaryDirectory(directory);
  }
});

test("attachment keys cannot escape storage and files can be read and deleted", async () => {
  const directory = temporaryDirectory();
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = directory;
  try {
    const contents = new TextEncoder().encode("Synthetic attachment");
    const key = "../visitor/task/file";
    await saveAttachmentFile(key, contents.buffer);
    assert.equal(
      new TextDecoder().decode((await readAttachmentFile(key))!),
      "Synthetic attachment",
    );
    assert.equal(await readAttachmentFile("another-visitor/task/file"), null);
    await deleteAttachmentFile(key);
    assert.equal(await readAttachmentFile(key), null);
  } finally {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    removeTemporaryDirectory(directory);
  }
});
