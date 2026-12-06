-- Espace invité : codes de connexion envoyés sur le numéro de l'invité.
CREATE TABLE "GuestSpaceOtp" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestSpaceOtp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuestSpaceOtp_phone_key" ON "GuestSpaceOtp"("phone");
