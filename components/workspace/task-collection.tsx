"use client";

import { useState } from "react";
import type { Incident, Practitioner, Status, Task } from "@/domain/model";
import { statusLabels, statuses, typeLabels } from "@/domain/model";
import { canAllocate, moveRestriction } from "@/domain/permissions";
import { isOverdue } from "@/domain/selectors";
import { TaskCard } from "./task-card";
import {
  Avatar,
  dateLabel,
  EmptyState,
  Pagination,
  PriorityTag,
  SourceMark,
  StatusTag,
} from "./ui";

interface Props {
  tasks: Task[];
  people: Practitioner[];
  incidents: Incident[];
  viewer: Practitioner;
  mode: "board" | "list";
  open: (task: Task) => void;
  move: (task: Task, status?: Status) => void;
  allocate: (tasks: Task[]) => void;
  showColumn: (status: Status) => void;
  group: string;
  movedIds?: string[];
  revealId?: string;
}
export function TaskCollection(props: Props) {
  const { tasks, mode, group } = props;
  if (!tasks.length)
    return (
      <EmptyState title="No tasks match this view">
        Try changing the filters or viewing all open tasks.
      </EmptyState>
    );
  if (group) {
    const grouped = new Map<string, Task[]>();
    for (const task of tasks) {
      const label =
        group === "incident"
          ? (props.incidents.find((item) => item.id === task.incidentId)
              ?.setting ?? "General work")
          : (props.people.find((person) => person.id === task.ownerId)?.name ??
            "Unassigned");
      grouped.set(label, [...(grouped.get(label) ?? []), task]);
    }
    return (
      <div className="task-groups">
        {[...grouped].map(([label, items], index) => (
          <details className="task-group" key={label} open={index === 0}>
            <summary>
              <strong>{label}</strong>
              <span>{items.length} tasks</span>
              {items.some((task) => task.priority !== "standard") && (
                <span className="urgent-count">
                  {items.filter((task) => task.priority !== "standard").length}{" "}
                  urgent or immediate
                </span>
              )}
            </summary>
            <TaskCollection {...props} tasks={items} group="" />
          </details>
        ))}
      </div>
    );
  }
  return mode === "board" ? (
    <Board {...props} />
  ) : (
    <TaskTable key={props.revealId} {...props} />
  );
}
function Board({
  tasks,
  people,
  incidents,
  viewer,
  open,
  move,
  showColumn,
  movedIds = [],
  revealId,
}: Props) {
  const [over, setOver] = useState<Status | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const dragged = tasks.find((task) => task.id === draggedId);
  const columns = statuses;
  return (
    <div
      className="kanban-scroll"
      tabIndex={0}
      role="region"
      aria-label="Task board. Scroll horizontally to see all statuses. Every task also has a Move action."
      onDragStartCapture={(event) => {
        const element = (event.target as HTMLElement).closest<HTMLElement>(
          "[data-task-id]",
        );
        setDraggedId(element?.dataset.taskId ?? null);
      }}
      onDragEndCapture={() => {
        setDraggedId(null);
        setOver(null);
      }}
    >
      <div className="kanban">
        {columns.map((status) => {
          const items = tasks.filter((task) => task.status === status);
          const restriction = dragged
            ? moveRestriction(viewer, dragged, status)
            : null;
          return (
            <section
              key={status}
              data-status={status}
              className={`kanban-column ${over === status ? (restriction ? "kanban-column--blocked" : "kanban-column--over") : ""}`}
              aria-label={`${statusLabels[status]}, ${items.length} tasks`}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(status);
              }}
              onDragLeave={(event) => {
                if (
                  !(event.relatedTarget instanceof Node) ||
                  !event.currentTarget.contains(event.relatedTarget)
                )
                  setOver(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setOver(null);
                const task = tasks.find(
                  (item) =>
                    item.id === event.dataTransfer.getData("text/plain"),
                );
                setDraggedId(null);
                if (task) move(task, status);
              }}
            >
              <div className="kanban-column__heading">
                <h2>{statusLabels[status]}</h2>
                <span>{items.length}</span>
              </div>
              <div className="kanban-column__cards">
                {over === status && dragged && (
                  <p className="column-drop-hint">
                    {restriction ?? `Move to ${statusLabels[status]}`}
                  </p>
                )}
                {items.slice(0, 8).map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    people={people}
                    incidents={incidents}
                    viewer={viewer}
                    open={open}
                    move={move}
                    moved={movedIds.includes(task.id)}
                    reveal={revealId === task.id}
                  />
                ))}
                {!items.length && <p className="column-empty">No tasks</p>}
                {items.length > 8 && (
                  <button
                    className="column-more"
                    onClick={() => showColumn(status)}
                  >
                    View all {items.length} tasks in list
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
function TaskTable({
  tasks,
  people,
  incidents,
  viewer,
  open,
  allocate,
  move,
  movedIds = [],
}: Props) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const pageSize = 25;
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(tasks.length / pageSize)),
  );
  const shown = tasks.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const canSelect = viewer.role !== "practitioner";
  const eligible = shown.filter(
    (task) => task.status !== "completed" && canAllocate(viewer, task),
  );
  const checked = selected.filter((id) => tasks.some((task) => task.id === id));
  const allPage =
    eligible.length > 0 && eligible.every((task) => checked.includes(task.id));
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  return (
    <>
      {checked.length > 0 && (
        <div className="bulk-bar">
          <strong>{checked.length} tasks selected</strong>
          <button
            className="text-button"
            onClick={() =>
              setSelected(
                tasks
                  .filter(
                    (task) =>
                      task.status !== "completed" && canAllocate(viewer, task),
                  )
                  .slice(0, 100)
                  .map((task) => task.id),
              )
            }
          >
            Select up to 100 matching tasks
          </button>
          <button
            className="button button--small"
            onClick={() =>
              allocate(tasks.filter((task) => checked.includes(task.id)))
            }
          >
            Allocate selected
          </button>
          <button className="text-button" onClick={() => setSelected([])}>
            Clear selection
          </button>
        </div>
      )}
      <div
        className="table-scroll"
        role="region"
        aria-label="Tasks"
        tabIndex={0}
      >
        <table className="govuk-table task-table">
          <caption className="sr-only">
            Tasks matching the current filters
          </caption>
          <thead>
            <tr>
              {canSelect && (
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Select eligible tasks on this page"
                    checked={allPage}
                    onChange={() =>
                      setSelected((current) =>
                        allPage
                          ? current.filter(
                              (id) => !eligible.some((task) => task.id === id),
                            )
                          : [
                              ...new Set([
                                ...current,
                                ...eligible.map((task) => task.id),
                              ]),
                            ],
                      )
                    }
                  />
                </th>
              )}
              <th scope="col">Task</th>
              <th scope="col">Priority</th>
              <th scope="col">Owner</th>
              <th scope="col">Status</th>
              <th scope="col">Due / review</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((task) => {
              const owner = people.find((person) => person.id === task.ownerId);
              return (
                <tr key={task.id}>
                  {canSelect && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${task.title}`}
                        checked={checked.includes(task.id)}
                        disabled={
                          task.status === "completed" ||
                          !canAllocate(viewer, task)
                        }
                        onChange={() => toggle(task.id)}
                      />
                    </td>
                  )}
                  <td className="task-table__title">
                    {movedIds.includes(task.id) && (
                      <span className="task-card__moved">Just moved here</span>
                    )}
                    <span className="eyebrow">
                      {typeLabels[task.type]} · {task.id}
                    </span>
                    <a
                      href={`/?task=${task.id}`}
                      onClick={(event) => {
                        event.preventDefault();
                        open(task);
                      }}
                    >
                      {task.title}
                    </a>
                    <span className="table-context">
                      {incidents.find(
                        (incident) => incident.id === task.incidentId,
                      )?.setting ?? "Team work"}
                      <SourceMark task={task} />
                    </span>
                  </td>
                  <td>
                    <PriorityTag priority={task.priority} />
                  </td>
                  <td>
                    {owner ? (
                      <span className="table-owner">
                        <Avatar name={owner.name} small />
                        <span>
                          {owner.name}
                          <small>
                            {task.activeUserIds.length
                              ? `Working: ${task.activeUserIds
                                  .map(
                                    (id) =>
                                      people.find((person) => person.id === id)
                                        ?.name,
                                  )
                                  .filter(Boolean)
                                  .join(", ")}`
                              : !task.acknowledgedAt
                                ? "Awaiting acknowledgement"
                                : "Owner"}
                          </small>
                        </span>
                      </span>
                    ) : (
                      <span className="unassigned">Unassigned</span>
                    )}
                  </td>
                  <td>
                    <StatusTag status={task.status} />
                  </td>
                  <td className={isOverdue(task) ? "overdue" : ""}>
                    {task.reviewAt
                      ? `Review ${dateLabel(task.reviewAt)}`
                      : dateLabel(task.dueAt)}
                  </td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => move(task)}
                      aria-label={`Move ${task.title}`}
                    >
                      Move
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="results-footer">
        <p>
          Showing {(currentPage - 1) * pageSize + 1}–
          {Math.min(currentPage * pageSize, tasks.length)} of {tasks.length}{" "}
          tasks
        </p>
        <Pagination
          page={currentPage}
          pageSize={pageSize}
          total={tasks.length}
          onPage={setPage}
        />
      </div>
    </>
  );
}
