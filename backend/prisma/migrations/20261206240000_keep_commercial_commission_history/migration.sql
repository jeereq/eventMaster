-- L'historique des commissions et des versements d'un commercial n'est plus effacé avec son compte.
ALTER TABLE "CommercialCommission" DROP CONSTRAINT "CommercialCommission_commercialId_fkey";
ALTER TABLE "CommercialCommission" ADD CONSTRAINT "CommercialCommission_commercialId_fkey" FOREIGN KEY ("commercialId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CommercialPayoutTransfer" DROP CONSTRAINT "CommercialPayoutTransfer_commercialId_fkey";
ALTER TABLE "CommercialPayoutTransfer" ADD CONSTRAINT "CommercialPayoutTransfer_commercialId_fkey" FOREIGN KEY ("commercialId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
