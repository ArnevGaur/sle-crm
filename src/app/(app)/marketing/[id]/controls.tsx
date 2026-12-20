"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import {
  deleteCampaignAction,
  markWhatsappAction,
  requeueWhatsappAction,
  resumeEmailAction,
  sendTestEmailAction,
  sendWhatsappApiAction,
  startCampaignAction,
} from "@/server/actions/marketing";
import { Button, cx } from "@/components/ui";
import { toast } from "@/components/toast";

type Result = { error?: string; ok?: boolean; message?: string };

/** Runs an action, toasting its message or error. */
function useRun() {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const run = (key: string, fn: () => Promise<Result>, done?: string) => {
    setBusy(key);
    start(async () => {
      const res = await fn();
      setBusy(null);
      if (res?.error) toast(res.error, "error");
      else if (res?.message || done) toast(res?.message ?? done!);
    });
  };
  return { pending, busy, run };
}

export function StartButton({ id, label, disabled, confirmText }: { id: string; label: string; disabled?: boolean; confirmText: string | null }) {
  const { pending, busy, run } = useRun();
  return (
    <Button
      disabled={disabled || pending}
      loading={busy === "start"}
      onClick={() => {
        if (confirmText && !window.confirm(confirmText)) return;
        run("start", () => startCampaignAction(id));
      }}
    >
      {busy === "start" ? "Sending…" : label}
    </Button>
  );
}

export function TestEmailButton({ id }: { id: string }) {
  const { pending, busy, run } = useRun();
  return (
    <Button variant="secondary" disabled={pending} loading={busy === "test"} onClick={() => run("test", () => sendTestEmailAction(id))}>
      Send me a test
    </Button>
  );
}

export function DeleteDraftButton({ id }: { id: string }) {
  const { pending, busy, run } = useRun();
  return (
    <Button
      variant="ghost"
      className="text-red-700 hover:bg-red-50"
      disabled={pending}
      loading={busy === "delete"}
      onClick={() => {
        if (window.confirm("Delete this draft?")) run("delete", () => deleteCampaignAction(id));
      }}
    >
      Delete draft
    </Button>
  );
}

export function ResumeButtons({ id, pending: toSend, failed }: { id: string; pending: number; failed: number }) {
  const { pending, busy, run } = useRun();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {toSend > 0 && (
        <Button disabled={pending} loading={busy === "resume"} onClick={() => run("resume", () => resumeEmailAction(id))}>
          Resume sending ({toSend.toLocaleString("en-IN")} left)
        </Button>
      )}
      {failed > 0 && (
        <Button variant="secondary" disabled={pending} loading={busy === "retry"} onClick={() => run("retry", () => resumeEmailAction(id, true))}>
          Retry {failed.toLocaleString("en-IN")} failed
        </Button>
      )}
    </div>
  );
}

export function AutoWhatsappButton({ id, pending: toSend }: { id: string; pending: number }) {
  const { pending, busy, run } = useRun();
  return (
    <Button
      disabled={pending}
      loading={busy === "auto"}
      onClick={() => {
        if (window.confirm(`Send this WhatsApp template to ${toSend} people automatically? Meta charges per marketing message.`)) run("auto", () => sendWhatsappApiAction(id));
      }}
    >
      Send automatically to {toSend.toLocaleString("en-IN")}
    </Button>
  );
}

/** One person in the click-to-send queue. Opening WhatsApp marks them as sent. */
export function QueueRow({ id, name, meta, href, customerHref, canSend }: { id: string; name: string; meta: string; href: string; customerHref: string; canSend: boolean }) {
  const [state, setState] = useState<"idle" | "sent" | "skipped">("idle");
  const [, start] = useTransition();
  const mark = (outcome: "SENT" | "SKIPPED") => {
    setState(outcome === "SENT" ? "sent" : "skipped");
    start(async () => {
      const res = await markWhatsappAction(id, outcome);
      if (res.error) {
        setState("idle");
        toast(res.error, "error");
      }
    });
  };
  return (
    <li className={cx("flex flex-wrap items-center justify-between gap-3 py-3 transition-opacity", state !== "idle" && "opacity-50")}>
      <div className="min-w-0">
        <Link href={customerHref} className="text-sm font-medium text-stone-900 hover:text-emerald-800">{name}</Link>
        <p className="truncate text-xs text-stone-500">{meta}</p>
      </div>
      {state !== "idle" ? (
        <span className="text-xs text-stone-500">{state === "sent" ? "Marked as sent" : "Skipped"}</span>
      ) : canSend ? (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={() => mark("SKIPPED")}>Skip</Button>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => mark("SENT")}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-emerald-800 px-2.5 text-xs font-medium text-white transition-colors hover:bg-emerald-900"
          >
            Open WhatsApp
            <ExternalLink aria-hidden className="size-3.5" strokeWidth={1.5} />
          </a>
        </div>
      ) : null}
    </li>
  );
}

export function RequeueButton({ id }: { id: string }) {
  const { pending, run } = useRun();
  return (
    <button type="button" disabled={pending} onClick={() => run("requeue", () => requeueWhatsappAction(id), "Back in the queue")} className="text-xs text-stone-500 underline-offset-2 hover:text-stone-800 hover:underline">
      Undo
    </button>
  );
}
