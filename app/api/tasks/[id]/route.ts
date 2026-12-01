import { z } from "zod";
import { people } from "@/data/demo";
import {
  actionSchema,
  applyTaskAction,
  WorkflowError,
} from "@/domain/workflow";
import { canView } from "@/domain/permissions";
import { requestContext, json, errorResponse } from "@/server/http";
import { getTask, saveTask } from "@/server/repository";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const task = await getTask(workspaceId, (await context.params).id);
    if (!canView(actor, task))
      throw new WorkflowError("You cannot access this task.", 403);
    return json(task);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const body = z
      .object({ version: z.number().int().nonnegative() })
      .passthrough()
      .parse(await request.json());
    const version = z.number().int().nonnegative().parse(body.version);
    const action = actionSchema.parse(body);
    const task = await getTask(workspaceId, (await context.params).id);
    if (version !== task.version)
      throw new WorkflowError(
        "This task has changed. Refresh it before trying again.",
        409,
      );
    const next = applyTaskAction(task, actor, action, people);
    return json(await saveTask(workspaceId, next, version));
  } catch (error) {
    return errorResponse(error);
  }
}
