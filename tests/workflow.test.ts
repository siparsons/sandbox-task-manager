import { test } from "node:test";
import assert from "node:assert/strict";
import { createTask, people } from "../data/demo";
import { applyTaskAction } from "../domain/workflow";
import { canWork } from "../domain/permissions";
import { emptyFilters } from "../domain/model";
import { filterTasks, isDueToday, sortTasks } from "../domain/selectors";
import { suggestMapping, validateImport } from "../domain/contact-import";
const amira = people.find((person) => person.id === "amira")!;
const ben = people.find((person) => person.id === "ben")!;
const leader = people[0];
const now = "2026-12-01T09:00:00.000Z";
const task = () =>
  createTask(
    {
      id: "test",
      title: "Review response",
      teamId: "north-east",
      status: "ready",
    },
    now,
  );

test("claim reserves the task and starts the owner", () => {
  const claimed = applyTaskAction(
    task(),
    amira,
    { action: "claim" },
    people,
    now,
  );
  assert.equal(claimed.ownerId, amira.id);
  assert.equal(claimed.status, "active");
  assert.equal(claimed.version, 1);
  assert.throws(
    () => applyTaskAction(claimed, ben, { action: "claim" }, people, now),
    /already been taken/,
  );
});
test("a leader cannot silently work another person's task", () => {
  const claimed = applyTaskAction(
    task(),
    amira,
    { action: "claim" },
    people,
    now,
  );
  assert.throws(
    () =>
      applyTaskAction(
        claimed,
        leader,
        { action: "note", text: "Changing work", kind: "note" },
        people,
        now,
      ),
    /owner or an accepted collaborator/,
  );
});
test("an invitation grants work access only after acceptance", () => {
  const claimed = applyTaskAction(
    task(),
    amira,
    { action: "claim" },
    people,
    now,
  );
  const invited = applyTaskAction(
    claimed,
    amira,
    { action: "invite", userId: ben.id },
    people,
    now,
  );
  assert.equal(canWork(ben, invited), false);
  const accepted = applyTaskAction(
    invited,
    ben,
    { action: "accept" },
    people,
    now,
  );
  assert.equal(canWork(ben, accepted), true);
  assert.equal(accepted.ownerId, amira.id);
  assert.throws(
    () =>
      applyTaskAction(
        accepted,
        ben,
        { action: "status", status: "completed", reason: "Done" },
        people,
        now,
      ),
    /Only the owner/,
  );
});
test("paused work retains its owner and original deadline", () => {
  const original = { ...task(), dueAt: "2026-12-01T10:00:00.000Z" };
  const claimed = applyTaskAction(
    original,
    amira,
    { action: "claim" },
    people,
    now,
  );
  const paused = applyTaskAction(
    claimed,
    amira,
    {
      action: "status",
      status: "paused",
      reason: "Urgent work arrived",
      reviewAt: "2026-12-01T11:00:00.000Z",
    },
    people,
    now,
  );
  assert.equal(paused.ownerId, amira.id);
  assert.equal(paused.dueAt, original.dueAt);
  assert.deepEqual(paused.activeUserIds, []);
});
test("pause requires a future review time", () => {
  const claimed = applyTaskAction(
    task(),
    amira,
    { action: "claim" },
    people,
    now,
  );
  assert.throws(
    () =>
      applyTaskAction(
        claimed,
        amira,
        { action: "status", status: "paused", reason: "Interrupted" },
        people,
        now,
      ),
    /review time/,
  );
});
test("handover clears active status and requires acknowledgement", () => {
  const claimed = applyTaskAction(
    task(),
    amira,
    { action: "claim" },
    people,
    now,
  );
  const assigned = applyTaskAction(
    claimed,
    leader,
    { action: "assign", ownerId: ben.id, reason: "Cover for absence" },
    people,
    now,
  );
  assert.equal(assigned.ownerId, ben.id);
  assert.equal(assigned.status, "ready");
  assert.equal(assigned.acknowledgedAt, null);
  assert.equal(canWork(amira, assigned), false);
});
test("an absent practitioner cannot receive an assignment", () => {
  assert.throws(
    () =>
      applyTaskAction(
        task(),
        leader,
        { action: "assign", ownerId: "sarah", reason: "Cover" },
        people,
        now,
      ),
    /on leave/,
  );
});
test("untriaged tasks cannot be claimed", () => {
  assert.throws(
    () =>
      applyTaskAction(
        { ...task(), status: "incoming" },
        amira,
        { action: "claim" },
        people,
        now,
      ),
    /triaged/,
  );
});
test("contact collection cannot finish with unresolved rows", () => {
  const collect = {
    ...task(),
    type: "collect_contacts" as const,
    ownerId: "amira",
    contactsImported: 4,
    importIssues: 1,
  };
  assert.throws(
    () =>
      applyTaskAction(
        collect,
        amira,
        { action: "status", status: "completed", reason: "Ready" },
        people,
        now,
      ),
    /resolve outstanding/,
  );
});
test("priority changes require allocation permissions and preserve deadlines", () => {
  assert.throws(
    () =>
      applyTaskAction(
        task(),
        amira,
        { action: "priority", priority: "urgent", reason: "New information" },
        people,
        now,
      ),
    /team leader/,
  );
  const updated = applyTaskAction(
    task(),
    leader,
    { action: "priority", priority: "urgent", reason: "New information" },
    people,
    now,
  );
  assert.equal(updated.priorityReason, "New information");
});
test("filtering covers tasks beyond the first page", () => {
  const all = Array.from({ length: 500 }, (_, index) => ({
    ...task(),
    id: String(index),
    title: `Task ${index}`,
  }));
  assert.equal(
    filterTasks(all, { ...emptyFilters, query: "Task 499" }, []).length,
    1,
  );
});
test("sorting respects urgency before age", () => {
  const first = { ...task(), id: "urgent", priority: "urgent" as const };
  const second = {
    ...task(),
    id: "old",
    createdAt: "2020-01-01T00:00:00.000Z",
  };
  assert.equal(sortTasks([second, first])[0].id, "urgent");
});
test("today uses the London date during daylight saving", () => {
  const item = { ...task(), dueAt: "2026-06-01T23:30:00.000Z" };
  assert.equal(isDueToday(item, new Date("2026-06-01T12:00:00Z")), false);
  assert.equal(isDueToday(item, new Date("2026-06-02T01:00:00Z")), true);
});
test("contact import identifies missing fields and duplicate rows", () => {
  const mapping = suggestMapping(["Full name", "Email", "Phone", "Company"]);
  const rows = validateImport(
    [
      ["Sam", "sam@example.test", "", "Farm"],
      ["Sam", "sam@example.test", "", "Farm"],
      ["", "broken", "", "Farm"],
    ],
    mapping,
  );
  assert.equal(rows[0].errors.length, 0);
  assert.match(rows[1].errors.join(), /Duplicate/);
  assert.equal(rows[2].errors.length, 2);
});

test("a collaborator starting work does not acknowledge on behalf of the owner", () => {
  const assigned = {
    ...task(),
    ownerId: amira.id,
    acknowledgedAt: null,
    collaborators: [
      { userId: ben.id, status: "accepted" as const, invitedAt: now },
    ],
  };
  const started = applyTaskAction(
    assigned,
    ben,
    { action: "status", status: "active", reason: "" },
    people,
    now,
  );
  assert.equal(started.acknowledgedAt, null);
  assert.deepEqual(started.activeUserIds, [ben.id]);
});

test("resuming a waiting task clears the review date without changing its deadline", () => {
  const original = {
    ...task(),
    ownerId: amira.id,
    status: "waiting" as const,
    dueAt: "2026-12-01T14:00:00.000Z",
    reviewAt: "2026-12-01T13:00:00.000Z",
    pauseReason: "Awaiting callback",
  };
  const ready = applyTaskAction(
    original,
    amira,
    { action: "status", status: "ready", reason: "" },
    people,
    now,
  );
  assert.equal(ready.reviewAt, null);
  assert.equal(ready.dueAt, original.dueAt);
});
