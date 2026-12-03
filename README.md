# Health Protection Workspace

A standalone demonstration of incident-linked task management for health protection teams. It includes practitioner and team boards, triage, ownership, handover, accepted collaboration, contact imports, attachments and supervised bot runs. All seeded records are synthetic. CIMS links and outgoing surveys are demonstrations.

## Local development

Use Node.js 24.

```sh
npm ci
npm run dev -- --port 5173
```

The first request applies the versioned SQL migrations and creates the visitor's demo workspace. SQLite and attachments are stored in `.data/` by default. Set `DATA_DIR` to use another directory. Anonymous sessions use an HTTP-only cookie lasting 30 days; each browser has a separate workspace.

```sh
npm run typecheck
npm test
npm run lint
npm run build
npm start -- --port 5173
npm run test:browser
```

Production builds require the preview password configuration described below. Local development remains open unless those variables are supplied.

The browser suite requires Playwright Chromium and a running local app. It covers concurrent claims, accepted collaboration, handover, atomic work switching, drag-and-drop, filtered and busy boards, contacts, attachments, bot progress and visitor isolation. It also runs automated accessibility checks on desktop and mobile views. Reports are saved in `outputs/`.

## Render deployment

`render.yaml` defines one free Node web service in Frankfurt. It has no paid database or persistent disk. Render's free service can sleep when idle, so the first visit may take longer. Demo changes and uploads can reset when the instance restarts or redeploys.

1. Push this repository to the intended GitHub account as a private repository.
2. Connect that repository to the intended Render account.
3. Validate the Blueprint with `render blueprints validate render.yaml`, then apply it.
4. Configure preview access as described below, then deploy. Verify that the public URL asks for the password and that `/api/bootstrap` rejects requests without a valid access session. After signing in, exercise a task change and a bot run.

The build is `npm ci --include=dev && npm run build`; the start command is `npm start`. Render supplies the port and `RENDER_EXTERNAL_URL`. The temporary data directory is `/tmp/health-protection-workspace`, matching `DATA_DIR`. Migrations run when the service first opens the database. `NEXT_PUBLIC_EPHEMERAL_DEMO=1` displays the reset notice. No deployment credentials are stored in the repository.

For a custom domain, set `APP_ORIGIN` to its full HTTPS origin so the API accepts requests from it. The demo does not require a login provider or an external application backend.

### Preview password

Run `npm run preview:credentials` to generate a random password, its salted scrypt hash and a session-signing secret. The command writes `.env.preview-access` and `outputs/preview-password.txt`; both are excluded from Git. It refuses to overwrite an existing configuration file.

Set `PREVIEW_PASSWORD_HASH` and `PREVIEW_SESSION_SECRET` on the existing Render service using the values in `.env.preview-access`, then deploy. Keep these values in Render's environment settings; the Blueprint contains only placeholders for new services. Share the password from `outputs/preview-password.txt` with intended reviewers.

The password gate covers pages, APIs and attachments. Access uses an HTTP-only, signed cookie lasting eight hours, marked Secure on HTTPS. Lock preview clears that cookie. Rotating either configured value invalidates existing access sessions. Missing or invalid configuration closes access in production; only the sign-in page, its static assets and the data-free health check remain public. Login verification is limited to 30 attempts per minute per instance.

For a local production check, set `APP_ORIGIN=http://127.0.0.1:5173` and run `node --env-file=.env.preview-access node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 5173`. Use the same origin and port in the browser. The password gate is separate from each visitor's isolated demo workspace and from the demonstration role selector.

Set `PREVIEW_TEST_PASSWORD` when running the browser suite against a protected local app. `npm run test:access` specifically verifies the gate, incorrect passwords, API and attachment protection, session cookies, locking, throttling and sign-in accessibility. Set `PREVIEW_URL` to the local server address (the access suite defaults to port 5175).

## Data and execution

The repository keeps task revisions and permission checks on the server. SQLite uses WAL mode, transactions and a busy timeout. Batch updates run without asynchronous interleaving, preserving atomic switches between tasks. Uploaded files use opaque hashed paths and are served only through the task's access checks.

Bot jobs use the server's post-response execution hook. Their progress is saved between batches. Run uniqueness and stable output identifiers prevent duplicate work; interrupted runs are marked for attention after their heartbeat expires. These are bounded demonstrations. Operational scheduling and message delivery require a durable job queue and service integrations.

The storage layer is intended for a single service instance. A future paid deployment can attach a persistent disk and point `DATA_DIR` at it to preserve tasks and files across deploys. The persona selector demonstrates roles; operational use needs staff authentication and team membership.

## Incident workflow direction

The next workflow to model is a dead wild bird report at a turkey farm:

1. Route the incident to the responsible regional health protection team. A regional overview should link geography, teams, incidents and workloads.
2. Record the farm's responsible contact and the history of calls, messages and requests for the worker list.
3. Import and validate the worker spreadsheet, retaining the relationship between setting, incident and contact.
4. Start a survey campaign with delivery, reminders, repeat schedules and response tracking. Separate the bot that sends and chases surveys from the bot that processes responses.
5. Evaluate responses against reviewed, configurable rules. Raise an unallocated follow-up task for human triage when a rule is triggered. Create or link the corresponding case-management record without duplicate cases on retry, and make integration failures visible.
6. Assign follow-up work to the responsible practitioner or receiving regional team, preserving clear ownership and handover.
7. When the practitioner starts active monitoring, track scheduled check-ins, received observations, missed responses and rule-triggered follow-up tasks over the monitoring period.

The questionnaire, eligibility, monitoring duration and escalation criteria remain configurable service decisions. The demonstration must not present invented clinical thresholds as approved guidance. Real SMS, email and CIMS connections remain separate integrations.

## Interface

The interface uses GOV.UK Frontend and Ministry of Justice Frontend. Task cards have explicit owner, priority, provenance and case-link labels. Named bots are always marked as bots. Drag-and-drop has an equivalent Move action, and blocked movements explain the rule. Recently moved cards remain visible until filters are reapplied.

Automated accessibility checks support development. A formal accessibility audit and practitioner research remain necessary before operational use.
