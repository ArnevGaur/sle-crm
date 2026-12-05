"use client";

import { use, useActionState } from "react";
import { loginAction } from "@/server/actions/auth";
import { Alert, Button, Field, inputClass } from "@/components/ui";

export function LoginForm({ next }: { next: Promise<string> }) {
  const nextPath = use(next);
  const [state, action, pending] = useActionState(loginAction, {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert>{state.error}</Alert>}
      <input type="hidden" name="next" value={nextPath} />
      <Field label="Email or username" name="email">
        <input id="email" name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required defaultValue={state.values?.email} className={inputClass} />
      </Field>
      <Field label="Password" name="password">
        <input id="password" name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
