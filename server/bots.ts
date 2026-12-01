import { createTask, incidents } from "../data/demo";
import {
  bots,
  botName,
  botSource,
  isRunning,
  type BotId,
  type BotRun,
} from "../domain/bots";
import type { Contact, Practitioner, Task } from "../domain/model";
import { WorkflowError } from "../domain/workflow";
import { database, listContacts } from "./repository";

type WorkItem = { id: string; name: string; contact?: Contact };

export async function listBotRuns(workspaceId: string): Promise<BotRun[]> {
  const result = await database()
    .prepare(
      "SELECT data FROM bot_runs WHERE workspace_id = ? ORDER BY json_extract(data, '$.startedAt') DESC LIMIT 100",
    )
    .bind(workspaceId)
    .all<{ data: string }>();
  return result.results.map((row) => JSON.parse(row.data) as BotRun);
}

export async function getBotRun(
  workspaceId: string,
  id: string,
): Promise<BotRun> {
  const row = await database()
    .prepare("SELECT data FROM bot_runs WHERE workspace_id = ? AND id = ?")
    .bind(workspaceId, id)
    .first<{ data: string }>();
  if (!row) throw new WorkflowError("Bot run not found.", 404);
  return JSON.parse(row.data) as BotRun;
}

export async function expireInterruptedRuns(
  workspaceId: string,
): Promise<void> {
  // A short preview run should always finish well within the worker's grace period.
  // An expired heartbeat exposes interruption and releases the bot for a safe retry.
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - 60_000).toISOString();
  await database()
    .prepare(
      "UPDATE bot_runs SET active_bot = NULL, data = json_set(data, '$.status', 'failed', '$.error', 'This run was interrupted. Start another run to continue; existing outputs will be skipped.', '$.currentStep', 'Needs attention', '$.completedAt', ?, '$.updatedAt', ?) WHERE workspace_id = ? AND active_bot IS NOT NULL AND json_extract(data, '$.updatedAt') < ?",
    )
    .bind(now, now, workspaceId, cutoff)
    .run();
}

export async function prepareBotRun(
  workspaceId: string,
  actor: Practitioner,
  botId: BotId,
  incidentId: string,
  mode: BotRun["mode"],
): Promise<{ run: BotRun; items: WorkItem[] }> {
  const contacts = (await listContacts(workspaceId)).filter(
    (contact) => contact.incidentId === incidentId,
  );
  let items: WorkItem[];
  if (botId === "rowan") {
    if (!["care", "wild-birds"].includes(incidentId))
      throw new WorkflowError(
        "Choose Oakfield Lodge or Merewood Wetlands for the report intake demonstration.",
      );
    items = Array.from({ length: 3 }, (_, index) => ({
      id: `${incidentId}-report-${index + 2}`,
      name: `${incidentId === "care" ? "CareOBRA" : "Dead wild bird"} sample report ${index + 2}`,
    }));
  } else {
    const eligible =
      botId === "ari"
        ? incidentId === "farm"
          ? contacts.slice(
              mode === "surge" ? 200 : 190,
              mode === "surge" ? 500 : 200,
            )
          : contacts.slice(0, mode === "surge" ? 300 : 10)
        : botId === "ellis"
          ? contacts
              .filter((contact) => contact.monitoring === "awaiting")
              .slice(0, 20)
          : contacts;
    items = eligible.map((contact) => ({
      id: contact.id,
      name: contact.name,
      contact,
    }));
    if (!items.length)
      throw new WorkflowError(
        botId === "ellis"
          ? "No contacts are awaiting a response for this incident."
          : "This demonstration needs an eligible contact list. Choose Meadowbrook Farm or import contacts first.",
      );
  }
  const incident = incidents.find((item) => item.id === incidentId)!;
  const now = new Date().toISOString();
  const run: BotRun = {
    id: crypto.randomUUID(),
    botId,
    incidentId,
    teamId: incident.teamId,
    mode,
    actorId: actor.id,
    status: "queued",
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    total: items.length,
    processed: 0,
    created: 0,
    skipped: 0,
    currentStep: "Queued for processing",
    taskIds: [],
    error: null,
  };
  const result = await database()
    .prepare(
      "INSERT OR IGNORE INTO bot_runs (workspace_id, id, active_bot, data) VALUES (?, ?, ?, ?)",
    )
    .bind(workspaceId, run.id, botId, JSON.stringify(run))
    .run();
  if (result.meta.changes !== 1)
    throw new WorkflowError(
      "This bot already has a run in progress. Wait for it to finish or stop it first.",
      409,
    );
  return { run, items };
}

function outputTask(run: BotRun, item: WorkItem, index: number): Task | null {
  const now = new Date().toISOString();
  const bot = bots.find((entry) => entry.id === run.botId)!;
  const base: Partial<Task> & Pick<Task, "id" | "title" | "teamId"> = {
    id: `${run.botId.toUpperCase()}-${item.id}`,
    title: item.name,
    teamId: run.teamId,
    incidentId: run.incidentId,
    contactId: item.contact?.id ?? null,
    source: "bot",
    sourceName: botSource(bot.id),
    sourceEventId: `demo-${run.botId}-${item.id}`,
    cims: "linked",
    dueAt: new Date(Date.now() + 6 * 3600000).toISOString(),
    history: [
      {
        id: crypto.randomUUID(),
        actorId: `bot:${run.botId}`,
        action: "created",
        detail: `${botName(bot.id)} created this task from a synthetic ${bot.role.toLowerCase()} run. Allocation and assessment remain with the team.`,
        at: now,
      },
    ],
  };
  if (run.botId === "ari")
    return createTask(
      {
        ...base,
        title: `Review new response · ${item.name}`,
        type: "review_response",
        caseReference: `DEMO-C-${item.id}`,
        priority: index % 10 === 0 ? "immediate" : "urgent",
        priorityReason:
          "Demonstration rule MON-01: this synthetic response requests human review. No clinical risk assessment has been performed.",
        response: {
          receivedAt: now,
          answers: [
            {
              question: "Response",
              answer: "Change reported — follow-up requested (synthetic)",
            },
          ],
          flag: "MON-01 · Human review requested",
        },
      },
      now,
    );
  if (run.botId === "rowan")
    return createTask(
      {
        ...base,
        title: `Review ${item.name.toLowerCase()}`,
        source: "service",
        sourceName:
          run.incidentId === "care" ? "CareOBRA" : "Dead wild bird reporting",
        cims: "pending",
        description:
          run.incidentId === "care"
            ? "Synthetic CareOBRA care home outbreak report. Confirm the report details and determine the next action. Rowan (bot) routed it to the incoming hopper for human triage."
            : "Synthetic public report of dead wild birds. Confirm the location and whether human contact was reported. Cause is unconfirmed. Rowan (bot) routed it for human triage.",
      },
      now,
    );
  if (run.botId === "ellis")
    return createTask(
      {
        ...base,
        title: `Follow up an outstanding response · ${item.name}`,
        type: "contact_person",
        description:
          "This synthetic contact is still awaiting a response. Review existing case activity before deciding whether to make a contact attempt. No automated message has been sent.",
      },
      now,
    );
  if (run.botId === "remy" && item.contact) {
    const { email, phone } = item.contact;
    const valid =
      (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) &&
      (!phone || /^[+\d\s().-]{7,25}$/.test(phone)) &&
      !!(email || phone);
    if (!valid)
      return createTask(
        {
          ...base,
          title: `Check contact details · ${item.name}`,
          description:
            "The contact quality check found missing or invalid contact details. Check the source list and arrange a correction.",
        },
        now,
      );
  }
  return null;
}

export async function stopBotRun(
  workspaceId: string,
  run: BotRun,
): Promise<void> {
  if (!isRunning(run))
    throw new WorkflowError("This run has already finished.", 409);
  await database()
    .prepare(
      "UPDATE bot_runs SET data = json_set(data, '$.status', 'stopping', '$.currentStep', 'Stopping after the current batch') WHERE workspace_id = ? AND id = ? AND active_bot IS NOT NULL",
    )
    .bind(workspaceId, run.id)
    .run();
}

export async function executeBotRun(
  workspaceId: string,
  initial: BotRun,
  items: WorkItem[],
): Promise<void> {
  const db = database();
  let run = initial;
  const started = Date.now();
  const finish = async (
    status: "completed" | "stopped" | "failed",
    error: string | null = null,
  ) => {
    const now = new Date().toISOString();
    run = {
      ...run,
      status,
      error,
      updatedAt: now,
      completedAt: now,
      currentStep:
        status === "completed"
          ? "Run complete"
          : status === "stopped"
            ? "Stopped; completed work retained"
            : "Needs attention",
    };
    await db
      .prepare(
        "UPDATE bot_runs SET active_bot = NULL, data = ? WHERE workspace_id = ? AND id = ? AND active_bot IS NOT NULL",
      )
      .bind(JSON.stringify(run), workspaceId, run.id)
      .run();
  };
  try {
    for (let offset = 0; offset < items.length; offset += 25) {
      const latest = await getBotRun(workspaceId, run.id);
      if (!isRunning(latest)) return;
      if (latest.status === "stopping") {
        await finish("stopped");
        return;
      }
      if (Date.now() - started > 22_000) {
        await finish(
          "failed",
          "The preview processing window ended. Start another run; existing outputs will be skipped.",
        );
        return;
      }
      const batch = items.slice(offset, offset + 25);
      const outputs = batch
        .map((item, index) => outputTask(run, item, offset + index))
        .filter((task): task is Task => !!task);
      const results = await db.batch([
        db
          .prepare(
            "INSERT OR IGNORE INTO tasks (workspace_id, id, version, data) SELECT ?, json_extract(value, '$.id'), 0, value FROM json_each(?)",
          )
          .bind(workspaceId, JSON.stringify(outputs)),
        ...(run.botId === "ari"
          ? [
              db
                .prepare(
                  "UPDATE contacts SET data = json_set(data, '$.monitoring', 'flagged') WHERE workspace_id = ? AND id IN (SELECT value FROM json_each(?))",
                )
                .bind(
                  workspaceId,
                  JSON.stringify(batch.map((item) => item.id)),
                ),
            ]
          : []),
        ...(run.botId === "kit"
          ? [
              db
                .prepare(
                  "UPDATE contacts SET data = json_set(data, '$.simulatedDeliveryAt', ?) WHERE workspace_id = ? AND id IN (SELECT value FROM json_each(?))",
                )
                .bind(
                  new Date().toISOString(),
                  workspaceId,
                  JSON.stringify(
                    batch
                      .filter(
                        (item) => item.contact?.email || item.contact?.phone,
                      )
                      .map((item) => item.id),
                  ),
                ),
            ]
          : []),
      ]);
      run = {
        ...run,
        status: "running",
        processed: offset + batch.length,
        created: run.created + results[0].meta.changes,
        skipped: run.skipped + outputs.length - results[0].meta.changes,
        taskIds: [...run.taskIds, ...outputs.map((task) => task.id)],
        currentStep: `Processed ${batch.at(-1)!.name}`,
        updatedAt: new Date().toISOString(),
      };
      // Preserve a concurrent stop request while writing the latest checkpoint.
      await db
        .prepare(
          "UPDATE bot_runs SET data = CASE WHEN json_extract(data, '$.status') = 'stopping' THEN json_set(?, '$.status', 'stopping') ELSE ? END WHERE workspace_id = ? AND id = ? AND active_bot IS NOT NULL",
        )
        .bind(JSON.stringify(run), JSON.stringify(run), workspaceId, run.id)
        .run();
      // A short inter-batch pause makes the demonstration observable and keeps database bursts small.
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    const latest = await getBotRun(workspaceId, run.id);
    await finish(latest.status === "stopping" ? "stopped" : "completed");
  } catch (error) {
    console.error(
      "Bot run failed",
      run.id,
      error instanceof Error ? error.message : "Unknown error",
    );
    await finish(
      "failed",
      "The run could not finish. Completed work is retained; starting another run will skip existing outputs.",
    );
  }
}
