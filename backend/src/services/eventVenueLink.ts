import { prisma } from '../db';
import { toPrismaJson } from '../utils/prismaJson';
import { coverFromMedia, parsePhotoUrls } from '../utils/publicVenue';
import { loadEventLayoutBlueprint } from '../controllers/eventRoomLayoutController';
import { parseEventLayoutChoice, withLayoutSource } from './eventRoomLayoutChoice';
import { mergeBlueprintIntoTablePlan, replaceTablePlanFromBlueprint } from './roomLayoutService';
import { findPublicLayoutBlueprint, mainLayoutName } from './venueLayoutService';
import { MAIN_LAYOUT_ID } from './venueLayoutInput';
import {
  buildEventVenuePlan,
  canUseListingPlan,
  EVENT_VENUE_PLAN_KEY,
  readEventVenuePlan,
  withPrepVenue,
  type PrepVenue,
} from './eventVenuePlan';

const LISTING_SELECT = {
  slug: true,
  tenantId: true,
  headline: true,
  city: true,
  address: true,
  photos: true,
  priceFromFc: true,
  isPublic: true,
  isBlockedByAdmin: true,
  tenant: { select: { name: true, vendorProfile: { select: { displayName: true, slug: true, isBlockedByAdmin: true } } } },
  room: { select: { id: true, name: true, capacity: true, location: true, layoutBlueprint: true, layoutName: true, archivedAt: true } },
} as const;

type ListingRow = NonNullable<Awaited<ReturnType<typeof findListing>>>;

function findListing(where: { slug: string } | { roomId: string; tenantId: string }) {
  return prisma.venueListing.findFirst({ where, select: LISTING_SELECT });
}

function toPrepVenue(listing: ListingRow): PrepVenue {
  return {
    slug: listing.slug,
    name: listing.room.name || listing.headline || listing.slug,
    headline: listing.headline || listing.room.name,
    city: listing.city,
    address: listing.address || listing.room.location,
    coverUrl: coverFromMedia(parsePhotoUrls(listing.photos)),
    orgName: listing.tenant.vendorProfile?.displayName || listing.tenant.name,
    orgSlug: listing.tenant.vendorProfile?.slug || null,
    priceFromFc: listing.priceFromFc,
    capacity: listing.room.capacity,
  };
}

/** Fiche catalogue d'une salle de l'organisation, au format des préparatifs (`null` si elle n'est pas au catalogue). */
export async function prepVenueForOwnRoom(tenantId: string, roomId: string): Promise<PrepVenue | null> {
  const listing = await findListing({ roomId, tenantId });
  return listing ? toPrepVenue(listing) : null;
}

export type LinkVenueResult =
  | { ok: true }
  | { ok: false; status: number; error: string; hasExistingPlan?: boolean };

/**
 * Fait d'une salle du catalogue la salle de l'événement, y compris quand elle appartient à une autre
 * organisation (salle retenue dans les préparatifs, choisie dans le formulaire, ou simple simulation).
 *
 * - Sa propre salle : liée par `roomId`, comme avant.
 * - Une salle publiée par une autre organisation : jamais liée par `roomId` ; on garde une copie
 *   de son plan public dans `eventPrep.venuePlan` (écrit seulement par le serveur).
 *
 * Dans les deux cas la salle devient celle de la liste finale des préparatifs, et son plan
 * (s'il existe) est repris dans le plan de table de l'événement.
 */
export async function linkVenueListingToEvent(params: {
  tenantId: string;
  eventId: string;
  slug: string;
  layoutId?: unknown;
  replaceExisting?: boolean;
  preserveAssignments?: boolean;
}): Promise<LinkVenueResult> {
  const slug = params.slug.trim();
  if (!slug) return { ok: false, status: 400, error: 'Salle requise.' };
  const layoutId = parseEventLayoutChoice(params.layoutId);
  const { tenantId, eventId } = params;

  const event = await prisma.event.findFirst({
    where: { id: eventId, tenantId },
    select: { id: true, tablePlan: true, eventPrep: true },
  });
  if (!event) return { ok: false, status: 404, error: 'Événement non trouvé' };

  const listing = await findListing({ slug });
  const notFound: LinkVenueResult = { ok: false, status: 404, error: 'Salle introuvable ou non publiée.' };
  if (!listing || !listing.room) return notFound;
  if (!canUseListingPlan({
    tenantId: listing.tenantId,
    isPublic: listing.isPublic,
    isBlockedByAdmin: listing.isBlockedByAdmin,
    vendorBlocked: Boolean(listing.tenant.vendorProfile?.isBlockedByAdmin),
  }, tenantId)) {
    return notFound;
  }

  const ownRoom = listing.tenantId === tenantId;
  if (ownRoom && listing.room.archivedAt) {
    return { ok: false, status: 400, error: 'Cette salle est archivée (dépassement de forfait). Réactivez-la ou choisissez-en une autre.' };
  }

  let blueprint: unknown = null;
  let source: { id: string; name: string } = { id: MAIN_LAYOUT_ID, name: mainLayoutName(listing.room.layoutName) };
  if (ownRoom) {
    // Sa propre salle : plan complet, dispositions privées comprises.
    const chosen = await loadEventLayoutBlueprint(tenantId, listing.room.id, layoutId);
    if (chosen) {
      blueprint = chosen.blueprint;
      source = chosen.source;
    }
  } else {
    blueprint = await findPublicLayoutBlueprint(listing.room, layoutId);
    if (blueprint && layoutId !== MAIN_LAYOUT_ID) {
      const layout = await prisma.venueLayout.findFirst({ where: { id: layoutId, roomId: listing.room.id }, select: { name: true } });
      source = { id: layoutId, name: layout?.name || 'Disposition' };
    }
  }

  let tablePlan: object | undefined;
  if (blueprint) {
    const existingPlan = event.tablePlan as { tables?: unknown[] } | null;
    const hasTables = Boolean(existingPlan?.tables && existingPlan.tables.length > 0);
    const { replaceExisting, preserveAssignments } = params;
    if (hasTables && !replaceExisting && preserveAssignments !== true) {
      return {
        ok: false,
        status: 409,
        error: 'Un plan de table existe déjà. Utilisez replaceExisting ou preserveAssignments.',
        hasExistingPlan: true,
      };
    }
    const keepSeats = preserveAssignments === true || (replaceExisting && preserveAssignments !== false);
    tablePlan = withLayoutSource(
      keepSeats && hasTables
        ? mergeBlueprintIntoTablePlan(existingPlan as any, blueprint as any)
        : replaceTablePlanFromBlueprint(existingPlan as any, blueprint as any),
      source,
    );
  }

  let prep: Record<string, unknown> =
    event.eventPrep && typeof event.eventPrep === 'object' ? { ...(event.eventPrep as Record<string, unknown>) } : {};
  delete prep[EVENT_VENUE_PLAN_KEY];
  if (!ownRoom) {
    const venuePlan = buildEventVenuePlan({
      slug,
      name: listing.room.name || listing.headline || slug,
      orgName: listing.tenant.vendorProfile?.displayName || listing.tenant.name,
      layoutId: source.id,
      layoutName: source.name,
      blueprint,
    });
    if (venuePlan) prep[EVENT_VENUE_PLAN_KEY] = venuePlan;
  }
  prep = withPrepVenue(prep, toPrepVenue(listing));

  await prisma.event.update({
    where: { id: eventId },
    data: {
      roomId: ownRoom ? listing.room.id : null,
      eventPrep: toPrismaJson(prep),
      ...(tablePlan ? { tablePlan: toPrismaJson(tablePlan) } : {}),
    },
  });
  return { ok: true };
}

/**
 * La salle de l'événement change sans passer par le catalogue (salle de l'organisation choisie,
 * ou aucune salle) : la liste des préparatifs suit, et la copie d'une salle externe est retirée.
 */
export async function syncPrepVenueWithRoom(params: {
  tenantId: string;
  eventPrep: Record<string, unknown>;
  previousRoomId: string | null;
  nextRoomId: string | null;
}): Promise<Record<string, unknown>> {
  const { tenantId, previousRoomId, nextRoomId } = params;
  let prep = { ...params.eventPrep };
  if (nextRoomId) {
    delete prep[EVENT_VENUE_PLAN_KEY];
    return withPrepVenue(prep, await prepVenueForOwnRoom(tenantId, nextRoomId));
  }
  // Plus de salle de l'organisation : on retire la fiche de l'ancienne salle des préparatifs.
  if (previousRoomId) {
    const previous = await prepVenueForOwnRoom(tenantId, previousRoomId);
    const current = prep.venue && typeof prep.venue === 'object' ? (prep.venue as { slug?: unknown }).slug : null;
    if (previous && current === previous.slug) prep = withPrepVenue(prep, null);
  }
  return prep;
}

/** Retire la salle externe de l'événement (et des préparatifs si c'est la même fiche). */
export function unlinkExternalVenue(eventPrep: Record<string, unknown>): Record<string, unknown> {
  const plan = readEventVenuePlan(eventPrep);
  let prep = { ...eventPrep };
  delete prep[EVENT_VENUE_PLAN_KEY];
  const current = prep.venue && typeof prep.venue === 'object' ? (prep.venue as { slug?: unknown }).slug : null;
  if (plan && current === plan.slug) prep = withPrepVenue(prep, null);
  return prep;
}
