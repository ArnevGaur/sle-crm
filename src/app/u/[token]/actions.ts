"use server";

import { refresh } from "next/cache";
import { resubscribe, unsubscribe } from "@/server/marketing/unsubscribe";

export async function unsubscribeAction(token: string) {
  await unsubscribe(token);
  refresh();
}

export async function resubscribeAction(token: string) {
  await resubscribe(token);
  refresh();
}
