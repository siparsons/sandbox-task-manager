import {
  saveAttachmentFile,
  readAttachmentFile,
  deleteAttachmentFile,
} from "@/server/files";
import { canView, canWork } from "@/domain/permissions";
import { recordEvent, WorkflowError } from "@/domain/workflow";
import { requestContext, json, errorResponse } from "@/server/http";
import { getTask, saveTask } from "@/server/repository";
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) {
  let storedKey: string | null = null;
  try {
    const { workspaceId, actor } = await requestContext(request);
    const task = await getTask(workspaceId, (await context.params).id);
    if (!canWork(actor, task))
      throw new WorkflowError(
        "Only the owner or a collaborator can add attachments.",
        403,
      );
    const data = await request.formData();
    const file = data.get("file");
    const version = Number(data.get("version"));
    if (!(file instanceof File) || !file.size)
      throw new WorkflowError("Choose a file to attach.");
    if (file.size > 5 * 1024 * 1024)
      throw new WorkflowError("Files must be 5 MB or smaller.");
    if (!/\.(pdf|txt|csv|xlsx|png|jpe?g)$/i.test(file.name))
      throw new WorkflowError(
        "Choose a PDF, text, CSV, XLSX, PNG or JPEG file.",
      );
    if (version !== task.version)
      throw new WorkflowError("Refresh this task before uploading.", 409);
    const id = crypto.randomUUID();
    storedKey = `${encodeURIComponent(workspaceId)}/${task.id}/${id}`;
    await saveAttachmentFile(storedKey, await file.arrayBuffer());
    const now = new Date().toISOString();
    const attachment = {
      id,
      key: storedKey,
      name: file.name.replace(/[\r\n/\\]/g, "_").slice(0, 200),
      size: file.size,
      contentType: file.type,
      uploadedBy: actor.id,
      at: now,
    };
    const next = recordEvent(
      { ...task, attachments: [...task.attachments, attachment] },
      actor.id,
      "attachment",
      `Attached ${attachment.name}.`,
      now,
    );
    await saveTask(workspaceId, next, version);
    storedKey = null;
    return json(next);
  } catch (error) {
    if (storedKey) await deleteAttachmentFile(storedKey);
    return errorResponse(error);
  }
}
export async function GET(request: Request, context: Context) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const task = await getTask(workspaceId, (await context.params).id);
    if (!canView(actor, task))
      throw new WorkflowError("You cannot access this attachment.", 403);
    const attachment = task.attachments.find(
      (item) => item.id === new URL(request.url).searchParams.get("file"),
    );
    if (!attachment) throw new WorkflowError("Attachment not found.", 404);
    const object = await readAttachmentFile(attachment.key);
    if (!object) throw new WorkflowError("Attachment not found.", 404);
    return new Response(object, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
