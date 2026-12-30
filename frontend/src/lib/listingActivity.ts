/**
 * Y a-t-il des réalisations à montrer sur la fiche ? L’aperçu renvoyé par l’API suffit pour une salle ;
 * le fil d’un prestataire reprend aussi les publications de ses salles, absentes de son aperçu.
 * Aperçu non fourni : on ne sait pas, l’onglet reste.
 */
export function listingHasActivity(
  listing: { activityPreview?: unknown[] | null; relatedVenues?: unknown[] | null } | null | undefined,
  kind: 'venue' | 'service',
): boolean {
  if (!listing) return false;
  if (!Array.isArray(listing.activityPreview)) return true;
  return listing.activityPreview.length > 0 || (kind === 'service' && Boolean(listing.relatedVenues?.length));
}
