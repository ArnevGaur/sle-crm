import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatAddress } from "@/lib/address";
import { parseAudience } from "@/lib/marketing";
import { db } from "@/lib/db";
import { getCompanySettings } from "@/server/settings";
import { PageHeader, Skeleton } from "@/components/ui";
import { CampaignForm } from "@/components/forms/campaign-form";

export const metadata: Metadata = { title: "Edit campaign" };

export default function EditCampaignPage({ params }: PageProps<"/marketing/[id]/edit">) {
  return (
    <>
      <PageHeader title="Edit campaign" />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-2xl" />}>
        <Form params={params} />
      </Suspense>
    </>
  );
}

async function Form({ params }: { params: PageProps<"/marketing/[id]/edit">["params"] }) {
  await requireUser("campaign:manage");
  const { id } = await params;
  const [c, s] = await Promise.all([db.campaign.findUnique({ where: { id } }), getCompanySettings()]);
  if (!c) notFound();
  if (c.status !== "DRAFT") redirect(`/marketing/${id}`);
  return (
    <CampaignForm
      company={{ name: s.name, address: formatAddress(s) || null, website: s.website }}
      initial={{
        id: c.id,
        name: c.name,
        channel: c.channel,
        audience: parseAudience(c.audience),
        subject: c.subject ?? "",
        body: c.body,
        ctaLabel: c.ctaLabel ?? "",
        ctaUrl: c.ctaUrl ?? "",
        waTemplate: c.waTemplate ?? "",
        waLanguage: c.waLanguage ?? "",
      }}
    />
  );
}
