-- Devise imposée par événement (null = au choix du payeur) et taux figé pour les événements en dollars.
ALTER TABLE "Event" ADD COLUMN "currency" TEXT;
ALTER TABLE "Event" ADD COLUMN "currencyRateCdf" INTEGER;
