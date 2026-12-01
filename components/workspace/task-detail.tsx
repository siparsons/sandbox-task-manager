"use client";

import { useState } from "react";
import { Bot, FileText, Link2, Paperclip, Users } from "lucide-react";
import { actorName, isBotActor } from "@/domain/actors";
import { labelBotActivity } from "@/domain/bots";
import { canAllocate, canManage, canWork } from "@/domain/permissions";
import { typeLabels, type Task, type WorkspaceData } from "@/domain/model";
import type { TaskAction } from "@/domain/workflow";
import type { ActiveDialog } from "./action-dialogs";
import {
  Avatar,
  dateLabel,
  ErrorMessage,
  Field,
  PriorityTag,
  SourceMark,
  StatusTag,
} from "./ui";
import { ContactImport } from "./contact-import";

interface Props {
  task: Task;
  data: WorkspaceData;
  back: () => void;
  open: (task: Task) => void;
  dialog: (value: ActiveDialog) => void;
  update: (task: Task, action: TaskAction) => Promise<Task>;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  refresh: () => Promise<void>;
  announce: (message: string) => void;
  contacts: () => void;
}
export function TaskDetail({
  task,
  data,
  back,
  open,
  dialog,
  update,
  api,
  refresh,
  announce,
  contacts,
}: Props) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [historyAll, setHistoryAll] = useState(false);
  const incident = data.incidents.find((item) => item.id === task.incidentId);
  const owner = data.people.find((person) => person.id === task.ownerId);
  const contact = data.contacts.find((item) => item.id === task.contactId);
  const allowed = canWork(data.viewer, task);
  const manage = canManage(data.viewer, task);
  const allocate = canAllocate(data.viewer, task);
  const invitation = task.collaborators.find(
    (entry) => entry.userId === data.viewer.id && entry.status === "invited",
  );
  const related = data.tasks.filter(
    (item) =>
      item.id !== task.id &&
      (task.relatedTaskIds.includes(item.id) ||
        item.relatedTaskIds.includes(task.id) ||
        (task.caseReference && task.caseReference === item.caseReference)),
  );
  const work = async (action: TaskAction) => {
    setBusy(true);
    setError("");
    try {
      await update(task, action);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save your changes.",
      );
    } finally {
      setBusy(false);
    }
  };
  async function download(id: string, name: string) {
    try {
      const response = await fetch(
        `/api/tasks/${task.id}/attachments?file=${encodeURIComponent(id)}`,
        { headers: { "x-demo-user": data.viewer.id } },
      );
      if (!response.ok)
        throw new Error("The attachment could not be downloaded.");
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = href;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Download failed.");
    }
  }
  return (
    <div className="task-detail">
      <button className="text-button back-link" onClick={back}>
        Back to tasks
      </button>
      <div className="detail-heading">
        <div>
          <div className="eyebrow">
            {task.id} · {typeLabels[task.type]}
          </div>
          <h1>{task.title}</h1>
          <p>{incident?.setting ?? "General team work"}</p>
        </div>
        <div className="detail-heading__tags">
          <PriorityTag priority={task.priority} />
          <StatusTag status={task.status} />
        </div>
      </div>
      <ErrorMessage message={error} />
      {invitation && (
        <div className="action-banner">
          <strong>You have been invited to collaborate on this task.</strong>
          <button
            className="button button--small"
            disabled={busy}
            onClick={() => void work({ action: "accept" })}
          >
            Accept invitation
          </button>
        </div>
      )}
      {!allowed && task.ownerId && (
        <div className="ownership-notice">
          <Users size={19} aria-hidden="true" />
          <p>
            <strong>{owner?.name} owns this task.</strong> You can view it. The
            owner can invite you to collaborate.
          </p>
        </div>
      )}
      {related.some((item) => item.status === "active") && (
        <div className="inset">
          <strong>Other work is active on this case.</strong> Check the related
          tasks below before contacting the individual.
        </div>
      )}
      <div className="task-actions">
        {!task.ownerId && task.status === "ready" && (
          <button
            className="button"
            disabled={busy}
            onClick={() => void work({ action: "claim" })}
          >
            Take and start
          </button>
        )}
        {manage && !task.acknowledgedAt && (
          <button
            className="button"
            disabled={busy}
            onClick={() => void work({ action: "acknowledge" })}
          >
            Acknowledge assignment
          </button>
        )}
        {allowed && task.status !== "active" && task.status !== "completed" && (
          <button
            className="button"
            onClick={() => dialog({ kind: "move", task, status: "active" })}
          >
            Start work
          </button>
        )}
        {allowed && (
          <button
            className="button button--secondary"
            onClick={() => dialog({ kind: "move", task })}
          >
            Update status
          </button>
        )}
        {allocate && task.status === "incoming" && (
          <button
            className="button"
            onClick={() => dialog({ kind: "move", task, status: "ready" })}
          >
            Confirm triage
          </button>
        )}
        {(allocate || manage) && task.status !== "completed" && (
          <button
            className="button button--secondary"
            onClick={() => dialog({ kind: "assign", tasks: [task] })}
          >
            Allocate / hand over
          </button>
        )}
        {allocate && (
          <button
            className="text-button"
            onClick={() => dialog({ kind: "priority", task })}
          >
            Change priority
          </button>
        )}
        <button
          className="text-button"
          onClick={() =>
            dialog({
              kind: "new",
              parent: task,
              incidentId: task.incidentId ?? undefined,
            })
          }
        >
          Create linked task
        </button>
      </div>
      <div className="detail-grid">
        <div className="detail-main">
          <section className="work-panel">
            <h2>What needs to be done</h2>
            <p className="preserve-lines">
              {task.source === "bot" ||
              task.sourceEventId?.startsWith("demo-rowan")
                ? labelBotActivity(task.description)
                : task.description}
            </p>
            {task.nextAction && (
              <div className="next-action">
                <strong>Next action / handover</strong>
                <p>{task.nextAction}</p>
              </div>
            )}
            {task.pauseReason &&
              ["paused", "waiting"].includes(task.status) && (
                <div className="inset">
                  <strong>
                    {task.status === "paused" ? "Paused" : "Waiting"}:
                  </strong>{" "}
                  {task.pauseReason}
                  <br />
                  Review {dateLabel(task.reviewAt)}
                </div>
              )}
          </section>
          {task.type === "collect_contacts" && (
            <ContactImport
              task={task}
              data={data}
              allowed={allowed}
              api={api}
              refresh={refresh}
              announce={announce}
              contacts={contacts}
            />
          )}
          {task.response && (
            <section className="work-panel">
              <h2>Monitoring response</h2>
              <p className="hint">
                Received {dateLabel(task.response.receivedAt)}
              </p>
              <div className="inset">
                <strong>Why this was flagged</strong>
                <p>{task.response.flag}</p>
              </div>
              <dl className="summary-list">
                {task.response.answers.map((answer) => (
                  <div key={answer.question}>
                    <dt>{answer.question}</dt>
                    <dd>{answer.answer}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {contact && (
            <section className="work-panel">
              <h2>Contact details</h2>
              <dl className="summary-list">
                <div>
                  <dt>Name</dt>
                  <dd>{contact.name}</dd>
                </div>
                <div>
                  <dt>Telephone</dt>
                  <dd>{contact.phone || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{contact.email || "Not provided"}</dd>
                </div>
                <div>
                  <dt>Organisation</dt>
                  <dd>{contact.organisation}</dd>
                </div>
              </dl>
              <p className="hint">
                Synthetic contact details. No calls or messages are sent from
                this preview.
              </p>
            </section>
          )}
          {task.checklist.length > 0 && (
            <section className="work-panel">
              <h2>Task checklist</h2>
              <div className="checklist">
                {task.checklist.map((item) => (
                  <label key={item.id}>
                    <input
                      type="checkbox"
                      checked={item.done}
                      disabled={!allowed || busy}
                      onChange={() =>
                        void work({
                          action: "checklist",
                          itemId: item.id,
                          done: !item.done,
                        })
                      }
                    />
                    <span>{item.text}</span>
                  </label>
                ))}
              </div>
            </section>
          )}
          {task.outcome && (
            <section className="work-panel">
              <h2>Completion outcome</h2>
              <p>{task.outcome}</p>
              <p className="hint">Completed {dateLabel(task.completedAt)}</p>
            </section>
          )}
          <section className="work-panel">
            <h2>Notes and outcomes</h2>
            {task.notes.length ? (
              <div className="notes">
                {task.notes.map((note) => (
                  <article key={note.id}>
                    <div>
                      <strong>
                        {actorName(note.authorId, data.people, task.sourceName)}
                      </strong>
                      <span className="note-kind">{note.kind}</span>
                      <time>{dateLabel(note.at)}</time>
                    </div>
                    <p className="preserve-lines">{note.text}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="hint">No notes have been added.</p>
            )}
            {allowed && (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  setBusy(true);
                  setError("");
                  try {
                    await update(task, {
                      action: "note",
                      text: String(values.get("text")),
                      kind: values.get("kind") as
                        "note" | "handover" | "outcome",
                    });
                    form.reset();
                  } catch (failure) {
                    setError(
                      failure instanceof Error
                        ? failure.message
                        : "The note could not be saved.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label="Add a note">
                  <textarea name="text" rows={3} required maxLength={4000} />
                </Field>
                <div className="inline-form">
                  <Field label="Note type">
                    <select name="kind">
                      <option value="note">Progress note</option>
                      <option value="handover">Handover / next action</option>
                      <option value="outcome">Contact attempt / outcome</option>
                    </select>
                  </Field>
                  <button className="button button--secondary" disabled={busy}>
                    Save note
                  </button>
                </div>
                <p className="hint">
                  Saved to this task. Notes are not synchronised to CIMS.
                </p>
              </form>
            )}
          </section>
          <section className="work-panel">
            <h2>
              <Paperclip size={20} aria-hidden="true" /> Attachments
            </h2>
            {task.attachments.length ? (
              <ul className="attachment-list">
                {task.attachments.map((attachment) => (
                  <li key={attachment.id}>
                    <FileText size={22} aria-hidden="true" />
                    <div>
                      <button
                        className="text-button"
                        onClick={() =>
                          void download(attachment.id, attachment.name)
                        }
                      >
                        {attachment.name}
                      </button>
                      <small>
                        {Math.ceil(attachment.size / 1024)} KB ·{" "}
                        {
                          data.people.find(
                            (person) => person.id === attachment.uploadedBy,
                          )?.name
                        }{" "}
                        · {dateLabel(attachment.at)}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No attachments yet.</p>
            )}
            {allowed && (
              <form
                className="attachment-form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const values = new FormData(form);
                  values.set("version", String(task.version));
                  setBusy(true);
                  setError("");
                  try {
                    await api(`/api/tasks/${task.id}/attachments`, {
                      method: "POST",
                      body: values,
                    });
                    await refresh();
                    form.reset();
                    announce("Attachment saved.");
                  } catch (failure) {
                    setError(
                      failure instanceof Error
                        ? failure.message
                        : "Upload failed.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field
                  label="Attach a file"
                  hint="PDF, text, CSV, XLSX or image. Maximum 5 MB."
                >
                  <input
                    type="file"
                    name="file"
                    required
                    accept=".pdf,.txt,.csv,.xlsx,.png,.jpg,.jpeg"
                  />
                </Field>
                <button className="button button--secondary" disabled={busy}>
                  Upload attachment
                </button>
              </form>
            )}
          </section>
          <section className="work-panel">
            <h2>Activity history</h2>
            <ol className="timeline">
              {[...task.history]
                .reverse()
                .slice(0, historyAll ? undefined : 8)
                .map((entry) => (
                  <li key={entry.id}>
                    <strong>
                      {isBotActor(entry.actorId) && (
                        <Bot size={17} aria-hidden="true" />
                      )}{" "}
                      {actorName(entry.actorId, data.people, task.sourceName)}
                    </strong>
                    <time>{dateLabel(entry.at)}</time>
                    <p>
                      {isBotActor(entry.actorId)
                        ? labelBotActivity(entry.detail)
                        : entry.detail}
                    </p>
                  </li>
                ))}
            </ol>
            {task.history.length > 8 && (
              <button
                className="text-button"
                onClick={() => setHistoryAll(!historyAll)}
              >
                {historyAll
                  ? "Show recent activity"
                  : `Show all ${task.history.length} events`}
              </button>
            )}
          </section>
        </div>
        <aside className="detail-sidebar">
          <section className="side-panel">
            <h2>Ownership</h2>
            {owner ? (
              <div className="person-summary">
                <Avatar name={owner.name} />
                <div>
                  <strong>{owner.name}</strong>
                  <small>{owner.profession}</small>
                </div>
              </div>
            ) : (
              <p className="unassigned">Unassigned</p>
            )}
            <p className="hint">
              {task.activeUserIds.length
                ? `Working now: ${task.activeUserIds.map((id) => data.people.find((person) => person.id === id)?.name).join(", ")}`
                : task.ownerId && !task.acknowledgedAt
                  ? "Awaiting owner acknowledgement"
                  : "Ownership is retained until an explicit handover."}
            </p>
            <h3>Collaborators</h3>
            {task.collaborators.length ? (
              <ul className="collaborator-list">
                {task.collaborators.map((entry) => (
                  <li key={entry.userId}>
                    <span>
                      {
                        data.people.find((person) => person.id === entry.userId)
                          ?.name
                      }
                      <small>
                        {entry.status === "accepted"
                          ? "Accepted"
                          : "Invitation pending"}
                      </small>
                    </span>
                    {manage && (
                      <button
                        className="text-button"
                        onClick={() =>
                          void work({
                            action: "remove_collaborator",
                            userId: entry.userId,
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No collaborators</p>
            )}
            {manage && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void work({
                    action: "invite",
                    userId: String(form.get("userId")),
                  });
                }}
              >
                <Field label="Invite a colleague">
                  <select name="userId" required defaultValue="">
                    <option value="">Choose a colleague</option>
                    {data.people
                      .filter(
                        (person) =>
                          person.id !== task.ownerId &&
                          person.teamIds.includes(task.teamId) &&
                          !task.collaborators.some(
                            (entry) => entry.userId === person.id,
                          ),
                      )
                      .map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <button
                  className="button button--secondary button--small"
                  disabled={busy}
                >
                  Send invitation
                </button>
              </form>
            )}
          </section>
          <section className="side-panel">
            <h2>Task information</h2>
            <dl className="vertical-summary">
              <dt>Responsible team</dt>
              <dd>
                {data.teams.find((team) => team.id === task.teamId)?.name}
              </dd>
              <dt>Priority reason</dt>
              <dd>{task.priorityReason}</dd>
              <dt>Due</dt>
              <dd>{dateLabel(task.dueAt)}</dd>
              {task.reviewAt && (
                <>
                  <dt>Review</dt>
                  <dd>{dateLabel(task.reviewAt)}</dd>
                </>
              )}
              <dt>Created</dt>
              <dd>{dateLabel(task.createdAt)}</dd>
              <dt>Source</dt>
              <dd>
                <SourceMark task={task} />{" "}
                {task.source === "manual" ? task.sourceName : null}
              </dd>
            </dl>
            {manage && (
              <details>
                <summary>Edit the plan</summary>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void work({
                      action: "details",
                      dueAt: form.get("due")
                        ? new Date(String(form.get("due"))).toISOString()
                        : null,
                      nextAction: String(form.get("nextAction")),
                    });
                  }}
                >
                  <Field label="Due (your local time)">
                    <input
                      name="due"
                      type="datetime-local"
                      defaultValue={
                        task.dueAt
                          ? new Date(
                              new Date(task.dueAt).getTime() -
                                new Date().getTimezoneOffset() * 60000,
                            )
                              .toISOString()
                              .slice(0, 16)
                          : ""
                      }
                    />
                  </Field>
                  <Field label="Next action">
                    <textarea
                      name="nextAction"
                      defaultValue={task.nextAction}
                      rows={3}
                    />
                  </Field>
                  <button className="button button--small" disabled={busy}>
                    Save plan
                  </button>
                </form>
              </details>
            )}
          </section>
          <section className="side-panel">
            <h2>
              <Link2 size={18} aria-hidden="true" /> CIMS connection
            </h2>
            <p>
              {task.caseReference ??
                incident?.cimsReference ??
                "No reference linked"}
            </p>
            <p className="hint">
              {task.cims === "linked"
                ? "Linked demonstration record"
                : task.cims === "pending"
                  ? "Waiting for an upstream reference"
                  : "Not linked"}
            </p>
            <button
              className="text-button"
              onClick={() => dialog({ kind: "cims", task })}
            >
              View connection details
            </button>
          </section>
          <section className="side-panel">
            <h2>Related tasks</h2>
            {related.length ? (
              <ul className="related-tasks">
                {related.map((item) => (
                  <li key={item.id}>
                    <button className="text-button" onClick={() => open(item)}>
                      {item.title}
                    </button>
                    <small>
                      {item.id} ·{" "}
                      {data.people.find((person) => person.id === item.ownerId)
                        ?.name ?? "Unassigned"}
                    </small>
                    <StatusTag status={item.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No directly linked tasks.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
