import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { can, type Permission } from "@/lib/permissions";

export type CurrentUser = { id: string; name: string; email: string; role: import("@/generated/prisma/enums").Role };

// Verifies the cookie AND re-checks the user in the DB, so deactivated users
// and role changes take effect immediately rather than when the token expires.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.sub },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  if (!user || !user.active) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
});

/** For pages: redirect to login if signed out, to /no-access if lacking permission. */
export async function requireUser(permission?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (permission && !can(user.role, permission)) redirect("/no-access");
  return user;
}

export class AuthError extends Error {}

/** For server actions: throw instead of redirecting so the form can show a message. */
export async function requireActionUser(permission?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Your session has expired. Please sign in again.");
  if (permission && !can(user.role, permission)) {
    throw new AuthError("You don't have permission to do that.");
  }
  return user;
}
