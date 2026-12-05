"use server";

import bcrypt from "bcryptjs";
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { AuthError, requireActionUser } from "@/lib/auth";
import { formToObject, invalid, userCreateSchema, userUpdateSchema, type FormState } from "@/lib/validation";

export async function createUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  delete values.password; // never echo passwords back to the browser
  try {
    await requireActionUser("user:manage");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message, values };
    throw e;
  }
  const parsed = userCreateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return invalid(parsed.error, values);
  const { name, email, role, password } = parsed.data;

  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    return { error: "A user with this email already exists.", fieldErrors: { email: ["Already in use"] }, values };
  }
  await db.user.create({ data: { name, email, role, passwordHash: await bcrypt.hash(password, 10) } });
  refresh();
  return { ok: true, message: `${name} can now sign in.` };
}

export async function updateUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let me;
  try {
    me = await requireActionUser("user:manage");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message };
    throw e;
  }
  const parsed = userUpdateSchema.safeParse(formToObject(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const { userId, role, active, password } = parsed.data;

  if (userId === me.id && (role !== "ADMIN" || !active)) {
    return { error: "You can't remove your own admin access or deactivate yourself." };
  }
  await db.user.update({
    where: { id: userId },
    data: { role, active, ...(password ? { passwordHash: await bcrypt.hash(password, 10) } : {}) },
  });
  refresh();
  return { ok: true, message: password ? "Saved, and password reset." : "Saved." };
}
