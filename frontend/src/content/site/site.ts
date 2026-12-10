/** Données partagées par les pages publiques du nouveau design (en-tête, pied de page, sections). */

export type Audience = {
  slug: string;
  name: string;
  short: string;
  tile: string;
  image: string;
};

export const AUDIENCES: Audience[] = [
  { slug: "mariages", name: "Mariages", short: "Faire-part, plan de table et cortège", tile: "#ee6c2f", image: "/images/site/photo-mariage-likasi.jpg" },
  { slug: "anniversaires", name: "Anniversaires", short: "Invitations et souvenirs partagés", tile: "#25503a", image: "/images/site/photo-anniversaire.jpg" },
  { slug: "conferences", name: "Conférences", short: "Inscriptions, badges et accueil rapide", tile: "#b3d6f6", image: "/images/site/card-billetterie-pro.jpg" },
  { slug: "concerts-festivals", name: "Concerts et festivals", short: "Zones VIP et Standard, scan à l'entrée", tile: "#fbdc5c", image: "/images/site/photo-soiree-danse.jpg" },
  { slug: "galas", name: "Galas", short: "Placement protocolaire et invités d'honneur", tile: "#572a0e", image: "/images/site/photo-table-reception.jpg" },
  { slug: "salles-de-reception", name: "Salles de réception", short: "Vitrine 3D, planning et réservations", tile: "#c97f2a", image: "/images/site/salle-3d-mariage.webp" },
  { slug: "traiteurs", name: "Traiteurs", short: "Devis, acomptes et dates bloquées", tile: "#ecc0f7", image: "/images/site/devis.jpg" },
  { slug: "dj-photographes", name: "DJ et photographes", short: "Visibles auprès des organisateurs", tile: "#7c1757", image: "/images/site/card-trouver-lieu-talent.jpg" },
  { slug: "agences", name: "Agences", short: "Équipe, rôles et plusieurs événements", tile: "#25503a", image: "/images/site/equipe.jpg" },
];

export type ProductLink = {
  slug: string;
  name: string;
  short: string;
  icon: string;
};

export const PRODUCT_LINKS: ProductLink[] = [
  { slug: "invitations", name: "Invitations", short: "WhatsApp, SMS et e-mail, réponses en direct", icon: "message-circle" },
  { slug: "plan-de-table", name: "Plan de table 2D et 3D", short: "Dessiner la salle et placer chaque invité", icon: "box" },
  { slug: "billetterie", name: "Billetterie", short: "Zones, prix en CDF et Mobile Money", icon: "ticket" },
  { slug: "accueil-qr", name: "Accueil QR", short: "Scan à l'entrée depuis le navigateur", icon: "scan-line" },
  { slug: "marketplace", name: "Marketplace", short: "Salles, prestataires, matériel et boissons", icon: "store" },
];

export const audienceUrl = (slug: string) => `/pour-qui/${slug}`;
export const productUrl = (slug: string) => `/fonctionnalites/${slug}`;
