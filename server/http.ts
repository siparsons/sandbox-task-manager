import { z } from "zod";
import { cookies } from "next/headers";
import { people } from "../data/demo";
import { WorkflowError } from "../domain/workflow";
import { ensureWorkspace } from "./repository";

export async function requestContext(request: Request) {
  if (request.method !== "GET") {
    const origin = request.headers.get("origin");
    if (origin && origin !== requestOrigin(request))
      throw new WorkflowError(
        "This request came from a different origin.",
        403,
      );
  }
  const actor =
    people.find((person) => person.id === request.headers.get("x-demo-user")) ??
    people[0];
  const workspaceId = await anonymousWorkspace(request);
  await ensureWorkspace(workspaceId);
  return { workspaceId, actor };
}

function requestOrigin(request: Request): string {
  // Render terminates TLS before forwarding requests to the Node server.
  // RENDER_EXTERNAL_URL is supplied by Render, never by a visitor's headers.
  return (
    process.env.APP_ORIGIN ||
    process.env.RENDER_EXTERNAL_URL ||
    new URL(request.url).origin
  );
}

async function anonymousWorkspace(request: Request): Promise<string> {
  const jar = await cookies();
  let token = jar.get("hp-demo-session")?.value;
  if (
    !token ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      token,
    )
  ) {
    if (
      request.method !== "GET" ||
      new URL(request.url).pathname !== "/api/bootstrap"
    ) {
      throw new WorkflowError(
        "Reload the workspace to start your demo session.",
        401,
      );
    }
    token = crypto.randomUUID();
    jar.set("hp-demo-session", token, {
      httpOnly: true,
      secure: requestOrigin(request).startsWith("https://"),
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }
  // Storage identifiers can appear in attachment metadata. Never expose the
  // session credential as a workspace identifier.
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return `demo_${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export function errorResponse(error: unknown): Response {
  if (error instanceof WorkflowError)
    return json({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return json(
      {
        error: error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; "),
      },
      400,
    );
  console.error(
    "Workspace request failed",
    error instanceof Error ? error.message : "Unknown error",
  );
  return json(
    { error: "The request could not be completed. Please try again." },
    500,
  );
}
