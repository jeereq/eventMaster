/**
 * Espace invité (« Mes invitations ») : connexion par code reçu sur WhatsApp ou SMS,
 * sans compte. Le jeton (30 jours) reste dans ce navigateur et ne sert qu'à cet espace.
 */

const API_URL = (process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || 'http://localhost:5001/api').replace(/\/$/, '');
const STORAGE_KEY = 'em_guest_space';

export interface GuestSpaceItem {
  guestId: string;
  name: string;
  kind: 'invitation' | 'ticket';
  rsvp: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  checkedIn: boolean;
  ticketQuantity: number | null;
  event: { id: string; title: string; date: string; location: string; publicUrl: string | null };
  organizationName: string;
  eventPassed: boolean;
  rsvpUrl: string;
}

export interface GuestSpaceList {
  maskedPhone: string;
  items: GuestSpaceItem[];
  upcomingCount: number;
  pastCount: number;
}

export class GuestSpaceSessionExpired extends Error {}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}/guest-space${path}`, init);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw new GuestSpaceSessionExpired(data.error || 'Session expirée.');
  if (!response.ok) throw new Error(data.error || 'Une erreur est survenue.');
  return data as T;
}

export function requestGuestSpaceCode(phone: string) {
  return call<{ message: string; maskedPhone: string }>('/code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
}

export function verifyGuestSpaceCode(phone: string, code: string) {
  return call<{ token: string; maskedPhone: string }>('/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, code }),
  });
}

export function fetchGuestSpaceInvitations(token: string) {
  return call<GuestSpaceList>('/invitations', { headers: { Authorization: `Bearer ${token}` } });
}

export function readGuestSpaceToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveGuestSpaceToken(token: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(STORAGE_KEY, token);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* stockage indisponible (navigation privée) : la session dure le temps de la page */
  }
}

/** Libellé court de l'état d'une invitation ou d'un billet. */
export function guestSpaceStatusLabel(item: Pick<GuestSpaceItem, 'kind' | 'rsvp' | 'checkedIn' | 'eventPassed' | 'ticketQuantity'>): string {
  if (item.checkedIn) return 'Présent';
  if (item.kind === 'ticket') {
    const qty = item.ticketQuantity ?? 1;
    return item.eventPassed ? 'Billet' : `Billet${qty > 1 ? ` ×${qty}` : ''}`;
  }
  if (item.rsvp === 'ACCEPTED') return 'Confirmé';
  if (item.rsvp === 'DECLINED') return 'Décliné';
  return item.eventPassed ? 'Sans réponse' : 'À répondre';
}
