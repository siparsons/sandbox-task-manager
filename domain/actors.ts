import { botName } from "./bots";
import type { Practitioner } from "./model";

export function actorName(
  id: string,
  people: Practitioner[],
  sourceName = "",
): string {
  const person = people.find((entry) => entry.id === id);
  if (person) return person.name;
  if (id.startsWith("bot:")) return botName(id);
  if (id === "bot") return botName(sourceName);
  if (id === "service") return "Reporting service";
  return "System";
}

export function isBotActor(id: string): boolean {
  return id === "bot" || id.startsWith("bot:");
}
