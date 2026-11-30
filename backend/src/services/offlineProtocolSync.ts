/**
 * Scan hors connexion : la porte télécharge la liste des invités avant l'ouverture,
 * valide les badges sans réseau, puis renvoie ses entrées dès que le réseau revient.
 */
export const OFFLINE_SYNC_MAX_BATCH = 500;
/** Une entrée gardée hors ligne plus de 48 h n'est plus crédible. */
export const OFFLINE_SYNC_MAX_AGE_MS = 48 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type OfflineCheckIn = { guestId: string; at: Date };

/** Lit le lot envoyé par la porte : identifiants valides, sans doublon, heure bornée. */
export function parseOfflineCheckIns(
  body: unknown,
  now: Date = new Date(),
): { ok: true; items: OfflineCheckIn[] } | { ok: false; error: string } {
  const raw = (body && typeof body === 'object' ? (body as Record<string, unknown>).checkIns : null) as unknown;
  if (!Array.isArray(raw)) return { ok: false, error: 'Liste des entrées manquante.' };
  if (raw.length > OFFLINE_SYNC_MAX_BATCH) {
    return { ok: false, error: `Envoyez au plus ${OFFLINE_SYNC_MAX_BATCH} entrées à la fois.` };
  }
  const seen = new Set<string>();
  const items: OfflineCheckIn[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const guestId = typeof e.guestId === 'string' ? e.guestId.trim() : '';
    if (!UUID.test(guestId) || seen.has(guestId)) continue;
    seen.add(guestId);
    const parsed = typeof e.at === 'string' || typeof e.at === 'number' ? new Date(e.at) : null;
    const nowMs = now.getTime();
    let atMs = parsed && Number.isFinite(parsed.getTime()) ? parsed.getTime() : nowMs;
    if (atMs > nowMs) atMs = nowMs;
    if (atMs < nowMs - OFFLINE_SYNC_MAX_AGE_MS) atMs = nowMs;
    items.push({ guestId, at: new Date(atMs) });
  }
  return { ok: true, items };
}

/** Libellé de place compact pour la liste hors ligne. */
export function seatLabelsByGuest(tablePlan: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!tablePlan || typeof tablePlan !== 'object') return map;
  const tables = (tablePlan as { tables?: Array<{ id: string; name?: string; seats?: Record<string, string | null> }> }).tables;
  if (!Array.isArray(tables)) return map;
  for (const table of tables) {
    const name = table.name || `Table ${String(table.id).slice(0, 6)}`;
    for (const [seatKey, guestId] of Object.entries(table.seats || {})) {
      if (guestId) map.set(guestId, `${name} · siège ${Number.parseInt(seatKey, 10) + 1}`);
    }
  }
  return map;
}
