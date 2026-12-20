import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { parseAudience } from "@/lib/marketing";
import { countAudience } from "@/server/marketing/audience";

/** Live "N people will get this" count for the campaign form. */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "campaign:manage")) return Response.json({ error: "Not allowed" }, { status: 403 });
  const sp = request.nextUrl.searchParams;
  const channel = sp.get("channel") === "WHATSAPP" ? "WHATSAPP" : "EMAIL";
  let audience;
  try {
    audience = parseAudience(JSON.parse(sp.get("a") ?? "{}"));
  } catch {
    return Response.json({ error: "Bad audience" }, { status: 400 });
  }
  return Response.json(await countAudience(audience, channel));
}
