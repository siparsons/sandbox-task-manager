import { z } from "zod";
import { people } from "@/data/demo";
import { applyTaskAction } from "@/domain/workflow";
import { requestContext, json, errorResponse } from "@/server/http";
import { getTask, saveTask } from "@/server/repository";
const schema = z.object({
  tasks: z
    .array(z.object({ id: z.string(), version: z.number().int() }))
    .min(1)
    .max(100),
  ownerId: z.string(),
  reason: z.string().trim().min(1).max(4000),
});
export async function POST(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const input = schema.parse(await request.json());
    const results: { id: string; success: boolean; error?: string }[] = [];
    for (const selected of input.tasks) {
      try {
        const task = await getTask(workspaceId, selected.id);
        const next = applyTaskAction(
          task,
          actor,
          { action: "assign", ownerId: input.ownerId, reason: input.reason },
          people,
        );
        await saveTask(workspaceId, next, selected.version);
        results.push({ id: task.id, success: true });
      } catch (error) {
        results.push({
          id: selected.id,
          success: false,
          error: error instanceof Error ? error.message : "Allocation failed",
        });
      }
    }
    return json({ results });
  } catch (error) {
    return errorResponse(error);
  }
}
