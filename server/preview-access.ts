import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

export const accessCookieName = "hp-preview-access";
export const accessSessionSeconds = 8 * 60 * 60;
const deriveKey = promisify(scrypt);
const passwordHashPattern = /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{128}$/;

export type PreviewAccess =
  | { mode: "open" }
  | { mode: "unavailable" }
  | { mode: "protected"; passwordHash: string; sessionSecret: string };
type ProtectedAccess = Extract<PreviewAccess, { mode: "protected" }>;

export function previewAccess(
  env: Record<string, string | undefined> = process.env,
): PreviewAccess {
  const passwordHash = env.PREVIEW_PASSWORD_HASH;
  const sessionSecret = env.PREVIEW_SESSION_SECRET;
  if (!passwordHash && !sessionSecret && env.NODE_ENV !== "production")
    return { mode: "open" };
  if (
    !passwordHash ||
    !passwordHashPattern.test(passwordHash) ||
    !sessionSecret ||
    sessionSecret.length < 32
  )
    return { mode: "unavailable" };
  return { mode: "protected", passwordHash, sessionSecret };
}

export async function hashPreviewPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const digest = (await deriveKey(password, salt, 64)) as Buffer;
  return `scrypt-v1:${salt}:${digest.toString("hex")}`;
}

export async function checkPreviewPassword(
  password: string,
  config: ProtectedAccess,
): Promise<boolean> {
  if (!password || password.length > 256) return false;
  const [, salt, expected] = config.passwordHash.split(":");
  const actual = (await deriveKey(password, salt, 64)) as Buffer;
  return timingSafeEqual(actual, Buffer.from(expected, "hex"));
}

function sign(payload: string, config: ProtectedAccess): string {
  // Including the password hash also revokes existing sessions on rotation.
  return createHmac("sha256", config.sessionSecret)
    .update(`preview-access:${config.passwordHash}:${payload}`)
    .digest("base64url");
}

export function createAccessSession(
  config: ProtectedAccess,
  now = Date.now(),
): string {
  const expires = Math.floor(now / 1000) + accessSessionSeconds;
  const payload = `${expires}.${randomBytes(16).toString("base64url")}`;
  return `${payload}.${sign(payload, config)}`;
}

export function hasPreviewAccess(
  token: string | undefined,
  config = previewAccess(),
  now = Date.now(),
): boolean {
  if (config.mode === "open") return true;
  if (config.mode !== "protected" || !token) return false;
  const parts = /^(\d{10})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(
    token,
  );
  if (!parts || Number(parts[1]) <= Math.floor(now / 1000)) return false;
  const expected = sign(`${parts[1]}.${parts[2]}`, config);
  return timingSafeEqual(Buffer.from(parts[3]), Buffer.from(expected));
}

export class LoginAttemptLimiter {
  private count = 0;
  private resetsAt = 0;

  // One bounded budget per instance; visitor-controlled headers cannot evade it.
  take(now = Date.now()): boolean {
    if (now >= this.resetsAt) {
      this.count = 0;
      this.resetsAt = now + 60_000;
    }
    if (this.count >= 30) return false;
    this.count++;
    return true;
  }
}
