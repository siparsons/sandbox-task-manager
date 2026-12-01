import { z } from "zod";
import { people } from "@/data/demo";
import { applyTaskAction, WorkflowError } from "@/domain/workflow";
import { requestContext, json, errorResponse } from "@/server/http";
import { database, getTask } from "@/server/repository";
const reference = z.object({ id: z.string(), version: z.number().int() });
const schema = z.object({
  task: reference,
  pause: z.array(reference).min(1).max(20),
  reason: z.string().trim().min(1).max(4000),
  reviewAt: z.string().datetime(),
});
export async function POST(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const input = schema.parse(await request.json());
    const ids = [input.task.id, ...input.pause.map((item) => item.id)];
    if (new Set(ids).size !== ids.length)
      throw new WorkflowError("Choose each task once.");
    const target = await getTask(workspaceId, input.task.id);
    const changes = [
      {
        task: applyTaskAction(
          target,
          actor,
          { action: "status", status: "active", reason: "" },
          people,
        ),
        version: input.task.version,
      },
    ];
    for (const reference of input.pause) {
      const task = await getTask(workspaceId, reference.id);
      if (task.ownerId !== actor.id || task.status !== "active")
        throw new WorkflowError(
          "Only your own active work can be paused during a switch.",
          403,
        );
      changes.push({
        task: applyTaskAction(
          task,
          actor,
          {
            action: "status",
            status: "paused",
            reason: input.reason,
            reviewAt: input.reviewAt,
          },
          people,
        ),
        version: reference.version,
      });
    }
    const db = database();
    try {
      // A stale revision violates data's NOT NULL constraint, rolling back the whole batch.
      await db.batch(
        changes.map(({ task, version }) =>
          db
            .prepare(
              "UPDATE tasks SET data = CASE WHEN version = ? THEN ? ELSE NULL END, version = version + 1 WHERE workspace_id = ? AND id = ?",
            )
            .bind(version, JSON.stringify(task), workspaceId, task.id),
        ),
      );
    } catch {
      throw new WorkflowError(
        "One of these tasks changed. No work was switched. Refresh and try again.",
        409,
      );
    }
    return json({ tasks: changes.map((change) => change.task) });
  } catch (error) {
    return errorResponse(error);
  }
}
