import { Suspense } from "react";
import Image from "next/image";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = searchParams.then((sp) => (typeof sp.next === "string" ? sp.next : "/"));
  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="relative hidden flex-col justify-between bg-emerald-950 px-12 py-12 text-white lg:flex">
        <Image src="/sle-mark.png" alt="Soul Love & Earth" width={56} height={73} priority />
        <div className="max-w-sm">
          <p className="font-display text-[44px] leading-[48px] font-medium tracking-[-0.01em]">The world, gathered with love</p>
          <span aria-hidden className="mt-6 block h-px w-12 bg-brass-400" />
          <p className="mt-6 text-sm leading-6 text-white/60">
            Enquiries, requirement sheets and quotations for the Soul Love &amp; Earth team
          </p>
        </div>
        <p className="text-xs text-white/40">soullovenearth.in</p>
      </section>
      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <Image src="/sle-mark.png" alt="" width={40} height={52} className="mb-6 lg:hidden" />
          <h1 className="font-display text-[34px] leading-10 font-medium text-stone-900">Sign in</h1>
          <span aria-hidden className="mt-2 block h-px w-10 bg-brass-400" />
          <p className="mt-3 text-sm text-stone-500">Soul Love &amp; Earth CRM</p>
          <div className="mt-8 rounded-2xl border border-stone-900/[0.08] bg-white p-6">
            <Suspense>
              <LoginForm next={next} />
            </Suspense>
          </div>
        </div>
      </section>
    </main>
  );
}
