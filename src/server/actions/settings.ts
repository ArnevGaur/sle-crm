"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { AuthError, requireActionUser } from "@/lib/auth";
import { companySettingsSchema, formToObject, invalid, type FormState } from "@/lib/validation";

export async function saveCompanySettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  try {
    await requireActionUser("settings:manage");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message, values };
    throw e;
  }
  const parsed = companySettingsSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  await db.appSetting.upsert({
    where: { key: "company" },
    create: { key: "company", value: parsed.data },
    update: { value: parsed.data },
  });
  refresh();
  return { ok: true, message: "Settings saved." };
}
