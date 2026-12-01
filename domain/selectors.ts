import {
  type Filters,
  type Task,
  type Practitioner,
  type Incident,
  isOpen,
} from "./model";
const priorityOrder = { immediate: 0, urgent: 1, standard: 2 };

export function retainMovedTasks(
  filtered: Task[],
  all: Task[],
  movedIds: string[],
): Task[] {
  const moved = movedIds
    .map((id) => all.find((task) => task.id === id))
    .filter((task): task is Task => !!task);
  const retained = new Set(moved.map((task) => task.id));
  return [...moved, ...filtered.filter((task) => !retained.has(task.id))];
}

function londonDate(value: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));
}
export function isDueToday(task: Task, now = new Date()): boolean {
  return (
    isOpen(task) &&
    [task.dueAt, task.reviewAt].some(
      (value) => value && londonDate(value) <= londonDate(now),
    )
  );
}
export function isOverdue(task: Task, now = new Date()): boolean {
  return (
    isOpen(task) &&
    [task.dueAt, task.reviewAt].some(
      (value) => !!value && Date.parse(value) < now.getTime(),
    )
  );
}
export function isMine(task: Task, viewer: Practitioner): boolean {
  return (
    task.ownerId === viewer.id ||
    task.collaborators.some(
      (entry) => entry.userId === viewer.id && entry.status === "accepted",
    )
  );
}
export function isMyDay(
  task: Task,
  viewer: Practitioner,
  now = new Date(),
): boolean {
  return (
    isMine(task, viewer) &&
    isOpen(task) &&
    (task.status === "active" ||
      task.priority !== "standard" ||
      isDueToday(task, now) ||
      !task.acknowledgedAt ||
      !task.dueAt)
  );
}
export function sortTasks(tasks: Task[], sort = "priority"): Task[] {
  return [...tasks].sort((a, b) => {
    if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
    if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
    if (sort !== "due") {
      const priority = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (priority) return priority;
    }
    return (
      (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999") ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id)
    );
  });
}
export function filterTasks(
  tasks: Task[],
  filters: Filters,
  incidents: Incident[],
  now = new Date(),
): Task[] {
  const query = filters.query.toLocaleLowerCase().trim();
  return tasks.filter((task) => {
    const incident = incidents.find((entry) => entry.id === task.incidentId);
    if (
      query &&
      ![
        task.title,
        task.id,
        task.caseReference,
        task.sourceName,
        incident?.title,
        incident?.setting,
        incident?.subject,
        incident?.cimsReference,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    )
      return false;
    if (
      filters.owner &&
      (filters.owner === "unassigned"
        ? !!task.ownerId
        : task.ownerId !== filters.owner)
    )
      return false;
    if (filters.team && task.teamId !== filters.team) return false;
    if (filters.incident && task.incidentId !== filters.incident) return false;
    if (
      filters.priority &&
      (filters.priority === "high"
        ? task.priority === "standard"
        : task.priority !== filters.priority)
    )
      return false;
    if (filters.status && task.status !== filters.status) return false;
    if (filters.type && task.type !== filters.type) return false;
    if (filters.source && task.source !== filters.source) return false;
    if (filters.due === "today" && !isDueToday(task, now)) return false;
    if (filters.due === "overdue" && !isOverdue(task, now)) return false;
    return true;
  });
}
