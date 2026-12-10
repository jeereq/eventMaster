/** Pages « Fonctionnalités » : une page par module du produit. */

import type { FloatCard, Highlight } from "./usecases";

export type Tone = "yellow" | "pink" | "blue" | "brown" | "green";

export type Product = {
  slug: string;
  metaTitle: string;
  description: string;
  title: string;
  lead: string;
  image: string;
  imageAlt: string;
  float: FloatCard;
  pairTitle: string;
  pair: { tone: Tone; icon: string; title: string; text: string; points: string[] }[];
  featuresTitle: string;
  features: Highlight[];
  details: string[];
  audiences: string[];
  faq: string[];
};

export const PRODUCTS: Product[] = [
  {
    slug: "invitations",
    metaTitle: "Invitations WhatsApp, SMS et e-mail · EventMaster",
    description: "Faire-part personnalisés, lien unique par invité et réponses en direct.",
    title: "Des invitations auxquelles on répond vraiment",
    lead: "Faire-part personnalisés, envoi par WhatsApp, SMS ou e-mail, et des réponses qui remplissent votre liste toutes seules.",
    image: "/images/site/photo-faire-part.jpg",
    imageAlt: "Faire-part posés sur une table",
    float: { score: "87 %", label: "Réponses reçues", hl: "Grâce Mbuyi", chipBold: "2 places", chip: " · menu poisson" },
    pairTitle: "Envoyer, puis laisser<br />les réponses arriver",
    pair: [
      {
        tone: "yellow",
        icon: "message-circle",
        title: "WhatsApp, SMS ou e-mail",
        text: "Un lien unique par invité, envoyé sur le canal qu'il lit vraiment.",
        points: ["Numéros au format +243", "Relance des invités sans réponse", "Import de la liste depuis un fichier"],
      },
      {
        tone: "pink",
        icon: "sparkles",
        title: "Modèles et studio IA",
        text: "Partez d'un modèle, ou laissez le studio d'invitation rédiger le texte avec vous.",
        points: ["Français et 4 langues nationales", "Visages de vos photos respectés", "Brouillons modifiables avant envoi"],
      },
    ],
    featuresTitle: "Ce que reçoit<br />chaque invité",
    features: [
      { icon: "list-checks", title: "Une réponse détaillée", text: "Présence, accompagnants, choix du repas : chaque réponse arrive structurée." },
      { icon: "lock", title: "Un lien à son nom", text: "L'invitation est liée à une personne et s'ouvre avec son lien sécurisé." },
      { icon: "file-text", title: "Son plan et l'itinéraire", text: "Une fois placé, l'invité reçoit sa table, un PDF et l'itinéraire jusqu'au lieu." },
    ],
    details: [
      "Champs de réponse personnalisés",
      "Suivi des réponses en direct",
      "Fil d'actualité et livre d'or",
      "Badge QR dès le « oui »",
      "Coordonnées modifiables par l'invité",
      "Tout fonctionne dans le navigateur",
    ],
    audiences: ["mariages", "anniversaires", "galas"],
    faq: ["placement-delivery", "ai-invitations-context", "shared-tickets-personalization"],
  },
  {
    slug: "plan-de-table",
    metaTitle: "Plan de table et salles en 2D et 3D · EventMaster",
    description: "Éditeur de salle 2D, visite 3D et placement des invités par glisser-déposer.",
    title: "Dessinez la salle, placez chaque invité",
    lead: "Un éditeur 2D pour poser tables, scène et allées, une visite 3D pour vérifier l'ambiance, puis le placement par glisser-déposer.",
    image: "/images/site/editeur-3d.webp",
    imageAlt: "Éditeur de salle EventMaster en vue 3D",
    float: { score: "8/10", label: "Table 4", hl: "Famille Ilunga", chipBold: "2 places", chip: " encore libres" },
    pairTitle: "Du plan coté<br />à la visite 3D",
    pair: [
      {
        tone: "yellow",
        icon: "layout-grid",
        title: "Éditeur 2D coté",
        text: "La salle à ses vraies dimensions, avec tout ce qui compte le jour J.",
        points: ["Tables rondes ou rectangulaires", "Amphithéâtres, rangées et allées", "Portes, scène et buffet"],
      },
      {
        tone: "blue",
        icon: "box",
        title: "Visite 3D",
        text: "Vérifiez l'ambiance avant d'installer la moindre chaise.",
        points: ["Lustres et ambiances lumineuses", "Invités simulés en avatars", "Zones tarifaires de billetterie"],
      },
    ],
    featuresTitle: "Le placement,<br />enfin simple",
    features: [
      { icon: "mouse-pointer-click", title: "Glisser-déposer", text: "Les invités confirmés se posent sur les tables ; les chaises libres se comptent seules." },
      { icon: "bell", title: "Place communiquée", text: "L'invité reçoit sa table, le plan et un PDF dès qu'il est placé." },
      { icon: "copy", title: "Modèles de salle", text: "Partez d'un modèle prêt à l'emploi : banquet, conférence, cocktail…" },
    ],
    details: [
      "Duplication et verrouillage d'éléments",
      "Grille et rotation",
      "Thèmes, sol et décor selon le forfait",
      "Places libres par table",
      "Plan partagé avec le protocole",
      "Salles publiables sur le marketplace",
    ],
    audiences: ["mariages", "galas", "salles-de-reception"],
    faq: ["room-editor-plans", "placement-delivery", "venue-subscription"],
  },
  {
    slug: "billetterie",
    metaTitle: "Billetterie Mobile Money en CDF · EventMaster",
    description: "Zones, prix en francs congolais, paiement Mobile Money et pass QR immédiat.",
    title: "Une billetterie payée en Mobile Money",
    lead: "Créez vos zones, fixez vos prix en francs congolais et vendez en ligne. Chaque achat confirme la présence et génère un pass QR.",
    image: "/images/site/billetterie.jpg",
    imageAlt: "Billets d'événement sur un téléphone",
    float: { score: "100 000", label: "CDF reçus", hl: "2 billets VIP", chipBold: "M-Pesa", chip: " · pass envoyé" },
    pairTitle: "Vendre comme<br />vos clients paient",
    pair: [
      {
        tone: "pink",
        icon: "ticket",
        title: "Zones et tarifs",
        text: "Un prix par zone, et le choix de la place pour les salles assises.",
        points: ["VIP, Standard, Fosse", "Choix de la place sur le plan", "Événement visible sur le marketplace"],
      },
      {
        tone: "yellow",
        icon: "wallet",
        title: "Paiement local",
        text: "Le paiement passe par FlexPay, en francs congolais.",
        points: ["M-Pesa, Orange Money, Airtel Money", "Afrimoney", "Cartes Visa et Mastercard"],
      },
    ],
    featuresTitle: "Après le paiement,<br />tout est prêt",
    features: [
      { icon: "qr-code", title: "Pass QR immédiat", text: "Le billet arrive aussitôt après le paiement, prêt à être scanné." },
      { icon: "share-2", title: "Billets partagés", text: "Un acheteur prend plusieurs billets ; chaque invité complète ensuite ses propres coordonnées." },
      { icon: "heart-handshake", title: "Dons solidaires", text: "Collectez des dons sur l'événement, à côté des billets." },
    ],
    details: [
      "Prix en francs congolais",
      "Ventes suivies en direct",
      "Présence confirmée à l'achat",
      "Pass Grand événement jusqu'à 20 000 places",
      "Recettes nettes reversées par virement ou Mobile Money",
      "Commission de 3 à 10 % sur la collecte",
    ],
    audiences: ["concerts-festivals", "conferences", "galas"],
    faq: ["public-events", "collection-payouts", "big-event-pass"],
  },
  {
    slug: "accueil-qr",
    metaTitle: "Accueil QR le jour J · EventMaster",
    description: "Scan des QR depuis le navigateur, sans application, avec suivi des arrivées en direct.",
    title: "Le jour J, l'accueil tient dans un téléphone",
    lead: "Vos agents scannent les QR depuis le navigateur, sans application. Nom, table et place s'affichent, et l'arrivée apparaît partout en direct.",
    image: "/images/site/photo-cortege-entree.jpg",
    imageAlt: "Arrivée des invités à l'entrée de la fête",
    float: { score: "212", label: "Arrivés sur 230", hl: "Patrick Kalala", chipBold: "Table 9", chip: " · 18 h 42" },
    pairTitle: "Une entrée fluide,<br />même quand ça se presse",
    pair: [
      {
        tone: "green",
        icon: "scan-line",
        title: "Scan dans le navigateur",
        text: "Un lien suffit pour transformer un téléphone en scanner.",
        points: ["Aucune application à installer", "Alertes sonores et vibration", "Présence et siège validés"],
      },
      {
        tone: "yellow",
        icon: "radio",
        title: "Accueil en direct",
        text: "Toute l'équipe voit les mêmes chiffres au même moment.",
        points: ["Arrivées validées sur les autres téléphones", "Billets vendus et invités ajoutés", "Pastille « En direct »"],
      },
    ],
    featuresTitle: "Prévu pour<br />les vraies conditions",
    features: [
      { icon: "users", title: "Plusieurs entrées", text: "Autant d'agents que nécessaire, chacun avec le rôle protocole." },
      { icon: "armchair", title: "Siège validé", text: "Le scan enregistre la présence et confirme la place de l'invité." },
      { icon: "signal", title: "Réseau mobile", text: "Si le temps réel décroche, les écrans se remettent à jour d'eux-mêmes." },
    ],
    details: [
      "Inclus pour particuliers et organisations",
      "Rôle protocole dédié",
      "Badge QR envoyé dès le « oui »",
      "Tableau de bord sur téléphone",
      "Pass des billets et badges des invités",
      "Compteur des arrivés en direct",
    ],
    audiences: ["galas", "conferences", "concerts-festivals"],
    faq: ["protocol-qr", "roles", "mobile-app"],
  },
  {
    slug: "marketplace",
    metaTitle: "Marketplace salles et prestataires · EventMaster",
    description: "Salles, traiteurs, DJ, photographes, matériel et boissons : devis et réservation.",
    title: "Salles, prestataires et matériel, au même endroit",
    lead: "Comparez salles, traiteurs, photographes, DJ, matériel et boissons en RDC, demandez un devis et bloquez la date.",
    image: "/images/site/salles.jpg",
    imageAlt: "Salle de réception prête à accueillir des invités",
    float: { score: "3", label: "Devis reçus", hl: "Salle Okapi", chipBold: "Samedi 14 juin", chip: " · réservé" },
    pairTitle: "Trouver, comparer,<br />réserver",
    pair: [
      {
        tone: "brown",
        icon: "calendar",
        title: "Devis et réservation",
        text: "Le professionnel accepte, vous versez l'acompte, il confirme : la date est bloquée.",
        points: ["Acompte versé au professionnel", "Aucune commission sur la réservation", "Conversation rattachée à la demande"],
      },
      {
        tone: "pink",
        icon: "sparkles",
        title: "Simulateur de budget",
        text: "Estimez votre budget et composez vos formules en quelques choix.",
        points: ["En francs congolais ou en dollars", "Formules Éco, Équilibré, Confort", "4 simulations gratuites sans compte"],
      },
    ],
    featuresTitle: "Tout le nécessaire<br />d'un événement",
    features: [
      { icon: "heart", title: "Favoris", text: "Gardez les salles et prestataires qui vous plaisent pour comparer." },
      { icon: "truck", title: "Location et livraison", text: "Retrait, livraison comprise ou en supplément : c'est indiqué sur chaque offre." },
      { icon: "glass-water", title: "Catalogue boissons", text: "Bières, vins et champagnes avec le prix le plus bas publié." },
    ],
    details: [
      "Recherche sans compte",
      "Compte client gratuit",
      "Visite 3D des salles",
      "Matériel et équipements",
      "Packs budget",
      "Prestataires avec rayon d'intervention",
    ],
    audiences: ["salles-de-reception", "traiteurs", "dj-photographes"],
    faq: ["marketplace-venues", "marketplace-booking", "event-packs"],
  },
];
