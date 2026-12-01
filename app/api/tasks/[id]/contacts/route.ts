import { z } from "zod";
import type { Contact } from "@/domain/model";
import { canWork } from "@/domain/permissions";
import { recordEvent, WorkflowError } from "@/domain/workflow";
import { requestContext, json, errorResponse } from "@/server/http";
import { database, getTask, listContacts } from "@/server/repository";
const contactSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    email: z.string().trim().email().or(z.literal("")),
    phone: z
      .string()
      .trim()
      .regex(/^[+\d\s().-]{7,25}$/)
      .or(z.literal("")),
    organisation: z.string().trim().max(200),
  })
  .refine(
    (value) => value.email || value.phone,
    "Add an email address or telephone number",
  );
const schema = z.object({
  version: z.number().int(),
  contacts: z.array(contactSchema).max(1000),
  useExisting: z.boolean().default(false),
  unresolved: z.number().int().min(0).max(1000).default(0),
});
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const task = await getTask(workspaceId, (await context.params).id);
    if (!canWork(actor, task))
      throw new WorkflowError(
        "Only the owner or a collaborator can import contacts.",
        403,
      );
    if (task.type !== "collect_contacts" || !task.incidentId)
      throw new WorkflowError("This task does not accept a contact list.");
    const input = schema.parse(await request.json());
    if (input.useExisting && task.importIssues > 0)
      throw new WorkflowError(
        "Resolve the outstanding rows by importing a corrected list before using existing contacts.",
      );
    if (task.status === "completed")
      throw new WorkflowError("Reopen this task before importing contacts.");
    const existing = (await listContacts(workspaceId)).filter(
      (contact) => contact.incidentId === task.incidentId,
    );
    const key = (contact: Pick<Contact, "name" | "email" | "phone">) =>
      `${contact.name.trim().toLowerCase()}|${contact.email.toLowerCase()}|${contact.phone.replace(/\D/g, "")}`;
    const known = new Set(existing.map(key));
    const additions: Contact[] = [];
    let duplicates = 0;
    for (const row of input.contacts) {
      if (known.has(key(row))) {
        duplicates++;
        continue;
      }
      known.add(key(row));
      additions.push({
        ...row,
        email: row.email.toLowerCase(),
        id: `contact-${crypto.randomUUID()}`,
        incidentId: task.incidentId,
        monitoring: "not_started",
      });
    }
    const count = input.useExisting
      ? existing.length
      : additions.length + duplicates;
    if (!count)
      throw new WorkflowError(
        "Select an existing list or import at least one valid contact.",
      );
    const now = new Date().toISOString();
    const next = recordEvent(
      { ...task, contactsImported: count, importIssues: input.unresolved },
      actor.id,
      "contacts",
      `${input.useExisting ? "Linked" : "Imported"} ${count} contacts. ${duplicates} existing or duplicate records reused. ${input.unresolved} rows need attention.`,
      now,
    );
    const eventId = next.history.at(-1)!.id;
    const db = database();
    // The event guard keeps contact inserts in the same successful task revision.
    const statements = [
      db
        .prepare(
          "UPDATE tasks SET data = ?, version = ? WHERE workspace_id = ? AND id = ? AND version = ?",
        )
        .bind(
          JSON.stringify(next),
          next.version,
          workspaceId,
          task.id,
          input.version,
        ),
      db
        .prepare(
          "INSERT OR IGNORE INTO contacts (workspace_id, id, incident_id, data) SELECT ?, json_extract(value, '$.id'), json_extract(value, '$.incidentId'), value FROM json_each(?) WHERE EXISTS (SELECT 1 FROM tasks WHERE workspace_id = ? AND id = ? AND json_extract(data, '$.history[#-1].id') = ?)",
        )
        .bind(
          workspaceId,
          JSON.stringify(additions),
          workspaceId,
          task.id,
          eventId,
        ),
    ];
    const result = await db.batch(statements);
    if (result[0].meta.changes !== 1)
      throw new WorkflowError(
        "The task changed during import. Refresh and try again; no contacts were imported.",
        409,
      );
    return json({
      task: next,
      added: additions.length,
      reused: duplicates,
      unresolved: input.unresolved,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
