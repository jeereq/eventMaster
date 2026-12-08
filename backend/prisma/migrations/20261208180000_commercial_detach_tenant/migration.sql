-- Les commerciaux plateforme n'appartiennent à aucune organisation.
-- La modification d'un commercial depuis l'administration pouvait lui créer un « espace »
-- (abonnement envoyé avec le formulaire) : son tableau de parrainage était alors refusé.
UPDATE "User" SET "tenantId" = NULL, "orgRole" = NULL WHERE "role" = 'COMMERCIAL' AND "tenantId" IS NOT NULL;
