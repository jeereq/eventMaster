/**
 * Pass Grand événement : un événement de 5 000 à 20 000 places, activé par l'admin.
 * Ses billets ne comptent pas dans le quota d'invités mensuel du forfait.
 * Au-delà de 20 000 places : sur devis (« Nous contacter »), l'admin fixe la capacité.
 * Les commissions restent celles de l'événement (3 à 10 %, réglées par l'admin).
 */
export const BIG_EVENT_PASS_TIERS = [
  { capacity: 5000, priceFc: 600_000 },
  { capacity: 10000, priceFc: 900_000 },
  { capacity: 15000, priceFc: 1_200_000 },
  { capacity: 20000, priceFc: 1_500_000 },
] as const;

/** Plus grand pass vendu en ligne ; au-delà, sur devis. */
export const BIG_EVENT_PASS_MAX_STANDARD = 20000;
/** Garde-fou pour une capacité sur devis. */
export const BIG_EVENT_PASS_MAX_CUSTOM = 200000;
export const BIG_EVENT_PASS_MIN = 1000;

export function parseBigEventCapacity(
  value: unknown,
): { ok: true; capacity: number | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === '') return { ok: true, capacity: null };
  const n = typeof value === 'number' ? value : Number.parseInt(String(value).replace(/\s/g, ''), 10);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, error: 'Capacité invalide.' };
  if (n < BIG_EVENT_PASS_MIN || n > BIG_EVENT_PASS_MAX_CUSTOM) {
    return {
      ok: false,
      error: `La capacité du pass doit être comprise entre ${BIG_EVENT_PASS_MIN.toLocaleString('fr-FR')} et ${BIG_EVENT_PASS_MAX_CUSTOM.toLocaleString('fr-FR')} places.`,
    };
  }
  return { ok: true, capacity: n };
}

/** Plafond de billets d'un événement avec pass : jamais au-delà de la capacité du pass. */
export function clampTicketsTotalToPass(ticketsTotal: number | null | undefined, capacity: number | null | undefined): number | null {
  if (capacity == null) return ticketsTotal ?? null;
  if (ticketsTotal == null || ticketsTotal <= 0) return capacity;
  return Math.min(ticketsTotal, capacity);
}

/** Pass standard qui couvre une capacité demandée, ou null (sur devis). */
export function passTierFor(capacity: number) {
  return BIG_EVENT_PASS_TIERS.find((t) => capacity <= t.capacity) ?? null;
}
