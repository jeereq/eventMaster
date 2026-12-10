/** Pages « Pour qui » : une page par public, assemblée avec le gabarit renderUseCase. */

export type Highlight = { icon: string; title: string; text: string };

export type FloatCard = { score: string; label: string; hl: string; chipBold: string; chip: string };

export type UseCase = {
  slug: string;
  metaTitle: string;
  description: string;
  title: string;
  lead: string;
  cta: string;
  image: string;
  imageAlt: string;
  float: FloatCard;
  highlightsTitle: string;
  highlights: Highlight[];
  products: string[];
  faq: string[];
};

export const USE_CASES: UseCase[] = [
  {
    slug: "mariages",
    metaTitle: "EventMaster pour les mariages",
    description: "Faire-part WhatsApp, réponses des invités, plan de table et accueil QR du cortège.",
    title: "Un mariage organisé, du faire-part à la dernière table",
    lead: "Envoyez les faire-part sur WhatsApp, suivez les réponses, placez chaque invité et accueillez le cortège avec un simple scan.",
    cta: "Préparer mon mariage",
    image: "/images/site/photo-mariage-likasi.jpg",
    imageAlt: "Mariés et invités à table pendant la réception",
    float: { score: "186", label: "Invités confirmés", hl: "Famille Ilunga", chipBold: "Table d'honneur", chip: " · 10 places" },
    highlightsTitle: "Moins de listes.<br />Plus de fête.",
    highlights: [
      { icon: "users", title: "Une liste à plusieurs mains", text: "Jusqu'à trois co-organisateurs ajoutent leurs invités et suivent les réponses au même endroit." },
      { icon: "armchair", title: "Un plan de table sans surprise", text: "Table d'honneur, familles, amis : chacun est placé sur le plan et les places restantes se comptent seules." },
      { icon: "scan-line", title: "Un accueil à la hauteur", text: "Le protocole scanne les QR à l'entrée et guide chaque invité vers sa table." },
    ],
    products: ["invitations", "plan-de-table", "accueil-qr"],
    faq: ["placement-delivery", "free-trial", "b2c-annual", "protocol-qr"],
  },
  {
    slug: "anniversaires",
    metaTitle: "EventMaster pour les anniversaires",
    description: "Invitations personnalisées, réponses en un clic et souvenirs partagés.",
    title: "Des anniversaires où l'on répond en un clic",
    lead: "Une invitation soignée, un lien par invité, les réponses en direct et un livre d'or pour garder les souvenirs.",
    cta: "Inviter mes proches",
    image: "/images/site/photo-anniversaire.jpg",
    imageAlt: "Enfant devant son gâteau d'anniversaire",
    float: { score: "42", label: "Réponses reçues", hl: "Junior Kalala", chipBold: "+1", chip: " accompagnant" },
    highlightsTitle: "Une fête simple<br />à organiser.",
    highlights: [
      { icon: "layout-template", title: "Des modèles prêts à envoyer", text: "Choisissez un modèle d'invitation, ajoutez la photo et la date, puis envoyez." },
      { icon: "message-square", title: "Un fil pour la fête", text: "Invités et organisateurs partagent messages et souvenirs sur le portail de l'événement." },
      { icon: "gift", title: "Gratuit jusqu'à 50 invités", text: "Le forfait Essentiel couvre un événement et 50 invités, sans carte bancaire." },
    ],
    products: ["invitations", "plan-de-table"],
    faq: ["free-trial", "mobile-app", "placement-delivery", "ai-invitations-context"],
  },
  {
    slug: "conferences",
    metaTitle: "EventMaster pour les conférences",
    description: "Inscriptions payantes, pass QR et accueil rapide des participants.",
    title: "Des conférences qui commencent à l'heure",
    lead: "Inscriptions en ligne, billets par zone, pass QR et accueil rapide, même quand des centaines de participants arrivent ensemble.",
    cta: "Ouvrir les inscriptions",
    image: "/images/site/card-billetterie-pro.jpg",
    imageAlt: "Salle de conférence remplie",
    float: { score: "318", label: "Participants inscrits", hl: "Sarah Mbuyi", chipBold: "Zone VIP", chip: " · rang B" },
    highlightsTitle: "Moins d'attente<br />à l'entrée.",
    highlights: [
      { icon: "ticket", title: "Inscription et pass en une étape", text: "Le participant paie par Mobile Money ou carte ; sa présence est confirmée et son pass QR généré aussitôt." },
      { icon: "users", title: "Plusieurs agents à l'entrée", text: "Chaque agent scanne depuis son téléphone et les arrivées se partagent entre tous." },
      { icon: "chart-column", title: "Rapports pour votre équipe", text: "Présences, ventes et réponses par zone, consultables après l'événement." },
    ],
    products: ["billetterie", "accueil-qr"],
    faq: ["public-events", "protocol-qr", "roles", "plans-quotas"],
  },
  {
    slug: "concerts-festivals",
    metaTitle: "EventMaster pour les concerts et festivals",
    description: "Billetterie Mobile Money par zone, pass QR et contrôle d'accès.",
    title: "Concerts et festivals : vendez, scannez, remplissez",
    lead: "Tarifs VIP, Standard ou Fosse, paiement Mobile Money, pass QR immédiat et contrôle d'accès sur le téléphone de vos agents.",
    cta: "Lancer la billetterie",
    image: "/images/site/photo-soiree-danse.jpg",
    imageAlt: "Public qui danse pendant une soirée",
    float: { score: "612", label: "Billets vendus", hl: "Zone Fosse", chipBold: "38 VIP", chip: " encore disponibles" },
    highlightsTitle: "La billetterie<br />qui suit la foule.",
    highlights: [
      { icon: "wallet", title: "Payé en francs congolais", text: "M-Pesa, Orange Money, Airtel Money, Afrimoney ou carte : chacun paie avec ce qu'il a sur lui." },
      { icon: "armchair", title: "Le choix de la place", text: "Pour les salles assises, le spectateur choisit sa place sur le plan au moment de l'achat." },
      { icon: "signal", title: "Un scan qui tient le rythme", text: "Chaque agent scanne depuis son téléphone et voit les entrées validées par les autres." },
    ],
    products: ["billetterie", "accueil-qr", "plan-de-table"],
    faq: ["big-event-pass", "public-events", "collection-payouts", "event-donations"],
  },
  {
    slug: "galas",
    metaTitle: "EventMaster pour les galas",
    description: "Placement protocolaire, invitations nominatives et accueil des invités d'honneur.",
    title: "Des galas où chaque invité d'honneur est à sa place",
    lead: "Placement protocolaire, invitations nominatives et accueil discret : le protocole sait qui arrive, et où l'installer.",
    cta: "Préparer mon gala",
    image: "/images/site/photo-table-reception.jpg",
    imageAlt: "Table de réception dressée pour un dîner de gala",
    float: { score: "24", label: "Invités d'honneur", hl: "Table présidentielle", chipBold: "12 places", chip: " · 2 libres" },
    highlightsTitle: "Le protocole,<br />sans approximation.",
    highlights: [
      { icon: "lock", title: "Invitations nominatives", text: "Chaque invité reçoit un lien sécurisé à son nom, avec un accès restreint." },
      { icon: "armchair", title: "Placement protocolaire", text: "Tables, rangs et places sont attribués à l'avance et visibles par toute l'équipe d'accueil." },
      { icon: "bell", title: "L'invité connaît sa place", text: "Dès qu'il est placé, l'invité reçoit son plan de table, un PDF et l'itinéraire." },
    ],
    products: ["invitations", "plan-de-table", "accueil-qr"],
    faq: ["placement-delivery", "protocol-qr", "roles", "security"],
  },
  {
    slug: "salles-de-reception",
    metaTitle: "EventMaster pour les salles de réception",
    description: "Vitrine 3D de votre salle, calendrier et demandes de devis.",
    title: "Votre salle, visitée en 3D avant d'être réservée",
    lead: "Publiez votre salle avec son plan 2D, sa visite 3D, ses photos et son calendrier. Les organisateurs demandent un devis et bloquent la date.",
    cta: "Publier ma salle",
    image: "/images/site/salle-3d-mariage.webp",
    imageAlt: "Salle de mariage modélisée en 3D",
    float: { score: "3", label: "Devis demandés", hl: "Salle Okapi", chipBold: "Samedi 14 juin", chip: " · réservé" },
    highlightsTitle: "Une vitrine<br />qui fait visiter.",
    highlights: [
      { icon: "box", title: "Plan 2D et visite 3D", text: "Tables, scène, allées et lustres : le client se projette avant même de se déplacer." },
      { icon: "calendar", title: "Un calendrier à jour", text: "Les dates se bloquent dès que vous confirmez une réservation." },
      { icon: "badge-percent", title: "Aucune commission", text: "L'acompte vous est versé directement ; EventMaster ne prélève rien sur la réservation." },
    ],
    products: ["marketplace", "plan-de-table"],
    faq: ["venue-subscription", "marketplace-booking", "client-account"],
  },
  {
    slug: "traiteurs",
    metaTitle: "EventMaster pour les traiteurs",
    description: "Vitrine, demandes de devis et réservations pour les traiteurs.",
    title: "Traiteurs : des demandes de devis qui arrivent toutes seules",
    lead: "Une vitrine avec photos, vidéos, zone de service et calendrier. Les organisateurs vous trouvent, comparent et demandent un devis.",
    cta: "Créer ma vitrine",
    image: "/images/site/devis.jpg",
    imageAlt: "Préparation d'un devis de traiteur",
    float: { score: "5", label: "Devis à envoyer", hl: "Mariage Ilunga", chipBold: "300 couverts", chip: " · 14 juin" },
    highlightsTitle: "Plus de clients,<br />moins d'appels.",
    highlights: [
      { icon: "camera", title: "Une vitrine complète", text: "Photos, vidéos, rayon d'intervention et calendrier sur une seule fiche." },
      { icon: "message-square", title: "Devis et échanges au même endroit", text: "La conversation, le devis chiffré et la réservation restent rattachés à la demande." },
      { icon: "wallet", title: "Acompte direct", text: "Le client vous verse l'acompte directement, sans intermédiaire." },
    ],
    products: ["marketplace"],
    faq: ["service-subscription", "marketplace-booking", "rental-delivery"],
  },
  {
    slug: "dj-photographes",
    metaTitle: "EventMaster pour les DJ et photographes",
    description: "Être trouvé par les organisateurs et gérer ses dates.",
    title: "DJ et photographes : soyez trouvés pour les bonnes dates",
    lead: "Montrez votre travail en photos et vidéos, indiquez vos disponibilités et recevez les demandes des organisateurs.",
    cta: "Créer ma fiche",
    image: "/images/site/card-trouver-lieu-talent.jpg",
    imageAlt: "Photographe en plein travail",
    float: { score: "2", label: "Dates confirmées", hl: "Anniversaire Sarah", chipBold: "Samedi", chip: " · 19 h" },
    highlightsTitle: "Votre talent,<br />visible au bon moment.",
    highlights: [
      { icon: "camera", title: "Votre travail en avant", text: "Photos et vidéos de vos prestations directement sur votre fiche." },
      { icon: "map-pin", title: "Votre zone d'intervention", text: "Indiquez votre rayon ; l'organisateur voit tout de suite si vous couvrez son lieu." },
      { icon: "calendar", title: "Des disponibilités claires", text: "Votre calendrier évite les doubles réservations." },
    ],
    products: ["marketplace"],
    faq: ["service-subscription", "marketplace-booking", "client-account"],
  },
  {
    slug: "agences",
    metaTitle: "EventMaster pour les agences événementielles",
    description: "Plusieurs événements, une équipe et des rôles précis.",
    title: "Agences : plusieurs événements, une seule équipe",
    lead: "Pilotez mariages, galas et conférences en parallèle, avec des rôles pour vos managers, votre protocole et vos prestataires.",
    cta: "Équiper mon agence",
    image: "/images/site/equipe.jpg",
    imageAlt: "Équipe d'organisation au travail",
    float: { score: "14", label: "Événements ce mois", hl: "Équipe protocole", chipBold: "6 agents", chip: " connectés" },
    highlightsTitle: "Une agence,<br />tous ses événements.",
    highlights: [
      { icon: "users", title: "Des rôles précis", text: "Managers, protocole et responsables de salle n'accèdent qu'à ce qui les concerne." },
      { icon: "layout-grid", title: "Tous vos événements", text: "Chaque événement garde ses invités, son plan et sa billetterie dans la même organisation." },
      { icon: "chart-column", title: "Des rapports à partager", text: "Présences, ventes et réponses pour rendre compte à vos clients." },
    ],
    products: ["invitations", "billetterie", "accueil-qr", "marketplace"],
    faq: ["roles", "plans-quotas", "upgrade", "invoices"],
  },
];
