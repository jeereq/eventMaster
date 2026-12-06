import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../db';
import { AuthenticatedRequest, invalidateSessionCache, signUserToken } from '../middleware/auth';
import { passwordPolicyError } from '../utils/passwordPolicy';
import { OTP_MAX_ATTEMPTS } from '../services/otpService';
import { formatTenantResponse, parseAccountKind } from '../utils/tenantAccess';
import { grantWelcomeAiTokens } from '../services/welcomeAiTokens';
import { isPlanAllowedForAccountKind, resolvePendingSignupPlan } from '../config/plansConfig';
import { recordUserLegalAcceptance } from '../services/legalService';
import {
  ACCOUNT_KIND_SUPERADMIN_ONLY,
  invalidateOrgAccessCache,
  resolveOrgAccess,
} from '../services/permissionsService';
import { listUserOrganizations } from '../services/orgMembershipService';
import { resolveCommercialByReferralCode } from '../services/commercialService';
import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpCode,
  getOtpExpiryDate,
  isOtpExpired,
  canResendOtp,
  sendRegistrationOtp,
  maskEmail,
  maskPhone,
  VerificationMethod,
} from '../services/otpService';
import { loadPlatformSettings, getContactDestinations, assertAuthOtpMethodAllowed, resolveAuthOtpMethod, defaultAuthOtpMethod, getCommercialPermissions } from '../services/platformSettingsService';
import { resolvePhoneFields } from '../utils/phone';
import { wrapBrandedEmail } from '../utils/brandedMessaging';
import { escapeHtml, getPlatformBrand } from '../utils/brandingUtils';
import { getJwtSecret } from '../config/security';
import { isPasswordSetupPurpose, TEAM_INVITE_PURPOSE } from '../services/teamAccountPolicy';

async function issueAndSendOtp(params: {
  userId: string;
  name: string;
  email: string;
  phone?: string | null;
  method: VerificationMethod;
  invitedToTeam?: boolean;
  invitedByCommercial?: boolean;
  invitedByAdmin?: boolean;
  initialPassword?: string;
}) {
  const code = generateOtpCode();
  const otpHash = await hashOtpCode(code);
  const otpExpiresAt = getOtpExpiryDate();

  await prisma.user.update({
    where: { id: params.userId },
    data: {
      otpHash,
      otpExpiresAt,
      otpAttempts: 0,
      verificationMethod: params.method,
      verificationToken: null,
      isEmailVerified: false,
    },
  });

  const { sentVia } = await sendRegistrationOtp({
    name: params.name,
    email: params.email,
    phone: params.phone,
    code,
    method: params.method,
    invitedToTeam: params.invitedToTeam,
    invitedByCommercial: params.invitedByCommercial,
    invitedByAdmin: params.invitedByAdmin,
    initialPassword: params.initialPassword,
  });

  // Repli sur l'e-mail : on aligne la méthode enregistrée sur le canal réellement utilisé.
  if (sentVia !== params.method) {
    await prisma.user.update({
      where: { id: params.userId },
      data: { verificationMethod: sentVia },
    });
  }

  return sentVia;
}

function otpChannelLabel(method: VerificationMethod): string {
  return method === 'WHATSAPP' ? 'WhatsApp' : method === 'SMS' ? 'SMS' : 'e-mail';
}

/** Phrase ajoutée au message quand le code n'a pas pu partir par le canal demandé. */
function otpFallbackNotice(requested: VerificationMethod, sentVia: VerificationMethod): string {
  if (requested === sentVia) return '';
  return ` L'envoi par ${otpChannelLabel(requested)} a échoué : le code vous a été envoyé par e-mail à la place.`;
}

/** Message de confirmation du lien de réinitialisation, selon le canal réellement utilisé. */
function resetLinkSentMessage(requested: VerificationMethod, sentVia: VerificationMethod): string {
  const via = sentVia === 'WHATSAPP' ? 'sur WhatsApp' : `par ${otpChannelLabel(sentVia)}`;
  const base = `Si le compte existe, un lien de réinitialisation a été envoyé ${via}.`;
  if (requested === sentVia) return base;
  return `${base} L'envoi par ${otpChannelLabel(requested)} a échoué : le lien est parti par e-mail à la place.`;
}

function publicUser(user: {
  id: string;
  email: string;
  name: string | null;
  phone?: string | null;
  phoneCountryCode?: string | null;
  avatarUrl?: string | null;
  role: string;
  orgRole?: string | null;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    phoneCountryCode: user.phoneCountryCode ?? null,
    avatarUrl: user.avatarUrl ?? null,
    role: user.role,
    orgRole: user.orgRole ?? null,
    commercialPermissions: user.role === 'COMMERCIAL' ? getCommercialPermissions(user.id) : null,
  };
}

function buildAuthToken(
  user: { id: string; tenantId: string | null; role: string; tokenVersion: number },
  options?: { impersonatedBy?: string; expiresIn?: string; activeTenantId?: string | null },
) {
  const active = options?.activeTenantId;
  return signUserToken(
    {
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role as 'SUPER_ADMIN' | 'COMMERCIAL' | 'USER',
      tv: user.tokenVersion,
      impersonatedBy: options?.impersonatedBy,
      // Organisation active (multi-organisation) : seulement si ce n'est pas celle d'origine.
      ...(active && active !== user.tenantId ? { at: active } : {}),
    },
    // Une session support reste courte même quand elle est rafraîchie.
    options?.expiresIn || (options?.impersonatedBy ? '2h' : '24h'),
  );
}

export async function register(req: Request, res: Response) {
  try {
    const platform = loadPlatformSettings();
    if (platform.maintenanceMode) {
      return res.status(503).json({
        error: 'maintenance',
        message: platform.maintenanceMessage || 'La plateforme est en maintenance.',
      });
    }
    if (!platform.allowRegistration) {
      return res.status(403).json({
        error: 'Les inscriptions sont actuellement fermées. Contactez le support pour créer une organisation.',
      });
    }

    const { email, password, name, tenantName, phone, phoneCountryCode, nationalNumber, verificationMethod = 'EMAIL', acceptTerms, acceptPrivacy, referralCode, accountKind: rawAccountKind, intent: rawIntent, plan: rawPlan } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Tous les champs sont obligatoires (email, password, name)' });
    }

    const registerPasswordError = passwordPolicyError(password);
    if (registerPasswordError) {
      return res.status(400).json({ error: registerPasswordError });
    }

    if (!acceptTerms || !acceptPrivacy) {
      return res.status(400).json({ error: 'Vous devez accepter les conditions d\'utilisation et la politique de confidentialité.' });
    }

    const methodCheck = assertAuthOtpMethodAllowed(verificationMethod, platform);
    if (!methodCheck.ok) {
      return res.status(400).json({ error: methodCheck.error });
    }
    const method = methodCheck.method as VerificationMethod;
    const phoneFields = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });

    if ((method === 'WHATSAPP' || method === 'SMS') && !phoneFields.phone) {
      return res.status(400).json({
        error: `Le numéro de téléphone est obligatoire pour la validation par ${method === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}.`,
      });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ error: 'Cet email est déjà utilisé' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    let referredByCommercialId: string | null = null;
    if (referralCode) {
      const commercial = await resolveCommercialByReferralCode(String(referralCode));
      if (!commercial) {
        return res.status(400).json({ error: 'Code parrainage commercial invalide.' });
      }
      referredByCommercialId = commercial.id;
    }

    const accountKind = parseAccountKind(rawAccountKind);
    const pendingPlan = resolvePendingSignupPlan(
      typeof rawPlan === 'string' ? rawPlan : null,
      accountKind,
    );
    const resolvedTenantName = String(tenantName || '').trim() || (accountKind === 'CLIENT' ? String(name).trim() : '');
    if (!resolvedTenantName) {
      return res.status(400).json({ error: 'Le nom de l’organisation est obligatoire.' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: resolvedTenantName,
          plan: 'FREE',
          pendingPlan: pendingPlan ?? undefined,
          accountKind,
          referredByCommercialId,
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          name,
          phone: phoneFields.phone,
          phoneCountryCode: phoneFields.phoneCountryCode,
          role: 'USER',
          tenantId: tenant.id,
          isEmailVerified: false,
          verificationMethod: method,
        },
      });

      await tx.tenant.update({
        where: { id: tenant.id },
        data: { managerId: user.id },
      });

      return { user, tenant };
    });

    await recordUserLegalAcceptance({
      userId: result.user.id,
      acceptTerms: true,
      acceptPrivacy: true,
      ipAddress: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || null,
      userAgent: (req.headers['user-agent'] as string) || null,
    });

    let welcomeTokens: {
      granted: boolean;
      offer: string;
      tokensCount: number;
      valueFc: number;
    } = { granted: false, offer: 'none', tokensCount: 0, valueFc: 0 };
    try {
      const grant = await grantWelcomeAiTokens({
        userId: result.user.id,
        tenantId: result.tenant.id,
        accountKind,
        intent: typeof rawIntent === 'string' ? rawIntent : null,
        planKey: pendingPlan,
        moment: 'signup',
      });
      welcomeTokens = {
        granted: !grant.skipped,
        offer: grant.offer.key,
        tokensCount: grant.tokensCount,
        valueFc: grant.valueFc,
      };
    } catch (grantError) {
      console.error('[register] welcome AI tokens:', grantError);
      welcomeTokens = { granted: false, offer: 'error', tokensCount: 0, valueFc: 0 };
    }

    const sentVia = await issueAndSendOtp({
      userId: result.user.id,
      name,
      email,
      phone: phoneFields.phone,
      method,
    });

    const destination =
      (sentVia === 'WHATSAPP' || sentVia === 'SMS') && phoneFields.phone
        ? maskPhone(phoneFields.phone)
        : maskEmail(email);

    return res.status(201).json({
      message:
        (sentVia === 'WHATSAPP'
          ? `Compte créé ! Un code OTP a été envoyé sur WhatsApp (${destination}). Saisissez-le pour activer votre compte.`
          : sentVia === 'SMS'
            ? `Compte créé ! Un code OTP a été envoyé par SMS (${destination}). Saisissez-le pour activer votre compte.`
            : `Compte créé ! Un code OTP a été envoyé par e-mail (${destination}). Saisissez-le pour activer votre compte.`)
        + otpFallbackNotice(method, sentVia),
      requiresVerification: true,
      verificationMethod: sentVia,
      destination,
      email: result.user.email,
      user: publicUser(result.user),
      tenant: formatTenantResponse(result.tenant),
      welcomeTokens,
    });
  } catch (error: any) {
    console.error('Erreur lors de l\'inscription:', error);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de l\'inscription' });
  }
}

export async function verifyOtp(req: Request, res: Response) {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ error: 'L\'e-mail et le code OTP sont requis.' });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { tenant: true },
    });

    if (!user) {
      return res.status(400).json({ error: 'Code invalide ou compte introuvable.' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ error: 'Ce compte est déjà validé. Vous pouvez vous connecter.' });
    }

    if (isOtpExpired(user.otpExpiresAt)) {
      return res.status(400).json({ error: 'Le code OTP a expiré. Demandez un nouveau code.', expired: true });
    }

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      return res.status(400).json({
        error: 'Trop de tentatives. Demandez un nouveau code.',
        expired: true,
      });
    }

    const valid = await verifyOtpCode(String(otp).trim(), user.otpHash);
    if (!valid) {
      const attempts = user.otpAttempts + 1;
      const exhausted = attempts >= OTP_MAX_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: exhausted
          ? { otpAttempts: attempts, otpHash: null, otpExpiresAt: null }
          : { otpAttempts: attempts },
      });
      if (exhausted) {
        return res.status(400).json({
          error: 'Trop de tentatives. Demandez un nouveau code.',
          expired: true,
        });
      }
      return res.status(400).json({ error: 'Code OTP incorrect.' });
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        isEmailVerified: true,
        otpHash: null,
        otpExpiresAt: null,
        otpAttempts: 0,
        verificationToken: null,
      },
    });

    const token = buildAuthToken(updatedUser);

    const access =
      updatedUser.tenantId && updatedUser.role === 'USER'
        ? await resolveOrgAccess(updatedUser.id, updatedUser.tenantId)
        : null;

    return res.json({
      message: 'Compte validé avec succès ! Connexion en cours...',
      token,
      user: publicUser(updatedUser),
      tenant: user.tenant ? formatTenantResponse(user.tenant) : null,
      access,
    });
  } catch (error: any) {
    console.error('Erreur verifyOtp:', error);
    return res.status(500).json({ error: 'Erreur lors de la validation du code OTP.' });
  }
}

export async function resendOtp(req: Request, res: Response) {
  try {
    const { email, verificationMethod } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'L\'adresse e-mail est requise.' });
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return res.json({ message: 'Si le compte existe, un nouveau code OTP a été envoyé.' });
    }

    if (user.isEmailVerified) {
      return res.status(400).json({ error: 'Ce compte est déjà validé.' });
    }

    if (!canResendOtp(user.updatedAt, user.otpExpiresAt)) {
      return res.status(429).json({ error: 'Veuillez patienter une minute avant de redemander un code.' });
    }

    const method = resolveAuthOtpMethod(
      verificationMethod || user.verificationMethod || defaultAuthOtpMethod(),
    ) as VerificationMethod;

    if ((method === 'WHATSAPP' || method === 'SMS') && !user.phone) {
      return res.status(400).json({
        error: `Aucun numéro de téléphone associé à ce compte pour validation par ${method === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}.`,
      });
    }

    const sentVia = await issueAndSendOtp({
      userId: user.id,
      name: user.name || 'Utilisateur',
      email: user.email,
      phone: user.phone,
      method,
    });

    const destination =
      (sentVia === 'WHATSAPP' || sentVia === 'SMS') && user.phone ? maskPhone(user.phone) : maskEmail(user.email);

    return res.json({
      message:
        sentVia === 'WHATSAPP'
          ? `Un nouveau code OTP a été envoyé sur WhatsApp (${destination}).`
          : sentVia === 'SMS'
            ? `Un nouveau code OTP a été envoyé par SMS (${destination}).`
            : `Un nouveau code OTP a été envoyé par e-mail (${destination}).${otpFallbackNotice(method, sentVia)}`,
      verificationMethod: sentVia,
      destination,
    });
  } catch (error: any) {
    console.error('Erreur resendOtp:', error);
    return res.status(500).json({ error: 'Impossible de renvoyer le code OTP.' });
  }
}

export async function login(req: Request, res: Response) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Veuillez saisir votre email (ou téléphone) et mot de passe' });
    }

    const identifier = String(email).trim();
    const digits = identifier.replace(/[^\d]/g, '');
    const phoneCandidates = Array.from(new Set([
      identifier,
      identifier.startsWith('+') ? identifier : digits ? `+${digits}` : '',
    ].filter(Boolean)));

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier },
          ...phoneCandidates.map((phone) => ({ phone })),
        ],
      },
      include: { tenant: true },
    });

    if (!user) {
      return res.status(401).json({ error: 'Identifiants incorrects' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Identifiants incorrects' });
    }

    if (!user.isEmailVerified && user.role !== 'SUPER_ADMIN' && user.role !== 'COMMERCIAL') {
      // Canal par lequel le dernier code est réellement parti (aligné sur le repli e-mail à l'envoi).
      const pendingMethod = user.verificationMethod || resolveAuthOtpMethod(defaultAuthOtpMethod());
      const pendingByPhone = (pendingMethod === 'WHATSAPP' || pendingMethod === 'SMS') && Boolean(user.phone);
      const deliveredMethod: VerificationMethod = pendingByPhone ? (pendingMethod as VerificationMethod) : 'EMAIL';
      return res.status(403).json({
        error: `Votre compte n'est pas encore validé. Saisissez le code OTP reçu ${deliveredMethod === 'WHATSAPP' ? 'sur WhatsApp' : `par ${otpChannelLabel(deliveredMethod)}`}.`,
        notVerified: true,
        email: user.email,
        verificationMethod: deliveredMethod,
        destination: pendingByPhone && user.phone ? maskPhone(user.phone) : maskEmail(user.email),
      });
    }

    const token = buildAuthToken(user);

    const access =
      user.tenantId && user.role === 'USER'
        ? await resolveOrgAccess(user.id, user.tenantId)
        : null;

    return res.json({
      token,
      user: publicUser(user),
      tenant: user.tenant ? formatTenantResponse(user.tenant) : null,
      access,
    });
  } catch (error: any) {
    console.error('Erreur lors de la connexion:', error);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de la connexion' });
  }
}

/** @deprecated Conservé pour les anciens liens e-mail — préférer verifyOtp */
export async function verifyEmail(req: Request, res: Response) {
  try {
    const { token } = req.query;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Jeton de vérification manquant ou invalide' });
    }

    const user = await prisma.user.findFirst({
      where: { verificationToken: token },
      include: { tenant: true },
    });

    if (!user) {
      return res.status(400).json({ error: 'Le jeton de vérification est invalide ou a expiré' });
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        isEmailVerified: true,
        verificationToken: null,
        otpHash: null,
        otpExpiresAt: null,
      },
    });

    const jwtToken = buildAuthToken(updatedUser);

    return res.json({
      message: 'Votre compte a été confirmé avec succès ! Connexion automatique en cours...',
      token: jwtToken,
      user: publicUser(updatedUser),
      tenant: user.tenant ? formatTenantResponse(user.tenant) : null,
    });
  } catch (error: any) {
    console.error('Erreur lors de la vérification du compte:', error);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de la vérification du compte' });
  }
}

async function sendSessionProfile(
  req: AuthenticatedRequest,
  res: Response,
  userId: string,
  activeTenantId: string | null,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { tenant: true },
  });

  if (!user) {
    return res.status(404).json({ error: 'Utilisateur non trouvé.' });
  }

  // Multi-organisation : l'organisation active peut différer de celle d'origine (déjà vérifiée).
  const tenantId = activeTenantId ?? user.tenantId;
  const tenant =
    tenantId && tenantId !== user.tenantId
      ? await prisma.tenant.findUnique({ where: { id: tenantId } })
      : user.tenant;
  const [access, organizations] = await Promise.all([
    tenantId ? resolveOrgAccess(user.id, tenantId) : Promise.resolve(null),
    user.role === 'USER' ? listUserOrganizations(user.id) : Promise.resolve([]),
  ]);

  const token = buildAuthToken(user, {
    impersonatedBy: req.user?.impersonatedBy,
    activeTenantId: tenant?.id ?? null,
  });

  return res.json({
    token,
    user: {
      ...publicUser({ ...user, orgRole: access ? access.orgRole : user.orgRole }),
      impersonatedBy: req.user?.impersonatedBy || null,
    },
    tenant: tenant ? formatTenantResponse(tenant) : null,
    access,
    organizations,
    activeTenantId: tenant?.id ?? null,
  });
}

export async function getProfile(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    return await sendSessionProfile(req, res, req.user.id, req.user.tenantId);
  } catch (error: any) {
    console.error('Erreur lors de la récupération du profil:', error);
    return res.status(500).json({ error: 'Erreur interne lors de la récupération du profil.' });
  }
}

/** Organisations du compte (multi-organisation). */
export async function listOrganizations(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    const organizations = req.user.role === 'USER' ? await listUserOrganizations(req.user.id) : [];
    return res.json({ organizations, activeTenantId: req.user.tenantId });
  } catch (error) {
    console.error('Erreur lors de la liste des organisations:', error);
    return res.status(500).json({ error: 'Erreur interne lors de la liste des organisations.' });
  }
}

/** Bascule la session vers une autre organisation du compte : renvoie un nouveau jeton. */
export async function switchOrganization(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    if (req.user.role !== 'USER') {
      return res.status(403).json({ error: 'Seuls les comptes organisation peuvent changer d’organisation.' });
    }
    const tenantId = typeof req.body?.tenantId === 'string' ? req.body.tenantId : '';
    const organizations = await listUserOrganizations(req.user.id);
    if (!organizations.some((o) => o.tenantId === tenantId)) {
      return res.status(403).json({ error: 'Vous n’êtes pas membre de cette organisation.' });
    }
    return await sendSessionProfile(req, res, req.user.id, tenantId);
  } catch (error) {
    console.error('Erreur lors du changement d’organisation:', error);
    return res.status(500).json({ error: 'Erreur interne lors du changement d’organisation.' });
  }
}

/** Quitte une organisation secondaire (jamais celle d'origine). */
export async function leaveOrganization(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Non authentifié.' });
    const tenantId = String(req.params.tenantId || '');
    const membership = await prisma.orgMembership.findUnique({
      where: { userId_tenantId: { userId: req.user.id, tenantId } },
      select: { id: true },
    });
    if (!membership) {
      return res.status(404).json({ error: 'Appartenance introuvable (l’organisation d’origine ne peut pas être quittée ici).' });
    }
    await prisma.$transaction([
      prisma.eventStaff.deleteMany({ where: { userId: req.user.id, event: { tenantId } } }),
      prisma.roomStaff.deleteMany({ where: { userId: req.user.id, room: { tenantId } } }),
      prisma.orgMembership.delete({ where: { id: membership.id } }),
    ]);
    invalidateSessionCache(req.user.id);
    invalidateOrgAccessCache(req.user.id, tenantId);
    // Si on quittait l'organisation active, on revient à celle d'origine.
    const stillActive = req.user.tenantId !== tenantId ? req.user.tenantId : null;
    return await sendSessionProfile(req, res, req.user.id, stillActive);
  } catch (error) {
    console.error('Erreur lors du départ de l’organisation:', error);
    return res.status(500).json({ error: 'Erreur interne lors du départ de l’organisation.' });
  }
}

export async function refreshSession(req: AuthenticatedRequest, res: Response) {
  return getProfile(req, res);
}

export async function updateProfile(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }

    const { name, phone, phoneCountryCode, nationalNumber, avatarUrl, password, currentPassword, tenantName, accountKind } = req.body;

    if (accountKind !== undefined && accountKind !== null && String(accountKind).trim() !== '') {
      return res.status(403).json({ error: ACCOUNT_KIND_SUPERADMIN_ONLY });
    }

    if (!name) {
      return res.status(400).json({ error: 'Le nom est obligatoire.' });
    }

    const phoneFields = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });
    const updateData: any = {
      name,
      phone: phoneFields.phone,
      phoneCountryCode: phoneFields.phoneCountryCode,
    };
    if (typeof avatarUrl === 'string') {
      updateData.avatarUrl = avatarUrl.trim() || null;
    }
    if (avatarUrl === null) {
      updateData.avatarUrl = null;
    }

    const changesPassword = typeof password === 'string' && password.trim() !== '';
    if (changesPassword) {
      const newPasswordError = passwordPolicyError(password);
      if (newPasswordError) {
        return res.status(400).json({ error: newPasswordError });
      }
      const current = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { passwordHash: true },
      });
      const currentOk =
        typeof currentPassword === 'string' &&
        currentPassword.length > 0 &&
        Boolean(current) &&
        (await bcrypt.compare(currentPassword, current!.passwordHash));
      if (!currentOk) {
        return res.status(403).json({ error: 'Mot de passe actuel incorrect.', field: 'currentPassword' });
      }
      updateData.passwordHash = await bcrypt.hash(password, 10);
      // Déconnecte toutes les autres sessions ; un nouveau jeton est renvoyé à celle-ci.
      updateData.tokenVersion = { increment: 1 };
    }

    const profileAccess = req.user.tenantId
      ? await resolveOrgAccess(req.user.id, req.user.tenantId)
      : null;

    // Renommer l'organisation : propriétaire uniquement (un nom inchangé passe pour tout le monde).
    const requestedTenantName = typeof tenantName === 'string' ? tenantName.trim() : '';
    let canRenameTenant = false;
    if (requestedTenantName && req.user.tenantId) {
      const currentTenant = await prisma.tenant.findUnique({
        where: { id: req.user.tenantId },
        select: { name: true },
      });
      const isChange = (currentTenant?.name ?? '').trim() !== requestedTenantName;
      canRenameTenant = isChange && Boolean(profileAccess?.isOwner || req.user.impersonatedBy);
      if (isChange && !canRenameTenant) {
        return res.status(403).json({
          error: 'Seul le propriétaire peut renommer l’organisation.',
          field: 'tenantName',
        });
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: req.user!.id },
        data: updateData,
      });

      let updatedTenant = null;
      if (req.user!.tenantId) {
        const tenantData: { name?: string } = {};
        if (canRenameTenant) tenantData.name = requestedTenantName;
        if (Object.keys(tenantData).length > 0) {
          updatedTenant = await tx.tenant.update({
            where: { id: req.user!.tenantId },
            data: tenantData,
          });
        } else {
          updatedTenant = await tx.tenant.findUnique({
            where: { id: req.user!.tenantId },
          });
        }
      }

      return { user: updatedUser, tenant: updatedTenant };
    });

    if (changesPassword) invalidateSessionCache(result.user.id);

    return res.json({
      message: 'Profil mis à jour avec succès !',
      user: publicUser(result.user),
      tenant: result.tenant ? formatTenantResponse(result.tenant) : null,
      ...(changesPassword
        ? { token: buildAuthToken(result.user, { impersonatedBy: req.user.impersonatedBy, activeTenantId: req.user.tenantId }) }
        : {}),
    });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour du profil:', error);
    return res.status(500).json({ error: 'Erreur interne lors de la mise à jour du profil.' });
  }
}

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

export async function forgotPassword(req: Request, res: Response) {
  try {
    const { method = 'EMAIL' } = req.body;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';

    if (!email) {
      return res.status(400).json({ error: 'Veuillez saisir votre adresse e-mail ou numéro de téléphone' });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: email }, { phone: email }],
      },
    });

    if (!user) {
      // Même réponse qu'un compte existant, pour ne pas révéler les adresses inscrites.
      const requested = resolveAuthOtpMethod(method) as VerificationMethod;
      return res.json({ message: resetLinkSentMessage(requested, requested), method: requested });
    }

    const methodCheck = assertAuthOtpMethodAllowed(method);
    if (!methodCheck.ok) {
      return res.status(400).json({ error: methodCheck.error });
    }
    const resolvedMethod = methodCheck.method;

    const resetToken = jwt.sign(
      { userId: user.id, purpose: 'password-reset', tv: user.tokenVersion },
      getJwtSecret(),
      { expiresIn: '1h' },
    );

    const resetLink = `${FRONTEND_URL}/reset-password?token=${resetToken}`;

    // Passe à true quand le lien est parti par WhatsApp ou SMS ; sinon, repli sur l'e-mail.
    let sentByPhone = false;

    if (resolvedMethod === 'WHATSAPP') {
      if (!user.phone) {
        return res.status(400).json({
          error: 'Aucun numéro WhatsApp associé à ce compte. Utilisez l’e-mail ou mettez à jour votre profil.',
        });
      }
      const { sendRealWhatsApp } = await import('../services/notificationService');
      const whatsappBody = `Bonjour *${user.name || 'Utilisateur'}*,\n\nVous avez demandé la réinitialisation de votre mot de passe sur *EventMaster*.\n\nVeuillez cliquer sur le lien suivant pour définir un nouveau mot de passe (valable 1 heure) :\n👉 ${resetLink}\n\nSi vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer ce message.\n\nL'équipe EventMaster ✨`;
      const waResult = await sendRealWhatsApp(user.phone, whatsappBody);
      sentByPhone = waResult.success;
      if (!waResult.success) {
        console.warn(`[forgotPassword] Échec de l'envoi WhatsApp, repli sur l'e-mail : ${waResult.error || 'erreur inconnue'}`);
      }
    } else if (resolvedMethod === 'SMS') {
      if (!user.phone) {
        return res.status(400).json({
          error: 'Aucun numéro de téléphone associé à ce compte pour l’envoi par SMS. Utilisez l’e-mail ou mettez à jour votre profil.',
        });
      }
      const { sendRealSms } = await import('../services/notificationService');
      const smsBody = `EventMaster : réinitialisation de votre mot de passe (valable 1h) : ${resetLink}`;
      const smsResult = await sendRealSms(user.phone, smsBody);
      sentByPhone = smsResult.success;
      if (!smsResult.success) {
        console.warn(`[forgotPassword] Échec de l'envoi SMS (${smsResult.provider}), repli sur l'e-mail : ${smsResult.error || 'erreur inconnue'}`);
      }
    }

    if (!sentByPhone) {
      const { sendRealEmail } = await import('../services/notificationService');
      const brand = getPlatformBrand();
      const { platformName } = getContactDestinations();
      const emailSubject = `Réinitialisation de votre mot de passe - ${platformName}`;
      const emailText = `Bonjour ${user.name || 'Utilisateur'},\n\nVous avez demandé la réinitialisation de votre mot de passe sur ${platformName}. Veuillez cliquer sur le lien suivant pour définir un nouveau mot de passe (valable 1 heure) :\n${resetLink}\n\nSi vous n'avez pas demandé cette réinitialisation, vous pouvez ignorer cet e-mail.\n\nCordialement,\nL'équipe ${platformName}`;
      const emailHtml = wrapBrandedEmail({
        branding: brand,
        orgName: platformName,
        title: 'Réinitialisation de mot de passe',
        eyebrow: 'Sécurité',
        headerEmoji: '🔑',
        innerHtml: `
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Bonjour <strong>${escapeHtml(user.name || 'Utilisateur')}</strong>,</p>
          <p style="margin:0;font-size:15px;line-height:1.6;color:#334155;">Nous avons reçu une demande de réinitialisation de mot de passe pour votre compte ${escapeHtml(platformName)}.</p>
        `,
        cta: { href: resetLink, label: 'Réinitialiser mon mot de passe' },
        footerNote: 'Lien valable 1 heure. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.',
      });
      await sendRealEmail(user.email, emailSubject, emailText, emailHtml);
    }

    const sentVia: VerificationMethod = sentByPhone ? (resolvedMethod as VerificationMethod) : 'EMAIL';
    return res.json({
      message: resetLinkSentMessage(resolvedMethod as VerificationMethod, sentVia),
      method: sentVia,
    });
  } catch (error: any) {
    console.error('Erreur forgotPassword:', error);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de la demande de réinitialisation' });
  }
}

export async function resetPassword(req: Request, res: Response) {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({ error: 'Le jeton et le mot de passe sont obligatoires.' });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, getJwtSecret());
    } catch {
      return res.status(400).json({ error: 'Le jeton de réinitialisation est invalide ou a expiré.' });
    }

    if (!decoded || !isPasswordSetupPurpose(decoded.purpose) || !decoded.userId) {
      return res.status(400).json({ error: 'Le jeton de réinitialisation est invalide.' });
    }

    const resetPasswordError = passwordPolicyError(password);
    if (resetPasswordError) {
      return res.status(400).json({ error: resetPasswordError });
    }

    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user) {
      return res.status(404).json({ error: 'Utilisateur non trouvé.' });
    }

    // Un lien ne sert qu'une fois : il porte la version de session du moment de la demande.
    if ((decoded.tv ?? 0) !== user.tokenVersion) {
      return res.status(400).json({ error: 'Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide.' });
    }

    // Invitation d'équipe : ouvrir le lien reçu prouve le canal ; le compte est activé.
    const isInvite = decoded.purpose === TEAM_INVITE_PURPOSE;
    const passwordHash = await bcrypt.hash(password, 10);
    const updated = await prisma.user.updateMany({
      where: { id: user.id, tokenVersion: user.tokenVersion },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        ...(isInvite
          ? { invitedAt: null, isEmailVerified: true, otpHash: null, otpExpiresAt: null, otpAttempts: 0, verificationToken: null }
          : {}),
      },
    });
    if (updated.count === 0) {
      return res.status(400).json({ error: 'Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide.' });
    }
    invalidateSessionCache(user.id);

    return res.json({
      message: isInvite
        ? 'Votre compte est activé ! Connectez-vous avec votre e-mail et votre nouveau mot de passe.'
        : 'Votre mot de passe a été réinitialisé avec succès ! Vous pouvez maintenant vous connecter.',
    });
  } catch (error: any) {
    console.error('Erreur resetPassword:', error);
    return res.status(500).json({ error: 'Erreur interne du serveur lors de la réinitialisation du mot de passe' });
  }
}

/** Utilitaire partagé pour création d'utilisateur avec OTP (équipe, admin) */
export async function setupUserOtpVerification(params: {
  userId: string;
  name: string;
  email: string;
  phone?: string | null;
  method: VerificationMethod;
  invitedToTeam?: boolean;
  invitedByCommercial?: boolean;
  invitedByAdmin?: boolean;
  initialPassword?: string;
}) {
  return issueAndSendOtp(params);
}
