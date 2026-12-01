/** Pages de la rubrique « Événements » du site public : l'agenda, les fiches et les films à l'affiche. */
export function isEventsPath(pathname: string): boolean {
  return ['/marketplace/evenements', '/marketplace/films', '/evenements', '/films'].some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
}
