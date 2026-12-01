import { test } from "node:test";
import assert from "node:assert/strict";
import { createTask, people } from "../data/demo";
import { actorName } from "../domain/actors";
import { botSource, labelBotActivity } from "../domain/bots";
import { canMoveTo, moveRestriction } from "../domain/permissions";
import { retainMovedTasks } from "../domain/selectors";

const leader = people[0];
const amira = people.find((person) => person.id === "amira")!;
const ben = people.find((person) => person.id === "ben")!;
const task = createTask({
  id: "move-check",
  title: "Review response",
  teamId: "north-east",
  status: "incoming",
});

test("blocked moves explain triage, ownership, collaboration and completion rules", () => {
  assert.match(moveRestriction(amira, task, "ready")!, /team leader/);
  assert.match(moveRestriction(leader, task, "active")!, /triage first/);
  assert.equal(canMoveTo(leader, task, "ready"), true);
  const ready = { ...task, status: "ready" as const };
  assert.match(moveRestriction(amira, ready, "active")!, /needs an owner/);
  const owned = { ...ready, ownerId: amira.id };
  assert.match(
    moveRestriction(leader, owned, "active")!,
    /owner or an accepted collaborator/,
  );
  assert.match(moveRestriction(amira, owned, "ready")!, /already in/);
  assert.equal(canMoveTo(amira, owned, "active"), true);
  const shared = {
    ...owned,
    collaborators: [
      {
        userId: ben.id,
        status: "accepted" as const,
        invitedAt: new Date().toISOString(),
      },
    ],
  };
  assert.equal(canMoveTo(ben, shared, "waiting"), true);
  assert.match(
    moveRestriction(ben, shared, "completed")!,
    /Only the task owner/,
  );
});

test("recent moves survive filters and appear before a busy column's display limit", () => {
  const busy = Array.from({ length: 12 }, (_, index) => ({
    ...task,
    id: `busy-${index}`,
    status: "ready" as const,
  }));
  const moved = { ...task, status: "completed" as const };
  const available = [...busy, moved];
  assert.deepEqual(
    retainMovedTasks(busy, available, [moved.id]).map((item) => item.id),
    [moved.id, ...busy.map((item) => item.id)],
  );
  assert.equal(
    retainMovedTasks(available, available, [moved.id]).filter(
      (item) => item.id === moved.id,
    ).length,
    1,
  );
  assert.deepEqual(retainMovedTasks(busy, busy, ["inaccessible-task"]), busy);
  assert.deepEqual(retainMovedTasks(busy, available, []), busy);
});

test("bot labels cover historical records without confusing human names", () => {
  assert.equal(
    botSource("Ari · Active monitoring"),
    "Ari (bot) · Active monitoring",
  );
  assert.equal(
    botSource("Ari (bot) · Active monitoring"),
    "Ari (bot) · Active monitoring",
  );
  assert.equal(
    actorName("bot", people, "Ari · Active monitoring"),
    "Ari (bot)",
  );
  assert.equal(actorName("bot:rowan", people, "CareOBRA"), "Rowan (bot)");
  assert.equal(actorName("bot:unknown", people), "Automation (bot)");
  assert.equal(
    actorName("human-ari", [{ ...amira, id: "human-ari", name: "Ari" }]),
    "Ari",
  );
  assert.equal(
    labelBotActivity("Rowan routed it. Ari (bot) created a task."),
    "Rowan (bot) routed it. Ari (bot) created a task.",
  );
});
