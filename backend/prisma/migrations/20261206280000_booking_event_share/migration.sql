-- Partage d'un événement avec le prestataire d'une réservation du catalogue.
ALTER TABLE "MarketplaceBooking" ADD COLUMN "eventShareEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MarketplaceBooking" ADD COLUMN "eventSharedAt" TIMESTAMP(3);
