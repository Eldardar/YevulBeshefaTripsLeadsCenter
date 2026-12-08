-- Online registration settings per trip date, and the trip's consent checkboxes
ALTER TABLE "Departure" ADD COLUMN "checkout" JSONB;
ALTER TABLE "Trip" ADD COLUMN "checkoutTerms" JSONB;
