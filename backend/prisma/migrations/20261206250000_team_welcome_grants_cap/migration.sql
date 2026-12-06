-- Plafond des jetons IA de bienvenue offerts aux membres d'équipe, par organisation.
ALTER TABLE "Tenant" ADD COLUMN "teamWelcomeGrantsCount" INTEGER NOT NULL DEFAULT 0;

-- Reprise : membres d'équipe déjà crédités.
UPDATE "Tenant" t
SET "teamWelcomeGrantsCount" = sub.n
FROM (
  SELECT u."tenantId" AS tenant_id, COUNT(*)::int AS n
  FROM "AiTokenLedger" l
  JOIN "User" u ON u."id" = l."userId"
  WHERE l."action" = 'grant'
    AND (l."relatedId" LIKE 'welcome\_protocol\_%' OR l."relatedId" LIKE 'welcome\_manager\_%')
    AND u."tenantId" IS NOT NULL
  GROUP BY u."tenantId"
) sub
WHERE t."id" = sub.tenant_id;
