import { Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../db';
import { AuthenticatedRequest, invalidateSessionCache } from '../middleware/auth';
import { passwordPolicyError } from '../utils/passwordPolicy';
import { isValidOrgRole, resolveOrgAccess, invalidateOrgAccessCache } from '../services/permissionsService';
import { assertOrgManagerQuota, assertPlanFeature, PlanFeatureError } from '../services/planFeaturesService';
import { teamActionError } from '../services/teamHierarchyPolicy';
import { reassignTasksCreatedBy } from '../services/adminDeleteService';
import { sendTeamInvitation, teamRoleLabel } from '../services/teamInvitationService';
import {
  ensureOrgCommercialReferralCode,
  DEFAULT_COMMISSION_RATE,
  DEFAULT_RENEWAL_COMMISSION_RATE,
  normalizeCommissionRate,
  resolveCommissionRates,
} from '../services/commercialService';
import { setupUserOtpVerification } from './authController';
import { generateOtpCode, hashOtpCode, OTP_MAX_ATTEMPTS, verifyOtpCode, VerificationMethod } from '../services/otpService';
import { sendAccountMessage } from '../services/accountMessageService';
import {
  OWNERSHIP_TRANSFER_TTL_MS,
  ownershipTransferTargetError,
  pendingTransferError,
  rolesAfterTransfer,
} from '../services/teamAccountPolicy';
import { resolvePhoneFields } from '../utils/phone';
import { assertAuthOtpMethodAllowed, resolveAuthOtpMethod } from '../services/platformSettingsService';
import { grantWelcomeAiTokens } from '../services/welcomeAiTokens';
import {
  getTenantNotificationSettings,
  updateTenantNotificationSettings,
} from '../services/tenantNotificationSettingsService';

const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  phoneCountryCode: true,
  orgRole: true,
  referralCode: true,
  commissionRate: true,
  renewalCommissionRate: true,
  isEmailVerified: true,
  invitedAt: true,
  createdAt: true,
};

export async function getTeamMembers(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    if (req.user?.role !== 'USER') {
      return res.status(403).json({ error: 'Accès réservé aux membres d\'organisation.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);

    const members = await prisma.user.findMany({
      where: { tenantId, role: 'USER' },
      select: userSelect,
      orderBy: { createdAt: 'asc' },
    });

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        managerId: true,
        defaultOrgCommercialCommissionRate: true,
        defaultOrgCommercialRenewalCommissionRate: true,
      },
    });

    return res.json({
      members: members.map((m) => {
        const rates = resolveCommissionRates({
          first: m.commissionRate,
          renewal: m.renewalCommissionRate,
          firstFallback: tenant?.defaultOrgCommercialCommissionRate ?? DEFAULT_COMMISSION_RATE,
          renewalFallback:
            tenant?.defaultOrgCommercialRenewalCommissionRate ?? DEFAULT_RENEWAL_COMMISSION_RATE,
        });
        return {
          ...m,
          commissionRate: rates.first,
          renewalCommissionRate: rates.renewal,
          isOwner: tenant?.managerId === m.id,
          orgRoleLabel:
            tenant?.managerId === m.id
              ? 'OWNER'
              : m.orgRole || 'MANAGER',
        };
      }),
      access,
      isManager: access.canManageTeam,
      orgCommercialSettings: {
        defaultCommissionRate: tenant?.defaultOrgCommercialCommissionRate ?? DEFAULT_COMMISSION_RATE,
        defaultRenewalCommissionRate:
          tenant?.defaultOrgCommercialRenewalCommissionRate ?? DEFAULT_RENEWAL_COMMISSION_RATE,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération de l\'équipe:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération de l\'équipe.' });
  }
}

export async function createTeamMember(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent créer des utilisateurs.' });
    }

    const { name, email, password, phone, phoneCountryCode, nationalNumber, orgRole = 'MANAGER', verificationMethod = 'EMAIL', commissionRate, renewalCommissionRate } = req.body;

    // Sans mot de passe : invitation par lien, le membre choisit lui-même son mot de passe.
    const inviteByLink = !password;
    if (!name || !email) {
      return res.status(400).json({ error: 'Le nom et l\'e-mail sont requis.' });
    }

    const methodCheck = assertAuthOtpMethodAllowed(verificationMethod);
    if (!methodCheck.ok) {
      return res.status(400).json({ error: methodCheck.error });
    }
    const method = methodCheck.method as VerificationMethod;
    const phoneFields = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });
    if ((method === 'WHATSAPP' || method === 'SMS') && !phoneFields.phone) {
      return res.status(400).json({
        error: `Le téléphone est obligatoire pour la validation par ${method === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}.`,
      });
    }

    if (!isValidOrgRole(orgRole)) {
      return res.status(400).json({ error: 'orgRole doit être MANAGER ou PROTOCOL.' });
    }

    if (orgRole === 'COMMERCIAL') {
      return res.status(403).json({
        error: 'Le rôle de commercial organisationnel n’est plus disponible. Les rôles d’équipe sont MANAGER et PROTOCOL.',
      });
    }

    const createError = teamActionError(
      { ...access, isSupportSession: Boolean(req.user?.impersonatedBy) },
      null,
      orgRole,
    );
    if (createError) {
      return res.status(403).json({ error: createError });
    }

    if (orgRole === 'MANAGER') {
      try {
        await assertOrgManagerQuota(tenantId, true);
      } catch (err) {
        if (err instanceof PlanFeatureError) {
          return res.status(403).json({ error: err.message });
        }
        throw err;
      }
    }

    const memberPasswordError = inviteByLink ? null : passwordPolicyError(password);
    if (memberPasswordError) {
      return res.status(400).json({ error: memberPasswordError });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ error: 'Un utilisateur avec cette adresse e-mail existe déjà.' });
    }

    // Invitation : mot de passe aléatoire inconnu de tous, remplacé quand le membre ouvre son lien.
    const passwordHash = await bcrypt.hash(inviteByLink ? crypto.randomBytes(32).toString('hex') : password, 10);
    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        phone: phoneFields.phone,
        phoneCountryCode: phoneFields.phoneCountryCode,
        passwordHash,
        role: 'USER',
        orgRole,
        tenantId,
        commissionRate: null,
        renewalCommissionRate: null,
        isEmailVerified: false,
        verificationMethod: method,
        invitedAt: inviteByLink ? new Date() : null,
      },
      select: { ...userSelect, tokenVersion: true },
    });

    let sentVia: VerificationMethod = method;
    if (inviteByLink) {
      const org = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
      ({ sentVia } = await sendTeamInvitation({
        user: { id: newUser.id, tokenVersion: newUser.tokenVersion, name, email, phone: phoneFields.phone },
        method,
        orgName: org?.name || 'Votre organisation',
        roleLabel: teamRoleLabel(orgRole),
      }));
    } else {
      await setupUserOtpVerification({
        userId: newUser.id,
        name,
        email,
        phone: phoneFields.phone,
        method,
        invitedToTeam: true,
      });
    }

    try {
      await grantWelcomeAiTokens({
        userId: newUser.id,
        tenantId,
        orgRole,
        moment: 'team_create',
      });
    } catch (grantError) {
      console.error('[team] welcome AI tokens:', grantError);
    }

    const channelLabel = (inviteByLink ? sentVia : method) === 'WHATSAPP' ? 'WhatsApp' : (inviteByLink ? sentVia : method) === 'SMS' ? 'SMS' : 'e-mail';

    const refreshed = await prisma.user.findUnique({
      where: { id: newUser.id },
      select: userSelect,
    });

    return res.status(201).json({
      message: inviteByLink
        ? `Invitation envoyée par ${channelLabel}. ${name} choisira son mot de passe en ouvrant le lien (valable 7 jours).`
        : `Utilisateur créé. Un code OTP a été envoyé par ${channelLabel} à ${email}. ` +
          `Le membre doit se connecter sur /login avec son mot de passe, saisir le code OTP, puis accéder au tableau de bord.`,
      member: {
        ...refreshed,
        isOwner: false,
        orgRoleLabel: orgRole,
        commissionRate: null,
        renewalCommissionRate: null,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'utilisateur d\'équipe:', error);
    return res.status(500).json({ error: 'Erreur lors de la création de l\'utilisateur.' });
  }
}

export async function updateTeamMember(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const memberId = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Accès refusé.' });
    }

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (tenant?.managerId === memberId) {
      return res.status(400).json({ error: 'Impossible de modifier le rôle du propriétaire.' });
    }

    const { orgRole } = req.body;
    if (!isValidOrgRole(orgRole)) {
      return res.status(400).json({ error: 'orgRole doit être MANAGER ou PROTOCOL.' });
    }

    if (orgRole === 'COMMERCIAL') {
      return res.status(403).json({
        error: 'Le rôle de commercial organisationnel n’est plus disponible. Les rôles d’équipe sont MANAGER et PROTOCOL.',
      });
    }

    const member = await prisma.user.findFirst({
      where: { id: memberId, tenantId, role: 'USER' },
    });
    if (!member) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    const updateError = teamActionError(
      { ...access, isSupportSession: Boolean(req.user?.impersonatedBy) },
      member.orgRole,
      orgRole,
    );
    if (updateError) {
      return res.status(403).json({ error: updateError });
    }

    if (orgRole === 'MANAGER' && member.orgRole !== 'MANAGER') {
      try {
        await assertOrgManagerQuota(tenantId, true);
      } catch (err) {
        if (err instanceof PlanFeatureError) {
          return res.status(403).json({ error: err.message });
        }
        throw err;
      }
    }

    const updateData: {
      orgRole: typeof orgRole;
      commissionRate?: number | null;
      renewalCommissionRate?: number | null;
    } = {
      orgRole,
      commissionRate: null,
      renewalCommissionRate: null,
    };

    const updated = await prisma.user.update({
      where: { id: memberId },
      data: updateData,
      select: userSelect,
    });
    invalidateOrgAccessCache(memberId, tenantId);

    const finalUser = await prisma.user.findUnique({ where: { id: memberId }, select: userSelect });

    return res.json({
      message: 'Rôle mis à jour.',
      member: {
        ...finalUser,
        isOwner: false,
        orgRoleLabel: orgRole,
        ...(() => {
          const rates = resolveCommissionRates({
            first: finalUser?.commissionRate,
            renewal: finalUser?.renewalCommissionRate,
            firstFallback: tenant?.defaultOrgCommercialCommissionRate ?? DEFAULT_COMMISSION_RATE,
            renewalFallback:
              tenant?.defaultOrgCommercialRenewalCommissionRate ?? DEFAULT_RENEWAL_COMMISSION_RATE,
          });
          return { commissionRate: rates.first, renewalCommissionRate: rates.renewal };
        })(),
      },
    });
  } catch (error: any) {
    console.error('Erreur updateTeamMember:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour l\'utilisateur.' });
  }
}

export async function updateMemberCommissionRate(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const memberId = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent modifier les commissions.' });
    }

    try {
      await assertPlanFeature(tenantId, 'commercialNetwork');
    } catch (err) {
      if (err instanceof PlanFeatureError) {
        return res.status(403).json({ error: err.message });
      }
      throw err;
    }

    const { commissionRate, renewalCommissionRate } = req.body;
    if (commissionRate === undefined && renewalCommissionRate === undefined) {
      return res.status(400).json({ error: 'commissionRate ou renewalCommissionRate est requis.' });
    }

    const member = await prisma.user.findFirst({
      where: { id: memberId, tenantId, role: 'USER', orgRole: 'COMMERCIAL' },
    });

    if (!member) {
      return res.status(404).json({ error: 'Commercial organisation introuvable.' });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        defaultOrgCommercialCommissionRate: true,
        defaultOrgCommercialRenewalCommissionRate: true,
      },
    });

    const rates = resolveCommissionRates({
      first: commissionRate ?? member.commissionRate,
      renewal: renewalCommissionRate ?? member.renewalCommissionRate,
      firstFallback: tenant?.defaultOrgCommercialCommissionRate ?? DEFAULT_COMMISSION_RATE,
      renewalFallback:
        tenant?.defaultOrgCommercialRenewalCommissionRate ?? DEFAULT_RENEWAL_COMMISSION_RATE,
    });

    const updated = await prisma.user.update({
      where: { id: memberId },
      data: {
        commissionRate: rates.first,
        renewalCommissionRate: rates.renewal,
      },
      select: userSelect,
    });

    return res.json({
      message: 'Taux de commission mis à jour.',
      member: { ...updated, commissionRate: rates.first, renewalCommissionRate: rates.renewal },
    });
  } catch (error: any) {
    console.error('Erreur updateMemberCommissionRate:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour la commission.' });
  }
}

export async function updateOrgCommercialSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent modifier les paramètres commerciaux.' });
    }

    try {
      await assertPlanFeature(tenantId, 'commercialNetwork');
    } catch (err) {
      if (err instanceof PlanFeatureError) {
        return res.status(403).json({ error: err.message });
      }
      throw err;
    }

    const { defaultCommissionRate, defaultRenewalCommissionRate } = req.body;
    if (defaultCommissionRate === undefined && defaultRenewalCommissionRate === undefined) {
      return res.status(400).json({ error: 'Un taux de commission est requis.' });
    }

    const data: {
      defaultOrgCommercialCommissionRate?: number;
      defaultOrgCommercialRenewalCommissionRate?: number;
    } = {};
    if (defaultCommissionRate !== undefined) {
      data.defaultOrgCommercialCommissionRate = normalizeCommissionRate(defaultCommissionRate);
    }
    if (defaultRenewalCommissionRate !== undefined) {
      data.defaultOrgCommercialRenewalCommissionRate = normalizeCommissionRate(
        defaultRenewalCommissionRate,
        DEFAULT_RENEWAL_COMMISSION_RATE,
      );
    }

    const tenant = await prisma.tenant.update({
      where: { id: tenantId },
      data,
      select: {
        defaultOrgCommercialCommissionRate: true,
        defaultOrgCommercialRenewalCommissionRate: true,
      },
    });

    return res.json({
      message: 'Commissions par défaut mises à jour.',
      defaultCommissionRate: tenant.defaultOrgCommercialCommissionRate,
      defaultRenewalCommissionRate: tenant.defaultOrgCommercialRenewalCommissionRate,
    });
  } catch (error: any) {
    console.error('Erreur updateOrgCommercialSettings:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour les paramètres.' });
  }
}

export async function resendTeamMemberVerification(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const memberId = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent renvoyer un code OTP.' });
    }

    const member = await prisma.user.findFirst({
      where: { id: memberId, tenantId, role: 'USER' },
    });

    if (!member) {
      return res.status(404).json({ error: 'Utilisateur introuvable dans votre organisation.' });
    }

    if (member.isEmailVerified && !member.invitedAt) {
      return res.status(400).json({ error: 'Ce compte est déjà validé.' });
    }

    const method = resolveAuthOtpMethod(member.verificationMethod) as VerificationMethod;
    if (method === 'WHATSAPP' && !member.phone) {
      return res.status(400).json({ error: 'Aucun numéro WhatsApp associé à ce compte.' });
    }

    if (member.invitedAt) {
      const org = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
      const { sentVia } = await sendTeamInvitation({
        user: member,
        method,
        orgName: org?.name || 'Votre organisation',
        roleLabel: teamRoleLabel(member.orgRole),
      });
      await prisma.user.update({ where: { id: member.id }, data: { invitedAt: new Date() } });
      const label = sentVia === 'WHATSAPP' ? 'WhatsApp' : sentVia === 'SMS' ? 'SMS' : 'e-mail';
      return res.json({ message: `Invitation renvoyée par ${label} à ${member.name || member.email}.` });
    }

    await setupUserOtpVerification({
      userId: member.id,
      name: member.name || 'Utilisateur',
      email: member.email,
      phone: member.phone,
      method,
      invitedToTeam: true,
    });

    const channelLabel = method === 'WHATSAPP' ? 'WhatsApp' : 'e-mail';

    return res.json({
      message: `Un nouveau code OTP a été envoyé par ${channelLabel} à ${member.email}.`,
    });
  } catch (error: any) {
    console.error('Erreur resendTeamMemberVerification:', error);
    return res.status(500).json({ error: 'Impossible de renvoyer le code OTP.' });
  }
}

export async function deleteTeamMember(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    const memberId = req.params.id as string;

    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam) {
      return res.status(403).json({ error: 'Seuls le propriétaire et les managers peuvent supprimer des utilisateurs.' });
    }

    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
    if (tenant?.managerId === memberId) {
      return res.status(400).json({ error: 'Impossible de supprimer le propriétaire de l\'organisation.' });
    }

    const member = await prisma.user.findFirst({
      where: { id: memberId, tenantId, role: 'USER' },
    });

    if (!member) {
      return res.status(404).json({ error: 'Utilisateur introuvable dans votre organisation.' });
    }

    const deleteError = teamActionError(
      { ...access, isSupportSession: Boolean(req.user?.impersonatedBy) },
      member.orgRole,
      null,
    );
    if (deleteError) {
      return res.status(403).json({ error: deleteError });
    }

    // Les tâches créées par le membre bloqueraient la suppression (clé étrangère stricte) :
    // elles passent à un autre gestionnaire de l'organisation, sinon à la personne qui supprime.
    await reassignTasksCreatedBy(memberId, userId);
    await prisma.user.delete({ where: { id: memberId } });
    invalidateSessionCache(memberId);

    return res.json({ message: 'Utilisateur supprimé de l\'organisation.' });
  } catch (error: any) {
    console.error('Erreur deleteTeamMember:', error);
    return res.status(500).json({ error: 'Impossible de supprimer l\'utilisateur.' });
  }
}

/**
 * Récupère les paramètres de notification billetterie & dons de l'organisation.
 */
export async function getOrgNotificationSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.canManageTeam && !access.isOwner) {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const settings = await getTenantNotificationSettings(tenantId);
    return res.json({ settings, isOwner: access.isOwner });
  } catch (error: any) {
    console.error('Erreur getOrgNotificationSettings:', error);
    return res.status(500).json({ error: 'Impossible de récupérer les paramètres de notification.' });
  }
}

/**
 * Met à jour les paramètres de notification billetterie & dons de l'organisation (réservé au propriétaire).
 */
export async function updateOrgNotificationSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const tenantId = req.user?.tenantId;
    const userId = req.user?.id;
    if (!tenantId || !userId) {
      return res.status(403).json({ error: 'Organisation non identifiée.' });
    }

    const access = await resolveOrgAccess(userId, tenantId);
    if (!access.isOwner) {
      return res.status(403).json({
        error: 'Seul le propriétaire de l\'organisation a le droit de configurer la réception des notifications.',
      });
    }

    const settings = await updateTenantNotificationSettings(tenantId, req.body);
    return res.json({
      message: 'Paramètres de notification mis à jour avec succès.',
      settings,
    });
  } catch (error: any) {
    console.error('Erreur updateOrgNotificationSettings:', error);
    return res.status(500).json({ error: 'Impossible de mettre à jour les paramètres de notification.' });
  }
}

function maskedChannel(sentVia: VerificationMethod): string {
  return sentVia === 'WHATSAPP' ? 'WhatsApp' : sentVia === 'SMS' ? 'SMS' : 'e-mail';
}

async function requireOwner(req: AuthenticatedRequest, res: Response): Promise<{ userId: string; tenantId: string } | null> {
  const tenantId = req.user?.tenantId;
  const userId = req.user?.id;
  if (!tenantId || !userId) {
    res.status(403).json({ error: 'Organisation non identifiée.' });
    return null;
  }
  // Une session support ne transfère pas la propriété à la place du client.
  if (req.user?.impersonatedBy) {
    res.status(403).json({ error: 'Le transfert de propriété ne se fait pas en session support.' });
    return null;
  }
  const access = await resolveOrgAccess(userId, tenantId);
  if (!access.isOwner || access.level === 'client') {
    res.status(403).json({ error: 'Seul le propriétaire de l’organisation peut transférer la propriété.' });
    return null;
  }
  return { userId, tenantId };
}

/**
 * 1re étape du transfert : le propriétaire choisit un manager actif ; un code lui est envoyé
 * (canal de son compte) pour confirmer que c'est bien lui.
 */
export async function requestOwnershipTransfer(req: AuthenticatedRequest, res: Response) {
  try {
    const auth = await requireOwner(req, res);
    if (!auth) return;
    const memberId = String(req.body?.memberId || '');

    const target = memberId
      ? await prisma.user.findFirst({
          where: { id: memberId, tenantId: auth.tenantId, role: 'USER' },
          select: { id: true, name: true, email: true, orgRole: true, isEmailVerified: true, invitedAt: true },
        })
      : null;
    const targetError = ownershipTransferTargetError(target, auth.userId);
    if (targetError || !target) {
      return res.status(400).json({ error: targetError });
    }

    const owner = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { name: true, email: true, phone: true, verificationMethod: true },
    });
    if (!owner) return res.status(404).json({ error: 'Compte introuvable.' });

    const code = generateOtpCode();
    await prisma.tenant.update({
      where: { id: auth.tenantId },
      data: {
        ownershipTransferToId: target.id,
        ownershipTransferCodeHash: await hashOtpCode(code),
        ownershipTransferExpiresAt: new Date(Date.now() + OWNERSHIP_TRANSFER_TTL_MS),
        ownershipTransferAttempts: 0,
      },
    });

    const targetName = target.name || target.email;
    const { sentVia } = await sendAccountMessage({
      to: { name: owner.name || 'Bonjour', email: owner.email, phone: owner.phone },
      method: resolveAuthOtpMethod(owner.verificationMethod) as VerificationMethod,
      shortText:
        `EventMaster : code de confirmation du transfert de propriété à ${targetName} : *${code}* (valable 15 min). ` +
        `Si vous n'êtes pas à l'origine de cette demande, changez votre mot de passe.`,
      email: {
        subject: 'Confirmez le transfert de propriété de votre organisation',
        title: 'Transfert de propriété',
        eyebrow: 'Sécurité',
        headerEmoji: '🔐',
        paragraphs: [
          `Vous avez demandé à transférer la propriété de votre organisation à ${targetName}.`,
          'Saisissez ce code dans EventMaster pour confirmer. Il est valable 15 minutes.',
          'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message et changez votre mot de passe.',
        ],
        code,
      },
    });

    return res.json({
      message: `Un code de confirmation vous a été envoyé par ${maskedChannel(sentVia)}.`,
      targetName,
      expiresInMinutes: OWNERSHIP_TRANSFER_TTL_MS / 60000,
    });
  } catch (error) {
    console.error('Erreur requestOwnershipTransfer:', error);
    return res.status(500).json({ error: 'Impossible de lancer le transfert de propriété.' });
  }
}

/** 2e étape : le propriétaire saisit le code ; la propriété change de main. */
export async function confirmOwnershipTransfer(req: AuthenticatedRequest, res: Response) {
  try {
    const auth = await requireOwner(req, res);
    if (!auth) return;
    const code = String(req.body?.code || '').trim();

    const tenant = await prisma.tenant.findUnique({
      where: { id: auth.tenantId },
      select: {
        name: true,
        ownershipTransferToId: true,
        ownershipTransferCodeHash: true,
        ownershipTransferExpiresAt: true,
        ownershipTransferAttempts: true,
      },
    });
    if (!tenant) return res.status(404).json({ error: 'Organisation introuvable.' });

    const pendingError = pendingTransferError(
      {
        toId: tenant.ownershipTransferToId,
        codeHash: tenant.ownershipTransferCodeHash,
        expiresAt: tenant.ownershipTransferExpiresAt,
        attempts: tenant.ownershipTransferAttempts,
      },
      OTP_MAX_ATTEMPTS,
    );
    if (pendingError) return res.status(400).json({ error: pendingError });

    if (!(await verifyOtpCode(code, tenant.ownershipTransferCodeHash))) {
      await prisma.tenant.update({
        where: { id: auth.tenantId },
        data: { ownershipTransferAttempts: { increment: 1 } },
      });
      return res.status(400).json({ error: 'Code incorrect.', field: 'code' });
    }

    // Le membre visé peut avoir changé depuis la demande : on revérifie.
    const target = await prisma.user.findFirst({
      where: { id: tenant.ownershipTransferToId!, tenantId: auth.tenantId, role: 'USER' },
      select: { id: true, name: true, email: true, phone: true, verificationMethod: true, orgRole: true, isEmailVerified: true, invitedAt: true },
    });
    const targetError = ownershipTransferTargetError(target, auth.userId);
    if (targetError || !target) {
      await prisma.tenant.update({
        where: { id: auth.tenantId },
        data: { ownershipTransferToId: null, ownershipTransferCodeHash: null, ownershipTransferExpiresAt: null, ownershipTransferAttempts: 0 },
      });
      return res.status(400).json({ error: targetError });
    }

    const roles = rolesAfterTransfer();
    await prisma.$transaction([
      prisma.tenant.update({
        where: { id: auth.tenantId },
        data: {
          managerId: target.id,
          ownershipTransferToId: null,
          ownershipTransferCodeHash: null,
          ownershipTransferExpiresAt: null,
          ownershipTransferAttempts: 0,
        },
      }),
      prisma.user.update({ where: { id: target.id }, data: { orgRole: roles.newOwnerOrgRole } }),
      prisma.user.update({ where: { id: auth.userId }, data: { orgRole: roles.previousOwnerOrgRole } }),
    ]);
    invalidateOrgAccessCache(undefined, auth.tenantId);
    invalidateSessionCache(target.id);
    invalidateSessionCache(auth.userId);

    void sendAccountMessage({
      to: { name: target.name || 'Bonjour', email: target.email, phone: target.phone },
      method: resolveAuthOtpMethod(target.verificationMethod) as VerificationMethod,
      shortText: `EventMaster : vous êtes désormais propriétaire de *${tenant.name}*. Vous gérez l'abonnement, la facturation et l'équipe.`,
      email: {
        subject: `Vous êtes propriétaire de ${tenant.name} sur EventMaster`,
        title: 'Nouvelle propriété',
        eyebrow: 'Organisation',
        headerEmoji: '🔑',
        paragraphs: [
          `La propriété de ${tenant.name} vous a été transférée.`,
          'Vous gérez désormais l’abonnement, la facturation, le numéro de reversement et l’équipe.',
        ],
      },
    }).catch((err) => console.error('[ownershipTransfer] notification nouveau propriétaire:', err));

    return res.json({
      message: `${target.name || target.email} est désormais propriétaire de l’organisation. Vous restez manager.`,
    });
  } catch (error) {
    console.error('Erreur confirmOwnershipTransfer:', error);
    return res.status(500).json({ error: 'Impossible de confirmer le transfert de propriété.' });
  }
}

/** Annule un transfert en attente. */
export async function cancelOwnershipTransfer(req: AuthenticatedRequest, res: Response) {
  try {
    const auth = await requireOwner(req, res);
    if (!auth) return;
    await prisma.tenant.update({
      where: { id: auth.tenantId },
      data: { ownershipTransferToId: null, ownershipTransferCodeHash: null, ownershipTransferExpiresAt: null, ownershipTransferAttempts: 0 },
    });
    return res.json({ message: 'Transfert de propriété annulé.' });
  } catch (error) {
    console.error('Erreur cancelOwnershipTransfer:', error);
    return res.status(500).json({ error: 'Impossible d’annuler le transfert.' });
  }
}
