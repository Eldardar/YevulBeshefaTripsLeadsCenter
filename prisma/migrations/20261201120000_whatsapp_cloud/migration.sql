-- AlterTable
ALTER TABLE "Interaction" ADD COLUMN     "externalId" TEXT;

-- AlterTable
ALTER TABLE "OutboundMessage" ADD COLUMN     "providerId" TEXT,
ADD COLUMN     "waTemplate" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "Interaction_externalId_key" ON "Interaction"("externalId");

-- CreateIndex
CREATE INDEX "OutboundMessage_providerId_idx" ON "OutboundMessage"("providerId");

