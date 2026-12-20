import type { NextRequest } from "next/server";
import { unsubscribe } from "@/server/marketing/unsubscribe";

// RFC 8058 one-click unsubscribe: Gmail / Apple Mail POST here from their own Unsubscribe button.
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("t") ?? "";
  const ok = await unsubscribe(token);
  return new Response(ok ? "Unsubscribed" : "Unknown link", { status: ok ? 200 : 404 });
}
