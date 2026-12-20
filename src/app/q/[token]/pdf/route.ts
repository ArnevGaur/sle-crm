import type { NextRequest } from "next/server";
import { after } from "next/server";
import { pdfResponse, renderQuotationPdf } from "@/server/quotation-pdf";
import { isCustomerVisit, quotationByToken, recordCustomerView } from "@/server/quotation-share";

/** Customer-facing PDF (no sign-in; the unguessable token is the access key). */
export async function GET(request: NextRequest, ctx: RouteContext<"/q/[token]/pdf">) {
  const found = await quotationByToken((await ctx.params).token);
  if (!found) return new Response("This quotation link is no longer available.", { status: 404 });
  if (await isCustomerVisit()) after(() => recordCustomerView(found.q.id).catch((e) => console.error("[quote view]", e)));
  const pdf = await renderQuotationPdf(found.doc);
  return pdfResponse(pdf, found.q.code, request.nextUrl.searchParams.get("download") === "1");
}
