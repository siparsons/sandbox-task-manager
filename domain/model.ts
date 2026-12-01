export const statuses = [
  "incoming",
  "ready",
  "active",
  "waiting",
  "paused",
  "completed",
] as const;
export type Status = (typeof statuses)[number];
export const priorities = ["immediate", "urgent", "standard"] as const;
export type Priority = (typeof priorities)[number];
export const taskTypes = [
  "collect_contacts",
  "contact_person",
  "review_response",
  "general",
] as const;
export type TaskType = (typeof taskTypes)[number];
export const statusLabels: Record<Status, string> = {
  incoming: "Needs triage",
  ready: "Ready",
  active: "In progress",
  waiting: "Waiting",
  paused: "Paused",
  completed: "Completed",
};
export const typeLabels: Record<TaskType, string> = {
  collect_contacts: "Collect contacts",
  contact_person: "Contact a person",
  review_response: "Review response",
  general: "General action",
};
export const priorityLabels: Record<Priority, string> = {
  immediate: "Immediate",
  urgent: "Urgent",
  standard: "Standard",
};

export interface Practitioner {
  id: string;
  name: string;
  initials: string;
  profession: string;
  role: "practitioner" | "leader" | "admin";
  teamIds: string[];
  availability: "available" | "busy" | "leave";
  skills: string[];
}
export interface Team {
  id: string;
  name: string;
  region: string;
}
export interface Incident {
  id: string;
  title: string;
  setting: string;
  settingType: string;
  subject: string;
  teamId: string;
  cimsReference: string;
  people: number;
  description: string;
}
export interface TaskEvent {
  id: string;
  actorId: string;
  action: string;
  detail: string;
  at: string;
}
export interface TaskNote {
  id: string;
  authorId: string;
  text: string;
  at: string;
  kind: "note" | "handover" | "outcome";
}
export interface Attachment {
  id: string;
  name: string;
  size: number;
  contentType: string;
  uploadedBy: string;
  at: string;
  key: string;
}
export interface Collaboration {
  userId: string;
  status: "invited" | "accepted";
  invitedAt: string;
}
export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}
export interface Task {
  id: string;
  title: string;
  description: string;
  type: TaskType;
  priority: Priority;
  priorityReason: string;
  status: Status;
  teamId: string;
  incidentId: string | null;
  caseReference: string | null;
  source: "manual" | "bot" | "service";
  sourceName: string;
  sourceEventId: string | null;
  cims: "linked" | "pending" | "none";
  ownerId: string | null;
  acknowledgedAt: string | null;
  activeUserIds: string[];
  collaborators: Collaboration[];
  dueAt: string | null;
  reviewAt: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  pauseReason: string;
  nextAction: string;
  outcome: string;
  contactId: string | null;
  contactsImported: number;
  importIssues: number;
  checklist: ChecklistItem[];
  notes: TaskNote[];
  attachments: Attachment[];
  history: TaskEvent[];
  version: number;
  relatedTaskIds: string[];
  blockedByIds: string[];
  response: {
    receivedAt: string;
    answers: { question: string; answer: string }[];
    flag: string;
  } | null;
}
export interface Contact {
  id: string;
  incidentId: string;
  name: string;
  email: string;
  phone: string;
  organisation: string;
  monitoring: "not_started" | "awaiting" | "responded" | "flagged";
}
export interface AutomationRun {
  id: string;
  name: string;
  incidentId: string;
  at: string;
  examined: number;
  created: number;
  actorId: string;
}
export interface WorkspaceData {
  tasks: Task[];
  people: Practitioner[];
  teams: Team[];
  incidents: Incident[];
  contacts: Contact[];
  runs: AutomationRun[];
  viewer: Practitioner;
  fetchedAt: string;
}
export interface Filters {
  query: string;
  owner: string;
  priority: string;
  status: string;
  incident: string;
  type: string;
  source: string;
  due: string;
  team: string;
}
export const emptyFilters: Filters = {
  query: "",
  owner: "",
  priority: "",
  status: "",
  incident: "",
  type: "",
  source: "",
  due: "",
  team: "",
};

export function isOpen(task: Task) {
  return task.status !== "completed";
}
export function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
}
