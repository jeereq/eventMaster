/**
 * Pages parcourues dans l'onglet (chemin + requête), pour que le bouton « Retour » des fiches
 * ramène à la page d'où l'on vient (fiche film, accueil, liste filtrée…) et non à une liste par défaut.
 * Les changements de filtre d'une même page la remplacent, comme le fait l'historique du navigateur.
 */

const KEY = 'em-nav-trail';
const MAX = 30;

function pathOf(href: string): string {
  return href.split(/[?#]/)[0] || href;
}

/** Piste suivante après une navigation vers `href`. */
export function nextTrail(trail: string[], href: string): string[] {
  const last = trail[trail.length - 1];
  if (last === href) return trail;
  if (last && pathOf(last) === pathOf(href)) return [...trail.slice(0, -1), href];
  const before = trail[trail.length - 2];
  // Retour arrière du navigateur : on revient sur l'avant-dernière page.
  if (before && pathOf(before) === pathOf(href)) return [...trail.slice(0, -2), href];
  return [...trail, href].slice(-MAX);
}

function read(): string[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordNavigation(href: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(nextTrail(read(), href)));
  } catch {
    /* stockage indisponible : le bouton retour garde sa destination par défaut */
  }
}

/** Page précédente dans l'application, si on y est venu par un lien de l'application. */
export function previousInAppHref(currentPathname: string): string | null {
  return previousFromTrail(read(), currentPathname);
}

/** La page courante peut ne pas être encore notée (premier rendu) : la précédente est alors la dernière. */
export function previousFromTrail(trail: string[], currentPathname: string): string | null {
  const last = trail[trail.length - 1];
  if (!last) return null;
  if (pathOf(last) !== currentPathname) return last;
  return trail[trail.length - 2] || null;
}

/** Libellé du bouton retour pour une page précédente qui n'est pas une liste du catalogue. */
export function backLabelForHref(href: string): string | null {
  const path = pathOf(href);
  if (path === '/') return 'Accueil';
  if (path === '/marketplace/films') return 'Les films';
  if (path.startsWith('/marketplace/films/')) return 'Le film';
  if (/^\/marketplace\/evenements\/[^/]+$/.test(path)) return 'L’événement';
  if (/^\/marketplace\/(salles|prestataires|locations)\/[^/]+$/.test(path)) return 'La fiche précédente';
  if (path === '/dashboard') return 'Tableau de bord';
  return null;
}
