-- Traveler details on the customer card
ALTER TABLE "Customer" ADD COLUMN "firstNameEn" TEXT,
ADD COLUMN "lastNameEn" TEXT,
ADD COLUMN "gender" TEXT,
ADD COLUMN "citizenship" TEXT,
ADD COLUMN "passportNumber" TEXT,
ADD COLUMN "passportKey" TEXT,
ADD COLUMN "passportIssued" TIMESTAMP(3),
ADD COLUMN "passportExpires" TIMESTAMP(3),
ADD COLUMN "passportIssuePlace" TEXT,
ADD COLUMN "foodPreference" TEXT,
ADD COLUMN "medicalNotes" TEXT,
ADD COLUMN "emergencyName" TEXT,
ADD COLUMN "emergencyPhone" TEXT;

CREATE INDEX "Customer_passportKey_idx" ON "Customer"("passportKey");

-- Who books the flights
ALTER TABLE "Order" ADD COLUMN "flightBooking" TEXT;

-- Travelers on an order
CREATE TABLE "OrderTraveler" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL DEFAULT '',
    "firstNameEn" TEXT,
    "lastNameEn" TEXT,
    "gender" TEXT,
    "birthDate" TIMESTAMP(3),
    "citizenship" TEXT,
    "passportNumber" TEXT,
    "passportIssued" TIMESTAMP(3),
    "passportExpires" TIMESTAMP(3),
    "passportIssuePlace" TEXT,
    "food" TEXT,
    "medical" TEXT,
    "note" TEXT,
    "roomNo" INTEGER,
    "roomSize" TEXT,
    "roomLevel" TEXT,
    "findRoommate" BOOLEAN NOT NULL DEFAULT false,
    "flightClass" TEXT,
    "windowSeat" BOOLEAN NOT NULL DEFAULT false,
    "baggage" TEXT,
    "flightCancellation" TEXT,
    "flightMeal" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderTraveler_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrderTraveler_orderId_idx" ON "OrderTraveler"("orderId");
CREATE INDEX "OrderTraveler_customerId_idx" ON "OrderTraveler"("customerId");

ALTER TABLE "OrderTraveler" ADD CONSTRAINT "OrderTraveler_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderTraveler" ADD CONSTRAINT "OrderTraveler_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
