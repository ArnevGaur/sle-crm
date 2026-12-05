import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time string comparison (hashing first makes the lengths equal). */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** Reads a shared secret from `Authorization: Bearer …`, an `x-lead-secret` header, or `?key=`. */
export function presentedSecret(request: Request): string {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return request.headers.get("x-lead-secret") ?? new URL(request.url).searchParams.get("key") ?? "";
}
