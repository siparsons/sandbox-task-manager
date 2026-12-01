"use client";

import { useState } from "react";
import { Building2 } from "lucide-react";
import type { Task, WorkspaceData } from "@/domain/model";
import { isOpen, typeLabels } from "@/domain/model";
import { isOverdue } from "@/domain/selectors";
import { Avatar, EmptyState, Pagination } from "./ui";

export function Workload({
  data,
  selectOwner,
}: {
  data: WorkspaceData;
  selectOwner: (id: string) => void;
}) {
  const members = data.people.filter((person) =>
    person.teamIds.some((id) => data.teams.some((team) => team.id === id)),
  );
  return (
    <section className="workload-panel">
      <div className="section-heading">
        <div>
          <h2>People and capacity</h2>
          <p className="hint">
            Current commitments across your accessible teams
          </p>
        </div>
      </div>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Scrollable results table"
      >
        <table className="govuk-table workload-table">
          <caption className="sr-only">
            Team members and their current workload
          </caption>
          <thead>
            <tr>
              <th>Practitioner</th>
              <th>Availability</th>
              <th>Working on now</th>
              <th>Open</th>
              <th>Overdue</th>
            </tr>
          </thead>
          <tbody>
            {members.map((person) => {
              const tasks = data.tasks.filter(
                (task) => task.ownerId === person.id && isOpen(task),
              );
              const active = tasks.filter((task) => task.status === "active");
              return (
                <tr key={person.id}>
                  <td>
                    <div className="person-summary">
                      <Avatar name={person.name} small />
                      <div>
                        <button
                          className="text-button"
                          onClick={() => selectOwner(person.id)}
                        >
                          {person.name}
                        </button>
                        <small>{person.profession}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span
                      className={`availability availability--${person.availability}`}
                    >
                      {person.availability === "leave"
                        ? "On leave"
                        : person.availability === "busy"
                          ? "Working"
                          : "Available"}
                    </span>
                  </td>
                  <td>
                    {active.length ? (
                      <>
                        <span>{active[0].title}</span>
                        {active.length > 1 && (
                          <small>
                            and {active.length - 1} other active tasks
                          </small>
                        )}
                      </>
                    ) : (
                      <span className="hint">No active task</span>
                    )}
                  </td>
                  <td>
                    <strong>{tasks.length}</strong>
                  </td>
                  <td
                    className={
                      tasks.some((task) => isOverdue(task)) ? "overdue" : ""
                    }
                  >
                    {tasks.filter((task) => isOverdue(task)).length}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function IncidentsView({
  data,
  selectIncident,
  viewContacts,
  cims,
}: {
  data: WorkspaceData;
  selectIncident: (id: string) => void;
  viewContacts: (id: string) => void;
  cims: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const visible = data.incidents.filter((incident) =>
    `${incident.title} ${incident.cimsReference}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <label className="standalone-search">
        <span>Find an incident or setting</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by setting, subject or reference"
        />
      </label>
      <div className="incident-grid">
        {visible.map((incident) => {
          const tasks = data.tasks.filter(
            (task) => task.incidentId === incident.id && isOpen(task),
          );
          const urgent = tasks.filter((task) => task.priority !== "standard");
          return (
            <article className="incident-card" key={incident.id}>
              <div className="incident-card__label">
                <Building2 size={19} aria-hidden="true" />
                {incident.settingType}
                <span>{incident.cimsReference}</span>
              </div>
              <h2>
                <button
                  className="text-button"
                  onClick={() => selectIncident(incident.id)}
                >
                  {incident.setting}
                </button>
              </h2>
              <p>{incident.subject}</p>
              <p className="hint">
                {data.teams.find((team) => team.id === incident.teamId)?.name}
              </p>
              <div className="incident-metrics">
                <span>
                  <strong>{incident.people}</strong>people in setting
                </span>
                <button onClick={() => selectIncident(incident.id)}>
                  <strong>{tasks.length}</strong>open tasks
                </button>
                <span className={urgent.length ? "urgent-count" : ""}>
                  <strong>{urgent.length}</strong>urgent / immediate
                </span>
              </div>
              <p>
                {tasks.filter((task) => !task.ownerId).length} unallocated ·{" "}
                {tasks.filter((task) => task.status === "active").length} in
                progress
              </p>
              <div className="incident-card__actions">
                <button
                  className="text-button"
                  onClick={() => viewContacts(incident.id)}
                >
                  View contacts
                </button>
                <button
                  className="text-button"
                  onClick={() => cims(incident.id)}
                >
                  CIMS connection
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!visible.length && <EmptyState title="No matching incidents" />}
    </>
  );
}
export function ContactsView({
  data,
  incidentId,
  setIncidentId,
}: {
  data: WorkspaceData;
  incidentId: string;
  setIncidentId: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const contacts = data.contacts.filter(
    (contact) =>
      (!incidentId || contact.incidentId === incidentId) &&
      (!state || contact.monitoring === state) &&
      `${contact.name} ${contact.email} ${contact.phone}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const current = Math.min(page, Math.max(1, Math.ceil(contacts.length / 25)));
  return (
    <>
      <div className="inset">
        All contact details in this preview are synthetic. Imports are linked to
        their incident and retained between visits.
      </div>
      <div className="contact-filters">
        <label>
          Search contacts
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Name, email or telephone"
          />
        </label>
        <label>
          Incident
          <select
            value={incidentId}
            onChange={(event) => {
              setIncidentId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All incidents</option>
            {data.incidents.map((incident) => (
              <option key={incident.id} value={incident.id}>
                {incident.setting}
              </option>
            ))}
          </select>
        </label>
        <label>
          Monitoring status
          <select
            value={state}
            onChange={(event) => {
              setState(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="not_started">Not started</option>
            <option value="awaiting">Awaiting response</option>
            <option value="responded">Responded</option>
            <option value="flagged">Flagged for review</option>
          </select>
        </label>
      </div>
      <p role="status">
        <strong>{contacts.length}</strong> contacts
      </p>
      {contacts.length ? (
        <>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Scrollable results table"
          >
            <table className="govuk-table contacts-table">
              <caption className="sr-only">Incident contacts</caption>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Telephone</th>
                  <th>Setting</th>
                  <th>Monitoring</th>
                </tr>
              </thead>
              <tbody>
                {contacts
                  .slice((current - 1) * 25, current * 25)
                  .map((contact) => (
                    <tr key={contact.id}>
                      <td>
                        <strong>{contact.name}</strong>
                      </td>
                      <td>{contact.email || "Not provided"}</td>
                      <td>{contact.phone || "Not provided"}</td>
                      <td>
                        {
                          data.incidents.find(
                            (incident) => incident.id === contact.incidentId,
                          )?.setting
                        }
                      </td>
                      <td>
                        <span
                          className={`monitoring-status monitoring-status--${contact.monitoring}`}
                        >
                          {contact.monitoring === "flagged"
                            ? "Review requested"
                            : contact.monitoring === "awaiting"
                              ? "Awaiting response"
                              : contact.monitoring === "responded"
                                ? "Responded"
                                : "Not started"}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={current}
            pageSize={25}
            total={contacts.length}
            onPage={setPage}
          />
        </>
      ) : (
        <EmptyState title="No contacts match this view">
          Import a list through a Collect contacts task, or change your filters.
        </EmptyState>
      )}
    </>
  );
}
export function QuickTaskSummary({
  tasks,
  data,
  open,
}: {
  tasks: Task[];
  data: WorkspaceData;
  open: (task: Task) => void;
}) {
  return (
    <ul className="quick-task-list">
      {tasks.slice(0, 5).map((task) => (
        <li key={task.id}>
          <button className="text-button" onClick={() => open(task)}>
            {task.title}
          </button>
          <span>
            {typeLabels[task.type]} ·{" "}
            {data.people.find((person) => person.id === task.ownerId)?.name ??
              "Unassigned"}
          </span>
        </li>
      ))}
    </ul>
  );
}
