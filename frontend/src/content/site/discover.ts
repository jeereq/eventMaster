/**
 * Accès directs mis en avant sur tout le site : rayons du marketplace, simulateurs et modèles.
 * Une seule liste pour l'en-tête, l'accueil et le tableau de bord, pour que les noms restent les mêmes partout.
 */

export type MarketLink = {
  id: 'venues' | 'services' | 'rentals' | 'drinks' | 'events' | 'films';
  name: string;
  short: string;
  icon: string;
  href: string;
  /** Même rayon dans l'espace connecté. */
  dashboardHref: string;
  image: string;
  /** Cadrage de la photo quand le sujet n'est pas au centre. */
  position?: string;
};

export const MARKET_LINKS: MarketLink[] = [
  { id: 'venues', name: 'Salles', short: 'Salles, jardins et domaines', icon: 'building-2', href: '/marketplace/salles', dashboardHref: '/dashboard/catalogue?kind=venue', image: '/images/site/salles.jpg' },
  { id: 'services', name: 'Prestataires', short: 'Traiteurs, DJ, photo et déco', icon: 'users', href: '/marketplace/prestataires', dashboardHref: '/dashboard/catalogue?kind=service', image: '/images/site/card-trouver-lieu-talent.jpg', position: '50% 25%' },
  { id: 'rentals', name: 'Matériel', short: 'Chaises, tentes, sono et véhicules', icon: 'truck', href: '/marketplace/locations', dashboardHref: '/dashboard/catalogue?kind=rental', image: '/images/site/photo-table-reception.jpg', position: '50% 80%' },
  { id: 'drinks', name: 'Boissons', short: 'Bières, vins, sodas et eau', icon: 'glass-water', href: '/marketplace/boissons', dashboardHref: '/marketplace/boissons', image: '/images/landing/editor/editeur-bar.webp' },
  { id: 'events', name: 'Événements', short: 'Concerts, galas et billets', icon: 'ticket', href: '/marketplace/evenements', dashboardHref: '/dashboard/catalogue?kind=event', image: '/images/site/photo-soiree-danse.jpg', position: '50% 60%' },
  { id: 'films', name: 'Cinéma', short: "Films à l'affiche et séances", icon: 'clapperboard', href: '/marketplace/films', dashboardHref: '/dashboard/catalogue/films', image: '/images/cinema/coffee-run.jpg' },
];

export type StudioLink = {
  /** Clé du réglage `studioVisibility` : un studio masqué par l'administration s'affiche « À venir ». */
  id: 'budget' | 'invite' | 'room';
  name: string;
  short: string;
  icon: string;
  href: string;
  /** Pages du même simulateur dans l'espace connecté. */
  dashboardHref: string;
};

export const STUDIO_LINKS: StudioLink[] = [
  { id: 'budget', name: 'Simulateur de budget', short: 'Trois formules chiffrées en FC et USD', icon: 'wallet', href: '/simulateur?studio=budget', dashboardHref: '/dashboard/catalogue?tab=plan&planView=ai' },
  { id: 'invite', name: "Simulateur d'invitation", short: 'Une carte prête à partager', icon: 'mail', href: '/simulateur?studio=invite', dashboardHref: '/simulateur?studio=invite' },
  { id: 'room', name: 'Simulateur de salle', short: 'Un plan en 2D, puis la visite en 3D', icon: 'box', href: '/simulateur?studio=room', dashboardHref: '/simulateur?studio=room' },
];

export type ModelLink = { id: 'invitations' | 'rooms'; name: string; short: string; icon: string; href: string };

export const MODEL_LINKS: ModelLink[] = [
  { id: 'invitations', name: "Modèles d'invitation", short: 'Des cartes prêtes à personnaliser', icon: 'layout-template', href: '/modeles' },
  { id: 'rooms', name: 'Modèles de salles', short: 'Mariage, banquet, conférence, cocktail', icon: 'armchair', href: '/plans-3d' },
];
