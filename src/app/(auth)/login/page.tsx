import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = searchParams.then((sp) => (typeof sp.next === "string" ? sp.next : "/"));
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">Soul Love &amp; Earth</p>
          <h1 className="mt-2 text-2xl font-semibold text-stone-900">Sign in to the CRM</h1>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-6 shadow-sm">
          <Suspense>
            <LoginForm next={next} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
