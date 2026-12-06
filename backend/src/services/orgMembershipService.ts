import type { OrgRole } from '@prisma/client';
import { prisma } from '../db';
import { verifyTenantMember } from '../utils/tenantAccess';

/**
 * Multi-organisation : les membres d'une organisation sont ceux dont c'est l'organisation
 * d'origine (User.tenantId / orgRole) plus ceux qui y ont une appartenance (OrgMembership).
 */

export type TenantMemberRow = {
  id: string;
  name: string | null;
  email: string;
  orgRole: OrgRole | null;
  /** true : l'organisation n'est pas celle d'origine du compte. */
  viaMembership: boolean;
};

/** Membres (rôle USER) d'une organisation, éventuellement filtrés par rôle. */
export async function listTenantMembers(tenantId: string, roles?: OrgRole[]): Promise<TenantMemberRow[]> {
  const [home, extra] = await Promise.all([
    prisma.user.findMany({
      where: { tenantId, role: 'USER', ...(roles ? { orgRole: { in: roles } } : {}) },
      select: { id: true, name: true, email: true, orgRole: true },
    }),
    prisma.orgMembership.findMany({
      where: { tenantId, user: { role: 'USER' }, ...(roles ? { orgRole: { in: roles } } : {}) },
      select: { orgRole: true, user: { select: { id: true, name: true, email: true } } },
    }),
  ]);
  const out: TenantMemberRow[] = home.map((u) => ({ ...u, viaMembership: false }));
  const seen = new Set(out.map((u) => u.id));
  for (const m of extra) {
    if (seen.has(m.user.id)) continue;
    out.push({ ...m.user, orgRole: m.orgRole, viaMembership: true });
  }
  return out;
}

/** Managers d'une organisation (hors propriétaire), toutes appartenances confondues. */
export async function countTenantManagers(tenantId: string): Promise<number> {
  const [home, extra] = await Promise.all([
    prisma.user.count({ where: { tenantId, role: 'USER', orgRole: 'MANAGER' } }),
    prisma.orgMembership.count({ where: { tenantId, orgRole: 'MANAGER', user: { role: 'USER' } } }),
  ]);
  return home + extra;
}

export async function isTenantMember(userId: string, tenantId: string): Promise<boolean> {
  return verifyTenantMember(userId, tenantId);
}

export type UserOrganization = {
  tenantId: string;
  name: string;
  accountKind: string | null;
  orgRole: OrgRole | null;
  isOwner: boolean;
  isHome: boolean;
};

/** Organisations du compte : celle d'origine en premier, puis les appartenances. */
export async function listUserOrganizations(userId: string): Promise<UserOrganization[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      tenantId: true,
      orgRole: true,
      tenant: { select: { id: true, name: true, accountKind: true, managerId: true } },
      memberships: {
        orderBy: { createdAt: 'asc' },
        select: { orgRole: true, tenant: { select: { id: true, name: true, accountKind: true, managerId: true } } },
      },
    },
  });
  if (!user) return [];
  const out: UserOrganization[] = [];
  if (user.tenant) {
    out.push({
      tenantId: user.tenant.id,
      name: user.tenant.name,
      accountKind: user.tenant.accountKind ?? null,
      orgRole: user.orgRole,
      isOwner: user.tenant.managerId === userId,
      isHome: true,
    });
  }
  for (const m of user.memberships) {
    out.push({
      tenantId: m.tenant.id,
      name: m.tenant.name,
      accountKind: m.tenant.accountKind ?? null,
      orgRole: m.orgRole,
      isOwner: m.tenant.managerId === userId,
      isHome: false,
    });
  }
  return out;
}
