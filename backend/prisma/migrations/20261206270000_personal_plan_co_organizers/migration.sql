-- Forfaits Particulier : jusqu'à 3 co-organisateurs (propriétaire compris) au lieu d'1.
UPDATE "SubscriptionPlan"
SET "maxOrgManagers" = 3
WHERE "id" IN ('PERSONAL_50', 'PERSONAL_100', 'PERSONAL_200', 'PERSONAL_PLUS')
  AND "maxOrgManagers" < 3;
