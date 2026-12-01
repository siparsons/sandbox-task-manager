"use client";

import {
  Search,
  SlidersHorizontal,
  LayoutGrid,
  List,
  X,
  Bookmark,
} from "lucide-react";
import { useState } from "react";
import {
  emptyFilters,
  priorityLabels,
  statusLabels,
  typeLabels,
  type Filters,
  type WorkspaceData,
} from "@/domain/model";

interface SavedView {
  name: string;
  filters: Filters;
}
interface Props {
  value: Filters;
  onChange: (value: Filters) => void;
  data: WorkspaceData;
  mode: "board" | "list";
  setMode: (mode: "board" | "list") => void;
  sort: string;
  setSort: (sort: string) => void;
  group: string;
  setGroup: (group: string) => void;
  total: number;
}
export function FilterBar({
  value,
  onChange,
  data,
  mode,
  setMode,
  sort,
  setSort,
  group,
  setGroup,
  total,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const [saved, setSaved] = useState<SavedView[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem("hp-saved-views") ?? "[]");
    } catch {
      return [];
    }
  });
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const count = Object.values(value).filter(Boolean).length;
  const field = (
    key: keyof Filters,
    label: string,
    options: { value: string; label: string }[],
  ) => (
    <label className="filter-field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value[key]}
        onChange={(event) => onChange({ ...value, [key]: event.target.value })}
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="filters">
      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">
            Search tasks, settings or CIMS references
          </span>
          <input
            value={value.query}
            onChange={(event) =>
              onChange({ ...value, query: event.target.value })
            }
            placeholder="Search tasks, settings or CIMS references"
          />
        </label>
        <button
          className={`button button--secondary ${expanded ? "is-selected" : ""}`}
          aria-expanded={expanded}
          aria-controls="task-filters"
          onClick={() => setExpanded(!expanded)}
        >
          <SlidersHorizontal size={17} aria-hidden="true" />
          Filters{count > 0 && <span className="count">{count}</span>}
        </button>
        <div
          className="view-toggle"
          role="group"
          aria-label="Task presentation"
        >
          <button
            aria-pressed={mode === "board"}
            onClick={() => setMode("board")}
          >
            <LayoutGrid size={17} aria-hidden="true" />
            Board
          </button>
          <button
            aria-pressed={mode === "list"}
            onClick={() => setMode("list")}
          >
            <List size={17} aria-hidden="true" />
            List
          </button>
        </div>
      </div>
      {expanded && (
        <div className="filter-panel" id="task-filters">
          <div className="filter-grid">
            {field(
              "team",
              "Team",
              data.teams.map((team) => ({ value: team.id, label: team.name })),
            )}
            {field("owner", "Owner", [
              { value: "unassigned", label: "Unassigned" },
              ...data.people
                .filter((person) =>
                  person.teamIds.some((id) =>
                    data.teams.some((team) => team.id === id),
                  ),
                )
                .map((person) => ({ value: person.id, label: person.name })),
            ])}
            {field("priority", "Priority", [
              { value: "high", label: "Urgent or immediate" },
              ...Object.entries(priorityLabels).map(([value, label]) => ({
                value,
                label,
              })),
            ])}
            {field(
              "status",
              "Status",
              Object.entries(statusLabels).map(([value, label]) => ({
                value,
                label,
              })),
            )}
            {field(
              "incident",
              "Incident or setting",
              data.incidents.map((incident) => ({
                value: incident.id,
                label: incident.setting,
              })),
            )}
            {field(
              "type",
              "Task type",
              Object.entries(typeLabels).map(([value, label]) => ({
                value,
                label,
              })),
            )}
            {field("source", "Created by", [
              { value: "bot", label: "Bot" },
              { value: "manual", label: "Person" },
              { value: "service", label: "Reporting service" },
            ])}
            {field("due", "When", [
              { value: "today", label: "Due or review today" },
              { value: "overdue", label: "Overdue" },
            ])}
          </div>
          <div className="filter-panel__footer">
            <button
              className="text-button"
              onClick={() => onChange({ ...emptyFilters })}
            >
              Clear all filters
            </button>
            <button className="text-button" onClick={() => setSaving(!saving)}>
              <Bookmark size={16} aria-hidden="true" />
              Save this view
            </button>
            {saved.length > 0 && (
              <label>
                Saved view{" "}
                <select
                  aria-label="Load a saved view"
                  value=""
                  onChange={(event) => {
                    const view = saved[Number(event.target.value)];
                    if (view) onChange(view.filters);
                  }}
                >
                  <option value="">Choose a view</option>
                  {saved.map((view, index) => (
                    <option key={view.name} value={index}>
                      {view.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {saving && (
            <form
              className="inline-form"
              onSubmit={(event) => {
                event.preventDefault();
                const next = [
                  ...saved.filter((view) => view.name !== name.trim()),
                  { name: name.trim(), filters: value },
                ];
                setSaved(next);
                localStorage.setItem("hp-saved-views", JSON.stringify(next));
                setSaving(false);
                setName("");
              }}
            >
              <label>
                View name
                <input
                  required
                  maxLength={60}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <button className="button button--small">Save view</button>
            </form>
          )}
        </div>
      )}
      {count > 0 && (
        <div className="filter-chips" aria-label="Applied filters">
          {Object.entries(value)
            .filter(([, selected]) => selected)
            .map(([key, selected]) => (
              <button
                key={key}
                onClick={() => onChange({ ...value, [key]: "" })}
              >
                <span className="sr-only">Remove filter </span>
                {key}:{" "}
                {data.people.find((person) => person.id === selected)?.name ??
                  data.incidents.find((incident) => incident.id === selected)
                    ?.setting ??
                  data.teams.find((team) => team.id === selected)?.name ??
                  (selected === "high"
                    ? "urgent or immediate"
                    : selected.replaceAll("_", " "))}
                <X size={14} aria-hidden="true" />
              </button>
            ))}
        </div>
      )}
      <div className="results-controls">
        <strong role="status">
          {total} {total === 1 ? "task" : "tasks"}
        </strong>
        <div>
          <label>
            Group by{" "}
            <select
              value={group}
              onChange={(event) => setGroup(event.target.value)}
            >
              <option value="">No grouping</option>
              <option value="incident">Incident / setting</option>
              <option value="owner">Owner</option>
            </select>
          </label>
          <label>
            Sort by{" "}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="priority">Priority, then due date</option>
              <option value="due">Due date</option>
              <option value="oldest">Longest waiting</option>
              <option value="newest">Newest first</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
