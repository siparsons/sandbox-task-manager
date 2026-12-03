import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { hashPreviewPassword } from "../server/preview-access";

const password = randomBytes(18).toString("base64url");
const passwordHash = await hashPreviewPassword(password);
const sessionSecret = randomBytes(32).toString("base64url");
await mkdir("outputs", { recursive: true });
await writeFile(
  ".env.preview-access",
  `PREVIEW_PASSWORD_HASH=${passwordHash}\nPREVIEW_SESSION_SECRET=${sessionSecret}\n`,
  { flag: "wx", mode: 0o600 },
);
await writeFile("outputs/preview-password.txt", `${password}\n`, {
  mode: 0o600,
});
console.log(
  "Saved configuration to .env.preview-access and the password to outputs/preview-password.txt. Both are excluded from Git.",
);
