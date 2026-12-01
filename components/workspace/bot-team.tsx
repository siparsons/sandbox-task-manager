"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  CheckCircle2,
  CircleAlert,
  PauseCircle,
  Play,
  RefreshCw,
} from "lucide-react";
import {
  bots,
  botName,
  isRunning,
  type BotId,
  type BotRun,
} from "@/domain/bots";
import type { Task, WorkspaceData } from "@/domain/model";
import { canAllocate } from "@/domain/permissions";
import { dateLabel, ErrorMessage, Pagination } from "./ui";

interface Props {
  data: WorkspaceData;
  api: <T>(path: string, options?: RequestInit) => Promise<T>;
  refresh: () => Promise<void>;
  announce: (message: string) => void;
  open: (task: Task) => void;
}
const labels = {
  queued: "Queued",
  running: "Running",
  stopping: "Stopping",
  stopped: "Stopped",
  completed: "Complete",
  failed: "Needs attention",
};

export function BotTeamView({ data, api, refresh, announce, open }: Props) {
  const [runs, setRuns] = useState<BotRun[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<BotId | null>(null);
  const [updated, setUpdated] = useState("");
  const [page, setPage] = useState(1);
  const [selections, setSelections] = useState<Record<BotId, string>>({
    ari: "farm",
    kit: "farm",
    remy: "farm",
    rowan: "care",
    ellis: "farm",
  });
  const previous = useRef<BotRun[]>([]);
  const poll = useCallback(
    (signal?: AbortSignal) => {
      return api<{ runs: BotRun[]; fetchedAt: string }>("/api/bots", { signal })
        .then(async (result) => {
          if (signal?.aborted) return;
          const finished = result.runs.filter(
            (run) =>
              !isRunning(run) &&
              previous.current.some(
                (entry) => entry.id === run.id && isRunning(entry),
              ),
          );
          previous.current = result.runs;
          setRuns(result.runs);
          setUpdated(result.fetchedAt);
          setError("");
          if (finished.length) {
            await refresh();
            announce(
              finished
                .map(
                  (run) =>
                    `${botName(run.botId)}: ${labels[run.status].toLowerCase()}. ${run.created} tasks created.`,
                )
                .join(" "),
            );
          }
        })
        .catch((failure: unknown) => {
          if (!signal?.aborted)
            setError(
              failure instanceof Error
                ? failure.message
                : "Bot activity could not be refreshed.",
            );
        });
    },
    [api, refresh, announce],
  );
  useEffect(() => {
    const controller = new AbortController();
    void poll(controller.signal);
    const timer = setInterval(() => void poll(controller.signal), 2000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [poll]);
  const act = async (
    botId: BotId,
    run?: BotRun,
    mode: "standard" | "surge" = "standard",
  ) => {
    setBusy(botId);
    setError("");
    try {
      const result = await api<{ message: string }>("/api/bots", {
        method: "POST",
        body: JSON.stringify(
          run
            ? { action: "stop", runId: run.id }
            : { action: "start", botId, incidentId: selections[botId], mode },
        ),
      });
      announce(`${botName(botId)}: ${result.message}`);
      await poll();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "The bot could not start.",
      );
    } finally {
      setBusy(null);
    }
  };
  const latest = bots
    .map((bot) => runs.find((run) => run.botId === bot.id))
    .filter((run): run is BotRun => !!run);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(runs.length / 10)));
  return (
    <>
      <div className="inset">
        <strong>Five rule-based bots, supervised by your team.</strong> These
        on-demand demonstrations use synthetic data. Survey delivery is
        simulated, no messages are sent, and every new task goes to humans for
        triage and allocation.
      </div>
      <div className="bot-summary">
        <span>
          <strong>{latest.filter(isRunning).length}</strong> running
        </span>
        <span>
          <strong>
            {runs.reduce((total, run) => total + run.processed, 0)}
          </strong>{" "}
          records processed
        </span>
        <span>
          <strong>{runs.reduce((total, run) => total + run.created, 0)}</strong>{" "}
          tasks created
        </span>
        <span>
          <strong>
            {latest.filter((run) => run.status === "failed").length}
          </strong>{" "}
          need attention
        </span>
        <span className="bot-refresh">
          <RefreshCw size={15} aria-hidden="true" />
          Updates every 2 seconds
          {updated && <small>Last checked {dateLabel(updated)}</small>}
        </span>
      </div>
      <ErrorMessage message={error} />
      <div className="bot-grid">
        {bots.map((bot) => {
          const run = runs.find((item) => item.botId === bot.id);
          const active = run && isRunning(run);
          const choices = data.incidents.filter(
            (incident) =>
              bot.id !== "rowan" ||
              ["care", "wild-birds"].includes(incident.id),
          );
          const incidentId = choices.some(
            (incident) => incident.id === selections[bot.id],
          )
            ? selections[bot.id]
            : "";
          const selected = choices.find(
            (incident) => incident.id === incidentId,
          );
          const canStart = selected && canAllocate(data.viewer, selected);
          const currentIncident =
            run &&
            data.incidents.find((incident) => incident.id === run.incidentId);
          return (
            <article
              key={bot.id}
              className={`bot-card ${active ? "bot-card--running" : ""}`}
              aria-labelledby={`bot-${bot.id}`}
            >
              <div className="bot-card__heading">
                <span className="bot-avatar">
                  <Bot size={26} aria-hidden="true" />
                </span>
                <div>
                  <span className="eyebrow">Rule-based bot</span>
                  <h2 id={`bot-${bot.id}`}>
                    {botName(bot.id)}
                    <span>{bot.role}</span>
                  </h2>
                </div>
                <span
                  className={`bot-state bot-state--${run?.status ?? "idle"}`}
                >
                  {active ? (
                    <RefreshCw size={14} aria-hidden="true" />
                  ) : run?.status === "failed" ? (
                    <CircleAlert size={15} aria-hidden="true" />
                  ) : run?.status === "completed" ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : null}
                  {run ? labels[run.status] : "Ready"}
                </span>
              </div>
              <p>{bot.description}</p>
              {run ? (
                <div className="bot-progress">
                  <div>
                    <strong>
                      {active ? "Currently looking after" : "Last run"}
                    </strong>
                    <span>
                      {currentIncident?.setting ?? run.incidentId}
                      {run.mode === "surge" ? " · surge simulation" : ""}
                    </span>
                  </div>
                  <label htmlFor={`progress-${bot.id}`}>
                    {run.processed} of {run.total} {bot.unit} processed
                  </label>
                  <progress
                    id={`progress-${bot.id}`}
                    max={run.total || 1}
                    value={run.processed}
                  />
                  <p>{run.currentStep}</p>
                  <div className="bot-output-count">
                    <strong>{run.created} tasks created</strong>
                    <span>{run.skipped} existing outputs skipped</span>
                  </div>
                  {run.error && <p className="form-error">{run.error}</p>}
                  {run.taskIds.length > 0 && (
                    <details>
                      <summary>View task outputs</summary>
                      <ul className="bot-output-list">
                        {run.taskIds.slice(0, 5).map((id) => {
                          const task = data.tasks.find(
                            (item) => item.id === id,
                          );
                          return (
                            <li key={id}>
                              {task ? (
                                <button
                                  className="text-button"
                                  onClick={() => open(task)}
                                >
                                  {task.title}
                                </button>
                              ) : (
                                <span>
                                  {id} · available after workspace refresh
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {run.taskIds.length > 5 && (
                        <p className="hint">
                          {run.taskIds.length - 5} more outputs are available in
                          the incoming hopper. Filter by incident and source.
                        </p>
                      )}
                    </details>
                  )}
                </div>
              ) : (
                <div className="bot-idle">
                  No runs yet. Choose an incident to begin.
                </div>
              )}
              <div className="bot-card__controls">
                {!active && (
                  <label>
                    Incident for next run
                    <select
                      aria-label={`Incident for ${botName(bot.id)}`}
                      value={incidentId}
                      onChange={(event) =>
                        setSelections({
                          ...selections,
                          [bot.id]: event.target.value,
                        })
                      }
                    >
                      <option value="">Choose an incident</option>
                      {choices.map((incident) => (
                        <option key={incident.id} value={incident.id}>
                          {incident.setting}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {active ? (
                  <button
                    className="button button--secondary"
                    disabled={
                      busy === bot.id ||
                      run.status === "stopping" ||
                      !canAllocate(data.viewer, run)
                    }
                    onClick={() => void act(bot.id, run)}
                  >
                    <PauseCircle size={17} aria-hidden="true" />
                    {run.status === "stopping"
                      ? "Stopping…"
                      : `Stop ${botName(bot.id)}`}
                  </button>
                ) : (
                  <div className="bot-actions">
                    <button
                      className="button"
                      disabled={busy === bot.id || !canStart}
                      onClick={() => void act(bot.id)}
                    >
                      <Play size={16} aria-hidden="true" />
                      {busy === bot.id
                        ? "Starting…"
                        : `Start ${botName(bot.id)}`}
                    </button>
                    {bot.id === "ari" && (
                      <button
                        className="text-button"
                        disabled={
                          busy === bot.id || !canStart || incidentId !== "farm"
                        }
                        onClick={() => void act(bot.id, undefined, "surge")}
                      >
                        Run 300-response surge
                      </button>
                    )}
                  </div>
                )}
                {data.viewer.role === "practitioner" && (
                  <p className="hint">
                    Your team leader can start or stop runs.
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <section className="work-panel">
        <h2>Run history</h2>
        {runs.length ? (
          <>
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Scrollable results table"
            >
              <table className="govuk-table">
                <caption className="sr-only">
                  Recent bot runs, newest first
                </caption>
                <thead>
                  <tr>
                    <th>Bot and incident</th>
                    <th>Started</th>
                    <th>Status</th>
                    <th>Processed</th>
                    <th>Tasks</th>
                    <th>Started by</th>
                  </tr>
                </thead>
                <tbody>
                  {runs
                    .slice((currentPage - 1) * 10, currentPage * 10)
                    .map((run) => (
                      <tr key={run.id}>
                        <td>
                          <strong>{botName(run.botId)}</strong>
                          <small>
                            {
                              data.incidents.find(
                                (incident) => incident.id === run.incidentId,
                              )?.setting
                            }
                          </small>
                        </td>
                        <td>{dateLabel(run.startedAt)}</td>
                        <td>{labels[run.status]}</td>
                        <td>
                          {run.processed} / {run.total}
                        </td>
                        <td>{run.created}</td>
                        <td>
                          {
                            data.people.find(
                              (person) => person.id === run.actorId,
                            )?.name
                          }
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={currentPage}
              pageSize={10}
              total={runs.length}
              onPage={setPage}
            />
          </>
        ) : (
          <p className="hint">
            Each run will appear here with its results and the person who
            started it.
          </p>
        )}
      </section>
    </>
  );
}
