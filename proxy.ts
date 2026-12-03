import { NextRequest, NextResponse } from "next/server";
import {
  accessCookieName,
  hasPreviewAccess,
  previewAccess,
} from "@/server/preview-access";
import { requestOrigin } from "@/server/origin";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/api/health") return NextResponse.next();

  const config = previewAccess();
  const publicPath =
    path === "/access" ||
    path === "/api/access" ||
    path === "/api/access/logout";
  let response: NextResponse;
  if (
    publicPath ||
    hasPreviewAccess(request.cookies.get(accessCookieName)?.value, config)
  ) {
    response = NextResponse.next();
  } else if (path.startsWith("/api/")) {
    response = NextResponse.json(
      {
        error: "Enter the preview password to continue.",
        code: "PREVIEW_ACCESS_REQUIRED",
      },
      { status: config.mode === "unavailable" ? 503 : 401 },
    );
  } else {
    response = NextResponse.redirect(
      new URL("/access", requestOrigin(request)),
    );
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static/|assets/|favicon.svg$).*)"],
};
