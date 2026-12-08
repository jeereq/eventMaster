-- Discussion devis / réservations.
-- Un message peut appartenir à une réservation (réservation directe, sans devis) : la demande devient facultative.
-- Type de message (texte, devis, refus, étape de réservation) et dernières lectures (messages non lus).

ALTER TABLE "MarketplaceInquiryMessage" ALTER COLUMN "inquiryId" DROP NOT NULL;
ALTER TABLE "MarketplaceInquiryMessage" ADD COLUMN "bookingId" TEXT;
ALTER TABLE "MarketplaceInquiryMessage" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'TEXT';

ALTER TABLE "MarketplaceInquiryMessage"
  ADD CONSTRAINT "MarketplaceInquiryMessage_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "MarketplaceBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "MarketplaceInquiryMessage_bookingId_createdAt_idx" ON "MarketplaceInquiryMessage"("bookingId", "createdAt");

-- Messages déjà envoyés à l'émission d'un devis ou d'un refus : on retrouve leur type.
UPDATE "MarketplaceInquiryMessage" SET "kind" = 'QUOTE' WHERE "authorRole" = 'VENDOR' AND "body" LIKE 'Devis proposé : %';
UPDATE "MarketplaceInquiryMessage" SET "kind" = 'DECLINE' WHERE "authorRole" = 'VENDOR' AND "body" LIKE 'Demande déclinée. Motif : %';

ALTER TABLE "MarketplaceInquiry" ADD COLUMN "clientReadAt" TIMESTAMP(3);
ALTER TABLE "MarketplaceInquiry" ADD COLUMN "vendorReadAt" TIMESTAMP(3);
ALTER TABLE "MarketplaceBooking" ADD COLUMN "organizerReadAt" TIMESTAMP(3);
ALTER TABLE "MarketplaceBooking" ADD COLUMN "vendorReadAt" TIMESTAMP(3);

-- Les conversations existantes sont considérées comme lues : pas de pastille « non lu » à la mise en service.
UPDATE "MarketplaceInquiry" SET "clientReadAt" = NOW(), "vendorReadAt" = NOW();
UPDATE "MarketplaceBooking" SET "organizerReadAt" = NOW(), "vendorReadAt" = NOW();
