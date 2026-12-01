import type {
  Contact,
  Incident,
  Practitioner,
  Task,
  Team,
} from "../domain/model";

export const teams: Team[] = [
  { id: "north-east", name: "North East HPT", region: "North East" },
  {
    id: "yorkshire",
    name: "Yorkshire and Humber HPT",
    region: "Yorkshire and Humber",
  },
  { id: "national", name: "National support", region: "National" },
];
export const people: Practitioner[] = [
  {
    id: "alex",
    name: "Alex Morgan",
    initials: "AM",
    profession: "Duty team leader",
    role: "leader",
    teamIds: ["north-east", "yorkshire"],
    availability: "available",
    skills: ["Duty allocation", "Incident coordination"],
  },
  {
    id: "amira",
    name: "Amira Khan",
    initials: "AK",
    profession: "Health protection practitioner",
    role: "practitioner",
    teamIds: ["north-east"],
    availability: "busy",
    skills: ["Avian influenza", "Contact follow-up"],
  },
  {
    id: "ben",
    name: "Ben Jones",
    initials: "BJ",
    profession: "Health protection nurse",
    role: "practitioner",
    teamIds: ["north-east"],
    availability: "available",
    skills: ["Active monitoring", "Contact follow-up"],
  },
  {
    id: "priya",
    name: "Priya Patel",
    initials: "PP",
    profession: "Health protection practitioner",
    role: "practitioner",
    teamIds: ["north-east"],
    availability: "busy",
    skills: ["Care settings", "Incident assessment"],
  },
  {
    id: "tom",
    name: "Tom Williams",
    initials: "TW",
    profession: "Business support officer",
    role: "practitioner",
    teamIds: ["north-east"],
    availability: "available",
    skills: ["Contact lists", "Data quality"],
  },
  {
    id: "sarah",
    name: "Sarah Evans",
    initials: "SE",
    profession: "Health protection practitioner",
    role: "practitioner",
    teamIds: ["north-east"],
    availability: "leave",
    skills: ["Contact follow-up"],
  },
  {
    id: "james",
    name: "James Clarke",
    initials: "JC",
    profession: "Health protection practitioner",
    role: "practitioner",
    teamIds: ["yorkshire"],
    availability: "available",
    skills: ["Care settings"],
  },
  {
    id: "ruth",
    name: "Ruth Campbell",
    initials: "RC",
    profession: "National coordinator",
    role: "admin",
    teamIds: ["north-east", "yorkshire", "national"],
    availability: "available",
    skills: ["Cross-team support", "Duty allocation"],
  },
];
export const incidents: Incident[] = [
  {
    id: "farm",
    title: "Avian influenza · Meadowbrook Farm",
    setting: "Meadowbrook Farm",
    settingType: "Farm",
    subject: "Avian influenza",
    teamId: "north-east",
    cimsReference: "DEMO-INC-041",
    people: 500,
    description:
      "Synthetic workplace incident involving a poultry setting. Contact collection and monitoring are being coordinated across the team.",
  },
  {
    id: "care",
    title: "Respiratory outbreak · Oakfield Lodge",
    setting: "Oakfield Lodge",
    settingType: "Care home",
    subject: "Respiratory infection",
    teamId: "north-east",
    cimsReference: "DEMO-INC-038",
    people: 64,
    description:
      "Synthetic care-setting outbreak. The team is reviewing reports and arranging follow-up with the setting.",
  },
  {
    id: "school",
    title: "Gastrointestinal illness · Riverside School",
    setting: "Riverside School",
    settingType: "School",
    subject: "Gastrointestinal illness",
    teamId: "yorkshire",
    cimsReference: "DEMO-INC-036",
    people: 240,
    description:
      "Synthetic school incident, used to demonstrate cross-team visibility.",
  },
  {
    id: "rig",
    title: "Rabies immunisation · Regional follow-up",
    setting: "Regional service",
    settingType: "Community",
    subject: "Rabies immunisation",
    teamId: "national",
    cimsReference: "DEMO-INC-029",
    people: 12,
    description:
      "Synthetic immunisation coordination work for the national support team.",
  },
  {
    id: "wild-birds",
    title: "Dead wild bird report · Merewood Wetlands",
    setting: "Merewood Wetlands",
    settingType: "Outdoor setting",
    subject: "Wild bird mortality report",
    teamId: "north-east",
    cimsReference: "DEMO-INC-042",
    people: 0,
    description:
      "Synthetic report of dead wild birds. The cause is unconfirmed; the task is to review the report and establish whether any human follow-up is needed.",
  },
];

export function createTask(
  input: Partial<Task> & Pick<Task, "id" | "title" | "teamId">,
  now = new Date().toISOString(),
): Task {
  return {
    description: "Review the available information and record the next action.",
    type: "general",
    priority: "standard",
    priorityReason: "Routine operational follow-up.",
    status: "incoming",
    incidentId: null,
    caseReference: null,
    source: "manual",
    sourceName: "Manual task",
    sourceEventId: null,
    cims: "none",
    ownerId: null,
    acknowledgedAt: null,
    activeUserIds: [],
    collaborators: [],
    dueAt: null,
    reviewAt: null,
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
    pauseReason: "",
    nextAction: "",
    outcome: "",
    contactId: null,
    contactsImported: 0,
    importIssues: 0,
    checklist: [],
    notes: [],
    attachments: [],
    history: [],
    version: 0,
    relatedTaskIds: [],
    blockedByIds: [],
    response: null,
    ...input,
  };
}
export function seedContacts(): Contact[] {
  const first = [
    "Jamie",
    "Robin",
    "Casey",
    "Taylor",
    "Jordan",
    "Sam",
    "Charlie",
    "Morgan",
    "Avery",
    "Drew",
  ];
  const last = [
    "Bennett",
    "Foster",
    "Reed",
    "Walker",
    "Brooks",
    "Lewis",
    "Green",
    "Hill",
    "Mason",
    "Turner",
  ];
  return Array.from({ length: 500 }, (_, index) => ({
    id: `contact-${index + 1}`,
    incidentId: "farm",
    name: `${first[index % 10]} ${last[Math.floor(index / 10) % 10]} ${index >= 100 ? String(Math.floor(index / 100) + 1) : ""}`.trim(),
    email: `worker${index + 1}@example.test`,
    phone: `07700900${String(index).padStart(3, "0")}`,
    organisation: "Meadowbrook Farm",
    monitoring: index < 36 ? "flagged" : index < 318 ? "responded" : "awaiting",
  }));
}
export function seedTasks(now = new Date()): Task[] {
  const offset = (hours: number) =>
    new Date(now.getTime() + hours * 3600000).toISOString();
  const owners = ["amira", "ben", "priya", "tom", "sarah"];
  const tasks = Array.from({ length: 186 }, (_, index) => {
    const incident =
      index < 160 ? incidents[0] : index < 174 ? incidents[1] : incidents[2];
    const type = index % 5 === 0 ? "contact_person" : "review_response";
    const ownerId =
      index < 18 || index % 6 === 0
        ? incident.id === "school"
          ? "james"
          : owners[index % 5]
        : null;
    const status = !ownerId
      ? index % 3 === 0
        ? "incoming"
        : "ready"
      : index < 5
        ? "active"
        : index % 4 === 0
          ? "waiting"
          : index % 4 === 1
            ? "paused"
            : "ready";
    const priority =
      index === 19 || index === 31
        ? "immediate"
        : index < 14 || index % 29 === 0
          ? "urgent"
          : "standard";
    const contactNumber = index + 1;
    return createTask(
      {
        id: `HP-${1042 + index}`,
        title:
          type === "contact_person"
            ? `Follow up with worker ${String(contactNumber).padStart(3, "0")}`
            : `Review monitoring response · worker ${String(contactNumber).padStart(3, "0")}`,
        description:
          "Review the linked demonstration response and contact information. Check related case activity before contacting the individual. Record the outcome and any follow-up required.",
        teamId: incident.teamId,
        incidentId: incident.id,
        type,
        priority,
        priorityReason:
          priority === "standard"
            ? "Routine review within the monitoring workflow."
            : "Demonstration monitoring rule MON-01 flagged this response for timely human review. This is synthetic data, not a clinical assessment.",
        status,
        ownerId,
        acknowledgedAt:
          ownerId && (status !== "ready" || index % 3) ? offset(-2) : null,
        activeUserIds: status === "active" && ownerId ? [ownerId] : [],
        caseReference: `DEMO-C-${String(401 + index).padStart(5, "0")}`,
        cims: "linked",
        source: "bot",
        sourceName: "Ari (bot) · Active monitoring",
        sourceEventId: `monitoring-${contactNumber}`,
        contactId: incident.id === "farm" ? `contact-${contactNumber}` : null,
        createdAt: offset(-3 - (index % 32)),
        updatedAt: offset(-1),
        dueAt: offset(
          priority === "immediate"
            ? 0.5
            : index % 19 === 0
              ? -1
              : priority === "urgent"
                ? 3
                : 12 + (index % 48),
        ),
        reviewAt:
          status === "waiting" || status === "paused"
            ? offset(index % 2 ? 2 : -0.5)
            : null,
        pauseReason:
          status === "paused"
            ? "Paused to respond to a higher-priority incident."
            : status === "waiting"
              ? "Awaiting a response from the setting."
              : "",
        nextAction:
          status === "paused"
            ? "Resume review and confirm the next contact attempt."
            : "Review response and record the next action.",
        checklist: [
          {
            id: "review",
            text: "Review the response and existing case activity",
            done: status === "waiting",
          },
          {
            id: "outcome",
            text: "Record outcome and any follow-up",
            done: false,
          },
        ],
        response: {
          receivedAt: offset(-3),
          answers: [
            {
              question: "Have you reported a change since your last response?",
              answer:
                index % 2
                  ? "Yes — review requested"
                  : "A follow-up call was requested",
            },
            { question: "Preferred contact method", answer: "Telephone" },
          ],
          flag:
            priority === "standard"
              ? "Routine response review"
              : "MON-01 · Human review requested (demonstration rule)",
        },
        history: [
          {
            id: `event-${index}`,
            actorId: "bot:ari",
            action: "created",
            detail: "Created from a synthetic monitoring response.",
            at: offset(-3 - (index % 32)),
          },
        ],
      },
      now.toISOString(),
    );
  });
  tasks.unshift(
    createTask(
      {
        id: "HP-1040",
        title: "Obtain and validate the farm worker list",
        description:
          "Confirm the worker list with the setting, import contact details and resolve any incomplete rows. Existing incident contacts can be reused. Completing this task records that the list is ready; monitoring is started separately from the automation view.",
        teamId: "north-east",
        incidentId: "farm",
        type: "collect_contacts",
        priority: "urgent",
        priorityReason: "Contacts are needed for the next monitoring cycle.",
        status: "active",
        ownerId: "amira",
        activeUserIds: ["amira"],
        acknowledgedAt: offset(-1),
        startedAt: offset(-1),
        source: "service",
        sourceName: "Incident intake",
        cims: "linked",
        dueAt: offset(4),
        checklist: [
          { id: "obtain", text: "Obtain the current worker list", done: true },
          {
            id: "validate",
            text: "Validate and import contact details",
            done: false,
          },
          {
            id: "ready",
            text: "Confirm the list is ready for monitoring",
            done: false,
          },
        ],
        collaborators: [
          { userId: "tom", status: "accepted", invitedAt: offset(-1) },
        ],
        notes: [
          {
            id: "note-initial",
            authorId: "amira",
            text: "The setting has supplied a list. Tom is helping check contact details before the next monitoring cycle.",
            at: offset(-1),
            kind: "handover",
          },
        ],
        relatedTaskIds: ["HP-1042", "HP-1043"],
      },
      now.toISOString(),
    ),
  );
  tasks.unshift(
    createTask(
      {
        id: "HP-1039",
        title: "Review the new report from Oakfield Lodge",
        teamId: "north-east",
        incidentId: "care",
        source: "service",
        sourceName: "CareOBRA",
        sourceEventId: "careobra-demo-001",
        status: "incoming",
        priority: "urgent",
        priorityReason: "New care home report requires duty-team triage.",
        cims: "pending",
        type: "general",
        dueAt: offset(2),
        description:
          "CareOBRA — Report an outbreak in a care home. Review this synthetic web-form report from Oakfield Lodge, confirm the required actions and link the case when its reference is available.",
        history: [
          {
            id: "intake-careobra-001",
            actorId: "service",
            action: "received",
            detail:
              "Received through CareOBRA (synthetic intake). CIMS case creation is simulated separately.",
            at: offset(-0.5),
          },
        ],
      },
      now.toISOString(),
    ),
  );
  tasks.unshift(
    createTask(
      {
        id: "HP-1038",
        title: "Triage a report of dead wild birds",
        teamId: "north-east",
        incidentId: "wild-birds",
        source: "service",
        sourceName: "Dead wild bird reporting",
        sourceEventId: "wild-bird-demo-001",
        status: "incoming",
        priority: "standard",
        priorityReason:
          "New report awaiting human assessment; cause is unconfirmed.",
        cims: "pending",
        dueAt: offset(6),
        description:
          "A synthetic public report describes three dead wild birds at Merewood Wetlands. Confirm the location and report details, check whether human contact was reported and determine the appropriate follow-up. This report does not confirm avian influenza.",
        checklist: [
          {
            id: "location",
            text: "Confirm location and report details",
            done: false,
          },
          {
            id: "contact",
            text: "Review whether human contact was reported",
            done: false,
          },
        ],
        history: [
          {
            id: "intake-birds-001",
            actorId: "service",
            action: "received",
            detail:
              "Received through the dead wild bird reporting route (synthetic intake).",
            at: offset(-0.25),
          },
        ],
      },
      now.toISOString(),
    ),
  );
  return tasks;
}
