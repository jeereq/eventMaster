/**
 * Plan d'une salle publiée par une autre organisation, repris dans un événement
 * (salle retenue dans les préparatifs, ou simplement prévisualisée pour une simulation).
 *
 * L'événement ne pointe pas vers la salle d'une autre organisation (`roomId` reste réservé
 * aux salles de l'organisation) : on garde une copie du plan public dans `eventPrep.venuePlan`.
 * Cette clé est écrite uniquement par le serveur.
 */

export const EVENT_VENUE_PLAN_KEY = 'venuePlan';

export interface EventVenuePlan {
  /** Fiche publique d'origine. */
  slug: string;
  name: string;
  orgName: string | null;
  layoutId: string;
  layoutName: string;
  /** Plan public nettoyé (murs, décor, mobilier) au moment de l'import, `null` si la salle n'en publie pas. */
  blueprint: Record<string, unknown> | null;
  importedAt: string;
}

function isBlueprint(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Plan repris d'une salle publique, ou `null` si l'événement n'en a pas. */
export function readEventVenuePlan(eventPrep: unknown): EventVenuePlan | null {
  if (!eventPrep || typeof eventPrep !== 'object') return null;
  const raw = (eventPrep as Record<string, unknown>)[EVENT_VENUE_PLAN_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const plan = raw as Record<string, unknown>;
  const slug = str(plan.slug);
  if (!slug) return null;
  const blueprint = isBlueprint(plan.blueprint) ? plan.blueprint : null;
  return {
    slug,
    name: str(plan.name) || slug,
    orgName: str(plan.orgName) || null,
    layoutId: str(plan.layoutId) || 'main',
    layoutName: str(plan.layoutName) || 'Disposition principale',
    blueprint,
    importedAt: str(plan.importedAt),
  };
}

export function buildEventVenuePlan(input: {
  slug: string;
  name: string;
  orgName?: string | null;
  layoutId: string;
  layoutName: string;
  blueprint: unknown;
  now?: Date;
}): EventVenuePlan | null {
  const slug = str(input.slug);
  if (!slug) return null;
  return {
    slug,
    name: str(input.name) || slug,
    orgName: str(input.orgName) || null,
    layoutId: str(input.layoutId) || 'main',
    layoutName: str(input.layoutName) || 'Disposition principale',
    blueprint: isBlueprint(input.blueprint) ? input.blueprint : null,
    importedAt: (input.now ?? new Date()).toISOString(),
  };
}

/**
 * Une organisation peut reprendre le plan d'une fiche salle si elle est publiée (et non bloquée),
 * ou si c'est sa propre salle.
 */
export function canUseListingPlan(
  listing: { tenantId: string; isPublic: boolean; isBlockedByAdmin: boolean; vendorBlocked: boolean },
  tenantId: string,
): boolean {
  if (listing.tenantId === tenantId) return true;
  return listing.isPublic && !listing.isBlockedByAdmin && !listing.vendorBlocked;
}

/** Plan de référence de l'événement : celui de sa salle, sinon la copie reprise d'une salle publique. */
export function eventPlanFallbackBlueprint(event: { room?: unknown; eventPrep?: unknown }): Record<string, unknown> | null {
  if (event.room) return null;
  return readEventVenuePlan(event.eventPrep)?.blueprint ?? null;
}

/** Salle retenue dans les préparatifs (`eventPrep.venue`, la liste finale), au format lu par le tableau de bord. */
export interface PrepVenue {
  slug: string;
  name: string;
  headline: string | null;
  city: string | null;
  address: string | null;
  coverUrl: string | null;
  orgName: string | null;
  orgSlug: string | null;
  priceFromFc: number | null;
  capacity: number | null;
}

export function prepVenueSlug(eventPrep: unknown): string | null {
  if (!eventPrep || typeof eventPrep !== 'object') return null;
  const venue = (eventPrep as Record<string, unknown>).venue;
  if (!venue || typeof venue !== 'object') return null;
  return str((venue as Record<string, unknown>).slug) || null;
}

/**
 * Met la salle de l'événement dans la liste finale des préparatifs (ou l'en retire) :
 * la salle des préparatifs et celle de l'événement restent la même.
 */
export function withPrepVenue(eventPrep: Record<string, unknown>, venue: PrepVenue | null): Record<string, unknown> {
  return { ...eventPrep, venue, finalComposed: true, activeView: 'final' };
}
