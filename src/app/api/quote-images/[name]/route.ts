import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getFile } from "@/lib/storage";

const NAME = /^[0-9a-f-]{36}\.(jpg|png)$/;
const notFound = () => new Response("Not found", { status: 404 });

/**
 * Serves an uploaded quotation picture. Staff need a session; the customer's
 * shared page passes ?q=<share token>, which only opens pictures on that quotation.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/quote-images/[name]">,
) {
  const { name } = await ctx.params;
  if (!NAME.test(name)) return notFound();
  const value = `upload:quote-images/${name}`;

  const token = request.nextUrl.searchParams.get("q");
  let shared = false;
  if (token) {
    if (!/^[\w-]{20,40}$/.test(token)) return notFound();
    const hit = await db.quotationItem.findFirst({
      where: {
        imageUrl: value,
        quotation: {
          shareToken: token,
          status: { notIn: ["DRAFT", "PENDING_APPROVAL"] },
        },
      },
      select: { id: true },
    });
    shared = !!hit;
  }
  if (!shared) {
    const user = await getCurrentUser();
    if (!user || !can(user.role, "quotation:view")) return notFound();
  }

  const stream = await getFile(`quote-images/${name}`);
  if (!stream) return notFound();
  return new Response(stream, {
    headers: {
      "Content-Type": name.endsWith(".png") ? "image/png" : "image/jpeg",
      // Uploads are immutable (random names), so they can be cached privately.
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
