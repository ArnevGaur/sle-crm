import { Suspense } from "react";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { formatAddress } from "@/lib/address";
import { getCompanySettings } from "@/server/settings";
import { PageHeader, Skeleton } from "@/components/ui";
import { BLANK_CAMPAIGN, CampaignForm } from "@/components/forms/campaign-form";

export const metadata: Metadata = { title: "New campaign" };

export default function NewCampaignPage() {
  return (
    <>
      <PageHeader title="New campaign" subtitle="Write the message, choose who gets it, then check the preview" />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-2xl" />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  await requireUser("campaign:manage");
  const c = await getCompanySettings();
  const company = { name: c.name, address: formatAddress(c) || null, website: c.website };
  return <CampaignForm initial={BLANK_CAMPAIGN} company={company} />;
}
