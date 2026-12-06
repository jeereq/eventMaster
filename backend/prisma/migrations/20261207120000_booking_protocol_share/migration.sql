-- Le protocole de la salle réservée peut scanner les invités d'un événement partagé.
ALTER TABLE "MarketplaceBooking" ADD COLUMN "eventProtocolShareEnabled" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "MarketplaceBooking_eventId_vendorTenantId_idx" ON "MarketplaceBooking"("eventId", "vendorTenantId");
