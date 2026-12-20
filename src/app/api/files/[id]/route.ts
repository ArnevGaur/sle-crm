import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { UPLOAD_TYPES, getFile } from "@/lib/storage";

/** Streams a stored file to a signed-in user. Files are never publicly addressable. */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/files/[id]">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "requirement:view")) return new Response("Not found", { status: 404 });

  const { id } = await ctx.params;
  const att = await db.attachment.findUnique({ where: { id }, select: { storageKey: true, fileName: true, mimeType: true, sizeBytes: true } });
  if (!att) return new Response("Not found", { status: 404 });

  const stream = await getFile(att.storageKey);
  if (!stream) return new Response("Not found", { status: 404 });

  const inline = UPLOAD_TYPES[att.mimeType]?.inline && request.nextUrl.searchParams.get("download") !== "1";
  const encoded = encodeURIComponent(att.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const ascii = att.fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return new Response(stream, {
    headers: {
      "Content-Type": inline ? att.mimeType : "application/octet-stream",
      "Content-Length": String(att.sizeBytes),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      // Images get a locked-down sandbox; PDFs need the browser's viewer, which a sandbox blocks.
      ...(att.mimeType.startsWith("image/") ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
    },
  });
}
