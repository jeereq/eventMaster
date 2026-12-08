-- Numéros FlexPay des tentatives précédentes d'une commande de billet ou d'une demande de forfait.
-- Une relance remplace le numéro courant : sans cette liste, la confirmation tardive de la
-- première tentative ne retrouvait plus la commande (client débité sans billet ni forfait).
ALTER TABLE "TicketOrder" ADD COLUMN "flexPayPreviousOrderNumbers" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "SubscriptionRequest" ADD COLUMN "flexPayPreviousOrderNumbers" TEXT[] DEFAULT ARRAY[]::TEXT[];
