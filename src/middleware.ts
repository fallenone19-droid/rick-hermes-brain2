import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Cyber Stage 1 middleware:
 * - Never set wildcard CORS on private Rick endpoints
 * - Block obvious secret paths from being served
 */
export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // Never serve secrets / memory via URL path tricks
  if (
    path.includes("/.env") ||
    path.includes("/.hermes/") ||
    path.endsWith(".pem") ||
    path.endsWith(".key")
  ) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const res = NextResponse.next();
  // Do not add wildcard CORS
  res.headers.delete("Access-Control-Allow-Origin");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
