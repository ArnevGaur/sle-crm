"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { Role } from "@/generated/prisma/enums";
import { createUserAction, updateUserAction } from "@/server/actions/users";
import { ROLE_LABELS, options } from "@/lib/labels";
import type { FormState } from "@/lib/validation";
import { Alert, Badge, Button, Field, inputClass } from "@/components/ui";

export function CreateUserForm() {
  const [state, action, pending] = useActionState(createUserAction, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  const err = (n: string) => state.fieldErrors?.[n];
  return (
    <form ref={ref} action={action} className="space-y-3">
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && <Alert tone="success">{state.message}</Alert>}
      <Field label="Name" name="new-name" error={err("name")} required>
        <input id="new-name" name="name" required defaultValue={state.ok ? "" : state.values?.name} className={inputClass} />
      </Field>
      <Field label="Email" name="new-email" error={err("email")} required>
        <input id="new-email" name="email" type="email" required defaultValue={state.ok ? "" : state.values?.email} className={inputClass} />
      </Field>
      <Field label="Role" name="new-role" required>
        <select id="new-role" name="role" defaultValue={state.ok ? "SALES" : (state.values?.role ?? "SALES")} className={inputClass}>
          {options(ROLE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Field>
      <Field label="Temporary password" name="new-password" error={err("password")} required hint="At least 10 characters. Share it privately.">
        <input id="new-password" name="password" type="password" autoComplete="new-password" required minLength={10} className={inputClass} />
      </Field>
      <Button type="submit" disabled={pending} className="w-full">{pending ? "Adding…" : "Add user"}</Button>
    </form>
  );
}

type UserView = { id: string; name: string; email: string; role: Role; active: boolean; createdAt: string };

export function UserRow({ user, isMe }: { user: UserView; isMe: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const result = await updateUserAction(prev, formData);
    if (result.ok) setEditing(false);
    return result;
  }, {});

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-stone-900">
            {user.name} {isMe && <span className="text-xs font-normal text-stone-500">(you)</span>}
          </p>
          <p className="text-xs text-stone-500">{user.email} · added {user.createdAt}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="bg-stone-100 text-stone-700 ring-stone-200">{ROLE_LABELS[user.role]}</Badge>
          {!user.active && <Badge className="bg-red-50 text-red-700 ring-red-200">Deactivated</Badge>}
          <button type="button" onClick={() => setEditing((e) => !e)} className="text-xs font-medium text-emerald-800 hover:underline">
            {editing ? "Close" : "Edit"}
          </button>
        </div>
      </div>
      {state.ok && !editing && <p role="status" className="mt-1 text-xs text-emerald-700">{state.message}</p>}
      {editing && (
        <form action={action} className="mt-3 grid grid-cols-1 gap-3 rounded-lg bg-stone-50 p-3 sm:grid-cols-3">
          <input type="hidden" name="userId" value={user.id} />
          {state.error && <div className="sm:col-span-3"><Alert>{state.error}</Alert></div>}
          <Field label="Role" name={`role-${user.id}`}>
            <select id={`role-${user.id}`} name="role" defaultValue={user.role} disabled={isMe} className={inputClass}>
              {options(ROLE_LABELS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {isMe && <input type="hidden" name="role" value={user.role} />}
          </Field>
          <Field label="Reset password" name={`pw-${user.id}`} hint="Leave blank to keep">
            <input id={`pw-${user.id}`} name="password" type="password" autoComplete="new-password" minLength={10} className={inputClass} />
          </Field>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-sm text-stone-700">
              {isMe ? <input type="hidden" name="active" value="on" /> : null}
              <input type="checkbox" name={isMe ? undefined : "active"} defaultChecked={user.active} disabled={isMe} className="size-4 accent-emerald-800" />
              Active
            </label>
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      )}
    </li>
  );
}
