import { Response } from 'express';
import { passwordPolicyError } from '../utils/passwordPolicy';
import { AuthenticatedRequest, invalidateLicenseCache, invalidateSessionCache } from '../middleware/auth';
import { prisma } from '../db';
import { PlanType, Role, TenantAccountKind } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { parseAccountKind } from '../utils/tenantAccess';
import { getPlansConfiguration, PAID_PLAN_KEYS, accountKindForPlanAssignment, normalizePlanKey, resolveDurationDaysForPlan, billingCycleFromDurationDays } from '../config/plansConfig';
import {
  loadSubscriptionPlansFromDb,
  saveSubscriptionPlansToDb,
} from '../services/subscriptionPlanCatalogService';
import { ensureCommercialReferralCode, resolveCommissionRates } from '../services/commercialService';
import { isPlatformStaff } from '../middleware/platformAccess';
import {
  assertCommercialOwnsTenant,
  commercialReferredTenantFilter,
  isPlatformCommercial,
} from '../services/platformCommercialScope';
import { formatInvoiceForApi } from '../services/invoiceService';
import { ensureMandatoryRsvpFieldsOnContent } from '../utils/mandatoryRsvpFields';
import { ensurePublicTemplateVariables } from '../services/invitationTemplateAiService';
import {
  computeExtendedExpiry,
  issueTenantPlanInvoice,
  resolveBillingAction,
  type TenantBillingAction,
} from '../services/tenantBillingService';
import { resolvePhoneFields } from '../utils/phone';
import {
  loadPlatformSettings,
  savePlatformSettingsDurable,
  mergeSettingsUpdate,
  maskSecretsForAdmin,
  DEFAULT_PLATFORM_SETTINGS,
  getCommercialPermissions,
  setCommercialPermissions,
  removeCommercialPermissions,
} from '../services/platformSettingsService';
import { auditReq } from '../services/adminAuditService';
import { canActOnTenant, commercialTenantScope, OUT_OF_SCOPE_ERROR, PLATFORM_STAFF_ONLY_ERROR } from '../services/commercialScopePolicy';
import { deleteAdminRecord, deleteAdminRecords } from '../services/adminDeleteService';
import { parseBulkDeleteRequest } from '../services/adminBulkDeletePolicy';
import { adminPager, adminQueryString, adminSearch, listPayload, prismaAnd } from '../utils/adminPager';
import { grantWelcomeAtPlanActivation } from '../services/welcomeAiTokens';
import { extractEventDonationsConfig } from '../services/donationsAccess';
import { countTenantGuestsForQuota } from '../services/tenantPeriodService';
import { setupUserOtpVerification } from './authController';
import { sendAdminUserWelcomeEmail, type VerificationMethod } from '../services/otpService';

// Get global system statistics and list of all tenants (Super Admin only)
export async function getSystemStats(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges plateforme requis.' });
    }

    const commercialId = isPlatformCommercial(req.user?.role) ? req.user?.id : undefined;
    const tenantWhere = commercialId ? commercialReferredTenantFilter(commercialId) : {};
    const now = new Date();

    const [
      tenantCount,
      userCount,
      eventCount,
      guestCount,
      verifiedUsers,
      licensesActive,
      planGroups,
      kindGroups,
      roleGroups,
      orgRoleGroups,
      checkedIn,
      openTasks,
      overdueTasks,
      upcomingEvents,
    ] = await Promise.all([
      prisma.tenant.count({ where: tenantWhere }),
      commercialId
        ? prisma.user.count({ where: { tenant: tenantWhere } })
        : prisma.user.count(),
      commercialId
        ? prisma.event.count({ where: { tenant: tenantWhere } })
        : prisma.event.count(),
      commercialId
        ? prisma.guest.count({ where: { event: { tenant: tenantWhere } } })
        : prisma.guest.count(),
      commercialId
        ? prisma.user.count({ where: { isEmailVerified: true, tenant: tenantWhere } })
        : prisma.user.count({ where: { isEmailVerified: true } }),
      prisma.tenant.count({
        where: {
          ...tenantWhere,
          licenseActive: true,
          OR: [{ licenseExpiresAt: null }, { licenseExpiresAt: { gt: now } }],
        },
      }),
      prisma.tenant.groupBy({
        by: ['plan'],
        where: tenantWhere,
        _count: { _all: true },
      }),
      prisma.tenant.groupBy({
        by: ['accountKind'],
        where: tenantWhere,
        _count: { _all: true },
      }),
      commercialId
        ? prisma.user.groupBy({
            by: ['role'],
            where: { tenant: tenantWhere },
            _count: { _all: true },
          })
        : prisma.user.groupBy({
            by: ['role'],
            _count: { _all: true },
          }),
      prisma.user.groupBy({
        by: ['orgRole'],
        where: commercialId
          ? { role: 'USER', tenant: tenantWhere }
          : { role: 'USER' },
        _count: { _all: true },
      }),
      commercialId
        ? prisma.guest.count({ where: { checkedInAt: { not: null }, event: { tenant: tenantWhere } } })
        : prisma.guest.count({ where: { checkedInAt: { not: null } } }),
      commercialId
        ? prisma.eventTask.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] }, event: { tenant: tenantWhere } } })
        : prisma.eventTask.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } } }),
      commercialId
        ? prisma.eventTask.count({
            where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] }, dueAt: { lt: now }, event: { tenant: tenantWhere } },
          })
        : prisma.eventTask.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] }, dueAt: { lt: now } } }),
      commercialId
        ? prisma.event.count({ where: { date: { gte: now }, tenant: tenantWhere } })
        : prisma.event.count({ where: { date: { gte: now } } }),
    ]);

    const [ownerCount, staffUserCount, clientUserCount, noTenantUserCount] = await Promise.all([
      prisma.tenant.count({
        where: { ...tenantWhere, managerId: { not: null } },
      }),
      commercialId
        ? prisma.user.count({
            where: {
              tenant: tenantWhere,
              OR: [{ eventStaff: { some: {} } }, { roomStaff: { some: {} } }],
            },
          })
        : prisma.user.count({
            where: {
              OR: [{ eventStaff: { some: {} } }, { roomStaff: { some: {} } }],
            },
          }),
      commercialId
        ? prisma.user.count({ where: { tenant: { ...tenantWhere, accountKind: 'CLIENT' } } })
        : prisma.user.count({ where: { tenant: { accountKind: 'CLIENT' } } }),
      commercialId ? Promise.resolve(0) : prisma.user.count({ where: { tenantId: null } }),
    ]);

    const planCounts: Record<string, number> = {};
    for (const row of planGroups) planCounts[row.plan] = row._count._all;
    const accountKindCounts: Record<string, number> = {};
    for (const row of kindGroups) accountKindCounts[row.accountKind] = row._count._all;
    const userRoleCounts: Record<string, number> = {};
    for (const row of roleGroups) userRoleCounts[row.role] = row._count._all;
    const orgRoleCounts: Record<string, number> = {};
    for (const row of orgRoleGroups) orgRoleCounts[row.orgRole || 'NONE'] = row._count._all;

    return res.json({
      stats: {
        tenants: tenantCount,
        users: userCount,
        events: eventCount,
        guests: guestCount,
        verifiedUsers,
        unverifiedUsers: Math.max(0, userCount - verifiedUsers),
        licensesActive,
        checkedIn,
        openTasks,
        overdueTasks,
        upcomingEvents,
        owners: ownerCount,
        staffUsers: staffUserCount,
        clientUsers: clientUserCount,
        noTenantUsers: noTenantUserCount,
      },
      planCounts,
      accountKindCounts,
      userRoleCounts,
      orgRoleCounts,
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération des stats admin:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des statistiques globales' });
  }
}

export async function listAdminTenants(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges plateforme requis.' });
    }

    const commercialId = isPlatformCommercial(req.user?.role) ? req.user?.id : undefined;
    const { page, pageSize, skip } = adminPager(req);
    const q = adminSearch(req);
    const plan = adminQueryString(req, 'plan');
    const accountKind = adminQueryString(req, 'accountKind');
    const license = adminQueryString(req, 'license');
    const sort = adminQueryString(req, 'sort') || 'createdAt';
    const now = new Date();

    const where: Record<string, unknown> = {
      ...(commercialId ? commercialReferredTenantFilter(commercialId) : {}),
      ...(plan ? { plan: plan as PlanType } : {}),
      ...(accountKind ? { accountKind } : {}),
    };

    if (license === 'active') {
      where.licenseActive = true;
      prismaAnd(where, { OR: [{ licenseExpiresAt: null }, { licenseExpiresAt: { gt: now } }] });
    } else if (license === 'expired') {
      where.licenseExpiresAt = { lte: now };
    } else if (license === 'inactive') {
      where.licenseActive = false;
    }

    if (q) {
      prismaAnd(where, {
        OR: [
          { id: q },
          { name: { contains: q, mode: 'insensitive' } },
          { manager: { name: { contains: q, mode: 'insensitive' } } },
          { manager: { email: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const orderBy =
      sort === 'events'
        ? { events: { _count: 'desc' as const } }
        : sort === 'name'
          ? { name: 'asc' as const }
          : { createdAt: 'desc' as const };

    const [rows, total] = await Promise.all([
      prisma.tenant.findMany({
        where,
        include: {
          manager: { select: { name: true, email: true } },
          _count: { select: { events: true, users: true } },
        },
        orderBy,
        skip,
        take: pageSize,
      }),
      prisma.tenant.count({ where }),
    ]);

    const guestUsages = await Promise.all(
      rows.map((t) => countTenantGuestsForQuota(t.id)),
    );

    return res.json(
      listPayload(
        rows.map((t, index) => ({
          id: t.id,
          name: t.name,
          plan: t.plan,
          licenseActive: t.licenseActive,
          licenseExpiresAt: t.licenseExpiresAt,
          licenseKey: t.licenseKey,
          createdAt: t.createdAt,
          managerName: t.manager?.name || 'Aucun',
          managerEmail: t.manager?.email || 'Aucun',
          eventsCount: t._count.events,
          usersCount: t._count.users,
          accountKind: t.accountKind,
          billingCycle: t.billingCycle,
          guestsPeriodCount: guestUsages[index]?.periodGuests ?? 0,
          guestsTotalCount: guestUsages[index]?.totalHistoricalGuests ?? 0,
          maxGuests: guestUsages[index]?.maxGuests ?? 50,
          periodLabel: guestUsages[index]?.periodLabel,
        })),
        total,
        page,
        pageSize,
      ),
    );
  } catch (error) {
    console.error('Erreur liste organisations admin:', error);
    return res.status(500).json({ error: 'Impossible de charger les organisations.' });
  }
}

const SUBSCRIPTION_REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  APPROVED: 'Approuvée',
  REJECTED: 'Rejetée',
};

export async function getTenantSubscriptionHistory(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges plateforme requis.' });
    }

    const tenantId = req.params.id as string;

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        plan: true,
        licenseActive: true,
        licenseExpiresAt: true,
        createdAt: true,
      },
    });

    if (!tenant) {
      return res.status(404).json({ error: 'Organisation non trouvée.' });
    }

    if (isPlatformCommercial(req.user?.role) && req.user?.id) {
      const owns = await assertCommercialOwnsTenant(req.user.id, tenantId);
      if (!owns) {
        return res.status(403).json({ error: 'Accès réservé aux organisations que vous avez parrainées.' });
      }
    }

    const [requests, invoices, guestUsage] = await Promise.all([
      prisma.subscriptionRequest.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        include: {
          platformInvoice: {
            select: {
              id: true,
              invoiceNumber: true,
              plan: true,
              amount: true,
              currency: true,
              status: true,
              type: true,
              billingPeriod: true,
              periodStart: true,
              periodEnd: true,
              durationDays: true,
              sentAt: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.platformInvoice.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
      countTenantGuestsForQuota(tenantId),
    ]);

    const requestEntries = requests.map((r) => ({
      id: r.id,
      kind: 'REQUEST' as const,
      date: r.createdAt,
      plan: r.requestedPlan,
      durationDays: r.durationDays,
      status: r.status,
      statusLabel: SUBSCRIPTION_REQUEST_STATUS_LABELS[r.status] || r.status,
      proofOfPayment: r.proofOfPayment,
      processedAt: r.status !== 'PENDING' ? r.updatedAt : null,
      invoice: r.platformInvoice
        ? formatInvoiceForApi({ ...r.platformInvoice, tenant: { name: tenant.name } })
        : null,
    }));

    const linkedInvoiceIds = new Set(
      requests.map((r) => r.platformInvoice?.id).filter(Boolean),
    );

    const invoiceEntries = invoices
      .filter((inv) => !linkedInvoiceIds.has(inv.id))
      .map((inv) => ({
        id: inv.id,
        kind: 'INVOICE' as const,
        date: inv.createdAt,
        plan: inv.plan,
        durationDays: inv.durationDays,
        invoice: formatInvoiceForApi({ ...inv, tenant: { name: tenant.name } }),
      }));

    const history = [...requestEntries, ...invoiceEntries].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );

    return res.json({
      tenant,
      history,
      requestsCount: requests.length,
      invoicesCount: invoices.length,
      guestUsage,
    });
  } catch (error: any) {
    console.error('Erreur getTenantSubscriptionHistory:', error);
    return res.status(500).json({ error: 'Impossible de charger l\'historique des abonnements.' });
  }
}

export async function getAdminInvoices(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges plateforme requis.' });
    }

    const { period, tenantId } = req.query;
    const commercialId = isPlatformCommercial(req.user?.role) ? req.user?.id : undefined;
    if (commercialId && typeof tenantId === 'string' && tenantId.trim()) {
      const owns = await assertCommercialOwnsTenant(commercialId, tenantId.trim());
      if (!owns) {
        return res.status(403).json({ error: 'Accès réservé aux organisations que vous avez parrainées.' });
      }
    }

    const where: { billingPeriod?: string; tenantId?: string; tenant?: { referredByCommercialId: string } } = {};

    if (typeof period === 'string' && period.trim()) {
      where.billingPeriod = period.trim();
    }
    if (typeof tenantId === 'string' && tenantId.trim()) {
      where.tenantId = tenantId.trim();
    } else if (commercialId) {
      where.tenant = commercialReferredTenantFilter(commercialId);
    }

    const invoices = await prisma.platformInvoice.findMany({
      where,
      include: {
        tenant: { select: { name: true } },
        commercialCommissions: {
          include: {
            commercial: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return res.json({
      invoices: invoices.map(formatInvoiceForApi),
    });
  } catch (error: any) {
    console.error('Erreur getAdminInvoices:', error);
    return res.status(500).json({ error: 'Impossible de charger les factures.' });
  }
}

// Create a new tenant (SaaS organization)
export async function createTenant(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: 'Accès refusé. Privilèges plateforme requis.' });
    }

    const { name, plan, licenseActive, licenseExpiresAt, licenseKey, accountKind: rawAccountKind } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Le nom de l\'organisation est requis.' });
    }

    const nextPlanKey = normalizePlanKey((plan as string) || 'FREE');
    const nextPlan = nextPlanKey as PlanType;
    const accountKind =
      req.user?.role === 'SUPER_ADMIN' && rawAccountKind
        ? parseAccountKind(rawAccountKind)
        : accountKindForPlanAssignment(nextPlanKey, 'ORGANIZER');

    const newTenant = await prisma.tenant.create({
      data: {
        name,
        plan: nextPlan,
        accountKind,
        licenseActive: licenseActive !== undefined ? Boolean(licenseActive) : true,
        licenseExpiresAt: licenseExpiresAt ? new Date(licenseExpiresAt) : null,
        licenseKey: licenseKey || null,
        referredByCommercialId:
          req.user?.role === 'COMMERCIAL' ? req.user.id : null,
      },
    });

    await auditReq(req, {
      action: 'TENANT_CREATE',
      targetType: 'tenant',
      targetId: newTenant.id,
      tenantId: newTenant.id,
      summary: `Organisation « ${newTenant.name} » créée (${newTenant.plan})`,
      metadata: { plan: newTenant.plan, accountKind: newTenant.accountKind },
    });

    return res.status(201).json({ message: 'Organisation créée avec succès', tenant: newTenant });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'organisation:', error);
    return res.status(500).json({ error: 'Erreur lors de la création de l\'organisation' });
  }
}

// Update tenant plan and license details
export async function updateTenantPlanOrLicense(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const id = req.params.id as string;
    const {
      name,
      plan,
      licenseActive,
      licenseExpiresAt,
      licenseKey,
      billing,
      accountKind: rawAccountKind,
    } = req.body;

    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Organisation introuvable.' });
    }

    const newPlanKey = normalizePlanKey(String(plan ?? existing.plan));
    const newPlan = newPlanKey as PlanType;
    const nextAccountKind =
      req.user?.role === 'SUPER_ADMIN' && rawAccountKind
        ? parseAccountKind(rawAccountKind, existing.accountKind)
        : existing.accountKind;
    let nextExpiry = licenseExpiresAt !== undefined
      ? licenseExpiresAt
        ? new Date(licenseExpiresAt)
        : null
      : existing.licenseExpiresAt;

    const billingPayload = billing as {
      issueInvoice?: boolean;
      action?: TenantBillingAction;
      durationDays?: number;
      extendLicense?: boolean;
      discountPercent?: number;
      approvedAmount?: number;
    } | undefined;

    const durationDays = resolveDurationDaysForPlan(
      newPlanKey,
      billingPayload?.durationDays ? parseInt(String(billingPayload.durationDays), 10) : null,
    );

    if (billingPayload?.extendLicense && newPlanKey !== 'FREE' && PAID_PLAN_KEYS.includes(newPlanKey)) {
      nextExpiry = computeExtendedExpiry(existing.licenseExpiresAt, durationDays);
    }

    const updatedTenant = await prisma.tenant.update({
      where: { id },
      data: {
        name: name !== undefined ? name : undefined,
        plan: newPlan,
        accountKind: nextAccountKind,
        licenseActive: licenseActive !== undefined ? Boolean(licenseActive) : undefined,
        licenseExpiresAt: licenseExpiresAt !== undefined ? nextExpiry : undefined,
        licenseKey: licenseKey !== undefined ? licenseKey : undefined,
        licenseExpiryWarningFor:
          billingPayload?.extendLicense || billingPayload?.issueInvoice ? null : undefined,
        billingCycle:
          newPlanKey === 'FREE'
            ? 'PERIOD'
            : billingPayload?.extendLicense || billingPayload?.issueInvoice
              ? billingCycleFromDurationDays(durationDays)
              : undefined,
        pendingPlan: newPlanKey === 'FREE' ? existing.pendingPlan : null,
      },
    });
    invalidateLicenseCache(id);

    let billingResult = null;
    if (
      billingPayload?.issueInvoice &&
      newPlanKey !== 'FREE' &&
      PAID_PLAN_KEYS.includes(newPlanKey)
    ) {
      const parsedDiscount =
        billingPayload.discountPercent !== undefined && billingPayload.discountPercent !== null
          ? parseFloat(String(billingPayload.discountPercent))
          : undefined;
      const parsedApproved =
        billingPayload.approvedAmount !== undefined && billingPayload.approvedAmount !== null
          ? parseFloat(String(billingPayload.approvedAmount))
          : undefined;

      if (parsedDiscount !== undefined && (isNaN(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 100)) {
        return res.status(400).json({ error: 'La réduction doit être entre 0 et 100 %.' });
      }

      const action = resolveBillingAction(existing.plan, newPlan, billingPayload.action);
      const periodStart = new Date();
      const periodEnd =
        nextExpiry ??
        (() => {
          const d = new Date(periodStart);
          d.setDate(d.getDate() + durationDays);
          return d;
        })();

      billingResult = await issueTenantPlanInvoice({
        tenantId: id,
        tenantName: updatedTenant.name,
        plan: newPlan,
        billing: {
          action,
          durationDays,
          discountPercent: parsedDiscount,
          approvedAmount: parsedApproved,
          periodStart,
          periodEnd,
        },
      });
    }

    const discountNote =
      billingResult?.pricing.discountAmount && billingResult.pricing.discountAmount > 0
        ? ` Réduction ${billingResult.pricing.discountPercent} % appliquée.`
        : '';
    const invoiceNote = billingResult?.invoice
      ? ` Facture ${billingResult.invoice.invoiceNumber} envoyée.${discountNote}`
      : '';
    const commercialNote =
      billingResult?.commercialNotified.length
        ? ` Commerciaux informés : ${billingResult.commercialNotified.join(', ')}.`
        : '';

    if (newPlanKey !== 'FREE' && existing.managerId) {
      try {
        await grantWelcomeAtPlanActivation({
          userId: existing.managerId,
          tenantId: id,
          planKey: newPlanKey,
          accountKind: nextAccountKind,
        });
      } catch (err) {
        console.error('[admin] welcome forfait payant:', err);
      }
    }

    await auditReq(req, {
      action: 'TENANT_UPDATE',
      targetType: 'tenant',
      targetId: updatedTenant.id,
      tenantId: updatedTenant.id,
      summary: `Organisation « ${updatedTenant.name} » mise à jour`,
      metadata: {
        before: {
          name: existing.name,
          plan: existing.plan,
          licenseActive: existing.licenseActive,
          licenseExpiresAt: existing.licenseExpiresAt,
        },
        after: {
          name: updatedTenant.name,
          plan: updatedTenant.plan,
          licenseActive: updatedTenant.licenseActive,
          licenseExpiresAt: updatedTenant.licenseExpiresAt,
        },
        invoiceIssued: Boolean(billingResult?.invoice),
      },
    });

    return res.json({
      message: `Organisation mise à jour.${invoiceNote}${commercialNote}`,
      tenant: updatedTenant,
      billing: billingResult
        ? {
            action: billingPayload?.action ?? resolveBillingAction(existing.plan, newPlan),
            pricing: billingResult.pricing,
            invoice: billingResult.invoice
              ? {
                  id: billingResult.invoice.id,
                  invoiceNumber: billingResult.invoice.invoiceNumber,
                  amount: billingResult.invoice.amount,
                }
              : null,
            commercialNotified: billingResult.commercialNotified,
          }
        : null,
    });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour du tenant:', error);
    return res.status(500).json({ error: 'Erreur lors de la mise à jour de l\'organisation' });
  }
}

// Delete tenant and all associated data
export async function deleteTenant(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const outcome = await deleteAdminRecord(req, 'tenant', String(req.params.id));
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  return res.json({ message: 'Tenant supprimé avec succès' });
}

// Get all users across the platform
export async function getAllUsers(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const { page, pageSize, skip } = adminPager(req);
    const q = adminSearch(req);
    const role = adminQueryString(req, 'role');
    const orgRole = adminQueryString(req, 'orgRole');
    const verified = adminQueryString(req, 'verified');
    const tenantName = adminQueryString(req, 'org');

    const where: Record<string, unknown> = {
      ...(role ? { role: role as Role } : {}),
      ...(orgRole ? { orgRole } : {}),
      ...(verified === 'verified' ? { isEmailVerified: true } : {}),
      ...(verified === 'unverified' ? { isEmailVerified: false } : {}),
      ...(tenantName ? { tenant: { name: tenantName } } : {}),
    };
    if (q) {
      prismaAnd(where, {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { tenant: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: {
          tenant: {
            select: {
              name: true,
              plan: true,
              accountKind: true,
              licenseActive: true,
              licenseExpiresAt: true,
              managerId: true,
            },
          },
          _count: {
            select: {
              eventStaff: true,
              roomStaff: true,
              managedTenants: true,
              referredTenants: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.user.count({ where }),
    ]);

    return res.json(
      listPayload(
        users.map((u) => {
          const isOwner = Boolean(u.tenant && u.tenant.managerId === u.id) || u._count.managedTenants > 0;
          return {
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone,
            phoneCountryCode: u.phoneCountryCode,
            verificationMethod: u.verificationMethod,
            role: u.role,
            orgRole: u.orgRole,
            tenantId: u.tenantId,
            isEmailVerified: u.isEmailVerified,
            tenantName: u.tenant?.name || (u.role === 'SUPER_ADMIN' || u.role === 'COMMERCIAL' ? 'Aucune (plateforme)' : 'Sans organisation'),
            tenantPlan: u.tenant?.plan || null,
            tenantAccountKind: u.tenant?.accountKind || null,
            tenantLicenseActive: u.tenant?.licenseActive ?? null,
            tenantLicenseExpiresAt: u.tenant?.licenseExpiresAt || null,
            isOwner,
            eventStaffCount: u._count.eventStaff,
            roomStaffCount: u._count.roomStaff,
            referredTenantsCount: u._count.referredTenants,
            referralCode: u.referralCode,
            createdAt: u.createdAt,
            updatedAt: u.updatedAt,
            commissionRate: u.commissionRate,
            renewalCommissionRate: u.renewalCommissionRate,
            commercialPermissions: u.role === 'COMMERCIAL' ? getCommercialPermissions(u.id) : null,
          };
        }),
        total,
        page,
        pageSize,
      ),
    );
  } catch (error: any) {
    console.error('Erreur lors de la récupération des utilisateurs:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des utilisateurs' });
  }
}

// Create a new user (Super Admin only)
export async function createUser(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const {
      name,
      email,
      password,
      role,
      isEmailVerified,
      tenantId,
      commissionRate,
      renewalCommissionRate,
      phone,
      phoneCountryCode,
      nationalNumber,
      verificationMethod,
      subscription,
      sendNotification = true,
    } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'L\'adresse email et le mot de passe sont requis.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail },
    });

    if (existingUser) {
      return res.status(400).json({ error: 'Un utilisateur avec cette adresse email existe déjà.' });
    }

    const phoneFields = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });
    const resolvedMethod: VerificationMethod =
      (verificationMethod as VerificationMethod) || (phoneFields.phone ? 'WHATSAPP' : 'EMAIL');
    const shouldVerify = isEmailVerified !== undefined ? Boolean(isEmailVerified) : false;

    const createPasswordError = passwordPolicyError(password);
    if (createPasswordError) {
      return res.status(400).json({ error: createPasswordError });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const resolvedRole = (role as Role) || 'USER';
    let resolvedTenantId = resolvedRole === 'COMMERCIAL' ? null : (tenantId || null);

    // Si un abonnement / tenant particulier est demandé et qu'aucun tenant n'est rattaché
    if (!resolvedTenantId && subscription && typeof subscription === 'object' && resolvedRole === 'USER') {
      const planKey = (subscription.plan as PlanType) || 'FREE';
      if (planKey !== 'FREE') {
        const orgName = (name || cleanEmail).trim();
        const autoTenant = await prisma.tenant.create({
          data: {
            name: orgName,
            plan: planKey,
            accountKind: subscription.accountKind ? (subscription.accountKind as TenantAccountKind) : 'CLIENT',
            licenseActive: subscription.licenseActive !== undefined ? Boolean(subscription.licenseActive) : true,
            licenseExpiresAt: subscription.licenseExpiresAt
              ? new Date(subscription.licenseExpiresAt)
              : subscription.durationDays
                ? new Date(Date.now() + Number(subscription.durationDays) * 24 * 3600 * 1000)
                : null,
          },
        });
        resolvedTenantId = autoTenant.id;
      }
    }

    const newUser = await prisma.user.create({
      data: {
        name: name ? String(name).trim() : null,
        email: cleanEmail,
        passwordHash,
        phone: phoneFields.phone,
        phoneCountryCode: phoneFields.phoneCountryCode,
        role: resolvedRole,
        isEmailVerified: shouldVerify,
        verificationMethod: resolvedMethod,
        tenantId: resolvedTenantId,
        commissionRate: resolvedRole === 'COMMERCIAL'
          ? resolveCommissionRates({ first: commissionRate, renewal: renewalCommissionRate }).first
          : null,
        renewalCommissionRate: resolvedRole === 'COMMERCIAL'
          ? resolveCommissionRates({ first: commissionRate, renewal: renewalCommissionRate }).renewal
          : null,
      },
    });

    if (newUser.role === 'COMMERCIAL') {
      await ensureCommercialReferralCode(newUser.id);
      if (req.body.commercialPermissions) {
        await setCommercialPermissions(newUser.id, req.body.commercialPermissions);
      }
    }

    // Gestion du manager si tenant rattaché
    let tenantName: string | null = null;
    if (resolvedTenantId && resolvedRole === 'USER') {
      const tenant = await prisma.tenant.findUnique({ where: { id: resolvedTenantId } });
      if (tenant) {
        tenantName = tenant.name;
        if (!tenant.managerId) {
          await prisma.tenant.update({
            where: { id: resolvedTenantId },
            data: { managerId: newUser.id },
          });
        }
      }
    }

    // Gestion notification / e-mail de confirmation
    let notificationSent = false;
    let notificationError: string | null = null;
    let notificationChannel: string | null = null;

    if (sendNotification !== false) {
      try {
        if (!shouldVerify) {
          // L'e-mail n'est pas encore vérifié : envoyer le code OTP d'activation
          const sentVia = await setupUserOtpVerification({
            userId: newUser.id,
            name: newUser.name || newUser.email,
            email: newUser.email,
            phone: newUser.phone,
            method: resolvedMethod,
            invitedByAdmin: true,
            initialPassword: password,
          });
          notificationSent = true;
          notificationChannel = sentVia;
        } else {
          // L'e-mail est déjà vérifié : envoyer un e-mail de bienvenue avec identifiants
          const result = await sendAdminUserWelcomeEmail({
            name: newUser.name || newUser.email,
            email: newUser.email,
            password,
            role: newUser.role,
            tenantName,
          });
          notificationSent = result.success;
          notificationChannel = 'EMAIL';
          if (!result.success && result.error) {
            notificationError = result.error;
          }
        }
      } catch (notifErr: any) {
        console.error('[createUser] Erreur lors de l’envoi de la notification:', notifErr);
        notificationError = notifErr?.message || 'Erreur lors de l’envoi de l’e-mail';
      }
    }

    await auditReq(req, {
      action: 'USER_CREATE',
      targetType: 'user',
      targetId: newUser.id,
      tenantId: newUser.tenantId,
      summary: `Utilisateur ${newUser.email} créé (${newUser.role}) — notification ${notificationSent ? 'envoyée' : 'non envoyée'}`,
      metadata: { role: newUser.role, tenantId: newUser.tenantId, notificationSent, notificationError },
    });

    const successMsg = notificationSent
      ? !shouldVerify
        ? `Utilisateur créé. Un code de validation et de confirmation a été envoyé par ${notificationChannel === 'WHATSAPP' ? 'WhatsApp' : notificationChannel === 'SMS' ? 'SMS' : 'e-mail'} à ${newUser.email}.`
        : `Utilisateur créé. Un e-mail de confirmation avec identifiants a été envoyé à ${newUser.email}.`
      : notificationError
        ? `Utilisateur créé avec succès, mais la notification n'a pas pu être envoyée (${notificationError}).`
        : 'Utilisateur créé avec succès.';

    return res.status(201).json({
      message: successMsg,
      user: newUser,
      notificationSent,
      notificationError,
    });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'utilisateur:', error);
    return res.status(500).json({ error: error.message || 'Erreur lors de la création de l\'utilisateur' });
  }
}

// Resend verification / welcome notification to a user (Super Admin only)
export async function resendUserVerification(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const id = req.params.id as string;
    const user = await prisma.user.findUnique({
      where: { id },
      include: { tenant: { select: { name: true } } },
    });

    if (!user) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    const { method: reqMethod } = req.body || {};
    const method: VerificationMethod =
      (reqMethod as VerificationMethod) || (user.verificationMethod as VerificationMethod) || (user.phone ? 'WHATSAPP' : 'EMAIL');

    if (!user.isEmailVerified) {
      const sentVia = await setupUserOtpVerification({
        userId: user.id,
        name: user.name || user.email,
        email: user.email,
        phone: user.phone,
        method,
        invitedByAdmin: true,
      });

      await auditReq(req, {
        action: 'USER_RESEND_OTP',
        targetType: 'user',
        targetId: user.id,
        summary: `Code OTP renvoyé à ${user.email} (${sentVia})`,
      });

      return res.json({
        message: `Code de validation et de confirmation renvoyé avec succès par ${sentVia === 'WHATSAPP' ? 'WhatsApp' : sentVia === 'SMS' ? 'SMS' : 'e-mail'} à ${user.email}.`,
        sentVia,
      });
    }

    // Le compte est déjà validé : renvoyer un e-mail de confirmation / bienvenue
    const result = await sendAdminUserWelcomeEmail({
      name: user.name || user.email,
      email: user.email,
      role: user.role,
      tenantName: user.tenant?.name,
    });

    if (!result.success && result.error) {
      return res.status(500).json({ error: `Impossible d'envoyer l'e-mail : ${result.error}` });
    }

    await auditReq(req, {
      action: 'USER_RESEND_WELCOME',
      targetType: 'user',
      targetId: user.id,
      summary: `E-mail de bienvenue renvoyé à ${user.email}`,
    });

    return res.json({
      message: `E-mail de confirmation et de bienvenue renvoyé à ${user.email}.`,
      sentVia: 'EMAIL',
    });
  } catch (error: any) {
    console.error('Erreur resendUserVerification:', error);
    return res.status(500).json({ error: error.message || 'Erreur lors du renvoi de la confirmation.' });
  }
}

// Update user details (Super Admin only)
export async function updateUserRoleOrStatus(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const id = req.params.id as string;
    const {
      name,
      email,
      password,
      role,
      isEmailVerified,
      tenantId,
      commissionRate,
      renewalCommissionRate,
      subscription,
    } = req.body;

    const updateData: any = {
      name: name !== undefined ? name : undefined,
      email: email !== undefined ? email : undefined,
      role: role as Role,
      isEmailVerified: isEmailVerified !== undefined ? Boolean(isEmailVerified) : undefined,
    };

    if (role === 'COMMERCIAL') {
      updateData.tenantId = null;
      const rates = resolveCommissionRates({
        first: commissionRate,
        renewal: renewalCommissionRate,
      });
      updateData.commissionRate = rates.first;
      updateData.renewalCommissionRate = rates.renewal;
    } else if (tenantId !== undefined) {
      updateData.tenantId = tenantId || null;
    }

    if (password) {
      const updatePasswordError = passwordPolicyError(password);
      if (updatePasswordError) {
        return res.status(400).json({ error: updatePasswordError });
      }
      updateData.passwordHash = await bcrypt.hash(password, 10);
      updateData.tokenVersion = { increment: 1 };
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
    });
    invalidateSessionCache(updatedUser.id);

    if (updatedUser.role === 'COMMERCIAL') {
      await ensureCommercialReferralCode(updatedUser.id);
      if (req.body.commercialPermissions !== undefined) {
        await setCommercialPermissions(updatedUser.id, req.body.commercialPermissions);
      }
    }

    // Gestion directe de l'abonnement utilisateur (Particulier ou Organisation).
    // Jamais pour le personnel plateforme : un commercial ou un Super Admin rattaché à un
    // « espace » perdrait son tableau de parrainage (qui exige un compte sans organisation).
    if (subscription && typeof subscription === 'object' && updatedUser.role === 'USER') {
      const planKey = (subscription.plan as PlanType) || 'PERSONAL_50';
      const licenseActive = subscription.licenseActive !== undefined ? Boolean(subscription.licenseActive) : true;
      let licenseExpiresAt: Date | null | undefined = undefined;

      if (subscription.licenseExpiresAt !== undefined) {
        licenseExpiresAt = subscription.licenseExpiresAt ? new Date(subscription.licenseExpiresAt) : null;
      } else if (subscription.durationDays) {
        const days = Number(subscription.durationDays);
        licenseExpiresAt = new Date(Date.now() + days * 24 * 3600 * 1000);
      } else if (subscription.complimentary) {
        licenseExpiresAt = null; // Illimité / offert gracieusement
      }

      if (updatedUser.tenantId) {
        await prisma.tenant.update({
          where: { id: updatedUser.tenantId },
          data: {
            plan: planKey,
            licenseActive,
            ...(licenseExpiresAt !== undefined ? { licenseExpiresAt } : {}),
            accountKind: subscription.accountKind ? (subscription.accountKind as TenantAccountKind) : undefined,
          },
        });
      } else if (planKey !== 'FREE') {
        const newTenant = await prisma.tenant.create({
          data: {
            name: `Espace ${updatedUser.name || updatedUser.email.split('@')[0]}`,
            plan: planKey,
            accountKind: subscription.accountKind ? (subscription.accountKind as TenantAccountKind) : 'ORGANIZER',
            licenseActive,
            licenseExpiresAt: licenseExpiresAt !== undefined ? licenseExpiresAt : new Date(Date.now() + 30 * 24 * 3600 * 1000),
            managerId: updatedUser.id,
          },
        });
        await prisma.user.update({
          where: { id: updatedUser.id },
          data: {
            tenantId: newTenant.id,
            orgRole: 'MANAGER',
          },
        });
        invalidateSessionCache(updatedUser.id);
        updatedUser.tenantId = newTenant.id;
      }
    }

    await auditReq(req, {
      action: 'USER_UPDATE',
      targetType: 'user',
      targetId: updatedUser.id,
      tenantId: updatedUser.tenantId,
      summary: `Utilisateur ${updatedUser.email} mis à jour (${updatedUser.role})`,
      metadata: { role: updatedUser.role, tenantId: updatedUser.tenantId, subscription },
    });

    const fullUser = await prisma.user.findUnique({
      where: { id: updatedUser.id },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            plan: true,
            accountKind: true,
            licenseActive: true,
            licenseExpiresAt: true,
          },
        },
      },
    });

    return res.json({ message: 'Utilisateur mis à jour avec succès', user: fullUser || updatedUser });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour de l\'utilisateur:', error);
    return res.status(500).json({ error: 'Erreur lors de la mise à jour de l\'utilisateur' });
  }
}

// Delete user
export async function deleteUser(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const outcome = await deleteAdminRecord(req, 'user', String(req.params.id));
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  return res.json({ message: 'Utilisateur supprimé avec succès' });
}

// Get all templates across the platform
export async function getAllTemplates(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: PLATFORM_STAFF_ONLY_ERROR });
    }

    const { page, pageSize, skip } = adminPager(req);
    const q = adminSearch(req);
    const type = adminQueryString(req, 'type');
    const landing = adminQueryString(req, 'landing');

    const where: Record<string, unknown> = {
      ...(type === 'GLOBAL' ? { tenantId: null } : {}),
      ...(type === 'TENANT' ? { tenantId: { not: null } } : {}),
      ...(landing === 'yes' ? { showOnLanding: true } : {}),
      ...(landing === 'no' ? { showOnLanding: false } : {}),
    };
    if (q) {
      prismaAnd(where, {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { tenant: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const [templates, total, allCount, globalCount, tenantCount, landingCount] = await Promise.all([
      prisma.template.findMany({
        where,
        include: { tenant: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.template.count({ where }),
      prisma.template.count(),
      prisma.template.count({ where: { tenantId: null } }),
      prisma.template.count({ where: { tenantId: { not: null } } }),
      prisma.template.count({ where: { tenantId: null, showOnLanding: true } }),
    ]);

    return res.json({
      ...listPayload(
        templates.map((t) => ({
          id: t.id,
          name: t.name,
          content: ensureMandatoryRsvpFieldsOnContent(t.content),
          isGlobal: t.tenantId === null,
          showOnLanding: t.showOnLanding,
          tenantId: t.tenantId,
          tenantName: t.tenant?.name || 'Global (Tous)',
          createdAt: t.createdAt,
        })),
        total,
        page,
        pageSize,
      ),
      counts: {
        total: allCount,
        global: globalCount,
        tenant: tenantCount,
        landing: landingCount,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération des modèles:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des modèles' });
  }
}

// Create a global template
export async function createGlobalTemplate(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: PLATFORM_STAFF_ONLY_ERROR });
    }

    const { name, content, showOnLanding } = req.body;

    if (!name || !content) {
      return res.status(400).json({ error: 'Le nom et le contenu du modèle sont requis.' });
    }

    const rawContent = ensureMandatoryRsvpFieldsOnContent(content) as Record<string, unknown>;
    // Pour les modèles publics / globaux : s'assurer que les calques textuels intègrent les variables dynamiques ({{title}}, {{date}}, {{location}}, {{firstName}})
    if (Array.isArray(rawContent.elements)) {
      rawContent.elements = ensurePublicTemplateVariables(rawContent.elements as Record<string, unknown>[]);
    }
    if (rawContent.global && typeof rawContent.global === 'object') {
      (rawContent.global as Record<string, unknown>).isPublicTemplate = true;
      (rawContent.global as Record<string, unknown>).hasCustomizableVariables = true;
    }

    const template = await prisma.template.create({
      data: {
        name,
        content: rawContent as object,
        showOnLanding: showOnLanding !== undefined ? Boolean(showOnLanding) : false,
        tenantId: null, // Null means it is a global template
      },
    });

    return res.status(201).json({ message: 'Modèle global créé avec succès', template });
  } catch (error: any) {
    console.error('Erreur lors de la création du modèle global:', error);
    return res.status(500).json({ error: 'Erreur lors de la création du modèle global' });
  }
}

// Toggle showOnLanding flag for a template
export async function toggleTemplateLanding(req: AuthenticatedRequest, res: Response) {
  try {
    if (!isPlatformStaff(req.user?.role)) {
      return res.status(403).json({ error: PLATFORM_STAFF_ONLY_ERROR });
    }

    const id = req.params.id as string;
    const { showOnLanding } = req.body;

    const updatedTemplate = await prisma.template.update({
      where: { id },
      data: {
        showOnLanding: Boolean(showOnLanding),
      },
    });

    return res.json({ message: 'Visibilité sur la landing page mise à jour', template: updatedTemplate });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour de la visibilité du modèle:', error);
    return res.status(500).json({ error: 'Erreur lors de la mise à jour de la visibilité du modèle' });
  }
}

// Delete template
export async function deleteTemplate(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const outcome = await deleteAdminRecord(req, 'template', String(req.params.id));
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  return res.json({ message: 'Modèle supprimé avec succès' });
}

// Get all events across all tenants (Super Admin only)
/** L'organisation fait-elle partie du périmètre du personnel plateforme connecté ? */
async function tenantInScope(req: AuthenticatedRequest, tenantId: string): Promise<boolean> {
  if (!req.user) return false;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { referredByCommercialId: true } });
  return canActOnTenant(req.user, tenant);
}

/** L'événement appartient-il à une organisation du périmètre ? */
async function eventInScope(req: AuthenticatedRequest, eventId: string): Promise<boolean> {
  if (!req.user) return false;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { tenant: { select: { referredByCommercialId: true } } },
  });
  return canActOnTenant(req.user, event?.tenant ?? null);
}

export async function getAllEvents(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const { page, pageSize, skip } = adminPager(req);
    const q = adminSearch(req);
    const visibility = adminQueryString(req, 'visibility');
    const ticketing = adminQueryString(req, 'ticketing');
    const donations = adminQueryString(req, 'donations');
    const gps = adminQueryString(req, 'gps');
    const when = adminQueryString(req, 'when');
    const tenantName = adminQueryString(req, 'org');
    const now = new Date();

    const where: Record<string, unknown> = {
      ...(visibility === 'public' ? { isPublic: true } : {}),
      ...(visibility === 'private' ? { isPublic: false } : {}),
      ...(ticketing === 'yes' ? { ticketingEnabled: true } : {}),
      ...(ticketing === 'no' ? { ticketingEnabled: false } : {}),
      ...(gps === 'yes' ? { latitude: { not: null }, longitude: { not: null } } : {}),
      ...(when === 'upcoming' ? { date: { gte: now } } : {}),
      ...(when === 'past' ? { date: { lt: now } } : {}),
      ...(tenantName || scope ? { tenant: { ...(tenantName ? { name: tenantName } : {}), ...(scope ?? {}) } } : {}),
    };
    if (donations === 'yes') {
      prismaAnd(where, { eventPrep: { path: ['donations', 'enabled'], equals: true } });
    } else if (donations === 'no') {
      prismaAnd(where, { NOT: { eventPrep: { path: ['donations', 'enabled'], equals: true } } });
    }
    if (gps === 'no') {
      prismaAnd(where, { OR: [{ latitude: null }, { longitude: null }] });
    }
    if (q) {
      prismaAnd(where, {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { location: { contains: q, mode: 'insensitive' } },
          { tenant: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const [events, total] = await Promise.all([
      prisma.event.findMany({
        where,
        include: {
          tenant: { select: { name: true } },
          _count: { select: { guests: true, invitations: true } },
        },
        orderBy: { date: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.event.count({ where }),
    ]);

    const eventIds = events.map((e) => e.id);
    const donationAggs = eventIds.length
      ? await prisma.ticketOrder.groupBy({
          by: ['eventId'],
          where: {
            eventId: { in: eventIds },
            status: 'PAID',
            pricingZoneId: 'donation',
          },
          _sum: { amountFc: true },
          _count: { id: true },
        })
      : [];

    const donationStatsMap = new Map<string, { collectedAmountFc: number; donorsCount: number }>();
    for (const row of donationAggs) {
      donationStatsMap.set(row.eventId, {
        collectedAmountFc: row._sum.amountFc || 0,
        donorsCount: row._count.id || 0,
      });
    }

    return res.json(
      listPayload(
        events.map((e) => {
          const donationsConfig = extractEventDonationsConfig(e.eventPrep);
          const stats = donationStatsMap.get(e.id);
          const hasDonations = Boolean(donationsConfig?.enabled);
          return {
            id: e.id,
            title: e.title,
            description: e.description,
            date: e.date,
            location: e.location,
            reminderFrequency: e.reminderFrequency,
            latitude: e.latitude,
            longitude: e.longitude,
            isPublic: e.isPublic,
            isBlockedByAdmin: e.isBlockedByAdmin,
            adminBlockReason: e.adminBlockReason,
            ticketingEnabled: e.ticketingEnabled,
            ticketPriceFc: e.ticketPriceFc,
            ticketsSold: e.ticketsSold,
            ticketsTotal: e.ticketsTotal,
            tenantId: e.tenantId,
            tenantName: e.tenant?.name || 'Inconnu',
            guestCount: e._count.guests,
            invitationCount: e._count.invitations,
            createdAt: e.createdAt,
            hasDonations,
            donationTargetFc: donationsConfig?.targetAmountFc ?? null,
            donationMinAmountFc: donationsConfig?.minAmountFc ?? 1000,
            donationCause: donationsConfig?.cause ?? null,
            donationCollectedFc: stats?.collectedAmountFc || 0,
            donorsCount: stats?.donorsCount || 0,
          };
        }),
        total,
        page,
        pageSize,
      ),
    );
  } catch (error: any) {
    console.error('Erreur lors de la récupération de tous les événements:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération de tous les événements' });
  }
}

// Create an event for any tenant (Super Admin only)
export async function createAdminEvent(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const { title, description, date, location, reminderFrequency, latitude, longitude, tenantId } = req.body;

    if (!title || !date || !location || !tenantId) {
      return res.status(400).json({ error: 'Les champs title, date, location et tenantId sont requis.' });
    }
    if (scope && !(await tenantInScope(req, String(tenantId)))) {
      return res.status(403).json({ error: OUT_OF_SCOPE_ERROR });
    }

    const event = await prisma.event.create({
      data: {
        tenantId,
        title,
        description,
        date: new Date(date),
        location,
        reminderFrequency: reminderFrequency || 'NONE',
        latitude: latitude !== undefined && latitude !== null ? parseFloat(latitude) : null,
        longitude: longitude !== undefined && longitude !== null ? parseFloat(longitude) : null,
      },
    });

    return res.status(201).json({ message: 'Événement créé avec succès par l\'administrateur', event });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'événement par l\'admin:', error);
    return res.status(500).json({ error: 'Erreur lors de la création de l\'événement' });
  }
}

// Update any event (Super Admin only)
export async function updateAdminEvent(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const id = req.params.id as string;
    const { title, description, date, location, reminderFrequency, latitude, longitude, tenantId } = req.body;

    const existingEvent = await prisma.event.findUnique({
      where: { id },
    });

    if (!existingEvent) {
      return res.status(404).json({ error: 'Événement non trouvé' });
    }
    if (
      scope &&
      (!(await tenantInScope(req, existingEvent.tenantId)) ||
        (tenantId !== undefined && !(await tenantInScope(req, String(tenantId)))))
    ) {
      return res.status(403).json({ error: OUT_OF_SCOPE_ERROR });
    }

    const updatedEvent = await prisma.event.update({
      where: { id },
      data: {
        title: title !== undefined ? title : existingEvent.title,
        description: description !== undefined ? description : existingEvent.description,
        date: date !== undefined ? new Date(date) : existingEvent.date,
        location: location !== undefined ? location : existingEvent.location,
        reminderFrequency: reminderFrequency !== undefined ? reminderFrequency : existingEvent.reminderFrequency,
        latitude: latitude !== undefined ? (latitude !== null ? parseFloat(latitude) : null) : existingEvent.latitude,
        longitude: longitude !== undefined ? (longitude !== null ? parseFloat(longitude) : null) : existingEvent.longitude,
        tenantId: tenantId !== undefined ? tenantId : existingEvent.tenantId,
      },
    });

    return res.json({ message: 'Événement modifié avec succès', event: updatedEvent });
  } catch (error: any) {
    console.error('Erreur lors de la modification de l\'événement par l\'admin:', error);
    return res.status(500).json({ error: 'Erreur lors de la modification de l\'événement' });
  }
}

export async function toggleAdminEventBlock(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const { id } = req.params as { id: string };
    const { isBlocked, reason } = req.body;
    
    if (typeof isBlocked !== 'boolean') {
      return res.status(400).json({ error: 'Le champ isBlocked est requis (boolean).' });
    }

    const updated = await prisma.event.update({
      where: { id },
      data: {
        isBlockedByAdmin: isBlocked,
        adminBlockReason: isBlocked ? (typeof reason === 'string' ? reason : 'Non-respect des règles') : null,
      },
    });

    await auditReq(req, {
      action: isBlocked ? 'EVENT_BLOCK' : 'EVENT_UNBLOCK',
      targetType: 'event',
      targetId: updated.id,
      tenantId: updated.tenantId,
      summary: `Événement « ${updated.title} » ${isBlocked ? 'bloqué' : 'débloqué'} par la modération${
        isBlocked && updated.adminBlockReason ? ` (${updated.adminBlockReason})` : ''
      }`,
      metadata: { isBlocked, reason: updated.adminBlockReason },
    });

    return res.json({ success: true, event: updated });
  } catch (error) {
    console.error('Erreur toggleAdminEventBlock admin:', error);
    return res.status(500).json({ error: 'Impossible de bloquer/débloquer l\'événement.' });
  }
}

// Delete any event (Super Admin only)
export async function deleteAdminEvent(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const outcome = await deleteAdminRecord(req, 'event', String(req.params.id));
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  return res.json({ message: 'Événement supprimé avec succès' });
}

// === GUESTS MANAGEMENT (Super Admin only) ===

// Get all guests across all events
export async function getAllGuests(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const { page, pageSize, skip } = adminPager(req);
    const q = adminSearch(req);
    const rsvp = adminQueryString(req, 'rsvp');
    const checkin = adminQueryString(req, 'checkin');
    const pdf = adminQueryString(req, 'pdf');
    const category = adminQueryString(req, 'category');
    const tenantName = adminQueryString(req, 'org');
    const eventTitle = adminQueryString(req, 'event');

    const where: Record<string, unknown> = {
      ...(rsvp ? { rsvp } : {}),
      ...(checkin === 'in' ? { checkedInAt: { not: null } } : {}),
      ...(checkin === 'out' ? { checkedInAt: null } : {}),
      ...(pdf === 'delivered' ? { seatingInvitationPdfUrl: { not: null } } : {}),
      ...(pdf === 'missing' ? { rsvp: 'ACCEPTED', seatingInvitationPdfUrl: null } : {}),
      ...(category ? { category } : {}),
      ...(tenantName || eventTitle || scope
        ? {
            event: {
              ...(eventTitle ? { title: eventTitle } : {}),
              ...(tenantName || scope
                ? { tenant: { ...(tenantName ? { name: tenantName } : {}), ...(scope ?? {}) } }
                : {}),
            },
          }
        : {}),
    };
    if (q) {
      prismaAnd(where, {
        OR: [
          { firstName: { contains: q, mode: 'insensitive' } },
          { lastName: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { event: { title: { contains: q, mode: 'insensitive' } } },
          { event: { tenant: { name: { contains: q, mode: 'insensitive' } } } },
        ],
      });
    }

    const [guests, total] = await Promise.all([
      prisma.guest.findMany({
        where,
        include: {
          event: {
            select: {
              title: true,
              tenantId: true,
              tenant: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.guest.count({ where }),
    ]);

    if (scope) {
      await auditReq(req, {
        action: 'COMMERCIAL_GUEST_LIST',
        targetType: 'guest',
        summary: `Consultation de ${guests.length} invité(s) d’organisations parrainées`,
        metadata: { page, q: q || null, org: tenantName || null, event: eventTitle || null, total },
      });
    }

    return res.json(
      listPayload(
        guests.map((g) => ({
          id: g.id,
          eventId: g.eventId,
          eventTitle: g.event?.title || 'Événement inconnu',
          tenantId: g.event?.tenantId || null,
          tenantName: g.event?.tenant?.name || 'Organisation inconnue',
          firstName: g.firstName,
          lastName: g.lastName,
          email: g.email,
          phone: g.phone,
          phoneCountryCode: g.phoneCountryCode,
          category: g.category || 'Général',
          rsvp: g.rsvp,
          preferences: g.preferences,
          checkedInAt: g.checkedInAt,
          seatVerified: g.seatVerified,
          seatingInvitationPdfUrl: g.seatingInvitationPdfUrl,
          createdAt: g.createdAt,
        })),
        total,
        page,
        pageSize,
      ),
    );
  } catch (error: any) {
    console.error('Erreur lors de la récupération de tous les invités:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération de tous les invités' });
  }
}

// Create a guest for any event
export async function createAdminGuest(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const { eventId, firstName, lastName, email, category, rsvp, preferences, phone, phoneCountryCode, nationalNumber } = req.body;

    if (!eventId || !firstName || !lastName || !email) {
      return res.status(400).json({ error: 'Les champs eventId, firstName, lastName et email sont requis' });
    }
    if (scope && !(await eventInScope(req, String(eventId)))) {
      return res.status(403).json({ error: OUT_OF_SCOPE_ERROR });
    }

    // Check if guest already exists for this event
    const existingGuest = await prisma.guest.findUnique({
      where: { eventId_email: { eventId, email } },
    });

    if (existingGuest) {
      return res.status(400).json({ error: 'Un invité avec cet email existe déjà pour cet événement' });
    }

    const phoneFields = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });

    const guest = await prisma.guest.create({
      data: {
        eventId,
        firstName,
        lastName,
        email,
        phone: phoneFields.phone,
        phoneCountryCode: phoneFields.phoneCountryCode,
        category: category || 'Général',
        rsvp: rsvp || 'PENDING',
        preferences: preferences || {},
      },
      include: {
        event: {
          select: {
            title: true,
            tenant: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return res.status(201).json({
      message: 'Invité créé avec succès',
      guest: {
        id: guest.id,
        eventId: guest.eventId,
        eventTitle: guest.event?.title || 'Événement inconnu',
        tenantName: guest.event?.tenant?.name || 'Organisation inconnue',
        firstName: guest.firstName,
        lastName: guest.lastName,
        email: guest.email,
        phone: guest.phone,
        phoneCountryCode: guest.phoneCountryCode,
        category: guest.category,
        rsvp: guest.rsvp,
        preferences: guest.preferences,
        createdAt: guest.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la création de l\'invité par l\'admin:', error);
    return res.status(500).json({ error: 'Erreur lors de la création de l\'invité' });
  }
}

// Update any guest
export async function updateAdminGuest(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'COMMERCIAL') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }
    const scope = commercialTenantScope(req.user);

    const id = req.params.id as string;
    const { eventId, firstName, lastName, email, category, rsvp, preferences, phone, phoneCountryCode, nationalNumber } = req.body;

    const existingGuest = await prisma.guest.findUnique({
      where: { id },
    });

    if (!existingGuest) {
      return res.status(404).json({ error: 'Invité non trouvé' });
    }
    if (
      scope &&
      (!(await eventInScope(req, existingGuest.eventId)) ||
        (eventId !== undefined && !(await eventInScope(req, String(eventId)))))
    ) {
      return res.status(403).json({ error: OUT_OF_SCOPE_ERROR });
    }

    let nextPhone = existingGuest.phone;
    let nextPhoneCountryCode = existingGuest.phoneCountryCode;
    if (phone !== undefined || phoneCountryCode !== undefined || nationalNumber !== undefined) {
      const resolved = resolvePhoneFields({ phone, phoneCountryCode, nationalNumber });
      nextPhone = resolved.phone;
      nextPhoneCountryCode = resolved.phoneCountryCode;
    }

    const updatedGuest = await prisma.guest.update({
      where: { id },
      data: {
        eventId: eventId !== undefined ? eventId : existingGuest.eventId,
        firstName: firstName !== undefined ? firstName : existingGuest.firstName,
        lastName: lastName !== undefined ? lastName : existingGuest.lastName,
        email: email !== undefined ? email : existingGuest.email,
        phone: nextPhone,
        phoneCountryCode: nextPhoneCountryCode,
        category: category !== undefined ? category : existingGuest.category,
        rsvp: rsvp !== undefined ? rsvp : existingGuest.rsvp,
        preferences: preferences !== undefined ? preferences : (existingGuest.preferences as any),
      },
      include: {
        event: {
          select: {
            title: true,
            tenant: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return res.json({
      message: 'Invité modifié avec succès',
      guest: {
        id: updatedGuest.id,
        eventId: updatedGuest.eventId,
        eventTitle: updatedGuest.event?.title || 'Événement inconnu',
        tenantName: updatedGuest.event?.tenant?.name || 'Organisation inconnue',
        firstName: updatedGuest.firstName,
        lastName: updatedGuest.lastName,
        email: updatedGuest.email,
        phone: updatedGuest.phone,
        phoneCountryCode: updatedGuest.phoneCountryCode,
        category: updatedGuest.category,
        rsvp: updatedGuest.rsvp,
        preferences: updatedGuest.preferences,
        createdAt: updatedGuest.createdAt,
      },
    });
  } catch (error: any) {
    console.error('Erreur lors de la modification de l\'invité par l\'admin:', error);
    return res.status(500).json({ error: 'Erreur lors de la modification de l\'invité' });
  }
}

// Delete any guest
export async function deleteAdminGuest(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const outcome = await deleteAdminRecord(req, 'guest', String(req.params.id));
  if (!outcome.ok) return res.status(outcome.status).json({ error: outcome.error });
  return res.json({ message: 'Invité supprimé avec succès' });
}

// === CONFIGURATION & SETTINGS (Super Admin only) ===

export async function getAdminSettings(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const plans = await loadSubscriptionPlansFromDb();
    const settings = loadPlatformSettings();

    return res.json({
      ...DEFAULT_PLATFORM_SETTINGS,
      ...maskSecretsForAdmin(settings),
      plans,
    });
  } catch (error: any) {
    console.error('Erreur lors de la récupération des paramètres:', error);
    return res.status(500).json({ error: 'Erreur lors de la récupération des paramètres' });
  }
}

export async function updateAdminSettings(req: AuthenticatedRequest, res: Response) {
  try {
    if (req.user?.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
    }

    const { plans: incomingPlans, ...otherSettings } = req.body || {};
    const current = loadPlatformSettings();
    const merged = mergeSettingsUpdate(current, otherSettings as Record<string, unknown>);
    const updatedSettings = await savePlatformSettingsDurable(merged);

    let plans = getPlansConfiguration();
    if (incomingPlans) {
      plans = await saveSubscriptionPlansToDb(incomingPlans);
    } else {
      plans = await loadSubscriptionPlansFromDb();
    }

    await auditReq(req, {
      action: 'SETTINGS_UPDATE',
      targetType: 'settings',
      targetId: 'platform',
      summary: `Réglages plateforme mis à jour${incomingPlans ? ' (forfaits inclus)' : ''}`,
      metadata: {
        keys: Object.keys(otherSettings || {}),
        plansUpdated: Boolean(incomingPlans),
        marketplaceCommissionRate: {
          from: current.marketplaceCommissionRate,
          to: updatedSettings.marketplaceCommissionRate,
        },
        marketplaceDepositRate: {
          from: current.marketplaceDepositRate,
          to: updatedSettings.marketplaceDepositRate,
        },
        commercialFirstCommissionRate: {
          from: current.commercialFirstCommissionRate,
          to: updatedSettings.commercialFirstCommissionRate,
        },
        commercialRenewalCommissionRate: {
          from: current.commercialRenewalCommissionRate,
          to: updatedSettings.commercialRenewalCommissionRate,
        },
        smsCredits: {
          from: current.smsCredits,
          to: updatedSettings.smsCredits,
        },
        onlinePaymentsEnabled: {
          from: current.onlinePaymentsEnabled,
          to: updatedSettings.onlinePaymentsEnabled,
        },
        ticketPaymentProvider: {
          from: current.ticketPaymentProvider,
          to: updatedSettings.ticketPaymentProvider,
        },
        donationsAccess: {
          from: current.donationsAccess,
          to: updatedSettings.donationsAccess,
        },
      },
    });

    return res.json({
      message: 'Paramètres mis à jour avec succès',
      settings: { ...maskSecretsForAdmin(updatedSettings), plans },
    });
  } catch (error: any) {
    console.error('Erreur lors de la mise à jour des paramètres:', error);
    return res.status(500).json({ error: 'Erreur lors de la mise à jour des paramètres' });
  }
}

/** Suppression groupée (Super Admin) : `{ type, ids }`, au plus 100 éléments d'un même type. */
export async function bulkDeleteAdminRecords(req: AuthenticatedRequest, res: Response) {
  if (req.user?.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Accès refusé. Privilèges Super Admin requis.' });
  }
  const parsed = parseBulkDeleteRequest(req.body);
  if (!parsed.ok) return res.status(400).json({ error: parsed.error });

  const { deleted, failed } = await deleteAdminRecords(req, parsed.type, parsed.ids);
  const message =
    failed.length === 0
      ? `${deleted.length} élément${deleted.length > 1 ? 's' : ''} supprimé${deleted.length > 1 ? 's' : ''}.`
      : `${deleted.length} supprimé${deleted.length > 1 ? 's' : ''}, ${failed.length} non supprimé${failed.length > 1 ? 's' : ''}.`;
  if (deleted.length === 0) {
    return res.status(409).json({ error: failed[0]?.error || 'Aucun élément supprimé.', failed });
  }
  return res.json({
    message,
    deletedIds: deleted.map((d) => d.id),
    failed,
  });
}
