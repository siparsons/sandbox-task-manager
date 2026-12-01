import { z } from "zod";
import { after } from "next/server";
import { incidents } from "@/data/demo";
import { botIds } from "@/domain/bots";
import { canAllocate, canView } from "@/domain/permissions";
import { WorkflowError } from "@/domain/workflow";
import {
  executeBotRun,
  expireInterruptedRuns,
  getBotRun,
  listBotRuns,
  prepareBotRun,
  stopBotRun,
} from "@/server/bots";
import { errorResponse, json, requestContext } from "@/server/http";

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    botId: z.enum(botIds),
    incidentId: z.string(),
    mode: z.enum(["standard", "surge"]).default("standard"),
  }),
  z.object({ action: z.literal("stop"), runId: z.string() }),
]);

export async function GET(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    await expireInterruptedRuns(workspaceId);
    return json({
      runs: (await listBotRuns(workspaceId)).filter((run) =>
        canView(actor, run),
      ),
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const input = schema.parse(await request.json());
    if (input.action === "stop") {
      const run = await getBotRun(workspaceId, input.runId);
      if (!canAllocate(actor, run))
        throw new WorkflowError("A team leader must stop this run.", 403);
      await stopBotRun(workspaceId, run);
      return json({
        message: "Stop requested. Work already completed will be retained.",
      });
    }
    const incident = incidents.find((item) => item.id === input.incidentId);
    if (!incident || !canAllocate(actor, incident))
      throw new WorkflowError(
        "A team leader must start a run for this incident.",
        403,
      );
    await expireInterruptedRuns(workspaceId);
    const { run, items } = await prepareBotRun(
      workspaceId,
      actor,
      input.botId,
      input.incidentId,
      input.mode,
    );
    after(() => executeBotRun(workspaceId, run, items));
    return json(
      {
        run,
        message: "Run started. Progress is saved while you work elsewhere.",
      },
      202,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
