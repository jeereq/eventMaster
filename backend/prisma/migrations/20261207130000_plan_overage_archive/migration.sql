-- Rétrogradation : salles, prestations et modèles archivés (lecture seule, hors quota).
ALTER TABLE "Template" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "OrganizationRoom" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "ServiceOffering" ADD COLUMN "archivedAt" TIMESTAMP(3);
