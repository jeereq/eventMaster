-- Annulation des réservations confirmées (barème) et litiges marketplace.
ALTER TABLE "MarketplaceBooking"
  ADD COLUMN "cancelledBy" TEXT,
  ADD COLUMN "refundDueFc" INTEGER,
  ADD COLUMN "refundedAt" TIMESTAMP(3),
  ADD COLUMN "refundedBy" TEXT,
  ADD COLUMN "disputeStatus" TEXT,
  ADD COLUMN "disputeReason" TEXT,
  ADD COLUMN "disputeOpenedAt" TIMESTAMP(3),
  ADD COLUMN "disputeOpenedBy" TEXT,
  ADD COLUMN "disputeResolvedAt" TIMESTAMP(3),
  ADD COLUMN "disputeResolution" TEXT;

CREATE INDEX "MarketplaceBooking_disputeStatus_idx" ON "MarketplaceBooking"("disputeStatus");
