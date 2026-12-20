import { Suspense } from "react";
import Image from "next/image";
import type { Metadata } from "next";
import { customerByMarketingToken } from "@/server/marketing/unsubscribe";
import { firstName } from "@/lib/marketing";
import { resubscribeAction, unsubscribeAction } from "./actions";

export const metadata: Metadata = { title: "Email preferences", robots: { index: false } };

// Linked from the footer of every campaign email. Opening the page changes nothing
// (mail scanners open links); the customer confirms with the button.
export default function UnsubscribePage({ params }: PageProps<"/u/[token]">) {
  return (
    <main className="flex min-h-screen items-start justify-center bg-[#f7f4ee] px-4 pt-16 pb-12 sm:pt-[20vh]">
      <div className="w-full max-w-md">
        <Image src="/sle-mark.png" alt="Soul Love & Earth" width={32} height={42} className="mb-6" />
        <div className="animate-rise rounded-2xl border border-stone-900/[0.08] bg-white p-8">
          <Suspense fallback={<div className="h-28" />}>
            <Preferences params={params} />
          </Suspense>
        </div>
        <p className="mt-4 text-xs text-stone-500">Soul Love &amp; Earth · soullovenearth.in</p>
      </div>
    </main>
  );
}

async function Preferences({ params }: { params: PageProps<"/u/[token]">["params"] }) {
  const { token } = await params;
  const c = await customerByMarketingToken(token);
  const button = "mt-6 inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium transition-colors";

  if (!c) {
    return (
      <>
        <h1 className="font-display text-[28px] leading-9 font-medium text-stone-900">This link isn&apos;t valid</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">
          It may be from a test email or have been copied incompletely. Reply to any of our emails and we&apos;ll take you off the list.
        </p>
      </>
    );
  }
  if (c.emailUnsubscribedAt) {
    return (
      <>
        <h1 className="font-display text-[28px] leading-9 font-medium text-stone-900">You&apos;re unsubscribed</h1>
        <span aria-hidden className="mt-2 block h-px w-10 bg-brass-400" />
        <p className="mt-4 text-sm leading-6 text-stone-600">
          We won&apos;t send updates to {c.email} any more. Replies about orders and quotations still reach you as usual.
        </p>
        <form action={resubscribeAction.bind(null, token)}>
          <button className={`${button} border border-stone-900/[0.14] bg-white text-stone-800 hover:bg-stone-50`}>Subscribe again</button>
        </form>
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-[28px] leading-9 font-medium text-stone-900">Unsubscribe, {firstName(c.name)}?</h1>
      <span aria-hidden className="mt-2 block h-px w-10 bg-brass-400" />
      <p className="mt-4 text-sm leading-6 text-stone-600">
        You&apos;ll stop getting updates and invites from Soul Love &amp; Earth at {c.email}.
      </p>
      <form action={unsubscribeAction.bind(null, token)}>
        <button className={`${button} bg-emerald-800 text-white hover:bg-emerald-900`}>Unsubscribe</button>
      </form>
    </>
  );
}
