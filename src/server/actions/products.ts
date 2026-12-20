"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AuthError, requireActionUser } from "@/lib/auth";
import { formToObject, invalid, productSchema, type FormState } from "@/lib/validation";

export async function saveProductAction(productId: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  const values = formToObject(formData);
  try {
    await requireActionUser("product:manage");
  } catch (e) {
    if (e instanceof AuthError) return { error: e.message, values };
    throw e;
  }
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return invalid(parsed.error, values);
  const data = { ...parsed.data, unitPrice: parsed.data.unitPrice! }; // unitPriceAed may be null

  if (data.sku) {
    const clash = await db.product.findFirst({ where: { sku: { equals: data.sku, mode: "insensitive" }, NOT: productId ? { id: productId } : undefined }, select: { name: true } });
    if (clash) return { error: `SKU ${data.sku} is already used by ${clash.name}.`, fieldErrors: { sku: ["Already in use"] }, values };
  }
  // Only a new or renamed product must have a unique name: the Shopify catalogue
  // already has variants that share a name, and those must stay editable.
  const current = productId ? await db.product.findUnique({ where: { id: productId }, select: { name: true } }) : null;
  const renamed = !current || current.name.trim().toLowerCase() !== data.name.trim().toLowerCase();
  const clash = renamed && (await db.product.findFirst({ where: { name: { equals: data.name, mode: "insensitive" }, NOT: productId ? { id: productId } : undefined }, select: { id: true } }));
  if (clash) return { error: "A product with this name already exists.", fieldErrors: { name: ["Already exists"] }, values };

  if (productId) await db.product.update({ where: { id: productId }, data });
  else await db.product.create({ data });
  redirect("/products");
}
