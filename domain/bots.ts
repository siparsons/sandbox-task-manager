export const botIds = ["ari", "kit", "remy", "rowan", "ellis"] as const;
export type BotId = (typeof botIds)[number];
export const bots: {
  id: BotId;
  name: string;
  role: string;
  description: string;
  unit: string;
}[] = [
  {
    id: "ari",
    name: "Ari",
    role: "Active monitoring",
    description:
      "Processes synthetic monitoring responses and raises tasks for human review.",
    unit: "responses",
  },
  {
    id: "kit",
    name: "Kit",
    role: "Survey delivery",
    description:
      "Checks contact details and records simulated survey delivery. No messages are sent.",
    unit: "contacts",
  },
  {
    id: "remy",
    name: "Remy",
    role: "Contact quality",
    description:
      "Checks the incident contact list and raises tasks for missing or invalid contact details.",
    unit: "contacts",
  },
  {
    id: "rowan",
    name: "Rowan",
    role: "Report intake",
    description:
      "Turns sample CareOBRA and dead wild bird reports into linked tasks for triage.",
    unit: "reports",
  },
  {
    id: "ellis",
    name: "Ellis",
    role: "Follow-up reminders",
    description:
      "Creates follow-up tasks for a sample of contacts still awaiting a response.",
    unit: "contacts",
  },
];
export type BotRunStatus =
  "queued" | "running" | "stopping" | "stopped" | "completed" | "failed";
export interface BotRun {
  id: string;
  botId: BotId;
  incidentId: string;
  teamId: string;
  mode: "standard" | "surge";
  actorId: string;
  status: BotRunStatus;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  total: number;
  processed: number;
  created: number;
  skipped: number;
  currentStep: string;
  taskIds: string[];
  error: string | null;
}
export function isRunning(run: BotRun): boolean {
  return ["queued", "running", "stopping"].includes(run.status);
}

export function findBot(reference: string) {
  const name = reference
    .replace(/^bot:/, "")
    .split(" · ")[0]
    .replace(/\s*\(bot\)$/i, "")
    .trim()
    .toLowerCase();
  return bots.find(
    (bot) =>
      bot.id === name ||
      bot.name.toLowerCase() === name ||
      bot.role.toLowerCase() === name,
  );
}

export function botName(reference: string): string {
  return `${findBot(reference)?.name ?? "Automation"} (bot)`;
}

export function botSource(reference: string): string {
  const bot = findBot(reference);
  return bot
    ? `${botName(bot.id)} · ${bot.role}`
    : `${botName(reference)} · ${reference}`;
}

// Older saved demonstration events predate explicit bot labels. Format their
// generated text without rewriting the original audit record or human notes.
export function labelBotActivity(text: string): string {
  return text.replace(
    /\b(Ari|Kit|Remy|Rowan|Ellis)\b(?! \(bot\))/g,
    "$1 (bot)",
  );
}
