import { z } from "zod";
import { priorities, statuses, type Task, type Practitioner } from "./model";
import { canAllocate, canManage, canView, canWork } from "./permissions";

const text = z.string().trim().min(1).max(4000);
const date = z.string().datetime().nullable();
export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }),
  z.object({ action: z.literal("acknowledge") }),
  z.object({
    action: z.literal("status"),
    status: z.enum(statuses),
    reason: z.string().trim().max(4000).default(""),
    reviewAt: date.optional(),
  }),
  z.object({
    action: z.literal("assign"),
    ownerId: z.string().min(1),
    reason: text,
  }),
  z.object({
    action: z.literal("priority"),
    priority: z.enum(priorities),
    reason: text,
  }),
  z.object({
    action: z.literal("note"),
    text,
    kind: z.enum(["note", "handover", "outcome"]).default("note"),
  }),
  z.object({ action: z.literal("invite"), userId: z.string().min(1) }),
  z.object({ action: z.literal("accept") }),
  z.object({
    action: z.literal("remove_collaborator"),
    userId: z.string().min(1),
  }),
  z.object({
    action: z.literal("checklist"),
    itemId: z.string(),
    done: z.boolean(),
  }),
  z.object({
    action: z.literal("details"),
    dueAt: date,
    nextAction: z.string().trim().max(2000),
  }),
]);
export type TaskAction = z.infer<typeof actionSchema>;
export class WorkflowError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function requirePermission(
  allowed: boolean,
  message = "Only the owner or an accepted collaborator can work this task.",
) {
  if (!allowed) throw new WorkflowError(message, 403);
}
export function recordEvent(
  task: Task,
  actorId: string,
  action: string,
  detail: string,
  now: string,
): Task {
  return {
    ...task,
    updatedAt: now,
    version: task.version + 1,
    history: [
      ...task.history,
      { id: crypto.randomUUID(), actorId, action, detail, at: now },
    ],
  };
}

export function applyTaskAction(
  task: Task,
  actor: Practitioner,
  action: TaskAction,
  people: Practitioner[],
  now = new Date().toISOString(),
): Task {
  requirePermission(
    canView(actor, task),
    "This task belongs to a team you cannot access.",
  );
  let next = structuredClone(task);
  let detail = "";
  switch (action.action) {
    case "claim":
      if (task.ownerId)
        throw new WorkflowError(
          "This task has already been taken. Refresh to see its owner.",
          409,
        );
      if (task.status !== "ready")
        throw new WorkflowError(
          "The task must be triaged before it can be taken.",
        );
      if (actor.availability === "leave")
        throw new WorkflowError("Update your availability before taking work.");
      next = {
        ...next,
        ownerId: actor.id,
        acknowledgedAt: now,
        status: "active",
        startedAt: now,
        activeUserIds: [actor.id],
      };
      detail = "Took ownership and started work.";
      break;
    case "acknowledge":
      requirePermission(
        canManage(actor, task),
        "Only the assigned owner can acknowledge this task.",
      );
      next.acknowledgedAt = now;
      detail = "Acknowledged the assignment.";
      break;
    case "assign": {
      requirePermission(
        canAllocate(actor, task) || canManage(actor, task),
        "Only the owner or a team leader can hand over this task.",
      );
      if (task.status === "completed")
        throw new WorkflowError("Reopen this task before assigning it.");
      const owner = people.find((person) => person.id === action.ownerId);
      if (!owner || !canView(owner, task))
        throw new WorkflowError(
          "Choose a practitioner with access to this team.",
        );
      if (owner.availability === "leave")
        throw new WorkflowError(
          "This practitioner is on leave. Choose someone available.",
        );
      next = {
        ...next,
        ownerId: owner.id,
        acknowledgedAt: null,
        activeUserIds: [],
        status: "ready",
        reviewAt: null,
        pauseReason: "",
        collaborators: next.collaborators.filter(
          (item) => item.userId !== owner.id,
        ),
        nextAction: action.reason,
      };
      detail = `Assigned to ${owner.name}. ${action.reason}`;
      break;
    }
    case "priority":
      requirePermission(
        canAllocate(actor, task),
        "A team leader must confirm priority changes.",
      );
      next.priority = action.priority;
      next.priorityReason = action.reason;
      detail = `Priority changed to ${action.priority}. ${action.reason}`;
      break;
    case "status": {
      if (task.status === "incoming" && action.status === "ready") {
        requirePermission(
          canAllocate(actor, task),
          "A team leader must triage this task.",
        );
      } else {
        requirePermission(canWork(actor, task));
      }
      if (
        ["incoming", "completed"].includes(action.status) ||
        task.status === "completed"
      ) {
        requirePermission(
          canManage(actor, task),
          "Only the owner can complete or reopen this task.",
        );
      }
      if (action.status === "active" && !task.ownerId)
        throw new WorkflowError(
          "Take or assign this task before starting work.",
        );
      if (["paused", "waiting"].includes(action.status)) {
        if (!action.reason || !action.reviewAt)
          throw new WorkflowError(
            "Add a reason and a review time so this task can be picked up again.",
          );
        if (Date.parse(action.reviewAt) <= Date.parse(now))
          throw new WorkflowError("Choose a review time in the future.");
        next.pauseReason = action.reason;
        next.nextAction = action.reason;
        next.reviewAt = action.reviewAt;
      }
      if (action.status === "completed") {
        if (!action.reason)
          throw new WorkflowError(
            "Record the outcome before completing the task.",
          );
        if (
          task.type === "collect_contacts" &&
          (!task.contactsImported || task.importIssues > 0)
        )
          throw new WorkflowError(
            "Import a usable contact list and resolve outstanding rows before completing this task.",
          );
        if (task.blockedByIds.length)
          throw new WorkflowError(
            "Resolve this task’s dependencies before completion.",
          );
        next.outcome = action.reason;
        next.completedAt = now;
      } else next.completedAt = null;
      next.status = action.status;
      next.activeUserIds =
        action.status === "active"
          ? [...new Set([...task.activeUserIds, actor.id])]
          : [];
      if (!["paused", "waiting"].includes(action.status)) {
        next.reviewAt = null;
        next.pauseReason = "";
      }
      if (action.status === "active") {
        if (actor.id === task.ownerId) next.acknowledgedAt = now;
        next.startedAt ??= now;
      }
      detail = `Moved to ${action.status}.${action.reason ? ` ${action.reason}` : ""}`;
      break;
    }
    case "note":
      requirePermission(canWork(actor, task));
      next.notes.push({
        id: crypto.randomUUID(),
        authorId: actor.id,
        text: action.text,
        kind: action.kind,
        at: now,
      });
      if (action.kind === "handover") next.nextAction = action.text;
      detail = `Added a ${action.kind}.`;
      break;
    case "invite": {
      requirePermission(
        canManage(actor, task),
        "Only the task owner can invite collaborators.",
      );
      const person = people.find((item) => item.id === action.userId);
      if (!person || !canView(person, task) || person.id === task.ownerId)
        throw new WorkflowError(
          "Choose another practitioner with access to this team.",
        );
      if (task.collaborators.some((entry) => entry.userId === person.id))
        throw new WorkflowError("This practitioner has already been invited.");
      next.collaborators.push({
        userId: person.id,
        status: "invited",
        invitedAt: now,
      });
      detail = `Invited ${person.name} to collaborate.`;
      break;
    }
    case "accept": {
      const invitation = next.collaborators.find(
        (entry) => entry.userId === actor.id && entry.status === "invited",
      );
      if (!invitation)
        throw new WorkflowError("There is no pending invitation for you.", 403);
      invitation.status = "accepted";
      detail = "Accepted the collaboration invitation.";
      break;
    }
    case "remove_collaborator":
      requirePermission(
        canManage(actor, task),
        "Only the task owner can manage collaborators.",
      );
      next.collaborators = next.collaborators.filter(
        (entry) => entry.userId !== action.userId,
      );
      next.activeUserIds = next.activeUserIds.filter(
        (id) => id !== action.userId,
      );
      detail = "Removed a collaborator.";
      break;
    case "checklist": {
      requirePermission(canWork(actor, task));
      const item = next.checklist.find((entry) => entry.id === action.itemId);
      if (!item) throw new WorkflowError("Checklist item not found.", 404);
      item.done = action.done;
      detail = `${action.done ? "Completed" : "Reopened"}: ${item.text}`;
      break;
    }
    case "details":
      requirePermission(
        canManage(actor, task),
        "Only the task owner can change the plan.",
      );
      next.dueAt = action.dueAt;
      next.nextAction = action.nextAction;
      detail = "Updated the task plan.";
      break;
  }
  return recordEvent(next, actor.id, action.action, detail, now);
}
