import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accessSessionSeconds,
  checkPreviewPassword,
  createAccessSession,
  hasPreviewAccess,
  hashPreviewPassword,
  LoginAttemptLimiter,
  previewAccess,
} from "../server/preview-access";

const password = "Synthetic test password, never used for deployment";
const config = {
  mode: "protected" as const,
  passwordHash: await hashPreviewPassword(password),
  sessionSecret: "test-session-secret-with-at-least-32-characters",
};

test("production access fails closed when configuration is missing or invalid", () => {
  assert.equal(previewAccess({ NODE_ENV: "production" }).mode, "unavailable");
  assert.equal(previewAccess({ NODE_ENV: "development" }).mode, "open");
  assert.equal(
    previewAccess({ PREVIEW_PASSWORD_HASH: config.passwordHash }).mode,
    "unavailable",
  );
  assert.equal(
    previewAccess({
      PREVIEW_PASSWORD_HASH: "invalid",
      PREVIEW_SESSION_SECRET: config.sessionSecret,
    }).mode,
    "unavailable",
  );
  assert.equal(
    previewAccess({
      PREVIEW_PASSWORD_HASH: config.passwordHash,
      PREVIEW_SESSION_SECRET: "short",
    }).mode,
    "unavailable",
  );
  assert.equal(hasPreviewAccess(undefined, { mode: "unavailable" }), false);
});

test("only the correct password verifies against the salted hash", async () => {
  assert.equal(await checkPreviewPassword(password, config), true);
  assert.equal(await checkPreviewPassword("incorrect", config), false);
  assert.equal(await checkPreviewPassword("", config), false);
  assert.equal(await checkPreviewPassword("x".repeat(257), config), false);
  assert.notEqual(await hashPreviewPassword(password), config.passwordHash);
  assert.ok(!config.passwordHash.includes(password));
});

test("sessions reject missing, malformed, forged and expired tokens", () => {
  const now = Date.UTC(2026, 11, 3);
  const token = createAccessSession(config, now);
  assert.equal(hasPreviewAccess(token, config, now), true);
  assert.equal(hasPreviewAccess(undefined, config, now), false);
  assert.equal(hasPreviewAccess("not-a-session", config, now), false);
  const [expires, nonce, signature] = token.split(".");
  assert.equal(
    hasPreviewAccess(
      `${Number(expires) + 3600}.${nonce}.${signature}`,
      config,
      now,
    ),
    false,
  );
  assert.equal(
    hasPreviewAccess(`${expires}.${nonce}.${"A".repeat(43)}`, config, now),
    false,
  );
  assert.equal(
    hasPreviewAccess(token, config, now + accessSessionSeconds * 1000),
    false,
  );
  assert.ok(!token.includes(config.sessionSecret));
});

test("rotating the password or signing secret revokes existing sessions", async () => {
  const token = createAccessSession(config);
  assert.equal(
    hasPreviewAccess(token, {
      ...config,
      sessionSecret: "a-new-session-secret-with-at-least-32-characters",
    }),
    false,
  );
  assert.equal(
    hasPreviewAccess(token, {
      ...config,
      passwordHash: await hashPreviewPassword("replacement password"),
    }),
    false,
  );
});

test("login attempts are bounded and recover after the window ends", () => {
  const limiter = new LoginAttemptLimiter();
  const now = Date.UTC(2026, 11, 3);
  for (let index = 0; index < 30; index++)
    assert.equal(limiter.take(now), true);
  assert.equal(limiter.take(now + 1000), false);
  assert.equal(limiter.take(now + 59_999), false);
  assert.equal(limiter.take(now + 60_000), true);
});
