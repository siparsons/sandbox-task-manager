import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.PREVIEW_URL || "http://127.0.0.1:5175";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(base).hostname));
assert.ok(
  process.env.PREVIEW_TEST_PASSWORD,
  "Set PREVIEW_TEST_PASSWORD for the protected local preview.",
);
await mkdir("outputs", { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();
const errors = [];
const checks = [];
page.on("pageerror", (error) => errors.push(error.message));
const pass = (name) => {
  checks.push(name);
  console.log(`PASS ${name}`);
};
async function audit() {
  await page.addScriptTag({
    content: await readFile("node_modules/axe-core/axe.min.js", "utf8"),
  });
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return result.violations.map((item) => ({
      id: item.id,
      nodes: item.nodes.map((node) => node.target),
    }));
  });
  assert.deepEqual(violations, []);
}
try {
  await page.goto(base);
  await page
    .getByRole("heading", { name: "Private preview", exact: true })
    .waitFor();
  assert.equal(new URL(page.url()).pathname, "/access");
  assert.equal((await context.request.get(`${base}/api/health`)).status(), 200);
  for (const path of [
    "/api/bootstrap",
    "/api/bots",
    "/api/tasks/HP-1039",
    "/api/tasks/HP-1039/attachments?file=example",
    "/api/tasks/HP-1039/contacts",
  ]) {
    const response = await context.request.get(base + path);
    assert.equal(response.status(), 401, path);
    assert.match(response.headers()["cache-control"], /no-store/);
  }
  for (const path of ["/api/tasks", "/api/bots", "/api/switch", "/api/bulk"]) {
    assert.equal(
      (
        await context.request.post(base + path, {
          headers: { Origin: base },
          data: {},
        })
      ).status(),
      401,
      path,
    );
  }
  const bypass = await context.request.get(`${base}/api/bootstrap`, {
    headers: {
      "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy",
      "x-demo-user": "alex",
    },
  });
  assert.ok([401, 403].includes(bypass.status()));
  await context.addCookies([
    { name: "hp-preview-access", value: "forged", url: base },
    {
      name: "hp-demo-session",
      value: "00000000-0000-4000-8000-000000000000",
      url: base,
    },
  ]);
  assert.equal(
    (await context.request.get(`${base}/api/bootstrap`)).status(),
    401,
  );
  pass("Pages, APIs, attachments and forged sessions cannot bypass the gate");
  await audit();
  await page.screenshot({ path: "outputs/preview-password-desktop.png" });
  const crossOrigin = await context.request.post(`${base}/api/access`, {
    headers: { Origin: "https://unrelated.example" },
    form: { password: "incorrect" },
    maxRedirects: 0,
  });
  assert.equal(crossOrigin.status(), 403);
  await page.getByLabel("Preview password", { exact: true }).fill("incorrect");
  await page.getByRole("button", { name: "Open preview", exact: true }).click();
  await page
    .getByText("Enter the correct preview password.", { exact: true })
    .first()
    .waitFor();
  assert.equal(
    (await context.request.get(`${base}/api/bootstrap`)).status(),
    401,
  );
  await audit();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await audit();
  await page.screenshot({ path: "outputs/preview-password-mobile.png" });
  pass(
    "Password errors are accessible on desktop and mobile; cross-origin sign-in is refused",
  );
  await page
    .getByLabel("Preview password", { exact: true })
    .fill(process.env.PREVIEW_TEST_PASSWORD);
  await page.getByRole("button", { name: "Open preview", exact: true }).click();
  await page
    .getByRole("heading", { name: "Team workspace", exact: true })
    .waitFor();
  const cookie = (await context.cookies()).find(
    (item) => item.name === "hp-preview-access",
  );
  assert.ok(cookie.httpOnly);
  assert.equal(cookie.sameSite, "Lax");
  assert.ok(cookie.expires > Date.now() / 1000 + 7 * 3600);
  assert.ok(cookie.expires <= Date.now() / 1000 + 8 * 3600);
  const bootstrap = await context.request.get(`${base}/api/bootstrap`);
  assert.equal(bootstrap.status(), 200);
  assert.ok((await bootstrap.json()).tasks.length > 0);
  const created = await context.request.post(`${base}/api/tasks`, {
    headers: { Origin: base, "x-demo-user": "alex" },
    data: {
      title: "Password gate verification",
      description: "Synthetic access check.",
      type: "general",
      priority: "standard",
      priorityReason: "Demo verification.",
      teamId: "north-east",
      incidentId: "farm",
      dueAt: new Date(Date.now() + 3600000).toISOString(),
    },
  });
  assert.equal(created.status(), 201);
  const task = await created.json();
  await page.reload();
  await page
    .getByRole("heading", { name: "Team workspace", exact: true })
    .waitFor();
  pass(
    "Correct password opens the board, allows task changes and persists across reloads",
  );
  await page.getByRole("button", { name: "Lock preview", exact: true }).click();
  await page
    .getByRole("heading", { name: "Private preview", exact: true })
    .waitFor();
  assert.ok(
    !(await context.cookies()).some(
      (item) => item.name === "hp-preview-access",
    ),
  );
  assert.equal(
    (await context.request.get(`${base}/api/tasks/${task.id}`)).status(),
    401,
  );
  await page
    .getByLabel("Preview password", { exact: true })
    .fill(process.env.PREVIEW_TEST_PASSWORD);
  await page.getByRole("button", { name: "Open preview", exact: true }).click();
  await page
    .getByRole("heading", { name: "Team workspace", exact: true })
    .waitFor();
  assert.equal(
    (await context.request.get(`${base}/api/tasks/${task.id}`)).status(),
    200,
  );
  await page.getByRole("button", { name: "Lock preview", exact: true }).click();
  await page
    .getByRole("heading", { name: "Private preview", exact: true })
    .waitFor();
  pass(
    "Locking removes access and unlocking retains the visitor's demo workspace",
  );
  let limited = false;
  for (let index = 0; index < 31; index++) {
    const response = await context.request.post(`${base}/api/access`, {
      headers: { Origin: base },
      form: { password: "incorrect" },
      maxRedirects: 0,
    });
    if (response.headers()["retry-after"] === "60") {
      limited = true;
      break;
    }
  }
  assert.ok(limited);
  assert.equal(
    (await context.request.get(`${base}/api/bootstrap`)).status(),
    401,
  );
  pass("Repeated password attempts are throttled without granting access");
  assert.deepEqual(errors, []);
  await writeFile(
    "outputs/preview-access-checks.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
} finally {
  await browser.close();
}
