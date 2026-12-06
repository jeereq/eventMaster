import { Request, Response, NextFunction } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { prisma } from '../db';
import { createTtlCache } from '../utils/ttlCache';
import { getJwtSecret } from '../config/security';
import {
  classifyEventRoute,
  decideLicenseAccess,
  EVENT_DAY_WINDOW_AFTER_HOURS,
  EVENT_DAY_WINDOW_BEFORE_HOURS,
  isWithinEventDayWindow,
  LICENSE_GRACE_DAYS,
  licenseGraceEndsAt,
  type EventRouteClass,
} from '../services/licenseAccessPolicy';
import {
  parseSessionClaims,
  resolveSessionUser,
  type SessionUserState,
} from '../services/sessionPolicy';

const LICENSE_CACHE_TTL_MS = 60_000;
const licenseCache = createTtlCache<{
  accountKind: string;
  licenseActive: boolean;
  licenseExpiresAt: Date | null;
}>(LICENSE_CACHE_TTL_MS);

export function invalidateLicenseCache(tenantId: string) {
  licenseCache.delete(tenantId);
}

export interface AuthTokenPayload {
  userId: string;
  tenantId: string | null;
  role: 'SUPER_ADMIN' | 'COMMERCIAL' | 'USER';
  /** Version des sessions de l'utilisateur au moment de la signature (voir User.tokenVersion). */
  tv: number;
  impersonatedBy?: string;
  /** Organisation active (multi-organisation), quand ce n'est pas celle d'origine. */
  at?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    tenantId: string | null;
    role: 'SUPER_ADMIN' | 'COMMERCIAL' | 'USER';
    impersonatedBy?: string;
  };
}

export function signUserToken(payload: AuthTokenPayload, expiresIn: string = '24h') {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: expiresIn as SignOptions['expiresIn'] });
}

const SESSION_STATE_TTL_MS = 30_000;
const sessionStateCache = createTtlCache<SessionUserState | null>(SESSION_STATE_TTL_MS);

/** À appeler après tout changement de rôle, d'organisation ou de tokenVersion d'un utilisateur. */
export function invalidateSessionCache(userId: string) {
  sessionStateCache.delete(userId);
}

async function loadSessionState(userId: string): Promise<SessionUserState | null> {
  const cached = sessionStateCache.get(userId);
  if (cached !== undefined) return cached;
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, tenantId: true, tokenVersion: true, memberships: { select: { tenantId: true } } },
  });
  const state = row
    ? {
        role: row.role,
        tenantId: row.tenantId,
        tokenVersion: row.tokenVersion,
        memberTenantIds: row.memberships.map((m) => m.tenantId),
      }
    : null;
  sessionStateCache.set(userId, state);
  return state;
}

/** Utilisateur authentifié par l'en-tête Bearer, ou null (absent, invalide, expiré ou révoqué). */
async function authenticateRequest(req: Request): Promise<AuthenticatedRequest['user'] | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.split(' ')[1];
  let payload: unknown;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
  const claims = parseSessionClaims(payload);
  if (!claims) return null;
  return resolveSessionUser(claims, await loadSessionState(claims.userId));
}

export async function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  try {
    const user = await authenticateRequest(req);
    if (user) req.user = user;
  } catch (error) {
    /* ignore invalid token on public routes */
    console.warn('[Auth Middleware] Session optionnelle ignorée:', error);
  }
  next();
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.headers.authorization?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Accès non autorisé. Token manquant ou invalide.' });
  }

  let user: AuthenticatedRequest['user'] | null;
  try {
    user = await authenticateRequest(req);
  } catch (error) {
    console.error('[Auth Middleware] Erreur lors de la vérification de la session:', error);
    return res.status(500).json({ error: 'Erreur interne lors de la vérification de la session.' });
  }
  if (!user) {
    return res.status(401).json({ error: 'Token invalide ou expiré.' });
  }
  req.user = user;
  next();
}

export function requireRole(roles: ('SUPER_ADMIN' | 'COMMERCIAL' | 'USER')[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges insuffisants.' });
    }

    next();
  };
}

/** Un événement de l'organisation (ou celui demandé) est-il dans la fenêtre « jour J » ? */
async function hasEventInDayWindow(tenantId: string, route: EventRouteClass, now: Date): Promise<boolean> {
  if (route.kind === 'event-desk') {
    const event = await prisma.event.findFirst({
      where: { id: route.eventId, tenantId },
      select: { date: true, endsAt: true },
    });
    return Boolean(event && isWithinEventDayWindow(event, now));
  }
  if (route.kind === 'desk-list') {
    const from = new Date(now.getTime() - EVENT_DAY_WINDOW_AFTER_HOURS * 3_600_000);
    const to = new Date(now.getTime() + EVENT_DAY_WINDOW_BEFORE_HOURS * 3_600_000);
    const candidates = await prisma.event.findMany({
      where: { tenantId, date: { lte: to }, OR: [{ date: { gte: from } }, { endsAt: { gte: from } }] },
      select: { date: true, endsAt: true },
      take: 20,
    });
    return candidates.some((event) => isWithinEventDayWindow(event, now));
  }
  return false;
}

async function checkLicense(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  route: EventRouteClass,
) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }

  // SUPER_ADMIN, COMMERCIAL (sans organisation) et session support contournent la licence
  if (req.user.role === 'SUPER_ADMIN' || req.user.role === 'COMMERCIAL' || req.user.impersonatedBy) {
    return next();
  }

  const tenantId = req.user.tenantId;
  if (!tenantId) {
    return res.status(403).json({ error: 'Tenant non identifié. Accès refusé.' });
  }

  try {
    let tenant = licenseCache.get(tenantId);
    if (!tenant) {
      const row = await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { accountKind: true, licenseActive: true, licenseExpiresAt: true },
      });
      if (!row) {
        return res.status(404).json({ error: 'Organisation non trouvée.' });
      }
      tenant = row;
      licenseCache.set(tenantId, row);
    }

    if (tenant.accountKind === 'CLIENT') {
      return next();
    }

    const now = new Date();
    const decision = decideLicenseAccess({
      licenseActive: tenant.licenseActive,
      licenseExpiresAt: tenant.licenseExpiresAt,
      method: req.method,
      route,
      now,
    });
    if (decision.allow) {
      if (decision.mode !== 'active') res.setHeader('X-License-Mode', decision.mode);
      return next();
    }

    if (decision.licenseError === 'INACTIVE') {
      return res.status(403).json({
        error: 'Votre licence est inactive. Veuillez contacter l\'administrateur ou régulariser votre abonnement.',
        licenseError: 'INACTIVE',
      });
    }

    // Jour J : l'accueil d'un événement proche reste ouvert, même après la période de grâce.
    if (decision.needsEventDayCheck && (await hasEventInDayWindow(tenantId, route, now))) {
      res.setHeader('X-License-Mode', 'event-day');
      return next();
    }

    const expiredOn = new Date(tenant.licenseExpiresAt as Date).toLocaleDateString('fr-FR');
    const graceEnd = licenseGraceEndsAt(tenant.licenseExpiresAt);
    const inGrace = Boolean(graceEnd && now.getTime() < graceEnd.getTime());
    return res.status(403).json({
      error: inGrace
        ? `Votre licence a expiré le ${expiredOn}. Pendant ${LICENSE_GRACE_DAYS} jours, vos données restent consultables et l’accueil des invités reste ouvert ; renouvelez votre abonnement pour créer ou modifier.`
        : `Votre licence a expiré le ${expiredOn}. Veuillez renouveler votre abonnement.`,
      licenseError: 'EXPIRED',
      licenseGraceEndsAt: graceEnd ? graceEnd.toISOString() : null,
    });
  } catch (error) {
    console.error('[Auth Middleware] Erreur lors de la vérification de la licence:', error);
    return res.status(500).json({ error: 'Erreur interne lors de la vérification de la licence.' });
  }
}

/**
 * Licence requise. Expirée depuis moins de 7 jours : lecture seule.
 * Désactivée par un admin : tout est bloqué.
 */
export async function requireActiveLicense(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return checkLicense(req, res, next, { kind: 'other' });
}

/**
 * Variante du routeur `/events` : en plus de la lecture seule, l'accueil (scan, check-in,
 * notes protocole) reste ouvert pendant la grâce, puis pour les événements « jour J ».
 */
export async function requireActiveLicenseForEvents(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return checkLicense(req, res, next, classifyEventRoute(req.method, req.path));
}
