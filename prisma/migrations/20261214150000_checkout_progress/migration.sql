-- Website registrations as they are filled in, step by step
CREATE TABLE "CheckoutProgress" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "customerId" TEXT,
    "inquiryId" TEXT,
    "tripId" TEXT,
    "departureId" TEXT,
    "tripName" TEXT NOT NULL DEFAULT '',
    "departureDate" TEXT NOT NULL DEFAULT '',
    "step" INTEGER NOT NULL DEFAULT 1,
    "stepLabel" TEXT NOT NULL DEFAULT '',
    "data" JSONB,
    "orderId" TEXT,
    "completedAt" TIMESTAMP(3),
    "taskId" TEXT,
    "followUpAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutProgress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CheckoutProgress_token_key" ON "CheckoutProgress"("token");
CREATE INDEX "CheckoutProgress_customerId_idx" ON "CheckoutProgress"("customerId");
CREATE INDEX "CheckoutProgress_completedAt_followUpAt_updatedAt_idx" ON "CheckoutProgress"("completedAt", "followUpAt", "updatedAt");

ALTER TABLE "CheckoutProgress" ADD CONSTRAINT "CheckoutProgress_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
