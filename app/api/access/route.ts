import { NextResponse } from "next/server";
import { requestOrigin } from "@/server/origin";
import {
  accessCookieName,
  accessSessionSeconds,
  checkPreviewPassword,
  createAccessSession,
  LoginAttemptLimiter,
  previewAccess,
} from "@/server/preview-access";

const attempts = new LoginAttemptLimiter();

export async function POST(request: Request) {
  const origin = requestOrigin(request);
  if (request.headers.get("origin") !== origin)
    return NextResponse.json(
      { error: "This request came from a different origin." },
      { status: 403 },
    );

  const redirect = (path: string) =>
    NextResponse.redirect(new URL(path, origin), 303);
  const config = previewAccess();
  if (config.mode === "unavailable") return redirect("/access");
  if (config.mode === "open") return redirect("/");
  if (!attempts.take()) {
    const response = redirect("/access?error=rate");
    response.headers.set("Retry-After", "60");
    return response;
  }
  if (
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded") ||
    Number(request.headers.get("content-length") || 0) > 4096
  )
    return redirect("/access?error=password");

  const body = await request.text();
  const password =
    body.length <= 4096 ? new URLSearchParams(body).get("password") : null;
  if (!password || !(await checkPreviewPassword(password, config)))
    return redirect("/access?error=password");

  const response = redirect("/");
  response.cookies.set(accessCookieName, createAccessSession(config), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: accessSessionSeconds,
  });
  return response;
}
