import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runMigrations, closeDb } from "../lib/db.js";
import { createTask, updateTaskStatus, listTasks } from "../lib/tasks.js";

describe("tasks", () => {
  it("creates canonical IDs and appears in queue", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cc-tasks-"));
    process.env.CONTROL_CENTER_DATA_DIR = dir;
    closeDb();
    runMigrations();
    const t = createTask({ title: "Do the thing", notes: "n" });
    assert.match(t.id, /^cc_task_/);
    assert.equal(t.status, "inbox");
    const q = updateTaskStatus(t.id, "queued");
    assert.equal(q.status, "queued");
    assert.equal(listTasks("queued")[0].id, t.id);
    const a = updateTaskStatus(t.id, "active");
    assert.equal(a.status, "active");
    closeDb();
  });
});
