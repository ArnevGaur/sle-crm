import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { buildQuoteDoc } from "@/lib/quote-doc";
import { getCompanySettings } from "@/server/settings";
import { pdfResponse, renderQuotationPdf } from "@/server/quotation-pdf";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/quotations/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "quotation:view")) return new Response("Not found", { status: 404 });
  const { id } = await ctx.params;
  const q = await db.quotation.findUnique({
    where: { id },
    include: { customer: true, items: { orderBy: { sortOrder: "asc" }, include: { product: { select: { sku: true } } } } },
  });
  if (!q) return new Response("Not found", { status: 404 });
  const pdf = await renderQuotationPdf(buildQuoteDoc(q, await getCompanySettings()));
  return pdfResponse(pdf, q.code, request.nextUrl.searchParams.get("download") === "1");
}
