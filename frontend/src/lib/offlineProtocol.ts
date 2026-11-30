/**
 * Scan hors connexion pour le protocole.
 * Avant l'ouverture, la porte télécharge la liste des invités. Sans réseau, elle valide
 * les badges sur cette liste et garde les entrées en file ; au retour du réseau, la file
 * part au serveur, qui signale les doublons validés entre-temps par une autre porte.
 */

export type OfflineGuestRow = [
  id: string,
  firstName: string,
  lastName: string,
  rsvp: string,
  checkedInAt: string | null,
  category: string | null,
  seat: string | null,
];

export type OfflineSnapshot = {
  eventId: string;
  title?: string;
  generatedAt: string;
  guests: OfflineGuestRow[];
};

export type OfflineQueueItem = { guestId: string; at: string };

export type OfflineState = {
  snapshot: OfflineSnapshot;
  /** Entrées validées ici sans réseau, pas encore envoyées. */
  queue: OfflineQueueItem[];
};

export type OfflineGuest = {
  id: string;
  firstName: string;
  lastName: string;
  rsvp: string;
  checkedInAt: string | null;
  category: string | null;
  seat: string | null;
};

export type OfflineCheckInResult =
  | { status: 'ok'; guest: OfflineGuest; state: OfflineState }
  | { status: 'already'; guest: OfflineGuest }
  | { status: 'not_accepted'; guest: OfflineGuest }
  | { status: 'unknown' };

const UUID = /^[0-9a-f-]{36}$/i;

/** Même lecture que le serveur : identifiant brut ou lien /rsvp/<id>. */
export function extractGuestIdFromPayload(payload: string): string | null {
  const trimmed = payload.trim();
  if (UUID.test(trimmed)) return trimmed;
  try {
    const parts = new URL(trimmed).pathname.split('/').filter(Boolean);
    const i = parts.indexOf('rsvp');
    if (i >= 0 && parts[i + 1]) return parts[i + 1];
  } catch {
    /* pas une URL */
  }
  return trimmed.match(/rsvp\/([0-9a-f-]{36})/i)?.[1] ?? null;
}

export function toOfflineGuest(row: OfflineGuestRow): OfflineGuest {
  const [id, firstName, lastName, rsvp, checkedInAt, category, seat] = row;
  return { id, firstName, lastName, rsvp, checkedInAt, category, seat };
}

export function findOfflineGuest(state: OfflineState, guestId: string): OfflineGuest | null {
  const row = state.snapshot.guests.find((g) => g[0] === guestId);
  if (!row) return null;
  const guest = toOfflineGuest(row);
  const queued = state.queue.find((q) => q.guestId === guestId);
  return queued && !guest.checkedInAt ? { ...guest, checkedInAt: queued.at } : guest;
}

/** Valide un badge sans réseau. Ne modifie pas l'état reçu : renvoie le nouvel état. */
export function offlineCheckIn(state: OfflineState, payload: string, now: Date = new Date()): OfflineCheckInResult {
  const guestId = extractGuestIdFromPayload(payload);
  if (!guestId) return { status: 'unknown' };
  const guest = findOfflineGuest(state, guestId);
  if (!guest) return { status: 'unknown' };
  if (guest.checkedInAt) return { status: 'already', guest };
  if (guest.rsvp !== 'ACCEPTED') return { status: 'not_accepted', guest };
  const at = now.toISOString();
  return {
    status: 'ok',
    guest: { ...guest, checkedInAt: at },
    state: { ...state, queue: [...state.queue, { guestId, at }] },
  };
}

export type OfflineSyncResponse = {
  accepted: string[];
  duplicates: Array<{ guestId: string; name: string; checkedInAt: string | null; checkedInByName: string | null }>;
  rejected: Array<{ guestId: string; reason: string }>;
};

/** Retire de la file ce que le serveur a traité et note les arrivées dans la liste locale. */
export function applySyncResult(state: OfflineState, sent: OfflineQueueItem[], result: OfflineSyncResponse): OfflineState {
  const done = new Set<string>([
    ...result.accepted,
    ...result.duplicates.map((d) => d.guestId),
    ...result.rejected.map((r) => r.guestId),
  ]);
  const sentAt = new Map(sent.map((s) => [s.guestId, s.at]));
  const serverAt = new Map(result.duplicates.map((d) => [d.guestId, d.checkedInAt]));
  const guests = state.snapshot.guests.map((row): OfflineGuestRow => {
    const id = row[0];
    if (!done.has(id) || row[4]) return row;
    const at = serverAt.get(id) ?? (result.accepted.includes(id) ? sentAt.get(id) ?? null : null);
    return at ? [row[0], row[1], row[2], row[3], at, row[5], row[6]] : row;
  });
  return {
    snapshot: { ...state.snapshot, guests },
    queue: state.queue.filter((q) => !done.has(q.guestId)),
  };
}

/** Lot à envoyer (le serveur accepte 500 entrées par appel). */
export function nextSyncBatch(state: OfflineState, size = 500): OfflineQueueItem[] {
  return state.queue.slice(0, size);
}

// ── Stockage local (IndexedDB) ─────────────────────────────────────────────

const DB_NAME = 'eventmaster-protocol';
const STORE = 'offline';

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadOfflineState(eventId: string): Promise<OfflineState | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(eventId);
      req.onsuccess = () => resolve((req.result as OfflineState | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveOfflineState(eventId: string, state: OfflineState): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(state, eventId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** Erreur réseau (pas de réponse du serveur), par opposition à un refus du serveur. */
export function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const e = err as { status?: unknown; data?: unknown } | null;
  return !e || (e.status == null && e.data == null);
}
