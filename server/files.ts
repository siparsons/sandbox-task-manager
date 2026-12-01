import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { dataDirectory } from "./database";

function filePath(key: string): string {
  return join(
    dataDirectory(),
    "attachments",
    createHash("sha256").update(key).digest("hex"),
  );
}

export async function saveAttachmentFile(
  key: string,
  contents: ArrayBuffer,
): Promise<void> {
  await mkdir(join(dataDirectory(), "attachments"), { recursive: true });
  await writeFile(filePath(key), new Uint8Array(contents), {
    flag: "wx",
    mode: 0o600,
  });
}

export async function readAttachmentFile(
  key: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    return new Uint8Array(await readFile(filePath(key)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function deleteAttachmentFile(key: string): Promise<void> {
  try {
    await unlink(filePath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
