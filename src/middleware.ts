import { NextResponse, type NextRequest } from "next/server";

// UX gate only (Edge runtime cannot verify the session). The real checks are
// server-side: requireUser() in actions/routes and the session verification there.
export function middleware(req: NextRequest) {
  if (!req.cookies.get("__session")?.value) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*", "/change-password"] };
