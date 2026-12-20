import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getCompanySettings } from "@/server/settings";
import { PageHeader, Skeleton } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Company & quotations" };

export default function SettingsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Company & quotations" subtitle="Your business details and the defaults used on quotations." />
      <Suspense fallback={<Skeleton className="h-[700px]" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  await requireUser("settings:manage");
  return <SettingsForm settings={await getCompanySettings()} />;
}
