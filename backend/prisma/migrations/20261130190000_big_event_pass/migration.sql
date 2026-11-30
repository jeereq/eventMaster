-- Pass Grand événement : capacité activée par l'admin (billets hors quota mensuel) et demande de l'organisateur.
ALTER TABLE "Event" ADD COLUMN "bigEventCapacity" INTEGER;
ALTER TABLE "Event" ADD COLUMN "bigEventActivatedAt" TIMESTAMP(3);
ALTER TABLE "Event" ADD COLUMN "bigEventPassRequest" JSONB;
