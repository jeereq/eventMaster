/**
 * Pages publiques où le bouton flottant des studios IA n'a pas sa place :
 * espace invité, impression, connexion, contact (le bouton couvrait l'envoi du
 * formulaire), pages légales et fiches qui ont déjà leur propre barre d'action
 * (prix, devis, réservation), dont le simulateur lui-même.
 */
const HIDDEN_PREFIXES = [
  // Visionneuse intégrée dans le site d'un propriétaire : aucun bouton flottant par-dessus.
  '/embed/',
  '/rsvp/',
  '/mes-invitations',
  '/invite/',
  '/print',
  '/login',
  '/register',
  '/ask-reset-password',
  '/reset-password',
  '/verify-email',
  '/verify-otp',
  '/contact',
  '/privacy',
  '/terms',
  '/refund',
  // Le simulateur affiche déjà le solde et les trois studios : le bouton flottant ferait doublon.
  '/simulateur',
  // Le bouton couvrirait la barre de progression du test.
  '/test-fluidite',
];

const LISTING_DETAIL =
  /^\/(marketplace\/(salles|prestataires|evenements|locations|boissons)|evenements)\/[^/]+/;

export function isAiFabHiddenRoute(pathname: string): boolean {
  // Accueil : le formulaire « Estimer mon budget » du haut de page fait déjà office d'entrée.
  if (pathname === '/') return true;
  // Explorer et Simulateur du dashboard : le menu et le bouton « Acheter des jetons » suffisent.
  if (pathname === '/dashboard/catalogue' || pathname === '/dashboard/catalogue/') return true;
  return HIDDEN_PREFIXES.some((prefix) => pathname.startsWith(prefix)) || LISTING_DETAIL.test(pathname);
}
