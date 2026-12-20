"use client";

import { useState, useTransition } from "react";
import {
  approveQuotationAction,
  deleteQuotationAction,
  markSentAction,
  recordResponseAction,
  reopenQuotationAction,
  requestChangesAction,
  reviseQuotationAction,
  submitForApprovalAction,
} from "@/server/actions/quotations";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { Alert, Button, ButtonLink, inputClass } from "@/components/ui";
import { toast } from "@/components/toast";

type Props = {
  id: string;
  code: string;
  status: QuotationStatus;
  approved: boolean;
  canEdit: boolean;
  canApprove: boolean;
  hasOrder: boolean;
  hasNextVersion: boolean;
  neverSent: boolean;
};

export function QuotationActions(p: Props) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<null | "changes" | "ACCEPTED" | "REJECTED">(null);
  const [note, setNote] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string } | void>, done?: string, key?: string) =>
    start(async () => {
      setError(null);
      setBusy(key ?? null);
      const r = await fn();
      setBusy(null);
      if (r && r.error) setError(r.error);
      else {
        setPrompt(null);
        setNote("");
        if (done) toast(done);
      }
    });

  const draft = p.status === "DRAFT" || p.status === "PENDING_APPROVAL";
  const sent = p.status === "SENT" || p.status === "VIEWED";
  const canSend = p.canEdit && draft && (p.approved || p.canApprove);

  const buttons: React.ReactNode[] = [];
  if (p.canEdit && draft) buttons.push(<ButtonLink key="edit" href={`/quotations/${p.id}/edit`} variant="secondary">Edit</ButtonLink>);
  if (p.canEdit && p.status === "DRAFT" && !p.approved && !p.canApprove)
    buttons.push(<Button key="submit" disabled={pending} loading={busy === "submit"} onClick={() => run(() => submitForApprovalAction(p.id), "Sent for approval", "submit")}>Send for approval</Button>);
  if (p.canApprove && p.status === "PENDING_APPROVAL") {
    buttons.push(<Button key="approve" disabled={pending} loading={busy === "approve"} onClick={() => run(() => approveQuotationAction(p.id), `${p.code} approved`, "approve")}>Approve</Button>);
    buttons.push(<Button key="changes" variant="secondary" disabled={pending} onClick={() => setPrompt("changes")}>Request changes</Button>);
  }
  if (canSend)
    buttons.push(
      <Button key="send" disabled={pending} loading={busy === "send"} onClick={() => run(() => markSentAction(p.id), "Marked as sent. Share the link with the customer", "send")} title="Creates the customer link and marks the quotation as sent">
        {p.approved || p.status !== "PENDING_APPROVAL" ? "Mark as sent" : "Approve & mark sent"}
      </Button>,
    );
  if (p.canEdit && sent) {
    buttons.push(<Button key="acc" disabled={pending} onClick={() => setPrompt("ACCEPTED")}>Customer accepted</Button>);
    buttons.push(<Button key="rej" variant="secondary" disabled={pending} onClick={() => setPrompt("REJECTED")}>Customer rejected</Button>);
  }
  if (p.canEdit && (p.status === "ACCEPTED" || p.status === "REJECTED") && !p.hasOrder)
    buttons.push(<Button key="reopen" variant="ghost" disabled={pending} loading={busy === "reopen"} onClick={() => run(() => reopenQuotationAction(p.id), "Response undone", "reopen")}>Undo response</Button>);
  if (p.canEdit && !draft && p.status !== "REVISED" && !p.hasOrder && !p.hasNextVersion)
    buttons.push(<Button key="revise" variant="secondary" disabled={pending} loading={busy === "revise"} onClick={() => run(() => reviseQuotationAction(p.id), undefined, "revise")}>Revise</Button>);
  if (p.canEdit && draft && p.neverSent)
    buttons.push(
      <Button
        key="del"
        variant="ghost"
        className="text-red-700 hover:bg-red-50"
        disabled={pending}
        onClick={() => confirm(`Delete draft ${p.code}?`) && run(() => deleteQuotationAction(p.id))}
      >
        Delete draft
      </Button>,
    );

  if (buttons.length === 0 && !error) return null;

  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      {p.status === "DRAFT" && !p.approved && !p.canApprove && p.canEdit && (
        <p className="text-xs text-stone-500">Management must approve this quotation before it can be sent.</p>
      )}
      <div className="flex flex-wrap gap-2">{buttons}</div>
      {prompt && (
        <form
          className="animate-pop space-y-2 rounded-lg border border-stone-900/[0.08] bg-stone-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => (prompt === "changes" ? requestChangesAction(p.id, note) : recordResponseAction(p.id, prompt, note)),
              prompt === "changes" ? "Sent back to draft" : prompt === "ACCEPTED" ? "Marked as accepted" : "Marked as rejected",
              "prompt",
            );
          }}
        >
          <label htmlFor="qa-note" className="block text-sm font-medium text-stone-700">
            {prompt === "changes" ? "What needs to change?" : prompt === "ACCEPTED" ? "Note (optional)" : "Reason (optional)"}
          </label>
          <textarea id="qa-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} required={prompt === "changes"} className={inputClass} autoFocus />
          <div className="flex gap-2">
            <Button type="submit" loading={pending}>{prompt === "changes" ? "Send back to draft" : prompt === "ACCEPTED" ? "Mark accepted" : "Mark rejected"}</Button>
            <Button type="button" variant="ghost" onClick={() => setPrompt(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Copy link / WhatsApp / email for a sent quotation. */
export function ShareQuotation({ url, code, customerName, phone, email, total }: { url: string; code: string; customerName: string; phone: string; email: string | null; total: string }) {
  const [copied, setCopied] = useState(false);
  const message = `Hi ${customerName.split(" ")[0]}, please find our quotation ${code} (${total}) here: ${url}`;
  // wa.me needs the country code: bare 10-digit numbers are Indian, 9-digit 5xxxxxxxx are UAE mobiles.
  const digits = phone.replace(/\D/g, "").replace(/^00/, "").replace(/^0+/, "");
  const intl = /^\d{10}$/.test(digits) ? `91${digits}` : /^5\d{8}$/.test(digits) ? `971${digits}` : digits;
  const wa = `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input readOnly value={url} aria-label="Customer link" className={`${inputClass} font-mono text-xs`} onFocus={(e) => e.target.select()} />
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast("Link copied");
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-lg bg-emerald-800 px-3 text-xs font-medium text-white transition-colors hover:bg-emerald-900">Send on WhatsApp</a>
        {email && (
          <a href={`mailto:${email}?subject=${encodeURIComponent(`Quotation ${code}`)}&body=${encodeURIComponent(message)}`} className="inline-flex h-8 items-center rounded-lg border border-stone-900/[0.12] bg-white px-3 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-50">
            Email
          </a>
        )}
      </div>
      <p className="text-xs text-stone-500">The customer sees the quotation and can download the PDF. Opening it marks the quotation as Viewed.</p>
    </div>
  );
}
