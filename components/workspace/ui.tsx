"use client";

import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";
import { X, Bot, UserRound, Radio } from "lucide-react";
import { botName, botSource } from "@/domain/bots";
import {
  priorityLabels,
  statusLabels,
  type Priority,
  type Status,
  type Task,
} from "@/domain/model";

export function PriorityTag({ priority }: { priority: Priority }) {
  return (
    <span className={`priority priority--${priority}`}>
      {priorityLabels[priority]}
    </span>
  );
}
export function StatusTag({ status }: { status: Status }) {
  return (
    <span className={`govuk-tag status--${status}`}>
      {statusLabels[status]}
    </span>
  );
}
export function SourceMark({ task }: { task: Task }) {
  const Icon =
    task.source === "bot" ? Bot : task.source === "service" ? Radio : UserRound;
  return (
    <span
      className={`source-mark source-mark--${task.source}`}
      title={`Created by ${task.source === "bot" ? botSource(task.sourceName) : task.sourceName}`}
    >
      <Icon size={16} aria-hidden="true" />
      {task.source === "bot"
        ? botName(task.sourceName)
        : task.source === "service"
          ? task.sourceName
          : "Manual"}
    </span>
  );
}
export function Avatar({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  return (
    <span
      className={`avatar ${small ? "avatar--small" : ""}`}
      aria-hidden="true"
    >
      {name
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
export function dateLabel(value: string | null, full = false): string {
  if (!value) return "No date set";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    ...(full ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state__mark" aria-hidden="true">
        ✓
      </span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function Dialog({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "dialog--wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog__heading">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={22} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const generatedId = useId();
  const id = children.props.id ?? generatedId;
  const describedBy =
    [children.props["aria-describedby"], hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {hint && (
        <span className="field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {cloneElement(children, { id, "aria-describedby": describedBy })}
    </div>
  );
}
export function ErrorMessage({ message }: { message: string }) {
  return message ? (
    <div className="form-error" role="alert">
      {message}
    </div>
  ) : null;
}
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  const visible = Array.from({ length: pages }, (_, index) => index + 1).filter(
    (value) => value === 1 || value === pages || Math.abs(value - page) <= 1,
  );
  return (
    <nav className="pagination" aria-label="Task results pages">
      <button
        className="text-button"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <div>
        {visible.map((value, index) => (
          <span key={value}>
            {index > 0 && value > visible[index - 1] + 1 && (
              <span className="pagination__gap">…</span>
            )}
            <button
              className={value === page ? "pagination__current" : ""}
              aria-current={value === page ? "page" : undefined}
              onClick={() => onPage(value)}
            >
              {value}
            </button>
          </span>
        ))}
      </div>
      <button
        className="text-button"
        disabled={page === pages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
