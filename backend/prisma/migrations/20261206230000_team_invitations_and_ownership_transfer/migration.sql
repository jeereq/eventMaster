-- Invitation des membres par lien : le membre choisit lui-même son mot de passe.
ALTER TABLE "User" ADD COLUMN "invitedAt" TIMESTAMP(3);

-- Transfert de propriété confirmé par un code envoyé au propriétaire.
ALTER TABLE "Tenant" ADD COLUMN "ownershipTransferToId" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "ownershipTransferCodeHash" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "ownershipTransferExpiresAt" TIMESTAMP(3);
ALTER TABLE "Tenant" ADD COLUMN "ownershipTransferAttempts" INTEGER NOT NULL DEFAULT 0;
