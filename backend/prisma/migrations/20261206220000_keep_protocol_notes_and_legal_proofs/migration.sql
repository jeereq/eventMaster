-- Supprimer un membre de l'équipe ne doit plus effacer ses notes d'accueil ni ses preuves d'acceptation des CGU.

-- GuestProtocolNote : auteur facultatif, conservé à null si le compte disparaît.
ALTER TABLE "GuestProtocolNote" DROP CONSTRAINT "GuestProtocolNote_userId_fkey";
ALTER TABLE "GuestProtocolNote" ALTER COLUMN "userId" DROP NOT NULL;
ALTER TABLE "GuestProtocolNote" ADD CONSTRAINT "GuestProtocolNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- LegalAcceptance : la preuve reste, sans lien vers le compte supprimé.
ALTER TABLE "LegalAcceptance" DROP CONSTRAINT "LegalAcceptance_userId_fkey";
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
