"use client";

import { useEffect, useRef } from "react";
import { CalendarClock, Link2, Users } from "lucide-react";
import type { Practitioner, Task, Incident, Status } from "@/domain/model";
import { typeLabels } from "@/domain/model";
import { isOverdue } from "@/domain/selectors";
import { Avatar, dateLabel, PriorityTag, SourceMark } from "./ui";

export interface TaskCardProps {
  task: Task;
  people: Practitioner[];
  incidents: Incident[];
  viewer: Practitioner;
  open: (task: Task) => void;
  move: (task: Task, status?: Status) => void;
  moved?: boolean;
  reveal?: boolean;
}
export function TaskCard({
  task,
  people,
  incidents,
  open,
  move,
  moved = false,
  reveal = false,
}: TaskCardProps) {
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => {
      card.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
      card.current?.querySelector("a")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal, task.version]);
  const owner = people.find((person) => person.id === task.ownerId);
  const activeNames = task.activeUserIds
    .map((id) => people.find((person) => person.id === id)?.name)
    .filter(Boolean)
    .join(", ");
  const incident = incidents.find((item) => item.id === task.incidentId);
  return (
    <article
      ref={card}
      data-task-id={task.id}
      className={`task-card task-card--${task.priority} ${moved ? "task-card--moved" : ""}`}
      draggable
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.setData("application/x-health-task", task.id);
        event.dataTransfer.setData("text/plain", task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      {moved && <div className="task-card__moved">Just moved here</div>}
      <div className="task-card__top">
        <span className="task-card__type">{typeLabels[task.type]}</span>
        <PriorityTag priority={task.priority} />
      </div>
      <div className="task-card__body">
        <SourceMark task={task} />
        <h3>
          <a
            draggable={false}
            href={`/?task=${encodeURIComponent(task.id)}`}
            onClick={(event) => {
              event.preventDefault();
              open(task);
            }}
          >
            {task.title}
          </a>
        </h3>
        <p className="task-card__context">
          {incident?.setting ?? "Team activity"}
        </p>
      </div>
      <div className="task-card__owner">
        {owner ? (
          <>
            <Avatar name={owner.name} small />
            <span>
              {owner.name}
              <small>
                {task.activeUserIds.length
                  ? `Working: ${activeNames}`
                  : task.acknowledgedAt
                    ? "Task owner"
                    : "Awaiting acknowledgement"}
              </small>
            </span>
          </>
        ) : (
          <span className="unassigned">Unassigned</span>
        )}
        {task.collaborators.length > 0 && (
          <span
            className="collaborator-count"
            title={`${task.collaborators.length} collaborators`}
          >
            <Users size={15} aria-hidden="true" />
            {task.collaborators.length}
          </span>
        )}
      </div>
      <div className="task-card__meta">
        <span className={isOverdue(task) ? "overdue" : ""}>
          <CalendarClock size={14} aria-hidden="true" />
          {task.reviewAt
            ? `Review ${dateLabel(task.reviewAt)}`
            : dateLabel(task.dueAt)}
        </span>
        <span>
          <Link2 size={14} aria-hidden="true" />
          CIMS{" "}
          {task.cims === "linked"
            ? "linked"
            : task.cims === "pending"
              ? "pending"
              : "not linked"}
        </span>
      </div>
      <div className="task-card__footer">
        <span>{task.id}</span>
        <button
          className="text-button"
          onClick={() => move(task)}
          aria-label={`Move ${task.title}`}
        >
          Move
        </button>
      </div>
    </article>
  );
}
