import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { prisma } from '../db';
import { getPlanLimitsForTenant, getPlansConfiguration } from '../config/plansConfig';
import {
  activeQuotaRefusal,
  draftQuotaRefusal,
  featureRefusal,
  hasRoomFor,
  parseDraftFlag,
  type TemplatePlanRefusal,
} from '../services/templateDraftPolicy';
import { assertPlanFeature, PlanFeatureError } from '../services/planFeaturesService';
import { ensureMandatoryRsvpFieldsOnContent } from '../utils/mandatoryRsvpFields';
import { applyInvitationIdentityToContent } from '../utils/invitationIdentity';
import { composeInvitationTemplateAi } from '../services/invitationTemplateAiService';
import { parseInvitationStructuredBrief } from '../services/invitationStructuredBrief';
import {
  consumeAiSimulationCredit,
  requireAiSimulationCredit,
  isUnlimitedAiTokenUser,
  clampInvitationTokenCost,
} from '../services/aiSimulationWalletService';
import { resolveInvitationComposeTokenCost } from '../services/invitationComposeTokenCost';
import {
  saveAiTemplateComposeRun,
  listAiTemplateComposeRuns,
  getAiTemplateComposeRun,
  claimDeviceTemplateComposeRuns,
  type AiTemplateComposeSource,
} from '../services/aiTemplateComposeHistoryService';
import { uploadDataUrl } from '../services/cloudinaryService';
import { getTemplateUploadFolder } from '../config/cloudinaryConfig';
import { protocolCreativeDeniedMessage } from '../services/permissionsService';
import { hasCommercialPermission, loadPlatformSettings } from '../services/platformSettingsService';
import {
  createStudioJob,
  runStudioJob,
  completeStudioJob,
  failStudioJob,
} from '../services/studioJobService';
import { notifyUsers } from '../services/platformNotificationService';
import { PLATFORM_NOTIFICATION_TYPE } from '../config/platformNotificationTypes';

function canManagePlatformTemplates(user?: { id?: string; role?: string }): boolean {
  if (!user) return false;
  if (user.role === 'SUPER_ADMIN') return true;
  if (user.role === 'COMMERCIAL' && user.id && hasCommercialPermission(user.id, 'canManageTemplates')) {
    return true;
  }
  return false;
}

async function persistTemplateCompose(
  opts: {
    userId?: string | null;
    deviceId?: string | null;
    source: AiTemplateComposeSource;
    prompt?: string | null;
    referenceUrls?: string[];
    content: { global?: Record<string, unknown>; elements?: unknown[] };
    stage?: Record<string, unknown> | null;
  },
) {
  try {
    const saved = await saveAiTemplateComposeRun(opts);
    return saved?.id || null;
  } catch (err) {
    console.error('[AiTemplateCompose] persist:', err);
    return null;
  }
}

function isCustomTemplateContent(content: unknown): boolean {
  if (!content || typeof content !== 'object') return false;
  const c = content as Record<string, unknown>;
  return (
    c.customDesign === true ||
    (Array.isArray(c.layers) && c.layers.length > 0) ||
    (Array.isArray(c.elements) && c.elements.length > 0)
  );
}

function getMockupImportFlags(content: unknown): { importedFromMockup: boolean; importedWithOcr: boolean } {
  if (!content || typeof content !== 'object') {
    return { importedFromMockup: false, importedWithOcr: false };
  }
  const global = (content as Record<string, unknown>).global;
  if (!global || typeof global !== 'object') {
    return { importedFromMockup: false, importedWithOcr: false };
  }
  const g = global as Record<string, unknown>;
  return {
    importedFromMockup: g.importedFromMockup === true,
    importedWithOcr: g.importedWithOcr === true,
  };
}

/** Forfait, limites et compteurs (utilisables / brouillons) d'une organisation. */
async function loadTemplatePlanContext(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: true, accountKind: true, pendingPlan: true },
  });
  if (!tenant) return null;
  const [templates, templateDrafts] = await Promise.all([
    prisma.template.count({ where: { tenantId, archivedAt: null, isDraft: false } }),
    prisma.template.count({ where: { tenantId, archivedAt: null, isDraft: true } }),
  ]);
  return {
    planKey: tenant.plan as string,
    accountKind: tenant.accountKind as string | null,
    limits: getPlanLimitsForTenant(tenant.plan, tenant.accountKind, tenant.pendingPlan),
    usage: { templates, templateDrafts },
    plans: getPlansConfiguration(),
  };
}

type TemplatePlanContext = NonNullable<Awaited<ReturnType<typeof loadTemplatePlanContext>>>;

/** Le contenu demande-t-il une option absente du forfait pour être publié ? */
function templateContentRefusal(
  ctx: TemplatePlanContext,
  content: unknown,
  canSaveAsDraft: boolean,
): TemplatePlanRefusal | null {
  const flags = getMockupImportFlags(content);
  const needs: Array<'customTemplates' | 'mockupOcr'> = [];
  if (flags.importedFromMockup || isCustomTemplateContent(content)) needs.push('customTemplates');
  if (flags.importedWithOcr) needs.push('mockupOcr');
  const missing = needs.find((feature) => !ctx.limits[feature]);
  if (!missing) return null;
  return featureRefusal({ ...ctx, feature: missing, canSaveAsDraft });
}

/**
 * Contrôles de forfait pour enregistrer un modèle d'organisation :
 * - brouillon : seule la limite de brouillons s'applique (pas d'option requise) ;
 * - modèle utilisable : quota de modèles utilisables + options du contenu.
 * `wasDraft` : état actuel du modèle (undefined pour une création).
 */
function templateSaveRefusal(
  ctx: TemplatePlanContext,
  opts: { asDraft: boolean; wasDraft?: boolean; content?: unknown; checkContent: boolean },
): TemplatePlanRefusal | null {
  const { asDraft, wasDraft } = opts;
  if (asDraft) {
    // Rester brouillon ne consomme pas de nouvelle place.
    if (wasDraft === true) return null;
    return draftQuotaRefusal(ctx);
  }
  const publishingDraft = wasDraft === true;
  if (wasDraft !== false) {
    const quota = activeQuotaRefusal({ ...ctx, publishingDraft });
    if (quota) return quota;
  }
  if (opts.checkContent || publishingDraft) {
    const canKeepDraft = publishingDraft || hasRoomFor(ctx.usage.templateDrafts, ctx.limits.maxTemplateDrafts);
    return templateContentRefusal(ctx, opts.content, canKeepDraft);
  }
  return null;
}

// Get all templates (for the tenant, or all templates if Super Admin / Commercial délégué)
export async function getTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    
    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    const templates = await prisma.template.findMany({
      where: isSuperAdmin
        ? {}
        : {
            // Les brouillons de la bibliothèque EventMaster restent invisibles pour les organisations.
            OR: [{ tenantId }, { tenantId: null, isDraft: false }],
          },
      include: {
        tenant: {
          select: {
            name: true,
          },
        },
      },
      orderBy: [{ tenantId: 'asc' }, { createdAt: 'desc' }],
    });

    const annotated = templates.map((t) => {
      const isGlobal = t.tenantId === null;
      const isOwned = Boolean(tenantId && t.tenantId === tenantId);
      return {
        ...t,
        content: ensureMandatoryRsvpFieldsOnContent(t.content),
        isGlobal,
        isOwned,
        canEdit: isSuperAdmin || isOwned,
        canDelete: isSuperAdmin || isOwned,
        canDuplicate: isSuperAdmin || isGlobal || isOwned,
        /** Utilisable pour une invitation : publié et non archivé. */
        canUse: !t.isDraft && !t.archivedAt,
      };
    });

    return res.json(annotated);
  } catch (error: any) {
    console.error('Erreur lors de la récupération des templates:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des templates' });
  }
}

// Create a template (global or private)
export async function createTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    
    const { name, content, targetTenantId, showOnLanding, aiTokenCost } = req.body;
    const asDraft = parseDraftFlag(req.body?.isDraft) === true;

    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!isSuperAdmin && req.user?.id && tenantId) {
      const denied = await protocolCreativeDeniedMessage(req.user.id, tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }

    if (!name || !content) {
      return res.status(400).json({ error: 'Les champs name et content sont requis' });
    }

    const finalTenantId = isSuperAdmin ? (targetTenantId || null) : tenantId;

    // Check Plan / Quotas only for non-super-admins
    if (!isSuperAdmin && finalTenantId) {
      const ctx = await loadTemplatePlanContext(finalTenantId);
      if (ctx) {
        const refusal = templateSaveRefusal(ctx, { asDraft, content, checkContent: true });
        if (refusal) return res.status(403).json(refusal);
      }
    }

    const template = await prisma.template.create({
      data: {
        tenantId: finalTenantId,
        name,
        isDraft: asDraft,
        content: ensureMandatoryRsvpFieldsOnContent(content || {}) as object,
        showOnLanding: isSuperAdmin && !finalTenantId ? Boolean(showOnLanding) : false,
        ...(isSuperAdmin && !finalTenantId
          ? { aiTokenCost: clampInvitationTokenCost(aiTokenCost) }
          : {}),
      },
    });

    return res.status(201).json(template);
  } catch (error: any) {
    console.error('Erreur lors de la création du template:', error);
    return res.status(500).json({ error: 'Erreur lors de la création du template' });
  }
}

// Get single template
export async function getTemplateById(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    const id = req.params.id as string;

    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    const template = await prisma.template.findFirst({
      where: isSuperAdmin
        ? { id }
        : {
            id,
            OR: [{ tenantId }, { tenantId: null, isDraft: false }],
          },
    });

    if (!template) {
      return res.status(404).json({ error: 'Template non trouvé' });
    }

    const isGlobal = template.tenantId === null;
    const isOwned = Boolean(tenantId && template.tenantId === tenantId);

    return res.json({
      ...template,
      content: ensureMandatoryRsvpFieldsOnContent(template.content),
      isGlobal,
      isOwned,
      canEdit: isSuperAdmin || isOwned,
      canDelete: isSuperAdmin || isOwned,
      canDuplicate: isSuperAdmin || isGlobal || isOwned,
      canUse: !template.isDraft && !template.archivedAt,
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération du template:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération du template' });
  }
}

// Update a template
export async function updateTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    const id = req.params.id as string;
    const { name, content, targetTenantId, showOnLanding, aiTokenCost } = req.body;

    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!isSuperAdmin && req.user?.id && tenantId) {
      const denied = await protocolCreativeDeniedMessage(req.user.id, tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }

    const existingTemplate = await prisma.template.findFirst({
      where: isSuperAdmin ? { id } : { id, tenantId },
    });

    if (!existingTemplate) {
      return res.status(404).json({ error: 'Template non trouvé ou non autorisé' });
    }
    if (existingTemplate.archivedAt && !isSuperAdmin) {
      return res.status(409).json({ error: 'Ce modèle est archivé (dépassement de forfait). Réactivez-le depuis Facturation pour le modifier.' });
    }

    const effectiveTenantId = isSuperAdmin
      ? (targetTenantId !== undefined ? targetTenantId : existingTemplate.tenantId)
      : tenantId;

    const requestedDraft = parseDraftFlag(req.body?.isDraft);
    const nextDraft = requestedDraft ?? existingTemplate.isDraft;

    if (!isSuperAdmin && effectiveTenantId) {
      const ctx = await loadTemplatePlanContext(effectiveTenantId);
      if (ctx) {
        const refusal = templateSaveRefusal(ctx, {
          asDraft: nextDraft,
          wasDraft: existingTemplate.isDraft,
          content: content !== undefined ? content : existingTemplate.content,
          checkContent: content !== undefined,
        });
        if (refusal) return res.status(403).json(refusal);
      }
    }

    const updateData: Record<string, unknown> = {
      isDraft: nextDraft,
      name: name !== undefined ? name : existingTemplate.name,
      content: content !== undefined
        ? ensureMandatoryRsvpFieldsOnContent(content)
        : ensureMandatoryRsvpFieldsOnContent(existingTemplate.content),
    };

    if (isSuperAdmin && targetTenantId !== undefined) {
      updateData.tenantId = targetTenantId || null;
    }

    if (isSuperAdmin) {
      const resolvedTenantId =
        targetTenantId !== undefined ? (targetTenantId || null) : existingTemplate.tenantId;
      if (resolvedTenantId) {
        updateData.showOnLanding = false;
      } else if (showOnLanding !== undefined) {
        updateData.showOnLanding = Boolean(showOnLanding);
      }
      if (!resolvedTenantId && aiTokenCost !== undefined) {
        updateData.aiTokenCost = clampInvitationTokenCost(aiTokenCost);
      }
    }

    const updatedTemplate = await prisma.template.update({
      where: { id },
      data: updateData as any,
    });

    return res.json(updatedTemplate);
  } catch (error: any) {
    console.error('Erreur lors de la modification du template:', error);
    return res.status(500).json({ error: 'Erreur lors de la modification du template' });
  }
}

// Duplicate a template (catalog → organisation, or copy within org)
export async function duplicateTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    const id = req.params.id as string;
    const { name, targetTenantId, title, honorees, date } = req.body ?? {};
    const asDraft = parseDraftFlag(req.body?.isDraft) === true;

    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!isSuperAdmin && req.user?.id && tenantId) {
      const denied = await protocolCreativeDeniedMessage(req.user.id, tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }

    const source = await prisma.template.findFirst({
      where: isSuperAdmin
        ? { id }
        : {
            id,
            OR: [{ tenantId: null, isDraft: false }, { tenantId }],
          },
    });

    if (!source) {
      return res.status(404).json({ error: 'Modèle source introuvable' });
    }

    const isCatalogSource = source.tenantId === null;
    const isOwnSource = Boolean(tenantId && source.tenantId === tenantId);

    if (!isSuperAdmin && !isCatalogSource && !isOwnSource) {
      return res.status(403).json({ error: 'Vous ne pouvez pas dupliquer ce modèle.' });
    }

    const finalTenantId = isSuperAdmin
      ? (targetTenantId !== undefined ? targetTenantId || null : tenantId || null)
      : tenantId;

    if (!finalTenantId) {
      return res.status(400).json({
        error: 'Sélectionnez une organisation cible pour la duplication.',
      });
    }

    const ctx = await loadTemplatePlanContext(finalTenantId);
    if (!ctx) {
      return res.status(404).json({ error: 'Organisation introuvable' });
    }

    // Duplication depuis la bibliothèque globale : pas de contrôle customTemplates
    const refusal = templateSaveRefusal(ctx, {
      asDraft,
      content: source.content,
      checkContent: !isCatalogSource && !isSuperAdmin,
    });
    if (refusal) return res.status(403).json(refusal);

    const identityTitle = typeof title === 'string' ? title.trim() : '';
    const identityHonorees = typeof honorees === 'string' ? honorees.trim() : '';
    const identityDate = typeof date === 'string' ? date.trim() : '';
    const copyName =
      identityTitle
      || (typeof name === 'string' && name.trim()
        ? name.trim()
        : isCatalogSource
          ? source.name
          : `${source.name} (Copie)`);

    const withIdentity = applyInvitationIdentityToContent(
      ensureMandatoryRsvpFieldsOnContent(source.content),
      {
        title: copyName,
        honorees: identityHonorees || copyName,
        date: identityDate,
        applyTitleToCard: true,
      },
    );

    const template = await prisma.template.create({
      data: {
        tenantId: finalTenantId,
        name: copyName,
        isDraft: asDraft,
        content: withIdentity as object,
        showOnLanding: false,
      },
    });

    return res.status(201).json({
      message: asDraft
        ? 'Modèle enregistré en brouillon.'
        : isCatalogSource
          ? 'Modèle ajouté à votre organisation.'
          : 'Modèle dupliqué avec succès.',
      template: {
        ...template,
        isGlobal: false,
        isOwned: true,
        canEdit: true,
        canDelete: true,
        canDuplicate: true,
        canUse: !template.isDraft,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la duplication du template:', error);
    return res.status(500).json({ error: 'Erreur lors de la duplication du modèle.' });
  }
}

// Delete a template
export async function deleteTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    const isSuperAdmin = canManagePlatformTemplates(req.user);
    const tenantId = req.user?.tenantId;
    const id = req.params.id as string;

    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }

    if (!isSuperAdmin && req.user?.id && tenantId) {
      const denied = await protocolCreativeDeniedMessage(req.user.id, tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }

    const existingTemplate = await prisma.template.findFirst({
      where: isSuperAdmin ? { id } : { id, tenantId },
    });

    if (!existingTemplate) {
      return res.status(404).json({ error: 'Template non trouvé ou non autorisé' });
    }

    await prisma.template.delete({
      where: { id },
    });

    return res.json({ message: 'Template supprimé avec succès' });
  } catch (error: any) {
    console.error('Erreur lors de la suppression du template:', error);
    return res.status(500).json({ error: 'Erreur lors de la suppression du template' });
  }
}

/** POST /templates/ai/compose — images + prompt → structure éditable + fond généré */
export async function composeTemplateWithAi(req: AuthenticatedRequest, res: Response) {
  try {
    const settings = loadPlatformSettings();
    if (settings.studioVisibility && settings.studioVisibility.invite === false) {
      return res.status(403).json({
        error: 'Le studio d’invitations IA est une fonctionnalité à venir et n’est pas disponible actuellement.',
      });
    }

    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    const authUser = req.user;
    const isSuperAdmin = canManagePlatformTemplates(authUser);
    const tenantId = authUser.tenantId || null;
    if (!isSuperAdmin && !tenantId) {
      return res.status(403).json({ error: 'Tenant non identifié' });
    }
    if (!isSuperAdmin && authUser.id && tenantId) {
      const denied = await protocolCreativeDeniedMessage(authUser.id, tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }
    if (!isSuperAdmin && tenantId) {
      await assertPlanFeature(tenantId, 'customTemplates');
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!deviceId) {
      return res.status(400).json({ error: 'Identifiant d’appareil manquant pour consommer les jetons IA.' });
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    let baseImageUrl =
      typeof body.baseImageUrl === 'string' && /^https?:\/\//i.test(body.baseImageUrl.trim())
        ? body.baseImageUrl.trim()
        : null;
    const coupleFaceSwap = body.coupleFaceSwap === true;
    const hasReplacementKeyword =
      /remplac|substitu|chang|swap|retouch|ajust|refin|altér|réajust|modifier/i.test(prompt);
    const isAlteration =
      coupleFaceSwap ||
      body.isAlteration === true ||
      Boolean(body.sourceTemplateId) ||
      Boolean(baseImageUrl) ||
      hasReplacementKeyword;
    let existingElements = Array.isArray(body.existingElements)
      ? (body.existingElements as Record<string, unknown>[])
      : undefined;

    if (body.sourceTemplateId && typeof body.sourceTemplateId === 'string') {
      try {
        const sourceTpl = await prisma.template.findUnique({
          where: { id: body.sourceTemplateId.trim() },
          select: { content: true },
        });
        if (sourceTpl?.content && typeof sourceTpl.content === 'object') {
          const tplContent = sourceTpl.content as {
            elements?: unknown[];
            global?: Record<string, unknown>;
          };
          if ((!existingElements || existingElements.length === 0) && Array.isArray(tplContent.elements)) {
            existingElements = tplContent.elements as Record<string, unknown>[];
          }
          if (
            !baseImageUrl &&
            typeof tplContent.global?.bgImageUrl === 'string' &&
            /^https?:\/\//i.test(tplContent.global.bgImageUrl)
          ) {
            baseImageUrl = tplContent.global.bgImageUrl;
          }
        }
      } catch (e) {
        console.warn('[templateController] Impossible de charger le sourceTemplate:', e);
      }
    }
    const generateBackground = body.generateBackground !== false;
    const embedText = body.embedText === true || body.pureBackground === false;
    const isPublic = (!tenantId || body.isPublic === true) && !embedText;
    const contextSource = typeof body.contextSource === 'string' ? body.contextSource : 'none';
    const artStyle = typeof body.artStyle === 'string' ? body.artStyle : undefined;
    const variantsCount = 1;
    const speedMode = body.speedMode === 'fast' ? 'fast' : 'quality';
    const imageUrls = await resolveComposeImageUrls(body, isSuperAdmin ? null : tenantId);
    const tokenCost = await resolveInvitationComposeTokenCost({
      sourceTemplateId: typeof body.sourceTemplateId === 'string' ? body.sourceTemplateId : null,
    });

    const unlimited = isUnlimitedAiTokenUser(authUser);
    await requireAiSimulationCredit(deviceId, authUser.id, tokenCost, { unlimited });
    const composeInput = {
      userId: authUser.id,
      tenantId: isSuperAdmin ? null : tenantId,
      isPublic,
      prompt,
      imageUrls,
      baseImageUrl,
      isAlteration,
      existingElements,
      generateBackground,
      embedText,
      deviceId,
      authUserId: authUser.id,
      contextSource,
      artStyle,
      variantsCount,
      speedMode,
      preferredModel: settings.aiStudioModels?.invitationModel,
      coupleFaceSwap,
      genderMappingDirective:
        typeof body.genderMappingDirective === 'string' && body.genderMappingDirective.trim().length > 0
          ? body.genderMappingDirective.trim().slice(0, 500)
          : undefined,
      structuredBrief: parseInvitationStructuredBrief(body.structuredBrief),
      sourceTemplateId: typeof body.sourceTemplateId === 'string' ? body.sourceTemplateId : undefined,
    };
    const runCompose = async () => {
      const result = await composeInvitationTemplateAi(composeInput);
      const historyId = await persistTemplateCompose({
        userId: authUser.id,
        deviceId,
        source: 'studio',
        prompt,
        referenceUrls: imageUrls,
        content: result.content,
        stage: result.stage,
      });
      const allowance = await consumeAiSimulationCredit(deviceId, authUser.id, tokenCost, {
        action: 'invitation_compose',
        source: unlimited && authUser.impersonatedBy ? 'support' : 'studio',
        relatedId: historyId,
        unlimited,
      });
      if (authUser.id) {
        void notifyUsers([authUser.id], {
          type: PLATFORM_NOTIFICATION_TYPE.STUDIO_GENERATION_READY,
          title: 'Invitation prête',
          message: 'La génération IA est terminée. Ouvrez le studio pour l’appliquer.',
          metadata: { href: '/dashboard/templates', historyId, kind: 'invitation' },
        });
      }
      return {
        content: result.content,
        stage: result.stage,
        historyId,
        remaining: allowance.totalRemaining,
        allowance,
        tokenCost,
      };
    };

    if (body.background === true) {
      const job = createStudioJob({ kind: 'invitation', userId: authUser.id, deviceId, prompt });
      runStudioJob(job.id, async () => {
        try {
          const payload = await runCompose();
          completeStudioJob(job.id, { result: payload, historyId: payload.historyId });
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Impossible de générer le modèle avec l’IA.';
          failStudioJob(job.id, message);
        }
      });
      return res.status(202).json({ jobId: job.id, status: 'queued', background: true });
    }

    return res.json(await runCompose());
  } catch (error: unknown) {
    if (error instanceof PlanFeatureError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    const err = error as { status?: number; message?: string };
    if (err?.status) {
      return res.status(err.status).json({ error: err.message || 'Erreur IA' });
    }
    console.error('composeTemplateWithAi:', error);
    return res.status(500).json({ error: 'Impossible de générer le modèle avec l’IA.' });
  }
}

/**
 * POST /public/templates/ai/compose — même pipeline, accessible landing /modeles
 * (jetons device, sans exiger customTemplates ; l’édition en studio reste gated).
 */
export async function publicComposeTemplateWithAi(req: Request, res: Response) {
  try {
    const settings = loadPlatformSettings();
    if (settings.studioVisibility && settings.studioVisibility.invite === false) {
      return res.status(403).json({
        error: 'Le studio d’invitations IA est une fonctionnalité à venir et n’est pas disponible actuellement.',
      });
    }

    const user = (req as AuthenticatedRequest).user;
    if (user?.id && user.tenantId) {
      const denied = await protocolCreativeDeniedMessage(user.id, user.tenantId);
      if (denied) return res.status(403).json({ error: denied });
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    if (!deviceId) {
      return res.status(400).json({ error: 'Identifiant d’appareil manquant pour consommer les jetons IA.' });
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    let baseImageUrl =
      typeof body.baseImageUrl === 'string' && /^https?:\/\//i.test(body.baseImageUrl.trim())
        ? body.baseImageUrl.trim()
        : null;
    const coupleFaceSwap = body.coupleFaceSwap === true;
    const hasReplacementKeyword =
      /remplac|substitu|chang|swap|retouch|ajust|refin|altér|réajust|modifier/i.test(prompt);
    const isAlteration =
      coupleFaceSwap ||
      body.isAlteration === true ||
      Boolean(body.sourceTemplateId) ||
      Boolean(baseImageUrl) ||
      hasReplacementKeyword;
    let existingElements = Array.isArray(body.existingElements)
      ? (body.existingElements as Record<string, unknown>[])
      : undefined;

    if (body.sourceTemplateId && typeof body.sourceTemplateId === 'string') {
      try {
        const sourceTpl = await prisma.template.findUnique({
          where: { id: body.sourceTemplateId.trim() },
          select: { content: true },
        });
        if (sourceTpl?.content && typeof sourceTpl.content === 'object') {
          const tplContent = sourceTpl.content as {
            elements?: unknown[];
            global?: Record<string, unknown>;
          };
          if ((!existingElements || existingElements.length === 0) && Array.isArray(tplContent.elements)) {
            existingElements = tplContent.elements as Record<string, unknown>[];
          }
          if (
            !baseImageUrl &&
            typeof tplContent.global?.bgImageUrl === 'string' &&
            /^https?:\/\//i.test(tplContent.global.bgImageUrl)
          ) {
            baseImageUrl = tplContent.global.bgImageUrl;
          }
        }
      } catch (e) {
        console.warn('[templateController] Impossible de charger le sourceTemplate public:', e);
      }
    }
    const generateBackground = body.generateBackground !== false;
    const embedText = body.embedText === true || body.pureBackground === false;
    const isPublic = !embedText;
    const contextSource = typeof body.contextSource === 'string' ? body.contextSource : 'none';
    const artStyle = typeof body.artStyle === 'string' ? body.artStyle : undefined;
    const variantsCount = 1;
    const speedMode = body.speedMode === 'fast' ? 'fast' : 'quality';
    const imageUrls = await resolveComposeImageUrls(body, user?.tenantId || null);
    const rateKey = user?.id || req.ip || deviceId;
    const tokenCost = await resolveInvitationComposeTokenCost({
      sourceTemplateId: typeof body.sourceTemplateId === 'string' ? body.sourceTemplateId : null,
    });

    const unlimited = isUnlimitedAiTokenUser(user);
    await requireAiSimulationCredit(deviceId, user?.id || null, tokenCost, { unlimited });
    const runCompose = async () => {
      const result = await composeInvitationTemplateAi({
        userId: rateKey,
        tenantId: user?.tenantId || null,
        isPublic,
        prompt,
        imageUrls,
        baseImageUrl,
        isAlteration,
        existingElements,
        generateBackground,
        embedText,
        deviceId,
        authUserId: user?.id || null,
        contextSource,
        artStyle,
        variantsCount,
        speedMode,
        preferredModel: settings.aiStudioModels?.invitationModel,
        coupleFaceSwap,
        genderMappingDirective:
          typeof body.genderMappingDirective === 'string' && body.genderMappingDirective.trim().length > 0
            ? body.genderMappingDirective.trim().slice(0, 500)
            : undefined,
        structuredBrief: parseInvitationStructuredBrief(body.structuredBrief),
        sourceTemplateId: typeof body.sourceTemplateId === 'string' ? body.sourceTemplateId : undefined,
      });
      const historyId = await persistTemplateCompose({
        userId: user?.id || null,
        deviceId,
        source: user?.id ? 'studio' : 'landing',
        prompt,
        referenceUrls: imageUrls,
        content: result.content,
        stage: result.stage,
      });
      const allowance = await consumeAiSimulationCredit(deviceId, user?.id || null, tokenCost, {
        action: 'invitation_compose',
        source: unlimited && user?.impersonatedBy ? 'support' : user?.id ? 'studio' : 'landing',
        relatedId: historyId,
        unlimited,
      });
      if (user?.id) {
        void notifyUsers([user.id], {
          type: PLATFORM_NOTIFICATION_TYPE.STUDIO_GENERATION_READY,
          title: 'Invitation prête',
          message: 'La génération IA est terminée. Ouvrez le studio pour l’appliquer.',
          metadata: { href: '/modeles', historyId, kind: 'invitation' },
        });
      }
      return {
        content: result.content,
        stage: result.stage,
        historyId,
        remaining: allowance.totalRemaining,
        allowance,
        tokenCost,
      };
    };

    if (body.background === true) {
      const job = createStudioJob({ kind: 'invitation', userId: user?.id || null, deviceId, prompt });
      runStudioJob(job.id, async () => {
        try {
          const payload = await runCompose();
          completeStudioJob(job.id, { result: payload, historyId: payload.historyId });
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'Impossible de générer le modèle avec l’IA.';
          failStudioJob(job.id, message);
        }
      });
      return res.status(202).json({ jobId: job.id, status: 'queued', background: true });
    }

    return res.json(await runCompose());
  } catch (error: unknown) {
    const err = error as { status?: number; message?: string };
    if (err?.status) {
      return res.status(err.status).json({ error: err.message || 'Erreur IA' });
    }
    console.error('publicComposeTemplateWithAi:', error);
    return res.status(500).json({ error: 'Impossible de générer le modèle avec l’IA.' });
  }
}

/** GET /public/templates/ai/history?deviceId= — historique générations invitation */
export async function listPublicAiTemplateComposes(req: Request, res: Response) {
  try {
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
    const userId = (req as AuthenticatedRequest).user?.id || null;
    const items = await listAiTemplateComposeRuns({ userId, deviceId, limit: 20 });
    return res.json({ items });
  } catch (error: unknown) {
    console.error('listPublicAiTemplateComposes:', error);
    return res.status(500).json({ error: 'Impossible de charger l’historique des générations.' });
  }
}

/** GET /templates/ai/history — studio authentifié */
export async function listAiTemplateComposes(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
    const items = await listAiTemplateComposeRuns({
      userId: req.user.id,
      deviceId,
      limit: 20,
    });
    return res.json({ items });
  } catch (error: unknown) {
    console.error('listAiTemplateComposes:', error);
    return res.status(500).json({ error: 'Impossible de charger l’historique des générations.' });
  }
}

/** GET /public/templates/ai/history/:id */
export async function getPublicAiTemplateCompose(req: Request, res: Response) {
  try {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
    const userId = (req as AuthenticatedRequest).user?.id || null;
    const item = await getAiTemplateComposeRun({ id, userId, deviceId });
    if (!item) return res.status(404).json({ error: 'Génération introuvable.' });
    return res.json({ item });
  } catch (error: unknown) {
    console.error('getPublicAiTemplateCompose:', error);
    return res.status(500).json({ error: 'Impossible de charger cette génération.' });
  }
}

/** POST /public/templates/ai/history/claim — rattache l’historique device au compte */
export async function claimPublicAiTemplateComposes(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : '';
    const result = await claimDeviceTemplateComposeRuns(req.user.id, deviceId);
    const items = await listAiTemplateComposeRuns({
      userId: req.user.id,
      deviceId,
      limit: 20,
    });
    return res.json({ ...result, items });
  } catch (error: unknown) {
    console.error('claimPublicAiTemplateComposes:', error);
    return res.status(500).json({ error: 'Impossible de rattacher l’historique à votre compte.' });
  }
}

async function resolveComposeImageUrls(
  body: Record<string, unknown>,
  tenantId: string | null,
): Promise<string[]> {
  const urls = Array.isArray(body.imageUrls)
    ? body.imageUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
    : [];
  const baseImageUrl =
    typeof body.baseImageUrl === 'string' && body.baseImageUrl.trim().length > 0
      ? body.baseImageUrl.trim()
      : null;
  if (baseImageUrl && !urls.includes(baseImageUrl)) {
    urls.unshift(baseImageUrl);
  }
  const dataUrls = Array.isArray(body.imageDataUrls)
    ? body.imageDataUrls.filter(
        (u): u is string => typeof u === 'string' && u.startsWith('data:image/'),
      )
    : [];

  const resolved: string[] = [];
  for (const url of urls.slice(0, 4)) {
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      resolved.push(trimmed);
    } else if (trimmed.startsWith('data:image/')) {
      const uploaded = await uploadDataUrl(trimmed, getTemplateUploadFolder(tenantId));
      resolved.push(uploaded.url);
    }
  }
  for (const dataUrl of dataUrls) {
    if (resolved.length >= 4) break;
    const uploaded = await uploadDataUrl(dataUrl, getTemplateUploadFolder(tenantId));
    resolved.push(uploaded.url);
  }
  return resolved.slice(0, 4);
}
