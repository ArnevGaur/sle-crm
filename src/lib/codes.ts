import "server-only";
import type { Tx } from "@/lib/db";

const PREFIX = {
  customer: "SLE-C-",
  enquiry: "ENQ-",
  requirement: "REQ-",
  quotation: "QTN-",
  order: "ORD-",
  campaign: "CMP-",
} as const;

/**
 * Allocates the next human-readable ID (e.g. SLE-C-00042). Must run inside the
 * transaction that creates the record: the row lock on Counter serialises
 * concurrent creators, and a rolled-back create releases the number.
 */
export async function nextCode(tx: Tx, kind: keyof typeof PREFIX): Promise<string> {
  const row = await tx.counter.upsert({
    where: { key: kind },
    create: { key: kind, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${PREFIX[kind]}${String(row.value).padStart(5, "0")}`;
}
