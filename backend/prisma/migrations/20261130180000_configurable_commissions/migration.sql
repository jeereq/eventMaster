-- Commissions billetterie / dons réglables par organisation et par événement (3 à 10 %),
-- et taux figé sur chaque commande au moment de l'achat.
ALTER TABLE "Tenant" ADD COLUMN "ticketCommissionRate" DOUBLE PRECISION;
ALTER TABLE "Tenant" ADD COLUMN "donationCommissionRate" DOUBLE PRECISION;
ALTER TABLE "Event" ADD COLUMN "ticketCommissionRate" DOUBLE PRECISION;
ALTER TABLE "Event" ADD COLUMN "donationCommissionRate" DOUBLE PRECISION;
ALTER TABLE "TicketOrder" ADD COLUMN "commissionRate" DOUBLE PRECISION;
