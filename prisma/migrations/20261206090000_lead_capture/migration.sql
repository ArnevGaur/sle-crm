-- CreateEnum
CREATE TYPE "LeadProvider" AS ENUM ('META', 'WEBSITE', 'SHOPIFY', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "LeadEventStatus" AS ENUM ('PENDING', 'PROCESSING', 'CREATED', 'MERGED', 'IGNORED', 'FAILED');

-- CreateTable
CREATE TABLE "LeadEvent" (
    "id" TEXT NOT NULL,
    "provider" "LeadProvider" NOT NULL,
    "externalId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "LeadEventStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "customerId" TEXT,
    "enquiryId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeadEvent_status_receivedAt_idx" ON "LeadEvent"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "LeadEvent_receivedAt_idx" ON "LeadEvent"("receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "LeadEvent_provider_externalId_key" ON "LeadEvent"("provider", "externalId");

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
