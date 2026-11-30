/** Pass Grand événement : 5 000 à 20 000 places au tarif standard, au-delà sur devis. */
export type BigEventPassTier = { capacity: number; priceFc: number };

export type BigEventPassInfo = {
  tiers: BigEventPassTier[];
  minCapacity: number;
  maxStandard: number;
  maxCustom: number;
  active: boolean;
  capacity: number | null;
  activatedAt: string | null;
  ticketsTotal: number | null;
  request: {
    capacity: number;
    message: string | null;
    requestedAt: string;
    tier: BigEventPassTier | null;
    onQuote: boolean;
  } | null;
};

export const BIG_EVENT_PASS_MAX_STANDARD = 20000;

/** Tarifs affichés sur la page Tarifs ; la source de vérité reste le serveur (config/bigEventPass). */
export const BIG_EVENT_PASS_TIERS: BigEventPassTier[] = [
  { capacity: 5000, priceFc: 600000 },
  { capacity: 10000, priceFc: 900000 },
  { capacity: 15000, priceFc: 1200000 },
  { capacity: 20000, priceFc: 1500000 },
];

export const formatPassCapacity = (n: number) => n.toLocaleString('fr-FR').replace(/ | /g, ' ');
export const formatPassPrice = (fc: number) => `${formatPassCapacity(fc)} FC`;

/** Pass standard qui couvre la capacité, ou null au-delà de 20 000 (sur devis). */
export function passTierFor(tiers: BigEventPassTier[], capacity: number): BigEventPassTier | null {
  if (!Number.isFinite(capacity) || capacity <= 0) return null;
  return tiers.find((t) => capacity <= t.capacity) ?? null;
}

/** Lit un nombre de places saisi (« 12 000 », « 12000 »). */
export function parsePassCapacityInput(value: string): number | null {
  const n = Number.parseInt(value.replace(/[\s  .]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}
