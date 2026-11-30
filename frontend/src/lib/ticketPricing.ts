export type TicketPricingMode = 'global' | 'by_zone';

export type PricingZone = {
  id: string;
  name: string;
  priceFc: number;
  color?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  maxSeats?: number;
  /** Places encore disponibles (zone à capacité limitée, calculé par le serveur). */
  remaining?: number;
};

/** Vrai si la zone à capacité limitée n'a plus de place. */
export function zoneSoldOut(zone: Pick<PricingZone, 'remaining'>): boolean {
  return zone.remaining != null && zone.remaining <= 0;
}

/** Libellé de disponibilité d'une zone à capacité limitée. */
export function zoneAvailabilityLabel(remaining: number): string {
  if (remaining <= 0) return 'Complet';
  if (remaining <= 20) return `Plus que ${remaining} place${remaining > 1 ? 's' : ''}`;
  return `${remaining.toLocaleString('fr-FR')} places disponibles`;
}

export const PRICING_ZONE_COLORS = ['#c4a35a', '#5b8def', '#e85d5d', '#6bbd6e', '#9b6bcc', '#f59e42'];

/**
 * Détermine si une couleur hexadécimale est claire ou sombre pour garantir un contraste de texte AA (WCAG).
 * Renvoie true pour les teintes claires (texte noir recommandé), false pour les teintes sombres (texte blanc recommandé).
 */
export function isLightHexColor(hex?: string): boolean {
  if (!hex || typeof hex !== 'string') return false;
  let clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  if (clean.length !== 6) return false;
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  // Formule de luminance relative perçue (ITU-R BT.709 standard)
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 160;
}

export function makePricingZoneId(): string {
  return `zone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyPricingZone(index = 0): PricingZone {
  return {
    id: makePricingZoneId(),
    name: index === 0 ? 'Standard' : index === 1 ? 'VIP' : `Zone ${index + 1}`,
    priceFc: 0,
    color: PRICING_ZONE_COLORS[index % PRICING_ZONE_COLORS.length],
  };
}

export function pricingZonesFromTablePlan(tablePlan: unknown): PricingZone[] {
  if (!tablePlan || typeof tablePlan !== 'object') return [];
  const zones = (tablePlan as { pricingZones?: PricingZone[] }).pricingZones;
  if (!Array.isArray(zones)) return [];
  return zones.map((z) => ({
    id: String(z.id),
    name: String(z.name || 'Zone'),
    priceFc: Math.max(0, Math.round(Number(z.priceFc) || 0)),
    color: z.color ? String(z.color) : PRICING_ZONE_COLORS[0],
    x: z.x != null ? Number(z.x) : undefined,
    y: z.y != null ? Number(z.y) : undefined,
    w: z.w != null ? Number(z.w) : undefined,
    h: z.h != null ? Number(z.h) : undefined,
    maxSeats: z.maxSeats != null ? Math.max(0, Math.round(Number(z.maxSeats))) : undefined,
  }));
}

export function normalizeTicketPricingMode(value: unknown): TicketPricingMode {
  return value === 'by_zone' ? 'by_zone' : 'global';
}

export function priceFromFcForEvent(event: {
  ticketPricingMode?: string;
  ticketPriceFc: number;
  ticketingEnabled?: boolean;
  paid?: boolean;
  pricingZones?: PricingZone[];
  tablePlan?: unknown;
}): number | null {
  const zones = event.pricingZones?.length
    ? event.pricingZones
    : pricingZonesFromTablePlan(event.tablePlan);
  const mode = normalizeTicketPricingMode(event.ticketPricingMode);
  const paid =
    event.paid ||
    Boolean(event.ticketingEnabled && (event.ticketPriceFc > 0 || (mode === 'by_zone' && zones.some((z) => z.priceFc > 0))));
  if (!paid) return null;
  if (mode !== 'by_zone') return Math.max(0, event.ticketPriceFc);
  const prices = zones.map((z) => z.priceFc).filter((p) => p > 0);
  if (prices.length) return Math.min(...prices);
  return null;
}

export function eventPublicPriceDisplay(event: {
  ticketPricingMode?: string;
  ticketPriceFc?: number;
  ticketingEnabled?: boolean;
  paid?: boolean;
  pricingZones?: PricingZone[];
  tablePlan?: unknown;
}): { amountFc: number | null; unitLabel: string | null; zoned: boolean } {
  const amountFc = priceFromFcForEvent({
    ticketPricingMode: event.ticketPricingMode,
    ticketPriceFc: event.ticketPriceFc ?? 0,
    ticketingEnabled: event.ticketingEnabled,
    paid: event.paid,
    pricingZones: event.pricingZones,
    tablePlan: event.tablePlan,
  });
  const zoned = normalizeTicketPricingMode(event.ticketPricingMode) === 'by_zone';
  if (amountFc == null) return { amountFc: null, unitLabel: null, zoned };
  return {
    amountFc,
    unitLabel: zoned ? 'à partir de' : '/ personne',
    zoned,
  };
}

export function formatPriceRangeFc(minFc: number, maxFc: number): string {
  if (minFc === maxFc) return `${minFc.toLocaleString('fr-FR')} FC`;
  return `${minFc.toLocaleString('fr-FR')} – ${maxFc.toLocaleString('fr-FR')} FC`;
}

/**
 * Trie les zones tarifaires par prix de manière immuable.
 * Par défaut en ordre croissant ('asc') : du billet le plus accessible au plus prestigieux.
 */
export function sortPricingZones(
  zones: readonly PricingZone[] | PricingZone[],
  direction: 'asc' | 'desc' = 'asc',
): PricingZone[] {
  return [...zones].sort((a, b) => {
    const diff = (a.priceFc || 0) - (b.priceFc || 0);
    return direction === 'desc' ? -diff : diff;
  });
}

export type PricingTierBadgeType = 'entry' | 'popular' | 'vip' | 'standard';

export type PricingTierMeta = {
  badgeLabel: string;
  badgeType: PricingTierBadgeType;
  badgeClass: string;
  isPopular: boolean;
  perks: string[];
};

/**
 * Calcule les métadonnées de présentation (badge, mise en avant, avantages)
 * pour une catégorie de billet selon sa position dans la grille de prix.
 */
export function getPricingTierMeta(
  zone: PricingZone,
  sortedZonesAsc: readonly PricingZone[] | PricingZone[],
): PricingTierMeta {
  const total = sortedZonesAsc.length;
  const index = sortedZonesAsc.findIndex((z) => z.id === zone.id);
  const nameLower = (zone.name || '').toLowerCase();

  const isExplicitVip =
    nameLower.includes('vip') ||
    nameLower.includes('vvip') ||
    nameLower.includes('or') ||
    nameLower.includes('gold') ||
    nameLower.includes('prestige') ||
    nameLower.includes('privilège');
  const isExplicitStandard =
    nameLower.includes('standard') ||
    nameLower.includes('accès') ||
    nameLower.includes('pass') ||
    nameLower.includes('entrée');

  if (total <= 1) {
    return {
      badgeLabel: isExplicitVip ? 'Expérience VIP' : 'Billet officiel',
      badgeType: isExplicitVip ? 'vip' : 'standard',
      badgeClass: isExplicitVip
        ? 'text-amber-700 bg-amber-500/10 border-amber-500/25 dark:text-amber-300'
        : 'text-primary bg-primary/10 border-primary/25',
      isPopular: false,
      perks: [
        'Accès officiel à l’événement',
        'Placement libre garanti',
        'Billet nominatif avec QR Pass sécurisé',
      ],
    };
  }

  // Cas avec 2 zones
  if (total === 2) {
    if (index === 0) {
      return {
        badgeLabel: isExplicitStandard ? 'Accès Standard' : 'Tarif d’entrée',
        badgeType: 'entry',
        badgeClass: 'text-emerald-700 bg-emerald-500/10 border-emerald-500/25 dark:text-emerald-300',
        isPopular: false,
        perks: [
          'Accès officiel à l’événement',
          'Placement libre garanti',
          'Billet nominatif avec QR Pass sécurisé',
        ],
      };
    }
    return {
      badgeLabel: isExplicitVip ? 'Expérience VIP' : 'Billet Privilège',
      badgeType: 'vip',
      badgeClass: 'text-amber-700 bg-amber-500/10 border-amber-500/25 dark:text-amber-300',
      isPopular: true,
      perks: [
        'Accès prioritaire à l’événement',
        'Espace réservé grand confort',
        'Billet certifié avec QR Pass prioritaire',
      ],
    };
  }

  // Cas avec 3 zones ou plus
  if (index === 0) {
    return {
      badgeLabel: 'Tarif d’entrée',
      badgeType: 'entry',
      badgeClass: 'text-emerald-700 bg-emerald-500/10 border-emerald-500/25 dark:text-emerald-300',
      isPopular: false,
      perks: [
        'Accès officiel à l’événement',
        'Placement libre garanti',
        'Billet nominatif avec QR Pass sécurisé',
      ],
    };
  }

  if (index === total - 1 || isExplicitVip) {
    return {
      badgeLabel: isExplicitVip ? 'Expérience VIP' : 'Prestige & VIP',
      badgeType: 'vip',
      badgeClass: 'text-amber-700 bg-amber-500/10 border-amber-500/25 dark:text-amber-300',
      isPopular: false,
      perks: [
        'Accueil et accès prioritaire',
        'Espace réservé grand confort',
        'Billet certifié avec QR Pass prioritaire',
      ],
    };
  }

  // Paliers intermédiaires
  const isMid = index === 1;
  return {
    badgeLabel: isMid ? 'Le plus choisi' : 'Formule Avantage',
    badgeType: 'popular',
    badgeClass: 'text-primary bg-primary/10 border-primary/25',
    isPopular: isMid,
    perks: [
      'Accès privilégié à l’événement',
      'Emplacement de choix',
      'Billet nominatif avec QR Pass sécurisé',
    ],
  };
}

export type ZoneRevenueStat = {
  zone: PricingZone;
  tableCount: number;
  seatCount: number;
  totalRevenueFc: number;
  percentageOfSeats: number;
};

export type TicketingRevenueSummary = {
  byZone: ZoneRevenueStat[];
  unassigned: {
    tableCount: number;
    seatCount: number;
    percentageOfSeats: number;
    potentialRevenueFc: number;
  };
  totalTables: number;
  totalSeats: number;
  totalRevenueFc: number;
};

/** Calcule le chiffre d'affaires prévisionnel et les statistiques de répartition par zone. */
export function computeTicketingRevenueSummary(
  tables: Array<{ id: string; capacity: number; pricingZoneId?: string }>,
  zones: PricingZone[],
  defaultPriceFc = 0,
): TicketingRevenueSummary {
  const totalTables = tables.length;
  const totalSeats = tables.reduce((acc, t) => acc + Math.max(0, t.capacity || 0), 0);

  const zoneMap = new Map<string, { tableCount: number; seatCount: number }>();
  for (const z of zones) {
    zoneMap.set(z.id, { tableCount: 0, seatCount: 0 });
  }

  let unassignedTableCount = 0;
  let unassignedSeatCount = 0;

  for (const t of tables) {
    const cap = Math.max(0, t.capacity || 0);
    if (t.pricingZoneId && zoneMap.has(t.pricingZoneId)) {
      const stats = zoneMap.get(t.pricingZoneId)!;
      stats.tableCount += 1;
      stats.seatCount += cap;
    } else {
      unassignedTableCount += 1;
      unassignedSeatCount += cap;
    }
  }

  let totalRevenueFc = 0;
  const byZone: ZoneRevenueStat[] = zones.map((zone) => {
    const stats = zoneMap.get(zone.id) || { tableCount: 0, seatCount: 0 };
    const rev = stats.seatCount * Math.max(0, zone.priceFc || 0);
    totalRevenueFc += rev;
    return {
      zone,
      tableCount: stats.tableCount,
      seatCount: stats.seatCount,
      totalRevenueFc: rev,
      percentageOfSeats: totalSeats > 0 ? Math.round((stats.seatCount / totalSeats) * 100) : 0,
    };
  });

  const unassignedPotential = unassignedSeatCount * Math.max(0, defaultPriceFc);
  totalRevenueFc += unassignedPotential;

  return {
    byZone,
    unassigned: {
      tableCount: unassignedTableCount,
      seatCount: unassignedSeatCount,
      percentageOfSeats: totalSeats > 0 ? Math.round((unassignedSeatCount / totalSeats) * 100) : 0,
      potentialRevenueFc: unassignedPotential,
    },
    totalTables,
    totalSeats,
    totalRevenueFc,
  };
}

export type ZoneDistributionStrategy = 'front_to_back' | 'concentric' | 'capacity_ratio';

export interface AutoDistributeOptions {
  strategy?: ZoneDistributionStrategy;
  fixtures?: Array<{ kind: string; x: number; y: number; w?: number; h?: number }>;
  ratios?: number[];
  updateBoundingBoxes?: boolean;
}

export interface AutoDistributeResult<T extends { id: string; x: number; y: number; capacity: number; pricingZoneId?: string }> {
  tables: T[];
  zones: PricingZone[];
  summary: TicketingRevenueSummary;
}

/** Répartit intelligemment les tables dans les zones de billetterie selon la configuration scénique ou spatiale. */
export function autoDistributeTablesToZones<
  T extends { id: string; x: number; y: number; capacity: number; pricingZoneId?: string }
>(
  tables: T[],
  zones: PricingZone[],
  options: AutoDistributeOptions = {},
): AutoDistributeResult<T> {
  if (!tables.length || !zones.length) {
    return {
      tables: [...tables],
      zones: [...zones],
      summary: computeTicketingRevenueSummary(tables, zones),
    };
  }

  const strategy = options.strategy || 'front_to_back';

  // Trier les zones par prix décroissant (la plus chère en premier : VIP)
  const sortedZones = [...zones].sort((a, b) => (b.priceFc || 0) - (a.priceFc || 0));

  // Déterminer le point focal (ex: scène ou estrade)
  const stage = options.fixtures?.find((f) => f.kind === 'stage' || f.kind === 'podium');
  const focalX = stage ? stage.x + (stage.w ? stage.w / 2 : 0) : 50;
  const focalY = stage ? stage.y + (stage.h ? stage.h / 2 : 0) : 10;

  // Calculer le centre de la salle pour la stratégie concentrique
  const meanX = tables.reduce((acc, t) => acc + t.x, 0) / tables.length;
  const meanY = tables.reduce((acc, t) => acc + t.y, 0) / tables.length;

  // Calculer un score de proximité / prestige pour chaque table
  const tableScored = tables.map((t) => {
    let score = 0;
    if (strategy === 'concentric') {
      // Plus proche du centre d'honneur = score plus élevé
      const dist = Math.hypot(t.x - meanX, t.y - meanY);
      score = -dist;
    } else {
      // Stratégie 'front_to_back' ou 'capacity_ratio' :
      // Plus proche de la scène / du haut de la salle = score plus élevé
      const dist = Math.hypot(t.x - focalX, t.y - focalY);
      score = -dist;
    }
    return { table: t, score };
  });

  // Trier les tables par ordre de prestige (les meilleures en premier)
  tableScored.sort((a, b) => b.score - a.score);

  // Ratios de répartition par zone
  let ratios = options.ratios;
  if (!ratios || ratios.length !== sortedZones.length) {
    if (sortedZones.length === 1) {
      ratios = [1.0];
    } else if (sortedZones.length === 2) {
      ratios = [0.35, 0.65];
    } else if (sortedZones.length === 3) {
      ratios = [0.20, 0.35, 0.45];
    } else {
      const step = 1 / sortedZones.length;
      ratios = sortedZones.map(() => step);
    }
  }

  // Normaliser les ratios
  const ratioSum = ratios.reduce((a, b) => a + b, 0) || 1;
  const normRatios = ratios.map((r) => r / ratioSum);

  // Calculer le quota de places par zone
  const totalSeats = tables.reduce((acc, t) => acc + Math.max(1, t.capacity || 1), 0);
  const targetSeatsPerZone = normRatios.map((r) => Math.max(1, Math.round(r * totalSeats)));

  // Assigner les tables aux zones
  const assignedTableMap = new Map<string, string>();
  let currentZoneIdx = 0;
  let currentZoneSeats = 0;

  for (const item of tableScored) {
    const t = item.table;
    const cap = Math.max(1, t.capacity || 1);

    // Passer à la zone suivante si le quota est dépassé (sauf pour la dernière zone qui prend le reste)
    if (
      currentZoneIdx < sortedZones.length - 1 &&
      currentZoneSeats + cap / 2 > targetSeatsPerZone[currentZoneIdx]
    ) {
      currentZoneIdx += 1;
      currentZoneSeats = 0;
    }

    assignedTableMap.set(t.id, sortedZones[currentZoneIdx].id);
    currentZoneSeats += cap;
  }

  const updatedTables = tables.map((t) => ({
    ...t,
    pricingZoneId: assignedTableMap.get(t.id) || sortedZones[0].id,
  }));

  // Optionnel : recalculer les bounding boxes spatiales des zones (x, y, w, h)
  let updatedZones = [...zones];
  if (options.updateBoundingBoxes !== false) {
    updatedZones = zones.map((zone) => {
      const zoneTables = updatedTables.filter((t) => t.pricingZoneId === zone.id);
      if (!zoneTables.length) return zone;

      const xs = zoneTables.map((t) => t.x);
      const ys = zoneTables.map((t) => t.y);
      const minX = Math.max(2, Math.min(...xs) - 8);
      const maxX = Math.min(98, Math.max(...xs) + 8);
      const minY = Math.max(2, Math.min(...ys) - 7);
      const maxY = Math.min(98, Math.max(...ys) + 7);

      return {
        ...zone,
        x: Math.round(minX),
        y: Math.round(minY),
        w: Math.round(maxX - minX),
        h: Math.round(maxY - minY),
      };
    });
  }

  const summary = computeTicketingRevenueSummary(updatedTables, updatedZones);

  return {
    tables: updatedTables,
    zones: updatedZones,
    summary,
  };
}

export interface TicketingZonePreset {
  id: string;
  label: string;
  description: string;
  badge: string;
  zones: Array<{ name: string; priceFc: number; color: string }>;
}

export const TICKETING_ZONE_PRESETS: TicketingZonePreset[] = [
  {
    id: 'preset-gala',
    label: 'Gala & Soirée Prestige',
    description: 'VIP Table d’honneur, Carré d’Or central et Standard',
    badge: 'Mariages & Galas',
    zones: [
      { name: 'VIP Prestige', priceFc: 100000, color: '#c4a35a' },
      { name: 'Carré d’Or', priceFc: 60000, color: '#5b8def' },
      { name: 'Standard', priceFc: 35000, color: '#6bbd6e' },
    ],
  },
  {
    id: 'preset-concert',
    label: 'Concert & Spectacle',
    description: 'VVIP devant scène, Club Privilège et Salle générale',
    badge: 'Concerts & Soirées',
    zones: [
      { name: 'VVIP Table Scène', priceFc: 150000, color: '#9b6bcc' },
      { name: 'Club Privilège', priceFc: 80000, color: '#f59e42' },
      { name: 'Standard / Fosse', priceFc: 40000, color: '#5b8def' },
    ],
  },
  {
    id: 'preset-conference',
    label: 'Conférence & Forum Pro',
    description: 'Délégués Officiels, Pass Entreprise et Participants',
    badge: 'Séminaires & B2B',
    zones: [
      { name: 'Délégué VIP / Officiel', priceFc: 120000, color: '#c4a35a' },
      { name: 'Pass Entreprise', priceFc: 70000, color: '#5b8def' },
      { name: 'Participant Standard', priceFc: 30000, color: '#6bbd6e' },
    ],
  },
];


export type PricingZoneRect = { x: number; y: number; w: number; h: number };

/**
 * Emprise d’une zone tarifaire sur le plan (en % de la salle) : celle enregistrée,
 * sinon le rectangle qui englobe ses tables avec une marge pour les chaises.
 * Partagée par le plan 2D et la vue 3D pour que les deux montrent la même zone.
 */
export function pricingZoneRect(
  zone: Pick<PricingZone, 'id' | 'x' | 'y' | 'w' | 'h'>,
  tables: Array<{
    x: number;
    y: number;
    pricingZoneId?: string | null;
    /** Emprise réelle (rangée de cinéma, gradins) : remplace la marge autour du centre. */
    bounds?: { minX: number; maxX: number; minY: number; maxY: number } | null;
  }>,
): PricingZoneRect | null {
  if (zone.x != null && zone.y != null && zone.w != null && zone.h != null) {
    return { x: zone.x, y: zone.y, w: zone.w, h: zone.h };
  }
  const assigned = tables.filter((t) => t.pricingZoneId === zone.id);
  if (assigned.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const t of assigned) {
    // Rangée : ses fauteuils + une petite marge ; table : marge pour les chaises autour.
    const b = t.bounds ?? null;
    minX = Math.min(minX, b ? b.minX - 1.5 : t.x - 8);
    maxX = Math.max(maxX, b ? b.maxX + 1.5 : t.x + 8);
    minY = Math.min(minY, b ? b.minY - 1.5 : t.y - 7);
    maxY = Math.max(maxY, b ? b.maxY + 1.5 : t.y + 7);
  }
  minX = Math.max(1, minX);
  maxX = Math.min(99, maxX);
  minY = Math.max(1, minY);
  maxY = Math.min(99, maxY);
  return {
    x: Math.round(minX * 10) / 10,
    y: Math.round(minY * 10) / 10,
    w: Math.round((maxX - minX) * 10) / 10,
    h: Math.round((maxY - minY) * 10) / 10,
  };
}

export type PricingZoneAvailability = {
  zone: PricingZone;
  total: number;
  available: number;
};

/** Places libres / total par zone (billetterie), dans l’ordre des zones. */
export function pricingZoneAvailability(
  zones: PricingZone[],
  seats: Array<{ pricingZoneId?: string | null; available: boolean }>,
): PricingZoneAvailability[] {
  return zones.map((zone) => {
    let total = 0;
    let available = 0;
    for (const s of seats) {
      if (s.pricingZoneId !== zone.id) continue;
      total += 1;
      if (s.available) available += 1;
    }
    return { zone, total, available };
  });
}
