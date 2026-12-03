import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.PREVIEW_URL || "http://127.0.0.1:5173";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Run mutation checks against a local synthetic workspace.",
);
await mkdir("outputs", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1800, height: 1100 },
  timezoneId: "Europe/London",
});
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));
const checks = [];
const axeResults = [];
const stamp = Date.now().toString(36);

async function call(
  path,
  method = "GET",
  body,
  actor = "alex",
  expected = 200,
) {
  const response = await context.request.fetch(`${base}${path}`, {
    method,
    headers: { "x-demo-user": actor, Origin: base },
    ...(body === undefined ? {} : { data: body }),
  });
  const data = await response.json();
  assert.equal(
    response.status(),
    expected,
    `${method} ${path}: ${JSON.stringify(data)}`,
  );
  return data;
}
const getTask = (id, actor = "alex") =>
  call(`/api/tasks/${id}`, "GET", undefined, actor);
const update = (task, action, actor = "alex", expected = 200) =>
  call(
    `/api/tasks/${task.id}`,
    "PATCH",
    { version: task.version, ...action },
    actor,
    expected,
  );
async function create(title, extra = {}) {
  return call(
    "/api/tasks",
    "POST",
    {
      title: `${title} ${stamp}`,
      description: "Synthetic browser verification task.",
      type: "general",
      priority: "standard",
      priorityReason: "Routine demonstration work.",
      teamId: "north-east",
      incidentId: "farm",
      dueAt: new Date(Date.now() + 3600000).toISOString(),
      ...extra,
    },
    "alex",
    201,
  );
}
async function check(name, run) {
  await run();
  checks.push(name);
  console.log(`PASS ${name}`);
}
async function audit(name) {
  await page.addScriptTag({
    content: await readFile("node_modules/axe-core/axe.min.js", "utf8"),
  });
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return report.violations.map(({ id, impact, description, nodes }) => ({
      id,
      impact,
      description,
      nodes: nodes.map((node) => ({
        target: node.target,
        summary: node.failureSummary,
      })),
    }));
  });
  axeResults.push({ view: name, violations: result });
}
async function selectUser(id) {
  await page
    .getByRole("combobox", { name: "Switch demonstration user" })
    .selectOption(id);
  await page
    .getByRole("heading", {
      name: id === "alex" ? "Team workspace" : "My day",
      exact: true,
    })
    .waitFor();
}
async function unlockPreview(target) {
  if (new URL(target.url()).pathname !== "/access") return;
  assert.ok(
    process.env.PREVIEW_TEST_PASSWORD,
    "Set PREVIEW_TEST_PASSWORD when checking a protected local preview.",
  );
  await target
    .getByLabel("Preview password", { exact: true })
    .fill(process.env.PREVIEW_TEST_PASSWORD);
  await target
    .getByRole("button", { name: "Open preview", exact: true })
    .click();
}
async function openView(name) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true })
    .click();
  await page.getByRole("heading", { name, exact: true }).waitFor();
}
async function waitForRun(id) {
  const deadline = Date.now() + 35000;
  const progress = [];
  while (Date.now() < deadline) {
    const { runs } = await call("/api/bots");
    const run = runs.find((item) => item.id === id);
    assert.ok(run, "Run persists in the database");
    progress.push(run.processed);
    if (!["queued", "running", "stopping"].includes(run.status))
      return { run, progress };
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  throw new Error("Bot run did not finish");
}

try {
  await page.goto(base);
  await unlockPreview(page);
  await page
    .getByRole("heading", { name: "Team workspace", exact: true })
    .waitFor({ timeout: 60000 });
  await check(
    "Demo workspace contains CareOBRA, wild-bird intake and 500 contacts",
    async () => {
      const data = await call("/api/bootstrap");
      assert.ok(data.tasks.some((task) => task.sourceName === "CareOBRA"));
      assert.ok(
        data.tasks.some(
          (task) => task.sourceName === "Dead wild bird reporting",
        ),
      );
      assert.ok(
        data.contacts.filter((contact) => contact.incidentId === "farm")
          .length >= 500,
      );
      await audit("team board");
    },
  );
  await check(
    "Visitor sessions persist changes and isolate browsers",
    async () => {
      assert.equal(new URL(page.url()).pathname, "/");
      const cookie = (await context.cookies()).find(
        (item) => item.name === "hp-demo-session",
      );
      assert.ok(cookie?.httpOnly);
      assert.equal(cookie.sameSite, "Lax");
      const isolatedTask = await create("Visitor isolation check");
      const second = await browser.newContext();
      try {
        const secondPage = await second.newPage();
        await secondPage.goto(base);
        await unlockPreview(secondPage);
        await secondPage
          .getByRole("heading", { name: "Team workspace", exact: true })
          .waitFor();
        const response = await second.request.get(
          `${base}/api/tasks/${isolatedTask.id}`,
        );
        assert.equal(response.status(), 404);
        const secondCookie = (await second.cookies()).find(
          (item) => item.name === "hp-demo-session",
        );
        assert.notEqual(secondCookie.value, cookie.value);
        await page.reload();
        await page
          .getByRole("heading", { name: "Team workspace", exact: true })
          .waitFor();
        assert.equal(
          (await getTask(isolatedTask.id)).title,
          isolatedTask.title,
        );
        assert.equal(
          (await context.cookies()).find((item) => item.name === cookie.name)
            .value,
          cookie.value,
        );
      } finally {
        await second.close();
      }
    },
  );
  let claimed;
  await check("Concurrent claims select exactly one owner", async () => {
    let task = await create("Concurrent ownership check");
    task = await update(task, { action: "status", status: "ready" });
    const results = await Promise.all(
      ["amira", "ben"].map(async (actor) => {
        const response = await context.request.patch(
          `${base}/api/tasks/${task.id}`,
          {
            headers: { "x-demo-user": actor, Origin: base },
            data: { action: "claim", version: task.version },
          },
        );
        return {
          status: response.status(),
          body: await response.json(),
          actor,
        };
      }),
    );
    assert.deepEqual(results.map((item) => item.status).sort(), [200, 409]);
    claimed = results.find((item) => item.status === 200).body;
    const other = claimed.ownerId === "amira" ? "ben" : "amira";
    await update(
      claimed,
      { action: "note", kind: "note", text: "Not allowed" },
      other,
      403,
    );
    await update(
      claimed,
      {
        action: "note",
        kind: "note",
        text: "A leader cannot silently edit work",
      },
      "alex",
      403,
    );
    const outsider = await context.request.get(
      `${base}/api/tasks/${claimed.id}`,
      { headers: { "x-demo-user": "james" } },
    );
    assert.equal(outsider.status(), 403);
  });
  await check(
    "Collaboration requires invitation and acceptance; handover clears active ownership",
    async () => {
      const collaborator = claimed.ownerId === "amira" ? "ben" : "amira";
      claimed = await update(
        claimed,
        { action: "invite", userId: collaborator },
        claimed.ownerId,
      );
      await update(
        claimed,
        { action: "note", kind: "note", text: "Before accepting" },
        collaborator,
        403,
      );
      claimed = await update(claimed, { action: "accept" }, collaborator);
      claimed = await update(
        claimed,
        {
          action: "note",
          kind: "note",
          text: "Accepted collaborator contribution",
        },
        collaborator,
      );
      await update(
        claimed,
        {
          action: "status",
          status: "completed",
          reason: "Cannot complete as collaborator",
        },
        collaborator,
        403,
      );
      claimed = await update(claimed, {
        action: "assign",
        ownerId: "tom",
        reason: "Cover for absence",
      });
      assert.equal(claimed.acknowledgedAt, null);
      assert.deepEqual(claimed.activeUserIds, []);
      assert.equal(claimed.status, "ready");
    },
  );
  let dragTask;
  await check(
    "Urgent work switching is atomic when a task revision conflicts",
    async () => {
      let first = await create("Work switch original");
      first = await update(first, {
        action: "assign",
        ownerId: "amira",
        reason: "Browser verification",
      });
      first = await update(
        first,
        { action: "status", status: "active" },
        "amira",
      );
      let target = await create("Drag and keyboard status check", {
        priority: "urgent",
      });
      target = await update(target, {
        action: "assign",
        ownerId: "amira",
        reason: "Urgent next action",
      });
      const body = {
        task: { id: target.id, version: target.version },
        pause: [{ id: first.id, version: first.version - 1 }],
        reason: "Urgent work arrived",
        reviewAt: new Date(Date.now() + 7200000).toISOString(),
      };
      await call("/api/switch", "POST", body, "amira", 409);
      assert.equal((await getTask(target.id)).status, "ready");
      assert.equal((await getTask(first.id)).status, "active");
      body.pause[0].version = first.version;
      await call("/api/switch", "POST", body, "amira");
      assert.equal((await getTask(first.id)).status, "paused");
      assert.equal((await getTask(first.id)).dueAt, first.dueAt);
      dragTask = await getTask(target.id);
    },
  );
  await check(
    "Drag-and-drop preserves ownership and asks for a waiting reason and review time",
    async () => {
      await selectUser("amira");
      await page
        .getByRole("textbox", {
          name: "Search tasks, settings or CIMS references",
        })
        .fill(dragTask.id);
      const card = page
        .locator(".task-card")
        .filter({ hasText: dragTask.title });
      await card.waitFor();
      await card.dragTo(
        page.getByRole("region", { name: "Waiting, 0 tasks", exact: true }),
      );
      const dialog = page.getByRole("dialog", { name: "Update task status" });
      await dialog.waitFor();
      assert.equal(
        await dialog.getByLabel("Move to", { exact: true }).inputValue(),
        "waiting",
      );
      await dialog
        .getByLabel("Reason and next action")
        .fill("Awaiting a callback from the setting");
      await dialog
        .getByLabel("Review paused or waiting work")
        .fill(new Date(Date.now() + 7200000).toISOString().slice(0, 16));
      await dialog
        .getByRole("button", { name: "Update status", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      const task = await getTask(dragTask.id);
      assert.equal(task.status, "waiting");
      assert.equal(task.ownerId, "amira");
      assert.equal(task.dueAt, dragTask.dueAt);
      assert.ok(task.reviewAt);
    },
  );
  await check(
    "Keyboard Move provides the same status action and restores focus",
    async () => {
      const move = page.getByRole("button", {
        name: `Move ${dragTask.title}`,
        exact: true,
      });
      await move.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await audit("status dialog");
      await page.keyboard.press("Escape");
      assert.equal(
        await move.evaluate((element) => document.activeElement === element),
        true,
      );
      await move.press("Enter");
      await page
        .getByRole("dialog")
        .getByLabel("Move to", { exact: true })
        .selectOption("ready");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Update status", exact: true })
        .click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal((await getTask(dragTask.id)).status, "ready");
    },
  );
  await check(
    "Contact imports deduplicate, retain unresolved rows and store attachments",
    async () => {
      let task = await create("Contact import verification", {
        type: "collect_contacts",
      });
      task = await update(task, {
        action: "assign",
        ownerId: "amira",
        reason: "Validate a synthetic list",
      });
      const contact = {
        name: `Import example ${stamp}`,
        email: `import-${stamp}@example.test`,
        phone: "07700900999",
        organisation: "Meadowbrook Farm",
      };
      const imported = await call(
        `/api/tasks/${task.id}/contacts`,
        "POST",
        { version: task.version, contacts: [contact, contact], unresolved: 1 },
        "amira",
      );
      assert.equal(imported.added, 1);
      assert.equal(imported.reused, 1);
      task = imported.task;
      await call(
        `/api/tasks/${task.id}/contacts`,
        "POST",
        { version: task.version, contacts: [], useExisting: true },
        "amira",
        400,
      );
      await update(
        task,
        {
          action: "status",
          status: "completed",
          reason: "Cannot complete with unresolved rows",
        },
        "amira",
        400,
      );
      const fixed = await call(
        `/api/tasks/${task.id}/contacts`,
        "POST",
        { version: task.version, contacts: [contact], unresolved: 0 },
        "amira",
      );
      assert.equal(fixed.added, 0);
      task = fixed.task;
      const attachment = await context.request.post(
        `${base}/api/tasks/${task.id}/attachments`,
        {
          headers: { "x-demo-user": "amira", Origin: base },
          multipart: {
            version: String(task.version),
            file: {
              name: "synthetic-note.txt",
              mimeType: "text/plain",
              buffer: Buffer.from("Synthetic attachment verification"),
            },
          },
        },
      );
      assert.equal(attachment.status(), 200, await attachment.text());
      task = await getTask(task.id);
      const file = task.attachments.at(-1);
      const download = await context.request.get(
        `${base}/api/tasks/${task.id}/attachments?file=${file.id}`,
        { headers: { "x-demo-user": "amira" } },
      );
      assert.equal(await download.text(), "Synthetic attachment verification");
      task = await update(
        task,
        {
          action: "status",
          status: "completed",
          reason: "Contact list checked and ready",
        },
        "amira",
      );
      assert.equal(task.status, "completed");
    },
  );
  await check(
    "Bot processing persists real checkpoints and safely skips duplicate outputs",
    async () => {
      await selectUser("alex");
      await openView("Bot team");
      await audit("bot team");
      const result = await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "ari", incidentId: "farm", mode: "surge" },
        "alex",
        202,
      );
      await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "ari", incidentId: "farm", mode: "surge" },
        "alex",
        409,
      );
      const { run, progress } = await waitForRun(result.run.id);
      assert.equal(run.status, "completed", run.error);
      assert.equal(run.processed, 300);
      assert.ok(progress.some((count) => count > 0 && count < 300));
      const repeated = await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "ari", incidentId: "farm", mode: "surge" },
        "alex",
        202,
      );
      const again = (await waitForRun(repeated.run.id)).run;
      assert.equal(again.created, 0);
      assert.equal(again.skipped, 300);
      const intake = await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "rowan", incidentId: "wild-birds" },
        "alex",
        202,
      );
      assert.equal((await waitForRun(intake.run.id)).run.status, "completed");
      await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "kit", incidentId: "farm" },
        "amira",
        403,
      );
      const delivery = await call(
        "/api/bots",
        "POST",
        { action: "start", botId: "kit", incidentId: "farm" },
        "alex",
        202,
      );
      await call("/api/bots", "POST", {
        action: "stop",
        runId: delivery.run.id,
      });
      assert.equal((await waitForRun(delivery.run.id)).run.status, "stopped");
      await page
        .getByRole("button", { name: "Refresh workspace", exact: true })
        .click();
      await page.screenshot({ path: "outputs/bot-team.png", fullPage: true });
    },
  );
  await check(
    "Filters search the full surge dataset and intake provenance is visible",
    async () => {
      await openView("Team workspace");
      await page.getByRole("button", { name: "List", exact: true }).click();
      const search = page.getByRole("textbox", {
        name: "Search tasks, settings or CIMS references",
      });
      await search.fill("ARI-contact-500");
      await page.locator(".task-table tbody tr").waitFor();
      assert.equal(await page.locator(".task-table tbody tr").count(), 1);
      await search.fill("CareOBRA");
      assert.ok(
        (await page
          .locator(".task-table")
          .getByText("CareOBRA", { exact: true })
          .count()) > 0,
      );
      await search.fill("");
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page
        .getByLabel("Incident or setting", { exact: true })
        .selectOption("wild-birds");
      assert.ok(
        (await page
          .locator(".task-table")
          .getByText("Dead wild bird reporting", { exact: true })
          .count()) > 0,
      );
      await audit("filtered task list");
      await page
        .getByRole("button", { name: "Clear all filters", exact: true })
        .click();
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.getByRole("button", { name: "Board", exact: true }).click();
      await page.setViewportSize({ width: 1500, height: 1050 });
      await page.screenshot({
        path: "outputs/team-workspace.png",
        fullPage: false,
      });
    },
  );
  await check(
    "Incident and contact views pass layout and accessibility checks",
    async () => {
      await openView("Incidents & settings");
      await audit("incidents");
      await openView("Contacts");
      await audit("contacts");
      await page.setViewportSize({ width: 390, height: 844 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "Page should not overflow the mobile viewport",
      );
      await audit("mobile contacts");
      await page.screenshot({
        path: "outputs/mobile-contacts.png",
        fullPage: false,
      });
      await page.getByRole("button", { name: "Open navigation" }).click();
      await openView("Team workspace");
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      await audit("mobile board");
      await page.screenshot({
        path: "outputs/mobile-workspace.png",
        fullPage: false,
      });
    },
  );
  await check(
    "Task forms, CSV mapping and notes work through the interface",
    async () => {
      await page.setViewportSize({ width: 1500, height: 1050 });
      await page
        .getByRole("button", { name: "Create task", exact: true })
        .click();
      let dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("Task title", { exact: true })
        .fill(`Contact collection through the interface ${stamp}`);
      await dialog
        .getByLabel("Task type", { exact: true })
        .selectOption("collect_contacts");
      await dialog
        .getByLabel("Incident or setting", { exact: true })
        .selectOption("farm");
      await dialog
        .getByLabel("Instructions", { exact: true })
        .fill("Import and check the synthetic contact list.");
      await audit("create task dialog");
      await dialog
        .getByRole("button", { name: "Create task", exact: true })
        .click();
      await page
        .getByRole("heading", {
          name: `Contact collection through the interface ${stamp}`,
          exact: true,
        })
        .waitFor();
      const id = new URL(page.url()).searchParams.get("task");
      await page
        .getByRole("button", { name: "Allocate / hand over", exact: true })
        .click();
      dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("Assign to", { exact: true })
        .selectOption("amira");
      await dialog
        .getByLabel("Allocation or handover note", { exact: true })
        .fill("Please verify the uploaded contacts.");
      await dialog
        .getByRole("button", { name: "Allocate task", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await selectUser("amira");
      await page
        .getByRole("textbox", {
          name: "Search tasks, settings or CIMS references",
        })
        .fill(id);
      await page
        .getByRole("link", {
          name: `Contact collection through the interface ${stamp}`,
          exact: true,
        })
        .click();
      await page
        .getByLabel("Import contact details", { exact: true })
        .setInputFiles({
          name: "contact-check.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            `Full name,Email,Phone,Company\nSynthetic Contact ${stamp},ui-${stamp}@example.test,07700900998,Meadowbrook Farm\n`,
          ),
        });
      await page
        .getByRole("button", { name: "Import 1 valid contacts", exact: true })
        .waitFor();
      await audit("contact task and import preview");
      await page
        .getByRole("button", { name: "Import 1 valid contacts", exact: true })
        .click();
      await page
        .getByText("1 linked to this task · 0 rows unresolved", { exact: true })
        .waitFor();
      await page
        .getByLabel("Add a note", { exact: true })
        .fill("Contact list checked in the browser demonstration.");
      await page
        .getByRole("button", { name: "Save note", exact: true })
        .click();
      await page
        .getByText("Contact list checked in the browser demonstration.", {
          exact: true,
        })
        .waitFor();
      const task = await getTask(id);
      assert.equal(task.contactsImported, 1);
      assert.equal(task.importIssues, 0);
      assert.ok(
        task.attachments.some((file) => file.name === "contact-check.csv"),
      );
      await page.screenshot({
        path: "outputs/task-detail.png",
        fullPage: true,
      });
    },
  );
  await check(
    "Moved cards stay visible through busy columns, status filters and completion",
    async () => {
      await page.setViewportSize({ width: 1800, height: 1100 });
      let target = await create("Visible after moving", {
        dueAt: new Date(Date.now() + 172800000).toISOString(),
      });
      target = await update(target, { action: "status", status: "ready" });
      target = await update(target, { action: "claim" }, "amira");
      await selectUser("amira");
      await openView("Team workspace");
      await page.getByRole("button", { name: "Board", exact: true }).click();
      await page
        .getByRole("button", { name: "Refresh workspace", exact: true })
        .click();
      const card = page.locator(`[data-task-id="${target.id}"]`);
      await card.waitFor();
      const move = async (status) => {
        await card.getByRole("button", { name: /^Move / }).click();
        const dialog = page.getByRole("dialog", { name: "Update task status" });
        await dialog
          .getByLabel("Move to", { exact: true })
          .selectOption(status);
        if (status === "completed")
          await dialog
            .getByLabel("Outcome", { exact: true })
            .fill("Synthetic regression check complete");
        await dialog
          .getByRole("button", {
            name: status === "completed" ? "Complete task" : "Update status",
            exact: true,
          })
          .click();
        await dialog.waitFor({ state: "hidden" });
        await card.getByText("Just moved here", { exact: true }).waitFor();
        assert.equal((await getTask(target.id)).status, status);
      };
      await move("ready");
      const ready = page.locator('[data-status="ready"]');
      assert.equal(
        await ready.locator(".task-card").first().getAttribute("data-task-id"),
        target.id,
      );
      assert.ok(
        await ready.locator(".column-more").isVisible(),
        "Destination has more than eight cards",
      );
      await page.getByRole("button", { name: /^Filters/ }).click();
      await page.getByLabel("Status", { exact: true }).selectOption("ready");
      await page
        .getByRole("textbox", {
          name: "Search tasks, settings or CIMS references",
        })
        .fill(target.id);
      await move("active");
      await page.getByText(/1 recently moved task is kept visible/).waitFor();
      assert.equal(
        await page
          .locator('[data-status="active"] .task-card')
          .first()
          .getAttribute("data-task-id"),
        target.id,
      );
      await move("completed");
      assert.equal(
        await page
          .locator('[data-status="completed"] .task-card')
          .first()
          .getAttribute("data-task-id"),
        target.id,
      );
      await audit("completed card retained outside filters");
      await page.screenshot({
        path: "outputs/moved-task.png",
        fullPage: false,
      });
      await page
        .getByRole("button", { name: "Apply filters again", exact: true })
        .click();
      await card.waitFor({ state: "hidden" });
      await openView("My day");
      target = await update(
        await getTask(target.id),
        { action: "status", status: "active" },
        "amira",
      );
      await page
        .getByRole("button", { name: "Refresh workspace", exact: true })
        .click();
      await card.waitFor();
      await move("ready");
      await page.getByText(/1 recently moved task is kept visible/).waitFor();
    },
  );
  await check(
    "Disallowed drops explain the rule and leave tasks unchanged",
    async () => {
      await selectUser("alex");
      await openView("Team workspace");
      await page.getByRole("button", { name: "Board", exact: true }).click();
      const search = page.getByRole("textbox", {
        name: "Search tasks, settings or CIMS references",
      });
      await search.fill("HP-1039");
      const incoming = page.locator('[data-task-id="HP-1039"]');
      await incoming.dragTo(page.locator('[data-status="active"]'));
      await page
        .locator(".move-notice--blocked")
        .getByText(/triage first/)
        .waitFor();
      assert.equal((await getTask("HP-1039")).status, "incoming");
      assert.equal(await page.getByRole("dialog").count(), 0);
      await search.fill("HP-1040");
      const owned = page.locator('[data-task-id="HP-1040"]');
      const before = await getTask("HP-1040");
      const destination = before.status === "waiting" ? "active" : "waiting";
      await owned.dragTo(page.locator(`[data-status="${destination}"]`));
      await page
        .locator(".move-notice--blocked")
        .getByText(/owner or an accepted collaborator/)
        .waitFor();
      assert.equal((await getTask("HP-1040")).version, before.version);
      await audit("blocked drop feedback");
    },
  );
  await check(
    "Bot names identify automation on cards, task history and run history",
    async () => {
      await openView("Bot team");
      for (const name of ["Ari", "Kit", "Remy", "Rowan", "Ellis"]) {
        await page
          .getByRole("heading", { name: new RegExp(`${name} \\(bot\\)`) })
          .waitFor();
      }
      assert.ok(
        (await page.locator(".govuk-table tbody").innerText()).includes(
          "Ari (bot)",
        ),
      );
      const result = await call("/api/bots");
      const ari = result.runs.find(
        (run) => run.botId === "ari" && run.created > 0,
      );
      const generated = await getTask(ari.taskIds[0]);
      assert.ok(generated.sourceName.includes("Ari (bot)"));
      await openView("Team workspace");
      await page
        .getByRole("textbox", {
          name: "Search tasks, settings or CIMS references",
        })
        .fill(generated.id);
      const card = page.locator(`[data-task-id="${generated.id}"]`);
      await card.getByText("Ari (bot)", { exact: true }).waitFor();
      await card
        .getByRole("link", { name: generated.title, exact: true })
        .click();
      assert.ok(
        (await page.locator(".timeline").innerText()).includes("Ari (bot)"),
      );
    },
  );
  assert.deepEqual(pageErrors, [], "No uncaught browser errors");
  await writeFile(
    "outputs/accessibility-report.json",
    JSON.stringify(axeResults, null, 2),
  );
  const violations = axeResults.flatMap((result) =>
    result.violations.map((violation) => ({ view: result.view, ...violation })),
  );
  assert.deepEqual(violations, [], "Review outputs/accessibility-report.json");
  await writeFile(
    "outputs/browser-checks.json",
    JSON.stringify(
      {
        checks,
        pageErrors,
        accessibilityViews: axeResults.map((result) => result.view),
        at: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(
    `Completed ${checks.length} browser and integration checks; ${axeResults.length} accessibility views.`,
  );
} catch (error) {
  await page
    .screenshot({ path: "outputs/browser-failure.png", fullPage: true })
    .catch(() => {});
  await writeFile(
    "outputs/accessibility-report.json",
    JSON.stringify(axeResults, null, 2),
  );
  throw error;
} finally {
  await browser.close();
}
