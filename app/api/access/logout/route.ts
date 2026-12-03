import { NextResponse } from "next/server";
import { accessCookieName } from "@/server/preview-access";
import { requestOrigin } from "@/server/origin";

export async function POST(request: Request) {
  const origin = requestOrigin(request);
  if (request.headers.get("origin") !== origin)
    return NextResponse.json(
      { error: "This request came from a different origin." },
      { status: 403 },
    );
  const response = NextResponse.redirect(new URL("/access", origin), 303);
  response.cookies.set(accessCookieName, "", {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
