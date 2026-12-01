import {
  statusLabels,
  type Practitioner,
  type Status,
  type Task,
} from "./model";

export function canView(
  actor: Practitioner,
  task: Pick<Task, "teamId">,
): boolean {
  return actor.role === "admin" || actor.teamIds.includes(task.teamId);
}
export function canAllocate(
  actor: Practitioner,
  task: Pick<Task, "teamId">,
): boolean {
  return (
    canView(actor, task) && (actor.role === "leader" || actor.role === "admin")
  );
}
export function canWork(actor: Practitioner, task: Task): boolean {
  return (
    canView(actor, task) &&
    (task.ownerId === actor.id ||
      task.collaborators.some(
        (entry) => entry.userId === actor.id && entry.status === "accepted",
      ))
  );
}
export function canManage(actor: Practitioner, task: Task): boolean {
  return canView(actor, task) && task.ownerId === actor.id;
}

export function canMoveTo(
  actor: Practitioner,
  task: Task,
  status: Status,
): boolean {
  return moveRestriction(actor, task, status) === null;
}

export function moveRestriction(
  actor: Practitioner,
  task: Task,
  status: Status,
): string | null {
  if (!canView(actor, task))
    return "You do not have access to this task's team.";
  if (task.status === status)
    return `This task is already in ${statusLabels[status]}.`;
  if (task.status === "incoming") {
    if (!canAllocate(actor, task))
      return "A team leader needs to triage this task into Ready before it can be worked.";
    return status === "ready"
      ? null
      : "Move this task to Ready to confirm triage first. Then take or allocate it before starting work.";
  }
  if (status === "incoming")
    return "This task has already been triaged. Use Ready for work that has not started.";
  if (!task.ownerId)
    return "This task needs an owner. Open it to take and start it, or ask a team leader to allocate it.";
  if (status === "completed" || task.status === "completed") {
    return canManage(actor, task)
      ? null
      : "Only the task owner can complete or reopen this task.";
  }
  return canWork(actor, task)
    ? null
    : "Only the task owner or an accepted collaborator can move this task. Open it to see its ownership or arrange a handover.";
}
