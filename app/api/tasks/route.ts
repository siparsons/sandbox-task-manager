import { z } from "zod";
import { createTask, incidents } from "@/data/demo";
import { priorities, taskTypes } from "@/domain/model";
import { canView } from "@/domain/permissions";
import { WorkflowError } from "@/domain/workflow";
import { requestContext, json, errorResponse } from "@/server/http";
import { getTask, insertTask } from "@/server/repository";

const schema = z.object({
  title: z.string().trim().min(5).max(180),
  description: z.string().trim().min(5).max(8000),
  type: z.enum(taskTypes),
  priority: z.enum(priorities),
  teamId: z.string(),
  incidentId: z.string().nullable(),
  dueAt: z.string().datetime().nullable(),
  priorityReason: z.string().trim().min(1).max(2000),
  parentId: z.string().optional(),
});
export async function POST(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const input = schema.parse(await request.json());
    if (!canView(actor, input))
      throw new WorkflowError("Choose a team you can access.", 403);
    const incident = incidents.find((item) => item.id === input.incidentId);
    if (input.incidentId && (!incident || incident.teamId !== input.teamId))
      throw new WorkflowError(
        "Choose an incident belonging to the selected team.",
      );
    const parent = input.parentId
      ? await getTask(workspaceId, input.parentId)
      : null;
    if (parent && !canView(actor, parent))
      throw new WorkflowError("You cannot link this task.", 403);
    const now = new Date().toISOString();
    const task = createTask(
      {
        ...input,
        id: `HP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        sourceName: actor.name,
        cims: incident ? "linked" : "none",
        caseReference: parent?.caseReference ?? null,
        relatedTaskIds: parent ? [parent.id] : [],
        history: [
          {
            id: crypto.randomUUID(),
            actorId: actor.id,
            action: "created",
            detail: "Created a task for triage.",
            at: now,
          },
        ],
      },
      now,
    );
    await insertTask(workspaceId, task);
    return json(task, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
