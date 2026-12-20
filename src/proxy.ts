import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// Optimistic gate: bounce signed-out visitors to /login before rendering anything.
// Real authorisation still happens in every page (requireUser) and server action (requireActionUser).
export async function proxy(request: NextRequest) {
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  if (pathname === "/login") {
    return session ? NextResponse.redirect(new URL("/", request.url)) : NextResponse.next();
  }
  if (!session) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // api/hooks/* are webhook endpoints called by Meta / websites / cron; each checks its own signature or secret.
  // q/* are customer-facing quotation links, protected by an unguessable token.
  // u/* are email unsubscribe pages, keyed by each customer's random marketing token.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/hooks/|q/|u/|.*\\.(?:png|jpg|jpeg|svg|ico|webp)$).*)"],
};
