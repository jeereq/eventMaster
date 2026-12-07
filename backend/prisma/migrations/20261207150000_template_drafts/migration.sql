-- Modèles d'invitation en brouillon (hors quota de modèles utilisables)
ALTER TABLE "Template" ADD COLUMN IF NOT EXISTS "isDraft" BOOLEAN NOT NULL DEFAULT false;

-- Limite de brouillons par forfait (null = valeur par défaut du code)
ALTER TABLE "SubscriptionPlan" ADD COLUMN IF NOT EXISTS "maxTemplateDrafts" INTEGER;

CREATE INDEX IF NOT EXISTS "Template_tenantId_isDraft_idx" ON "Template"("tenantId", "isDraft");
