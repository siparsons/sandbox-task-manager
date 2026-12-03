"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Building2,
  CalendarDays,
  Inbox,
  LayoutDashboard,
  Menu,
  Plus,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { people } from "@/data/demo";
import {
  emptyFilters,
  isOpen,
  statuses,
  statusLabels,
  type Filters,
  type Task,
  type Status,
} from "@/domain/model";
import { canMoveTo, moveRestriction } from "@/domain/permissions";
import {
  filterTasks,
  isDueToday,
  isMine,
  isMyDay,
  isOverdue,
  sortTasks,
  retainMovedTasks,
} from "@/domain/selectors";
import { ActionDialogs, type ActiveDialog } from "./action-dialogs";
import { FilterBar } from "./filters";
import { ContactsView, IncidentsView, Workload } from "./overview-views";
import { BotTeamView } from "./bot-team";
import { TaskCollection } from "./task-collection";
import { TaskDetail } from "./task-detail";
import { Avatar } from "./ui";
import { useWorkspace } from "./use-workspace";

type View =
  "day" | "team" | "hopper" | "incidents" | "contacts" | "automations";
const navigation = [
  { id: "day", label: "My day", Icon: CalendarDays },
  { id: "team", label: "Team workspace", Icon: LayoutDashboard },
  { id: "hopper", label: "Incoming hopper", Icon: Inbox },
  { id: "incidents", label: "Incidents & settings", Icon: Building2 },
  { id: "contacts", label: "Contacts", Icon: Users },
  { id: "automations", label: "Bot team", Icon: Bot },
] as const;
const headings: Record<View, string> = {
  day: "Your priorities, current work and the actions ready to pick up again.",
  team: "See what needs attention, who is working on it and where support is needed.",
  hopper: "Triage new work and allocate the next action to the right person.",
  incidents: "A shared picture of the work around each incident.",
  contacts:
    "Incident contact lists and the progress of demonstration monitoring.",
  automations:
    "Rule-based helpers that bring the next action into the team’s queue.",
};

export function WorkspaceApp({
  protectedPreview = false,
}: {
  protectedPreview?: boolean;
}) {
  const {
    data,
    viewerId,
    selectViewer,
    refresh,
    api,
    updateTask,
    error,
    notice,
    setNotice,
    refreshing,
  } = useWorkspace();
  const [view, setView] = useState<View>("team");
  const [taskId, setTaskId] = useState<string | null>(null);
  const [mode, setMode] = useState<"board" | "list">("board");
  const [filters, setFilters] = useState<Filters>({ ...emptyFilters });
  const [sort, setSort] = useState("priority");
  const [group, setGroup] = useState("");
  const [tab, setTab] = useState("open");
  const [teamSection, setTeamSection] = useState("tasks");
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const [contactIncident, setContactIncident] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [recentMoves, setRecentMoves] = useState<{
    scope: string;
    ids: string[];
  }>({ scope: "", ids: [] });
  const [moveNotice, setMoveNotice] = useState<{
    scope: string;
    task: Task;
    message: string;
    blocked: boolean;
  } | null>(null);
  const returnPosition = useRef(0);
  const movementFeedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moveNotice?.blocked) return;
    movementFeedback.current?.scrollIntoView({ block: "nearest" });
    movementFeedback.current?.focus({ preventScroll: true });
  }, [moveNotice]);
  useEffect(() => {
    const restore = () => {
      const params = new URLSearchParams(location.search);
      const next = params.get("view");
      if (navigation.some((item) => item.id === next)) setView(next as View);
      setTaskId(params.get("task"));
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const navigate = (next: View) => {
    setRecentMoves({ scope: "", ids: [] });
    setMoveNotice(null);
    setView(next);
    setTaskId(null);
    setTab("open");
    setFilters({ ...emptyFilters });
    setGroup("");
    setMobileNav(false);
    setTeamSection("tasks");
    if (next === "hopper") setMode("list");
    history.pushState({}, "", `/?view=${next}`);
    window.scrollTo(0, 0);
  };
  const open = (task: Task) => {
    returnPosition.current = window.scrollY;
    setTaskId(task.id);
    history.pushState(
      {},
      "",
      `/?view=${view}&task=${encodeURIComponent(task.id)}`,
    );
    window.scrollTo(0, 0);
  };
  const back = () => {
    setTaskId(null);
    history.pushState({}, "", `/?view=${view}`);
    requestAnimationFrame(() => window.scrollTo(0, returnPosition.current));
  };
  const incidentTasks = (id: string) => {
    navigate("team");
    setFilters({ ...emptyFilters, incident: id });
    setMode("list");
  };
  const contacts = (id: string) => {
    navigate("contacts");
    setContactIncident(id);
  };
  const viewer =
    data?.viewer ??
    people.find((person) => person.id === viewerId) ??
    people[0];
  const selectedTask = data?.tasks.find((task) => task.id === taskId);
  const viewScope = JSON.stringify([
    viewer.id,
    view,
    tab,
    mode,
    filters,
    group,
  ]);
  const movedIds = recentMoves.scope === viewScope ? recentMoves.ids : [];
  const visibleMoveNotice = moveNotice?.scope === viewScope ? moveNotice : null;
  const requestMove = (task: Task, status?: Status) => {
    const destination =
      status ?? statuses.find((value) => canMoveTo(viewer, task, value));
    const restriction = destination
      ? moveRestriction(viewer, task, destination)
      : moveRestriction(
          viewer,
          task,
          task.status === "active" ? "waiting" : "active",
        );
    if (restriction) {
      setMoveNotice({
        scope: viewScope,
        task,
        message: `${task.id}: ${restriction} The task has not moved.`,
        blocked: true,
      });
      return;
    }
    setDialog({ kind: "move", task, status: status ?? task.status });
  };
  const moved = (task: Task) => {
    setRecentMoves((current) => ({
      scope: viewScope,
      ids: [
        task.id,
        ...(current.scope === viewScope
          ? current.ids.filter((id) => id !== task.id)
          : []),
      ],
    }));
    const message = `${task.id} moved to ${statusLabels[task.status]}. It is shown first ${mode === "board" ? "in its new column" : "in the results"}.`;
    setMoveNotice({ scope: viewScope, task, message, blocked: false });
    setNotice(message);
  };
  const taskView = ["day", "team", "hopper"].includes(view);
  const scope =
    data?.tasks.filter(
      (task) => !filters.team || task.teamId === filters.team,
    ) ?? [];
  const scopedOpen = scope.filter(isOpen);
  const urgentUnallocated = scopedOpen.filter(
    (task) => !task.ownerId && task.priority !== "standard",
  );
  const pending = scopedOpen.filter(
    (task) => !!task.ownerId && !task.acknowledgedAt,
  );
  const overdue = scopedOpen.filter((task) => isOverdue(task));
  const incoming = scopedOpen.filter((task) => task.status === "incoming");
  const base =
    data?.tasks.filter((task) => {
      if (view === "day") {
        if (tab === "invitations")
          return task.collaborators.some(
            (entry) => entry.userId === viewer.id && entry.status === "invited",
          );
        if (tab === "all") return isMine(task, viewer) && isOpen(task);
        if (tab === "completed") return isMine(task, viewer) && !isOpen(task);
        return isMyDay(task, viewer);
      }
      if (view === "hopper") {
        if (!isOpen(task)) return false;
        if (tab === "pending") return !!task.ownerId && !task.acknowledgedAt;
        if (tab === "triage") return task.status === "incoming";
        if (tab === "ready") return !task.ownerId && task.status === "ready";
        return !task.ownerId || !task.acknowledgedAt;
      }
      if (tab === "completed") return !isOpen(task);
      if (tab === "pending")
        return isOpen(task) && !!task.ownerId && !task.acknowledgedAt;
      if (tab === "due") return isDueToday(task);
      return isOpen(task);
    }) ?? [];
  const filtered = data
    ? sortTasks(filterTasks(base, filters, data.incidents), sort)
    : [];
  const outsideUrgent = urgentUnallocated.filter(
    (task) => !filtered.some((item) => item.id === task.id),
  ).length;
  const visibleTasks = retainMovedTasks(filtered, data?.tasks ?? [], movedIds);
  const retainedOutsideFilters = visibleTasks.filter(
    (task) => !filtered.some((item) => item.id === task.id),
  ).length;
  const viewTabs =
    view === "day"
      ? [
          { id: "open", label: "Today" },
          { id: "all", label: "All my open tasks" },
          { id: "invitations", label: "Invitations" },
          { id: "completed", label: "Completed" },
        ]
      : view === "hopper"
        ? [
            { id: "open", label: "All incoming" },
            { id: "triage", label: "Needs triage" },
            { id: "ready", label: "Ready to allocate" },
            { id: "pending", label: "Awaiting acknowledgement" },
          ]
        : [
            { id: "open", label: "All open tasks" },
            { id: "due", label: "Due today" },
            { id: "pending", label: "Awaiting acknowledgement" },
            { id: "completed", label: "Completed" },
          ];
  const metric = (
    label: string,
    value: number,
    hint: string,
    click: () => void,
    tone = "",
  ) => (
    <button className={tone} onClick={click}>
      <span className="metric-label">{label}</span>
      <strong>{value}</strong>
      <span>{hint}</span>
    </button>
  );
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <header className="service-header">
        <button
          className="mobile-menu icon-button"
          onClick={() => setMobileNav(!mobileNav)}
          aria-label={mobileNav ? "Close navigation" : "Open navigation"}
        >
          {mobileNav ? <X /> : <Menu />}
        </button>
        <Link
          href="/"
          className="service-brand"
          onClick={(event) => {
            event.preventDefault();
            navigate("team");
          }}
        >
          <span className="brand-mark">HP</span>
          <span>
            Health Protection
            <span className="service-brand__sub">Workspace</span>
          </span>
        </Link>
        <div className="header-user">
          {protectedPreview && (
            <form action="/api/access/logout" method="post">
              <button type="submit" className="preview-lock">
                Lock preview
              </button>
            </form>
          )}
          <span className="private-label">DEMO PREVIEW</span>
          <Avatar name={viewer.name} />
          <label>
            <span>Demonstration user</span>
            <select
              aria-label="Switch demonstration user"
              value={viewerId}
              onChange={(event) => {
                const id = event.target.value;
                selectViewer(id);
                navigate(
                  people.find((person) => person.id === id)?.role ===
                    "practitioner"
                    ? "day"
                    : "team",
                );
              }}
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name} ·{" "}
                  {person.role === "leader"
                    ? "Team leader"
                    : person.role === "admin"
                      ? "National coordinator"
                      : "Practitioner"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <div className="demo-strip">
        <strong>Demonstration</strong>
        <span>
          Synthetic data. CIMS and outgoing surveys are not connected.
          {process.env.NEXT_PUBLIC_EPHEMERAL_DEMO === "1" &&
            " Demo changes may reset."}
        </span>
        <button onClick={() => setDialog({ kind: "about" })}>
          About this preview
        </button>
      </div>
      <div className="app-layout">
        <aside className={`sidebar ${mobileNav ? "sidebar--open" : ""}`}>
          <div className="sidebar__team">
            <span className="eyebrow">Your workspace</span>
            <strong>
              {viewer.role === "admin"
                ? "National coordination"
                : "Health protection teams"}
            </strong>
          </div>
          <nav aria-label="Main navigation">
            {navigation.map(({ id, label, Icon }) => (
              <a
                key={id}
                href={`/?view=${id}`}
                className={
                  view === id ? "nav-link nav-link--active" : "nav-link"
                }
                aria-current={view === id ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(id);
                }}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
                {id === "hopper" && data && (
                  <span className="nav-count">
                    {
                      data.tasks.filter((task) => !task.ownerId && isOpen(task))
                        .length
                    }
                  </span>
                )}
              </a>
            ))}
          </nav>
          <div className="sidebar__footer">
            <div className="connection-label">
              <span
                className={
                  error
                    ? "connection-dot connection-dot--error"
                    : "connection-dot"
                }
                aria-hidden="true"
              />
              {error
                ? "Refresh needed"
                : data
                  ? "Workspace connected"
                  : "Connecting…"}
            </div>
            <p>All times displayed in London time.</p>
            <button
              className="text-button"
              onClick={() => setDialog({ kind: "about" })}
            >
              Service information
            </button>
          </div>
        </aside>
        <main id="main-content" className="main-content" tabIndex={-1}>
          {notice && (
            <div className="notice" role="status">
              <span>{notice}</span>
              <button
                className="icon-button"
                onClick={() => setNotice("")}
                aria-label="Dismiss update"
              >
                <X size={18} />
              </button>
            </div>
          )}
          {error && (
            <div className="error-banner" role="alert">
              <strong>Workspace information may be out of date.</strong>
              <p>{error}</p>
              <button className="text-button" onClick={() => void refresh()}>
                Try again
              </button>
            </div>
          )}
          {!data ? (
            <div className="loading-state">
              <span className="loading-spinner" aria-hidden="true" />
              <h1>Opening your workspace</h1>
              <p>Preparing the demonstration tasks and incident contacts.</p>
              {error && (
                <button
                  className="text-button"
                  onClick={() => window.location.reload()}
                >
                  Reload the workspace
                </button>
              )}
            </div>
          ) : (
            <>
              <div hidden={!!selectedTask}>
                <div className="page-heading">
                  <div>
                    <span className="eyebrow">
                      {view === "day"
                        ? `${viewer.name} · ${viewer.profession}`
                        : "Health protection operations"}
                    </span>
                    <h1>
                      {navigation.find((item) => item.id === view)?.label}
                    </h1>
                    <p>{headings[view]}</p>
                  </div>
                  <div className="page-heading__actions">
                    <button
                      className={`icon-button ${refreshing ? "refreshing" : ""}`}
                      onClick={() => void refresh()}
                      aria-label="Refresh workspace"
                      title="Refresh workspace"
                    >
                      <RefreshCw size={19} />
                    </button>
                    <button
                      className="button"
                      onClick={() => setDialog({ kind: "new" })}
                    >
                      <Plus size={18} aria-hidden="true" />
                      Create task
                    </button>
                  </div>
                </div>
                {taskView && (
                  <>
                    {view === "day" ? (
                      <div className="metrics">
                        {metric(
                          "My urgent tasks",
                          data.tasks.filter(
                            (task) =>
                              isMine(task, viewer) &&
                              isOpen(task) &&
                              task.priority !== "standard",
                          ).length,
                          "Require attention",
                          () => {
                            setTab("all");
                            setFilters({ ...emptyFilters, priority: "high" });
                            setSort("priority");
                          },
                        )}
                        {metric(
                          "In progress",
                          data.tasks.filter(
                            (task) =>
                              isMine(task, viewer) && task.status === "active",
                          ).length,
                          "Work already started",
                          () => {
                            setTab("all");
                            setFilters({ ...emptyFilters, status: "active" });
                          },
                        )}
                        {metric(
                          "Due / review today",
                          data.tasks.filter(
                            (task) => isMine(task, viewer) && isDueToday(task),
                          ).length,
                          "Including overdue actions",
                          () => {
                            setTab("all");
                            setFilters({ ...emptyFilters, due: "today" });
                          },
                        )}
                        {metric(
                          "Invitations",
                          data.tasks.filter((task) =>
                            task.collaborators.some(
                              (entry) =>
                                entry.userId === viewer.id &&
                                entry.status === "invited",
                            ),
                          ).length,
                          "Collaboration requests",
                          () => setTab("invitations"),
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="metrics">
                          {metric(
                            "Immediate attention",
                            scopedOpen.filter(
                              (task) =>
                                !task.ownerId && task.priority === "immediate",
                            ).length,
                            "Unallocated immediate tasks",
                            () => {
                              navigate("hopper");
                              setFilters({
                                ...emptyFilters,
                                priority: "immediate",
                              });
                            },
                            "metric--urgent",
                          )}
                          {metric(
                            "Needs triage",
                            incoming.length,
                            "Incoming work to assess",
                            () => {
                              navigate("hopper");
                              setTab("triage");
                            },
                          )}
                          {metric(
                            "Awaiting acknowledgement",
                            pending.length,
                            "Allocated, not yet received",
                            () => {
                              navigate("hopper");
                              setTab("pending");
                            },
                          )}
                          {metric(
                            "Overdue actions",
                            overdue.length,
                            "Review the next action",
                            () => {
                              navigate("team");
                              setFilters({ ...emptyFilters, due: "overdue" });
                              setMode("list");
                            },
                            overdue.length ? "metric--warning" : "",
                          )}
                        </div>
                        <div className="attention-line">
                          <strong>
                            {urgentUnallocated.length} urgent or immediate tasks
                            await allocation
                          </strong>
                          <span>
                            {outsideUrgent > 0
                              ? `${outsideUrgent} outside the current task view. `
                              : ""}
                            Across{" "}
                            {filters.team
                              ? data.teams.find(
                                  (team) => team.id === filters.team,
                                )?.name
                              : "your accessible teams"}
                            .
                          </span>
                          <button
                            className="text-button"
                            onClick={() => {
                              navigate("hopper");
                              setSort("priority");
                            }}
                          >
                            Review queue
                          </button>
                        </div>
                      </>
                    )}
                    {view === "team" && (
                      <div
                        className="workspace-switch"
                        role="group"
                        aria-label="Team workspace section"
                      >
                        <button
                          aria-pressed={teamSection === "tasks"}
                          onClick={() => setTeamSection("tasks")}
                        >
                          Tasks
                        </button>
                        <button
                          aria-pressed={teamSection === "people"}
                          onClick={() => setTeamSection("people")}
                        >
                          People & capacity
                        </button>
                      </div>
                    )}
                    {view === "team" && teamSection === "people" ? (
                      <Workload
                        data={data}
                        selectOwner={(id) => {
                          setTeamSection("tasks");
                          setFilters({ ...emptyFilters, owner: id });
                          setMode("list");
                        }}
                      />
                    ) : (
                      <>
                        <div
                          className="task-tabs"
                          role="group"
                          aria-label="Task scope"
                        >
                          {viewTabs.map((item) => (
                            <button
                              key={item.id}
                              aria-pressed={tab === item.id}
                              onClick={() => setTab(item.id)}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                        <FilterBar
                          value={filters}
                          onChange={setFilters}
                          data={data}
                          mode={mode}
                          setMode={setMode}
                          sort={sort}
                          setSort={setSort}
                          group={group}
                          setGroup={setGroup}
                          total={visibleTasks.length}
                        />
                        {visibleMoveNotice && (
                          <div
                            ref={movementFeedback}
                            tabIndex={-1}
                            className={`move-notice ${visibleMoveNotice.blocked ? "move-notice--blocked" : ""}`}
                            role={
                              visibleMoveNotice.blocked ? "alert" : "status"
                            }
                          >
                            <p>{visibleMoveNotice.message}</p>
                            <button
                              className="text-button"
                              onClick={() =>
                                open(
                                  data.tasks.find(
                                    (task) =>
                                      task.id === visibleMoveNotice.task.id,
                                  ) ?? visibleMoveNotice.task,
                                )
                              }
                            >
                              Open task
                            </button>
                            <button
                              className="icon-button"
                              aria-label="Dismiss move message"
                              onClick={() => setMoveNotice(null)}
                            >
                              <X size={18} />
                            </button>
                          </div>
                        )}
                        {retainedOutsideFilters > 0 && (
                          <div className="retained-moves">
                            <span>
                              {retainedOutsideFilters} recently moved{" "}
                              {retainedOutsideFilters === 1
                                ? "task is"
                                : "tasks are"}{" "}
                              kept visible outside this view&apos;s filters.
                            </span>
                            <button
                              className="text-button"
                              onClick={() => {
                                setRecentMoves({ scope: "", ids: [] });
                                setMoveNotice(null);
                              }}
                            >
                              Apply filters again
                            </button>
                          </div>
                        )}
                        <TaskCollection
                          tasks={visibleTasks}
                          people={data.people}
                          incidents={data.incidents}
                          viewer={viewer}
                          mode={mode}
                          group={group}
                          open={open}
                          move={requestMove}
                          movedIds={movedIds}
                          revealId={movedIds[0]}
                          allocate={(tasks) =>
                            setDialog({ kind: "assign", tasks })
                          }
                          showColumn={(status) => {
                            setMode("list");
                            setFilters({ ...filters, status });
                          }}
                        />
                      </>
                    )}
                    {view === "hopper" && (
                      <details className="hopper-capacity">
                        <summary>
                          View team capacity alongside allocation
                        </summary>
                        <Workload
                          data={data}
                          selectOwner={(id) => {
                            navigate("team");
                            setFilters({ ...emptyFilters, owner: id });
                            setMode("list");
                          }}
                        />
                      </details>
                    )}
                  </>
                )}
                {view === "incidents" && (
                  <IncidentsView
                    data={data}
                    selectIncident={incidentTasks}
                    viewContacts={contacts}
                    cims={(incidentId) =>
                      setDialog({ kind: "cims", incidentId })
                    }
                  />
                )}
                {view === "contacts" && (
                  <ContactsView
                    data={data}
                    incidentId={contactIncident}
                    setIncidentId={setContactIncident}
                  />
                )}
                {view === "automations" && (
                  <BotTeamView
                    key={viewer.id}
                    data={data}
                    api={api}
                    refresh={refresh}
                    announce={setNotice}
                    open={open}
                  />
                )}
              </div>
              {taskId && !selectedTask && (
                <div className="inset">
                  This task is unavailable for the selected demonstration user.{" "}
                  <button className="text-button" onClick={back}>
                    Return to tasks
                  </button>
                </div>
              )}
              {selectedTask && (
                <TaskDetail
                  key={selectedTask.id}
                  task={selectedTask}
                  data={data}
                  back={back}
                  open={open}
                  dialog={setDialog}
                  update={updateTask}
                  api={api}
                  refresh={refresh}
                  announce={setNotice}
                  contacts={() => contacts(selectedTask.incidentId ?? "")}
                />
              )}
              {dialog && (
                <ActionDialogs
                  key={JSON.stringify(dialog)}
                  dialog={dialog}
                  data={data}
                  close={() => setDialog(null)}
                  update={updateTask}
                  api={api}
                  refresh={refresh}
                  announce={setNotice}
                  open={open}
                  moved={moved}
                />
              )}
            </>
          )}
          <footer className="service-footer">
            <span>Health Protection Workspace</span>
            <button onClick={() => setDialog({ kind: "about" })}>
              About this service
            </button>
            <span>Demonstration · Synthetic data only</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
