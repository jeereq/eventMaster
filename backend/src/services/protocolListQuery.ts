import type { Prisma } from '@prisma/client';

/**
 * Liste du protocole paginée côté serveur : à 20 000 billets, la porte ne charge
 * qu'une page à la fois et la recherche se fait en base.
 */
export type ProtocolListFilter = 'expected' | 'in' | 'pending' | 'all';

export const PROTOCOL_PAGE_DEFAULT = 50;
export const PROTOCOL_PAGE_MAX = 200;

const FILTERS: ProtocolListFilter[] = ['expected', 'in', 'pending', 'all'];

function int(value: unknown, fallback: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? n : fallback;
}

export function parseProtocolListQuery(query: Record<string, unknown>) {
  const rawFilter = String(query.filter ?? 'all') as ProtocolListFilter;
  const filter = FILTERS.includes(rawFilter) ? rawFilter : 'all';
  const limit = Math.min(PROTOCOL_PAGE_MAX, Math.max(1, int(query.limit, PROTOCOL_PAGE_DEFAULT)));
  const offset = Math.max(0, int(query.offset, 0));
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 120) : '';
  return { filter, limit, offset, q };
}

export function protocolFilterWhere(filter: ProtocolListFilter): Prisma.GuestWhereInput {
  if (filter === 'expected') return { checkedInAt: null, rsvp: 'ACCEPTED' };
  if (filter === 'in') return { checkedInAt: { not: null } };
  if (filter === 'pending') return { checkedInAt: null, rsvp: 'PENDING' };
  return {};
}

/** Chaque mot doit se trouver dans le nom, le prénom, l'e-mail, le téléphone ou la catégorie. */
export function protocolSearchWhere(q: string): Prisma.GuestWhereInput[] {
  return q
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((word) => ({
      OR: (['firstName', 'lastName', 'email', 'phone', 'category'] as const).map((field) => ({
        [field]: { contains: word, mode: 'insensitive' as const },
      })),
    }));
}
