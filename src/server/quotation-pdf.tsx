import "server-only";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { formatMoneyExact } from "@/lib/money";
import { formatDbDate } from "@/lib/time";
import { amountInWords, taxRows, type QuoteDoc } from "@/lib/quote-doc";
import { isShopifyImage, shopifySized, uploadName } from "@/lib/quote-image";
import { getFile } from "@/lib/storage";

// Embedded font: the built-in PDF fonts have no ₹ glyph. Listed in
// next.config.ts outputFileTracingIncludes so they ship with the function.
const FONT_DIR = path.join(process.cwd(), "src/assets/fonts");
Font.register({
  family: "Noto Sans",
  fonts: [
    { src: path.join(FONT_DIR, "NotoSans-Regular.ttf") },
    { src: path.join(FONT_DIR, "NotoSans-Bold.ttf"), fontWeight: "bold" },
  ],
});
Font.register({ family: "Cormorant", src: path.join(FONT_DIR, "CormorantGaramond-Medium.woff") });
const LOGO = path.join(process.cwd(), "src/assets/brand/sle-mark.png");
Font.registerHyphenationCallback((word) => [word]);

const green = "#2a4842";
const brass = "#d4a843";
const muted = "#5e554a";
const quiet = "#7b7266";
const line = "#e4ddd0";

const s = StyleSheet.create({
  page: { fontFamily: "Noto Sans", fontSize: 9, color: "#1f1b16", paddingTop: 36, paddingBottom: 48, paddingHorizontal: 40 },
  row: { flexDirection: "row" },
  header: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: line, paddingBottom: 14 },
  coName: { fontFamily: "Cormorant", fontSize: 20, color: green, marginBottom: 2 },
  docTitle: { fontFamily: "Cormorant", fontSize: 15 },
  rule: { width: 24, height: 0.75, backgroundColor: brass, marginTop: 3, marginBottom: 5 },
  muted: { color: muted },
  label: { fontSize: 8, color: quiet },
  code: { fontSize: 12, fontWeight: "bold" },
  th: { fontSize: 8, color: quiet, paddingVertical: 5, paddingHorizontal: 4 },
  td: { paddingVertical: 6, paddingHorizontal: 4 },
  right: { textAlign: "right" },
  tableHead: { flexDirection: "row", backgroundColor: "#f6f2eb", borderTopWidth: 1, borderBottomWidth: 1, borderColor: line, marginTop: 14 },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#efe9df" },
  totals: { width: 210, marginLeft: "auto" },
  totalLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  grand: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#d3cab9", marginTop: 4, paddingTop: 5, fontSize: 11, fontWeight: "bold" },
  footer: { position: "absolute", bottom: 22, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#aba190" },
});

const col = { n: { width: "4%" }, desc: { width: "37%" }, qty: { width: "7%" }, rate: { width: "15%" }, disc: { width: "14%" }, gst: { width: "7%" }, amt: { width: "16%" } } as const;

type PdfImage = { data: Buffer; format: "png" | "jpg" };

function QuotationPdf({ doc, images }: { doc: QuoteDoc; images: (PdfImage | null)[] }) {
  const co = doc.company;
  const coAddress = co.address;
  const money = (v: number) => formatMoneyExact(v, doc.currency);
  const taxCol = doc.taxMode === "vat" ? "VAT" : "GST";
  const hasDiscount = doc.items.some((i) => i.discount > 0);
  const descWidth = hasDiscount ? col.desc : { width: "51%" };
  return (
    <Document title={`Quotation ${doc.code}`} author={co.name} creator="SLE CRM">
      <Page size="A4" style={s.page}>
        <View style={s.header}>
          <View style={{ flexDirection: "row", maxWidth: 330 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
            <Image src={LOGO} style={{ width: 30, height: 39, marginRight: 10 }} />
            <View style={{ maxWidth: 290 }}>
            <Text style={s.coName}>{co.name}</Text>
            {coAddress ? <Text style={s.muted}>{coAddress}</Text> : null}
            <Text style={s.muted}>{co.contact}</Text>
            {co.taxId ? <Text style={s.muted}>{doc.taxIdLabel}: {co.taxId}</Text> : null}
            </View>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={s.docTitle}>Quotation</Text>
            <View style={s.rule} />
            <Text style={s.code}>{doc.code}</Text>
            <Text style={s.muted}>Date: {formatDbDate(doc.issuedOn)}</Text>
            {doc.validUntil ? <Text style={s.muted}>Valid until: {formatDbDate(doc.validUntil)}</Text> : null}
          </View>
        </View>

        <View style={{ marginTop: 14 }}>
          <Text style={s.label}>Quotation for</Text>
          <Text style={{ fontWeight: "bold", marginTop: 2 }}>{doc.customer.businessName ?? doc.customer.name}</Text>
          {doc.customer.businessName ? <Text>Attn: {doc.customer.name}</Text> : null}
          {doc.customer.address ? <Text style={s.muted}>{doc.customer.address}</Text> : null}
          <Text style={s.muted}>{[doc.customer.phone, doc.customer.email].filter(Boolean).join("  ·  ")}</Text>
          {doc.customer.gstin ? <Text style={s.muted}>{doc.taxIdLabel}: {doc.customer.gstin}</Text> : null}
        </View>

        <View style={s.tableHead} fixed>
          <Text style={[s.th, col.n]}>#</Text>
          <Text style={[s.th, descWidth]}>Description</Text>
          <Text style={[s.th, col.qty, s.right]}>Qty</Text>
          <Text style={[s.th, col.rate, s.right]}>Rate</Text>
          {hasDiscount ? <Text style={[s.th, col.disc, s.right]}>Discount</Text> : null}
          <Text style={[s.th, col.gst, s.right]}>{taxCol}</Text>
          <Text style={[s.th, col.amt, s.right]}>Amount</Text>
        </View>
        {doc.items.map((i, n) => (
          <View key={n} style={s.tableRow} wrap={false}>
            <Text style={[s.td, col.n, s.muted]}>{n + 1}</Text>
            <View style={[s.td, descWidth, { flexDirection: "row", gap: 6 }]}>
              {images[n] ? (
                // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt
                <Image src={images[n]!} style={{ width: 42, height: 42, objectFit: "cover", borderRadius: 3 }} />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text>{i.description}</Text>
                {i.sku ? <Text style={[s.muted, { fontSize: 7.5 }]}>SKU {i.sku}</Text> : null}
              </View>
            </View>
            <Text style={[s.td, col.qty, s.right]}>{i.quantity}</Text>
            <Text style={[s.td, col.rate, s.right]}>{money(i.unitPrice)}</Text>
            {hasDiscount ? <Text style={[s.td, col.disc, s.right]}>{i.discount ? `− ${money(i.discount)}` : "—"}</Text> : null}
            <Text style={[s.td, col.gst, s.right]}>{i.taxRatePct}%</Text>
            <Text style={[s.td, col.amt, s.right, { fontWeight: "bold" }]}>{money(i.total)}</Text>
          </View>
        ))}

        <View style={[s.row, { marginTop: 10 }]} wrap={false}>
          <Text style={{ width: 250, fontSize: 8, color: muted }}>{amountInWords(doc.grandTotal, doc.currency)}</Text>
          <View style={s.totals}>
            <Total label="Subtotal" value={money(doc.subtotal)} />
            {doc.discountTotal > 0 ? <Total label="Discount" value={`− ${money(doc.discountTotal)}`} /> : null}
            {taxRows(doc).map((r) => <Total key={r.label} label={r.label} value={money(r.amount)} />)}
            {doc.shipping > 0 ? <Total label="Shipping" value={money(doc.shipping)} /> : null}
            <View style={s.grand}>
              <Text>Total</Text>
              <Text>{money(doc.grandTotal)}</Text>
            </View>
          </View>
        </View>

        {doc.notes ? <Block title="Notes" text={doc.notes} /> : null}
        {doc.terms || co.bankDetails ? (
          <View style={[s.row, { marginTop: 18, gap: 20 }]} wrap={false}>
            {doc.terms ? <Block title="Terms & conditions" text={doc.terms} flex /> : null}
            {co.bankDetails ? <Block title="Payment details" text={co.bankDetails} flex /> : null}
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>{co.name} · Quotation {doc.code}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.totalLine}>
      <Text style={s.muted}>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

function Block({ title, text, flex }: { title: string; text: string; flex?: boolean }) {
  return (
    <View style={flex ? { flex: 1 } : { marginTop: 18 }}>
      <Text style={s.label}>{title}</Text>
      <Text style={{ marginTop: 3, fontSize: 8, color: muted, lineHeight: 1.4 }}>{text}</Text>
    </View>
  );
}

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

function sniff(b: Buffer): PdfImage | null {
  if (b[0] === 0xff && b[1] === 0xd8) return { data: b, format: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { data: b, format: "png" };
  return null; // e.g. WebP, which the PDF renderer can't embed
}

/** Fetches a line picture for the PDF; any failure just leaves the line without one. */
async function loadImage(value: string | null): Promise<PdfImage | null> {
  if (!value) return null;
  try {
    if (isShopifyImage(value)) {
      const res = await fetch(shopifySized(value, 300), { signal: AbortSignal.timeout(6000), redirect: "error" });
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) return null;
      const b = Buffer.from(await res.arrayBuffer());
      return b.length > MAX_IMAGE_BYTES ? null : sniff(b);
    }
    const name = uploadName(value);
    if (!name) return null;
    const stream = await getFile(`quote-images/${name}`);
    if (!stream) return null;
    return sniff(Buffer.from(await new Response(stream).arrayBuffer()));
  } catch (e) {
    console.error("[quotation pdf] picture skipped:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function renderQuotationPdf(doc: QuoteDoc): Promise<Buffer> {
  const images = await Promise.all(doc.items.map((i) => loadImage(i.image)));
  return renderToBuffer(<QuotationPdf doc={doc} images={images} />);
}

/** Response for a PDF download, with a safe file name. */
export function pdfResponse(pdf: Buffer, code: string, download: boolean) {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Quotation-${code.replace(/[^\w-]/g, "")}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
