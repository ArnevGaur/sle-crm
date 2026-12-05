import { processPendingLeads } from "@/server/leads/intake";
import { presentedSecret, safeEqual } from "@/server/leads/secrets";

// Safety net: retries leads that are waiting or failed (e.g. Meta was briefly unreachable).
// Vercel Cron calls this with "Authorization: Bearer <CRON_SECRET>" (see vercel.json).
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret || !safeEqual(presentedSecret(request), secret)) return new Response("Unauthorized", { status: 401 });
  const processed = await processPendingLeads(50);
  return Response.json({ processed });
}
