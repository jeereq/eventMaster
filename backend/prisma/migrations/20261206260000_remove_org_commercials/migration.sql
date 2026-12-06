-- Les commerciaux n'existent qu'au niveau de la plateforme : suppression du rôle d'organisation « COMMERCIAL ».

-- 1. Les anciens commerciaux d'organisation deviennent agents protocole.
UPDATE "User" SET "orgRole" = 'PROTOCOL' WHERE "orgRole" = 'COMMERCIAL';

-- 2. Parrainage et taux de commission propres aux organisations.
ALTER TABLE "Tenant" DROP CONSTRAINT IF EXISTS "Tenant_referredByOrgUserId_fkey";
DROP INDEX IF EXISTS "Tenant_referredByOrgUserId_idx";
ALTER TABLE "Tenant" DROP COLUMN IF EXISTS "referredByOrgUserId";
ALTER TABLE "Tenant" DROP COLUMN IF EXISTS "defaultOrgCommercialCommissionRate";
ALTER TABLE "Tenant" DROP COLUMN IF EXISTS "defaultOrgCommercialRenewalCommissionRate";

-- 3. Valeur d'énumération retirée.
ALTER TYPE "OrgRole" RENAME TO "OrgRole_old";
CREATE TYPE "OrgRole" AS ENUM ('MANAGER', 'PROTOCOL');
ALTER TABLE "User" ALTER COLUMN "orgRole" TYPE "OrgRole" USING ("orgRole"::text::"OrgRole");
DROP TYPE "OrgRole_old";

-- 4. Option de forfait « réseau commercial » retirée.
ALTER TABLE "SubscriptionPlan" DROP COLUMN IF EXISTS "commercialNetwork";
