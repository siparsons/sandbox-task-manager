"use client";

import { useState, type FormEvent } from "react";
import { canMoveTo, canView } from "@/domain/permissions";
import {
  priorities,
  priorityLabels,
  statuses,
  statusLabels,
  taskTypes,
  typeLabels,
  type Task,
  type WorkspaceData,
  type Status,
} from "@/domain/model";
import type { TaskAction } from "@/domain/workflow";
import { dateLabel, Dialog, ErrorMessage, Field, StatusTag } from "./ui";

export type ActiveDialog =
  | { kind: "new"; incidentId?: string; parent?: Task }
  | { kind: "move"; task: Task; status?: Status }
  | { kind: "assign"; tasks: Task[] }
  | { kind: "priority"; task: Task }
  | { kind: "cims"; task?: Task; incidentId?: string }
  | { kind: "about" };
interface Props {
  dialog: ActiveDialog;
  data: WorkspaceData;
  close: () => void;
  update: (task: Task, action: TaskAction) => Promise<Task>;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  refresh: () => Promise<void>;
  announce: (message: string) => void;
  open: (task: Task) => void;
  moved: (task: Task) => void;
}
function iso(value: FormDataEntryValue | null): string | null {
  return value ? new Date(String(value)).toISOString() : null;
}
export function ActionDialogs(props: Props) {
  const { dialog, data, close, api, update, refresh, announce, open, moved } =
    props;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(
    dialog.kind === "move" ? (dialog.status ?? dialog.task.status) : "ready",
  );
  const [owner, setOwner] = useState("");
  const [team, setTeam] = useState(
    dialog.kind === "new" && dialog.incidentId
      ? (data.incidents.find((item) => item.id === dialog.incidentId)?.teamId ??
          data.teams[0].id)
      : data.teams[0].id,
  );
  const [pauseIds, setPauseIds] = useState<string[]>([]);
  const submit =
    (operation: (form: FormData) => Promise<void>) =>
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setBusy(true);
      setError("");
      try {
        await operation(new FormData(event.currentTarget));
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : "The action could not be completed.",
        );
      } finally {
        setBusy(false);
      }
    };
  const footer = (label: string, disabled = false) => (
    <div className="dialog__footer">
      <button className="button" disabled={busy || disabled}>
        {busy ? "Saving…" : label}
      </button>
      <button type="button" className="text-button" onClick={close}>
        Cancel
      </button>
    </div>
  );
  if (dialog.kind === "about")
    return (
      <Dialog title="About this preview" onClose={close}>
        <p>
          This demonstration uses synthetic incidents, contacts and
          demonstration users. You can switch roles to explore ownership,
          collaboration and allocation.
        </p>
        <p>
          CIMS references are illustrative. Monitoring simulations create tasks
          here and do not send emails, texts or surveys.
        </p>
        <p>
          Task changes, notes and uploads are stored in the preview database.
          Each visitor has a separate workspace. Your demo session is remembered
          in this browser for 30 days. View preferences are saved on this
          browser.
        </p>
        {process.env.NEXT_PUBLIC_EPHEMERAL_DEMO === "1" && (
          <p>
            Saved tasks, notes and uploads may reset when this free preview
            restarts.
          </p>
        )}
        <p>
          The interface uses GOV.UK and Ministry of Justice components.
          Accessibility checks are part of development; a formal service
          accessibility audit remains a separate step.
        </p>
        <button className="button" onClick={close}>
          Close
        </button>
      </Dialog>
    );
  if (dialog.kind === "cims") {
    const incident = data.incidents.find(
      (item) => item.id === (dialog.incidentId ?? dialog.task?.incidentId),
    );
    return (
      <Dialog title="CIMS record connection" onClose={close}>
        <div className="inset">
          Demonstration record. The preview is not connected to live CIMS.
        </div>
        <dl className="summary-list">
          <div>
            <dt>Incident</dt>
            <dd>{incident?.title ?? "No linked incident"}</dd>
          </div>
          <div>
            <dt>Incident reference</dt>
            <dd>{incident?.cimsReference ?? "Not linked"}</dd>
          </div>
          {dialog.task && (
            <>
              <div>
                <dt>Case reference</dt>
                <dd>
                  {dialog.task.caseReference ?? "No individual case linked"}
                </dd>
              </div>
              <div>
                <dt>Connection</dt>
                <dd>
                  {dialog.task.cims === "pending"
                    ? "Awaiting an upstream case reference"
                    : dialog.task.cims === "linked"
                      ? "Linked demonstration reference"
                      : "Not linked"}
                </dd>
              </div>
            </>
          )}
        </dl>
        <p>
          Notes and attachments added here remain in this workspace. No changes
          are sent to CIMS.
        </p>
        <button className="button" onClick={close}>
          Return to task
        </button>
      </Dialog>
    );
  }
  if (dialog.kind === "new")
    return (
      <Dialog
        title={dialog.parent ? "Create a linked task" : "Create a task"}
        onClose={close}
        wide
      >
        <form
          onSubmit={submit(async (form) => {
            const task = await api<Task>("/api/tasks", {
              method: "POST",
              body: JSON.stringify({
                title: form.get("title"),
                description: form.get("description"),
                type: form.get("type"),
                priority: form.get("priority"),
                priorityReason: form.get("reason"),
                teamId: form.get("team"),
                incidentId: form.get("incident") || null,
                dueAt: iso(form.get("due")),
                parentId: dialog.parent?.id,
              }),
            });
            await refresh();
            announce("Task created and sent to the incoming hopper.");
            close();
            open(task);
          })}
        >
          <ErrorMessage message={error} />
          <Field
            label="Task title"
            hint="Describe the action that needs to be done."
          >
            <input
              name="title"
              required
              minLength={5}
              maxLength={180}
              autoFocus
            />
          </Field>
          <div className="form-grid">
            <Field label="Task type">
              <select name="type">
                {taskTypes.map((type) => (
                  <option key={type} value={type}>
                    {typeLabels[type]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Responsible team">
              <select
                name="team"
                value={team}
                onChange={(event) => setTeam(event.target.value)}
              >
                {data.teams.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Incident or setting">
            <select
              name="incident"
              defaultValue={
                dialog.incidentId ?? dialog.parent?.incidentId ?? ""
              }
              key={team}
            >
              <option value="">General team work</option>
              {data.incidents
                .filter((item) => item.teamId === team)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.setting}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Instructions">
            <textarea
              name="description"
              required
              minLength={5}
              rows={4}
              maxLength={8000}
            />
          </Field>
          <div className="form-grid">
            <Field label="Suggested priority">
              <select name="priority" defaultValue="standard">
                {priorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {priorityLabels[priority]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Action due (your local time)">
              <input name="due" type="datetime-local" />
            </Field>
          </div>
          <Field label="Reason for priority">
            <input
              name="reason"
              required
              maxLength={2000}
              defaultValue="Routine operational follow-up."
            />
          </Field>
          {footer("Create task")}
        </form>
      </Dialog>
    );
  if (dialog.kind === "priority")
    return (
      <Dialog title="Change priority" onClose={close}>
        <form
          onSubmit={submit(async (form) => {
            await update(dialog.task, {
              action: "priority",
              priority: form.get("priority") as Task["priority"],
              reason: String(form.get("reason")),
            });
            close();
          })}
        >
          <ErrorMessage message={error} />
          <p>{dialog.task.title}</p>
          <Field label="Priority">
            <select name="priority" defaultValue={dialog.task.priority}>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {priorityLabels[priority]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reason for the change">
            <textarea name="reason" required rows={3} />
          </Field>
          <p className="hint">The existing deadline will remain unchanged.</p>
          {footer("Save priority")}
        </form>
      </Dialog>
    );
  if (dialog.kind === "assign") {
    const candidates = data.people.filter((person) =>
      dialog.tasks.every((task) => canView(person, task)),
    );
    const existing = data.tasks.filter(
      (task) => task.ownerId === owner && task.status !== "completed",
    );
    return (
      <Dialog
        title={
          dialog.tasks.length === 1
            ? "Allocate or hand over task"
            : `Allocate ${dialog.tasks.length} tasks`
        }
        onClose={close}
        wide
      >
        <form
          onSubmit={submit(async (form) => {
            if (dialog.tasks.length === 1)
              await update(dialog.tasks[0], {
                action: "assign",
                ownerId: String(form.get("owner")),
                reason: String(form.get("reason")),
              });
            else {
              const result = await api<{
                results: { id: string; success: boolean; error?: string }[];
              }>("/api/bulk", {
                method: "POST",
                body: JSON.stringify({
                  tasks: dialog.tasks.map((task) => ({
                    id: task.id,
                    version: task.version,
                  })),
                  ownerId: form.get("owner"),
                  reason: form.get("reason"),
                }),
              });
              const failed = result.results.filter((item) => !item.success);
              await refresh();
              if (failed.length) {
                setError(
                  `${result.results.length - failed.length} allocated; ${failed.length} unchanged. ${failed.map((item) => `${item.id}: ${item.error}`).join(" ")}`,
                );
                return;
              }
            }
            announce(
              "Allocated. The new owner must acknowledge the task before it is shown as received.",
            );
            close();
          })}
        >
          <ErrorMessage message={error} />
          <p>
            {dialog.tasks.length === 1
              ? dialog.tasks[0].title
              : "Review the selected work and choose a practitioner. Each task keeps its own ownership and history."}
          </p>
          <Field label="Assign to">
            <select
              name="owner"
              required
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            >
              <option value="">Choose a practitioner</option>
              {candidates.map((person) => (
                <option
                  key={person.id}
                  value={person.id}
                  disabled={person.availability === "leave"}
                >
                  {person.name} ·{" "}
                  {person.availability === "leave"
                    ? "On leave"
                    : person.profession}
                </option>
              ))}
            </select>
          </Field>
          {owner && (
            <div className="allocation-workload">
              <h3>Current commitments</h3>
              <p>
                {existing.filter((task) => task.status === "active").length} in
                progress · {existing.length} open tasks
              </p>
              <ul>
                {existing
                  .filter((task) => task.status === "active")
                  .slice(0, 4)
                  .map((task) => (
                    <li key={task.id}>
                      {task.title}
                      <small>Due {dateLabel(task.dueAt)}</small>
                    </li>
                  ))}
              </ul>
              <p className="hint">
                Existing work remains active until the practitioner explicitly
                pauses or hands it over.
              </p>
            </div>
          )}
          <Field
            label="Allocation or handover note"
            hint="Explain the priority and what the practitioner needs to know."
          >
            <textarea name="reason" required rows={3} />
          </Field>
          {footer(
            dialog.tasks.length > 1
              ? `Allocate ${dialog.tasks.length} tasks`
              : "Allocate task",
          )}
        </form>
      </Dialog>
    );
  }
  const task = dialog.task;
  const active = data.tasks.filter(
    (item) =>
      item.id !== task.id &&
      item.ownerId === data.viewer.id &&
      item.status === "active",
  );
  const needsReason =
    ["paused", "waiting", "completed"].includes(status) || pauseIds.length > 0;
  return (
    <Dialog title="Update task status" onClose={close}>
      <form
        onSubmit={submit(async (form) => {
          let changed: Task;
          if (status === "active" && pauseIds.length) {
            const result = await api<{ tasks: Task[] }>("/api/switch", {
              method: "POST",
              body: JSON.stringify({
                task: { id: task.id, version: task.version },
                pause: active
                  .filter((item) => pauseIds.includes(item.id))
                  .map((item) => ({ id: item.id, version: item.version })),
                reason: form.get("reason"),
                reviewAt: iso(form.get("review")),
              }),
            });
            changed = result.tasks.find((item) => item.id === task.id)!;
            await refresh();
            announce(
              "Work switched. Paused tasks retain their owners and original deadlines.",
            );
          } else
            changed = await update(task, {
              action: "status",
              status,
              reason: String(form.get("reason") ?? ""),
              reviewAt: iso(form.get("review")),
            });
          close();
          moved(changed);
        })}
      >
        <ErrorMessage message={error} />
        <p>{task.title}</p>
        <p>
          <StatusTag status={task.status} />
        </p>
        <Field label="Move to">
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as Status)}
          >
            {statuses
              .filter(
                (value) =>
                  value === task.status || canMoveTo(data.viewer, task, value),
              )
              .map((value) => (
                <option key={value} value={value}>
                  {statusLabels[value]}
                </option>
              ))}
          </select>
        </Field>
        {status === "active" && active.length > 0 && (
          <fieldset className="pause-options">
            <legend>Other work to pause</legend>
            <p className="hint">
              Choose any of your current tasks that this work will displace.
            </p>
            {active.map((item) => (
              <label key={item.id}>
                <input
                  type="checkbox"
                  checked={pauseIds.includes(item.id)}
                  onChange={() =>
                    setPauseIds((current) =>
                      current.includes(item.id)
                        ? current.filter((id) => id !== item.id)
                        : [...current, item.id],
                    )
                  }
                />
                {item.title}
              </label>
            ))}
          </fieldset>
        )}
        {needsReason && (
          <Field
            label={
              status === "completed" ? "Outcome" : "Reason and next action"
            }
          >
            <textarea
              name="reason"
              required
              rows={3}
              defaultValue={status === "completed" ? task.outcome : ""}
            />
          </Field>
        )}
        {(["paused", "waiting"].includes(status) || pauseIds.length > 0) && (
          <Field label="Review paused or waiting work (your local time)">
            <input name="review" type="datetime-local" required />
          </Field>
        )}
        {footer(
          status === "completed" ? "Complete task" : "Update status",
          status === task.status,
        )}
      </form>
    </Dialog>
  );
}
