import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { MARKET_COOKIE } from "@/lib/markets";

const MARKET_HANDLE_PATTERN = /^[a-z0-9-]{1,32}$/;

/** Dev / Node hosting: set cookie and strip ?market= before HTML (static export uses inline script). */
export function middleware(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("market");
  const handle = raw?.trim().toLowerCase();
  if (!handle || !MARKET_HANDLE_PATTERN.test(handle)) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.searchParams.delete("market");
  const response = NextResponse.redirect(url);
  response.cookies.set(MARKET_COOKIE, handle, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon|brand|go/).*)",
  ],
};
