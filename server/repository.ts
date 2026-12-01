import { database } from "./database";
import { seedContacts, seedTasks } from "../data/demo";
import type { AutomationRun, Contact, Task } from "../domain/model";
import { WorkflowError } from "../domain/workflow";

export { database };
export async function ensureWorkspace(id: string): Promise<void> {
  const db = database();
  const existing = await db
    .prepare("SELECT seed_version FROM workspaces WHERE id = ?")
    .bind(id)
    .first<{ seed_version: number }>();
  if (existing && existing.seed_version >= 2) return;
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO tasks (workspace_id, id, version, data) SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.version'), value FROM json_each(?)",
      )
      .bind(id, JSON.stringify(seedTasks())),
    db
      .prepare(
        "INSERT OR IGNORE INTO contacts (workspace_id, id, incident_id, data) SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.incidentId'), value FROM json_each(?)",
      )
      .bind(id, JSON.stringify(seedContacts())),
    db
      .prepare(
        "INSERT INTO workspaces (id, created_at, seed_version) VALUES (?, ?, 2) ON CONFLICT(id) DO UPDATE SET seed_version = 2",
      )
      .bind(id, new Date().toISOString()),
    db
      .prepare(
        "UPDATE tasks SET data = json_set(data, '$.sourceName', 'CareOBRA', '$.sourceEventId', 'careobra-demo-001') WHERE workspace_id = ? AND id = 'HP-1039' AND json_extract(data, '$.sourceName') = 'Report an outbreak'",
      )
      .bind(id),
  ]);
}
async function readRecords<T>(
  table: "tasks" | "contacts" | "automation_runs",
  workspaceId: string,
): Promise<T[]> {
  const { results } = await database()
    .prepare(`SELECT data FROM ${table} WHERE workspace_id = ?`)
    .bind(workspaceId)
    .all<{ data: string }>();
  return results.map((row) => JSON.parse(row.data) as T);
}
export const listTasks = (id: string) => readRecords<Task>("tasks", id);
export const listContacts = (id: string) =>
  readRecords<Contact>("contacts", id);
export const listRuns = (id: string) =>
  readRecords<AutomationRun>("automation_runs", id);
export async function getTask(workspaceId: string, id: string): Promise<Task> {
  const row = await database()
    .prepare("SELECT data FROM tasks WHERE workspace_id = ? AND id = ?")
    .bind(workspaceId, id)
    .first<{ data: string }>();
  if (!row) throw new WorkflowError("Task not found.", 404);
  return JSON.parse(row.data) as Task;
}
export async function saveTask(
  workspaceId: string,
  task: Task,
  expectedVersion: number,
): Promise<Task> {
  const result = await database()
    .prepare(
      "UPDATE tasks SET data = ?, version = ? WHERE workspace_id = ? AND id = ? AND version = ?",
    )
    .bind(
      JSON.stringify(task),
      task.version,
      workspaceId,
      task.id,
      expectedVersion,
    )
    .run();
  if (result.meta.changes !== 1)
    throw new WorkflowError(
      "This task changed while you were working. Your changes were not applied. Refresh the task and try again.",
      409,
    );
  return task;
}
export async function insertTask(
  workspaceId: string,
  task: Task,
): Promise<boolean> {
  const result = await database()
    .prepare(
      "INSERT OR IGNORE INTO tasks (workspace_id, id, version, data) VALUES (?, ?, ?, ?)",
    )
    .bind(workspaceId, task.id, task.version, JSON.stringify(task))
    .run();
  return result.meta.changes === 1;
}
export async function insertTasks(
  workspaceId: string,
  tasks: Task[],
): Promise<number> {
  const result = await database()
    .prepare(
      "INSERT OR IGNORE INTO tasks (workspace_id, id, version, data) SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.version'), value FROM json_each(?)",
    )
    .bind(workspaceId, JSON.stringify(tasks))
    .run();
  return result.meta.changes;
}
export async function saveRun(
  workspaceId: string,
  run: AutomationRun,
): Promise<void> {
  await database()
    .prepare(
      "INSERT OR IGNORE INTO automation_runs (workspace_id, id, data) VALUES (?, ?, ?)",
    )
    .bind(workspaceId, run.id, JSON.stringify(run))
    .run();
}
