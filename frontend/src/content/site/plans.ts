/**
 * Forfaits repris des valeurs par défaut de backend/src/config/plansConfig.ts.
 * Les prix réels peuvent être modifiés par l'administration dans la base.
 */

export const ANNUAL_DISCOUNT = 0.1;

export type Plan = {
  id: string;
  name: string;
  price: number;
  pitch: string;
  badge?: string;
  features: string[];
  cta: string;
  ctaPath: string;
  /** Prix « à partir de » (forfait sur mesure). */
  from?: boolean;
};

export type PlanGroup = {
  id: "particulier" | "organisation" | "pro";
  label: string;
  period: "trimestre" | "mois";
  periodsPerYear: number;
  plans: Plan[];
};

export const PLAN_GROUPS: PlanGroup[] = [
  {
    id: "particulier",
    label: "Particulier",
    period: "trimestre",
    periodsPerYear: 4,
    plans: [
      {
        id: "PERSONAL_50",
        name: "Particulier 50",
        price: 72000,
        pitch: "Une fête privée jusqu'à 50 invités.",
        features: ["50 invités par trimestre", "2 événements et 2 salles", "Éditeur 2D et 3D complet", "Modèles d'invitation illimités", "3 co-organisateurs", "Accueil QR inclus"],
        cta: "Choisir ce forfait",
        ctaPath: "/register",
      },
      {
        id: "PERSONAL_100",
        name: "Particulier 100",
        price: 108000,
        pitch: "Une fête privée jusqu'à 100 invités.",
        badge: "Recommandé",
        features: ["100 invités par trimestre", "2 événements et 2 salles", "Éditeur 2D et 3D complet", "Modèles d'invitation illimités", "3 co-organisateurs", "Accueil QR inclus"],
        cta: "Choisir ce forfait",
        ctaPath: "/register",
      },
      {
        id: "PERSONAL_200",
        name: "Particulier 200",
        price: 144000,
        pitch: "Une fête privée jusqu'à 200 invités.",
        features: ["200 invités par trimestre", "2 événements et 2 salles", "Éditeur 2D et 3D complet", "Modèles d'invitation illimités", "3 co-organisateurs", "Accueil QR inclus"],
        cta: "Choisir ce forfait",
        ctaPath: "/register",
      },
      {
        id: "PERSONAL_PLUS",
        name: "Particulier +200",
        price: 216000,
        pitch: "Une grande fête de plus de 200 invités.",
        features: ["Jusqu'à 540 invités par trimestre", "2 événements et 2 salles", "Éditeur 2D et 3D complet", "Modèles d'invitation illimités", "3 co-organisateurs", "Accueil QR inclus"],
        cta: "Choisir ce forfait",
        ctaPath: "/register",
      },
    ],
  },
  {
    id: "organisation",
    label: "Organisation",
    period: "mois",
    periodsPerYear: 12,
    plans: [
      {
        id: "FREE",
        name: "Essentiel",
        price: 0,
        pitch: "Pour découvrir EventMaster.",
        features: ["1 événement", "50 invités", "1 salle, éditeur de base", "Plan de table, QR et PDF", "Accueil QR inclus", "Sans carte bancaire"],
        cta: "Commencer gratuitement",
        ctaPath: "/register",
      },
      {
        id: "STANDARD",
        name: "Business",
        price: 36000,
        pitch: "Réceptions et protocole QR.",
        features: ["4 événements", "84 invités par mois", "3 salles publiables", "Prestations marketplace illimitées", "3 managers", "Support par e-mail"],
        cta: "Choisir Business",
        ctaPath: "/register",
      },
      {
        id: "PREMIUM_1",
        name: "Premium",
        price: 66000,
        pitch: "Salles avancées et modèles personnalisés.",
        badge: "Recommandé",
        features: ["6 événements", "168 invités par mois", "5 salles publiables", "Modèles personnalisés", "Éditeur de salle avancé", "5 managers"],
        cta: "Choisir Premium",
        ctaPath: "/register",
      },
      {
        id: "PREMIUM_2",
        name: "Premium Plus",
        price: 102000,
        pitch: "Protocole complet et plusieurs salles.",
        features: ["8 événements", "264 invités par mois", "10 salles publiables", "Modèles personnalisés", "10 managers", "Support prioritaire"],
        cta: "Choisir Premium Plus",
        ctaPath: "/register",
      },
    ],
  },
  {
    id: "pro",
    label: "Salle ou prestataire",
    period: "mois",
    periodsPerYear: 12,
    plans: [
      {
        id: "SERVICE",
        name: "Prestataire",
        price: 11900,
        pitch: "Traiteur, photo, DJ, matériel…",
        features: ["Prestations illimitées", "Photos et vidéos", "Rayon d'intervention", "Calendrier des disponibilités", "2 managers"],
        cta: "Publier mes prestations",
        ctaPath: "/register",
      },
      {
        id: "VENUE",
        name: "Salle",
        price: 17900,
        pitch: "Pour les gestionnaires de salles.",
        badge: "Recommandé",
        features: ["Salles illimitées", "Éditeur 2D et 3D complet", "Demandes de devis et réservations", "Aucune commission sur les réservations", "3 managers"],
        cta: "Publier ma salle",
        ctaPath: "/register",
      },
      {
        id: "CATALOG",
        name: "Salle & presta",
        price: 23900,
        pitch: "Salles et prestations ensemble.",
        features: ["Salles illimitées", "Prestations illimitées", "Éditeur 2D et 3D complet", "Demandes de devis et réservations", "3 managers"],
        cta: "Tout publier",
        ctaPath: "/register",
      },
    ],
  },
];

/** Forfaits Cinéma, présentés en cartes sous l'onglet Organisation (facturés au mois). */
export const CINEMA_GROUP: PlanGroup & { id: "organisation" } = {
  id: "organisation",
  label: "Cinéma",
  period: "mois",
  periodsPerYear: 12,
  plans: [
    {
      id: "CINEMA_1",
      name: "Cinéma",
      price: 150000,
      pitch: "Une salle de cinéma : films et séances illimités, choix du siège.",
      features: ["1 salle · séances et événements illimités", "Billets hors quota d'invités", "Ventes et entrées par séance", "Commission de 3 à 10 % sur les billets"],
      cta: "Vendre mes séances",
      ctaPath: "/register",
    },
    {
      id: "CINEMA_3",
      name: "Cinéma 3 salles",
      price: 300000,
      pitch: "Jusqu'à 3 salles : programmation en série, plan partagé par salle.",
      features: ["Jusqu'à 3 salles · séances et événements illimités", "Billets hors quota d'invités", "Multiplexe au-delà : sur devis", "Commission de 3 à 10 % sur les billets"],
      cta: "Vendre mes séances",
      ctaPath: "/register",
    },
  ],
};

/** Forfaits organisation au-delà de Premium Plus, présentés en tableau. */
export const LARGE_PLANS = [
  { id: "AGENCY", name: "Agence", price: 300000, events: "14", guests: "800", rooms: "20", team: "15", support: "Prioritaire" },
  { id: "ENTERPRISE_1", name: "Enterprise", price: 420000, events: "15", guests: "1 140", rooms: "25", team: "18", support: "Prioritaire" },
  { id: "ENTERPRISE_2", name: "Enterprise Pro", price: 630000, events: "25", guests: "1 680", rooms: "50", team: "30", support: "Dédié" },
  { id: "ENTERPRISE_3", name: "Enterprise Max", price: 840000, events: "40", guests: "2 280", rooms: "Illimitées", team: "Illimités", support: "SLA 24/7" },
  { id: "CUSTOM", name: "Custom", price: 1200000, events: "60+", guests: "3 240+", rooms: "Illimitées", team: "Illimités", support: "SLA 24/7", from: true },
  { id: "CINEMA_1", name: "Cinéma", price: 150000, events: "Illimités", guests: "300", rooms: "1", team: "5", support: "Prioritaire" },
  { id: "CINEMA_3", name: "Cinéma 3 salles", price: 300000, events: "Illimités", guests: "600", rooms: "3", team: "10", support: "Prioritaire" },
];

/** Forfaits Agence et Enterprise, présentés en cartes sous l'onglet Organisation (facturés au mois). */
export const LARGE_GROUP: PlanGroup & { id: "organisation" } = {
  id: "organisation",
  label: "Agences et entreprises",
  period: "mois",
  periodsPerYear: 12,
  plans: [
    { id: "AGENCY", name: "Agence", price: 300000, pitch: "Agences : plus de volume que Premium Plus, rapports et support prioritaire.", features: [], cta: "Choisir Agence", ctaPath: "/register" },
    { id: "ENTERPRISE_1", name: "Enterprise", price: 420000, pitch: "Volume élevé, éditeur complet, salles et prestations.", features: [], cta: "Choisir Enterprise", ctaPath: "/register" },
    { id: "ENTERPRISE_2", name: "Enterprise Pro", price: 630000, pitch: "Gros volumes et support dédié.", features: [], cta: "Choisir Enterprise Pro", ctaPath: "/register" },
    { id: "ENTERPRISE_3", name: "Enterprise Max", price: 840000, pitch: "40 événements par mois, SLA 24/7 et accompagnement dédié.", features: [], cta: "Parler à un conseiller", ctaPath: "/contact" },
    { id: "CUSTOM", name: "Custom", price: 1200000, pitch: "Sur mesure pour les très gros volumes : quotas et prix négociés.", features: [], cta: "Parler à un conseiller", ctaPath: "/contact", from: true },
  ],
};

export function formatFc(amount: number): string {
  return `${new Intl.NumberFormat("fr-FR").format(amount).replace(/[\u202f\u00a0 ]/g, "\u00a0")}\u00a0FC`;
}
