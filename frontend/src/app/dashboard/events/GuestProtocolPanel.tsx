'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useRealtimeRefresh } from '@/context/RealtimeContext';
import { isEventChange } from '@/lib/realtimeStream';
import RealtimeLiveBadge from '@/components/realtime/RealtimeLiveBadge';
import { useAuth } from '@/context/AuthContext';
import {
  QrCode, ScanLine, XCircle, MessageSquare, Loader2, UserCheck, Armchair,
  Search, ClipboardList, ChevronRight, Maximize2, X,
} from '@/components/icons';
import { Button, StatusPill } from '@/components/ui';
import UserAvatar from '@/components/UserAvatar';
import StatFilters from '@/components/events/StatFilters';
import { CARD_SHADOW } from '@/components/dashboard/KpiCard';
import PlanLimitCallout from '@/components/PlanLimitCallout';
import { cn } from '@/lib/cn';
import QrCameraScanner, { QrCameraToggle } from '@/components/QrCameraScanner';
import { eventDashboardHref } from '@/lib/eventRoutes';
import OverlayLayer from '@/components/ui/OverlayLayer';
import { playAudioNotificationPreset } from '@/lib/audioNotifications';
import {
  applySyncResult,
  isNetworkFailure,
  loadOfflineState,
  nextSyncBatch,
  offlineCheckIn,
  saveOfflineState,
  type OfflineGuest,
  type OfflineSnapshot,
  type OfflineState,
  type OfflineSyncResponse,
} from '@/lib/offlineProtocol';

interface ProtocolGuest {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  rsvp: string;
  category?: string | null;
  checkedInAt?: string | null;
  seatVerified?: boolean;
  assignedSeat?: { tableId: string; tableName: string; seatIndex: number } | null;
  /** Place lue dans la liste hors connexion. */
  seatLabel?: string | null;
  protocolNotes?: Array<{ id: string; content: string; createdAt: string; user?: { name: string | null } }>;
}


/** Alerte forte (vibration + son) quand un billet déjà utilisé est présenté. */
function alertDoubleEntry() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([250, 120, 250]);
  } catch {
    /* vibration non autorisée */
  }
  playAudioNotificationPreset('urgent', 90);
}

function fromOfflineGuest(g: OfflineGuest): ProtocolGuest {
  return {
    id: g.id,
    firstName: g.firstName,
    lastName: g.lastName,
    email: '',
    rsvp: g.rsvp,
    category: g.category,
    checkedInAt: g.checkedInAt,
    seatLabel: g.seat,
  };
}

function formatKinshasaTime(iso: string) {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kinshasa' }).format(new Date(iso));
}

type ListFilter = 'expected' | 'in' | 'pending' | 'all';

type ProtocolPage = {
  items: ProtocolGuest[];
  total: number;
  hasMore: boolean;
  counts: Record<ListFilter, number>;
};

const PAGE_SIZE = 50;
const EMPTY_COUNTS: Record<ListFilter, number> = { expected: 0, in: 0, pending: 0, all: 0 };

const PANEL = cn('rounded-[20px] bg-surface', CARD_SHADOW);
const FIELD =
  'w-full min-h-11 rounded-xl border border-border bg-surface px-3 text-base sm:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';

/** Un seul état par invité : l’arrivée l’emporte sur la réponse. */
function guestState(guest: ProtocolGuest): { label: string; tone: 'emerald' | 'sky' | 'amber' | 'rose' } {
  if (guest.checkedInAt) return { label: 'Arrivé', tone: 'emerald' };
  if (guest.rsvp === 'ACCEPTED') return { label: 'Attendu', tone: 'sky' };
  if (guest.rsvp === 'DECLINED') return { label: 'Décliné', tone: 'rose' };
  return { label: 'Sans réponse', tone: 'amber' };
}

export default function GuestProtocolPanel({ eventId }: { eventId: string }) {
  const { planFeatures } = useAuth();
  const [guests, setGuests] = useState<ProtocolGuest[]>([]);
  const [counts, setCounts] = useState<Record<ListFilter, number>>(EMPTY_COUNTS);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  /** Scan rapide : un badge valide est validé dès qu’il est lu, sans second appui. */
  const [autoCheckIn, setAutoCheckIn] = useState(true);
  const [scanInput, setScanInput] = useState('');
  /** Le scanner (caméra et saisie du code) ne s’ouvre qu’à la demande. */
  const [scanning, setScanning] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [selectedGuest, setSelectedGuest] = useState<ProtocolGuest | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('expected');
  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const [isKioskMode, setIsKioskMode] = useState(false);
  /** Liste téléchargée pour scanner sans réseau, et entrées en attente d’envoi. */
  const [offline, setOffline] = useState<OfflineState | null>(null);
  const offlineRef = useRef<OfflineState | null>(null);
  const [preparingOffline, setPreparingOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [conflicts, setConflicts] = useState<OfflineSyncResponse['duplicates']>([]);
  const selectedRef = useRef<HTMLDivElement>(null);

  // La recherche part au serveur après une courte pause de frappe.
  useEffect(() => {
    const t = window.setTimeout(() => setSearchTerm(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  /** Une page de la liste, filtrée et cherchée côté serveur (indispensable à 20 000 billets). */
  const fetchPage = useCallback(
    (offset: number): Promise<ProtocolPage> => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), filter: listFilter });
      if (searchTerm) params.set('q', searchTerm);
      return api.get(`/events/${eventId}/protocol/guests?${params.toString()}`);
    },
    [eventId, listFilter, searchTerm],
  );

  const loadGuests = useCallback(async () => {
    try {
      const data = await fetchPage(0);
      setGuests(data.items);
      setCounts(data.counts);
      setHasMore(data.hasMore);
    } catch {
      setMessage({ type: 'error', text: 'Impossible de charger les invités protocole.' });
    } finally {
      setLoading(false);
    }
  }, [fetchPage]);

  useEffect(() => {
    loadGuests();
  }, [loadGuests]);

  // Temps réel : une arrivée validée sur un autre téléphone, un billet vendu ou un invité ajouté
  // apparaît ici sans recharger. On relit autant de lignes que celles déjà affichées.
  const guestsCountRef = useRef(0);
  useEffect(() => {
    guestsCountRef.current = guests.length;
  }, [guests.length]);
  const refreshLive = useCallback(async () => {
    const limit = Math.min(200, Math.max(PAGE_SIZE, guestsCountRef.current));
    const params = new URLSearchParams({ limit: String(limit), offset: '0', filter: listFilter });
    if (searchTerm) params.set('q', searchTerm);
    const data = (await api.get(`/events/${eventId}/protocol/guests?${params.toString()}`)) as ProtocolPage;
    setGuests(data.items);
    setCounts(data.counts);
    setHasMore(data.hasMore);
    setSelectedGuest((current) => (current ? data.items.find((g) => g.id === current.id) ?? current : current));
  }, [eventId, listFilter, searchTerm]);
  useRealtimeRefresh(
    (message) => isEventChange(message, eventId, ['protocol', 'guests', 'tickets']),
    refreshLive,
    { eventId },
  );

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const data = await fetchPage(guests.length);
      setGuests((prev) => {
        const seen = new Set(prev.map((g) => g.id));
        return [...prev, ...data.items.filter((g) => !seen.has(g.id))];
      });
      setCounts(data.counts);
      setHasMore(data.hasMore);
    } catch {
      setMessage({ type: 'error', text: 'Impossible de charger la suite.' });
    } finally {
      setLoadingMore(false);
    }
  };

  const resetRef = useRef<() => void>(() => undefined);

  const updateOffline = useCallback((next: OfflineState | null) => {
    offlineRef.current = next;
    setOffline(next);
    if (next) void saveOfflineState(eventId, next);
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    loadOfflineState(eventId).then((state) => {
      if (cancelled || !state) return;
      offlineRef.current = state;
      setOffline(state);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  /** Télécharge la liste complète ; les entrées pas encore envoyées sont gardées. */
  const prepareOffline = async () => {
    setPreparingOffline(true);
    try {
      const snapshot: OfflineSnapshot = await api.get(`/events/${eventId}/protocol/offline-snapshot`);
      updateOffline({ snapshot, queue: offlineRef.current?.queue ?? [] });
      setMessage({ type: 'success', text: `Mode hors connexion prêt : ${snapshot.guests.length.toLocaleString('fr-FR')} invités sur cet appareil.` });
    } catch (err: unknown) {
      const text = (err as { data?: { error?: string } } | null)?.data?.error;
      setMessage({ type: 'error', text: text || 'Liste hors connexion indisponible.' });
    } finally {
      setPreparingOffline(false);
    }
  };

  /** Valide un badge sur la liste locale quand le serveur ne répond pas. */
  const scanOffline = useCallback((payload: string): boolean => {
    const state = offlineRef.current;
    if (!state) {
      setMessage({ type: 'error', text: 'Pas de réseau. Préparez le mode hors connexion avant l’ouverture des portes.' });
      return false;
    }
    const result = offlineCheckIn(state, payload);
    if (result.status === 'unknown') {
      setMessage({
        type: 'error',
        text: `Badge absent de la liste hors connexion (mise à jour à ${formatKinshasaTime(state.snapshot.generatedAt)}).`,
      });
      return false;
    }
    setSelectedGuest(fromOfflineGuest(result.guest));
    setScanInput('');
    const name = `${result.guest.firstName} ${result.guest.lastName}`;
    if (result.status === 'already') {
      alertDoubleEntry();
      setMessage({
        type: 'error',
        text: `Déjà entré à ${formatKinshasaTime(result.guest.checkedInAt!)} : ${name}. Billet déjà utilisé, refusez l'entrée.`,
      });
      return false;
    }
    if (result.status === 'not_accepted') {
      setMessage({ type: 'error', text: `${name} n’a pas confirmé sa présence : entrée impossible.` });
      return false;
    }
    updateOffline(result.state);
    setGuests((prev) => prev.map((g) => (g.id === result.guest.id ? { ...g, checkedInAt: result.guest.checkedInAt } : g)));
    setMessage({ type: 'success', text: `${name} : entrée validée hors connexion. Envoi au retour du réseau.` });
    setJustCheckedIn(true);
    window.setTimeout(() => resetRef.current(), 1500);
    return true;
  }, [updateOffline]);

  /** Envoie les entrées hors connexion par lots ; signale les doublons d’une autre porte. */
  const syncOffline = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      let state = offlineRef.current;
      while (state && state.queue.length > 0) {
        const batch = nextSyncBatch(state);
        const result: OfflineSyncResponse = await api.post(`/events/${eventId}/protocol/offline-sync`, { checkIns: batch });
        state = applySyncResult(state, batch, result);
        updateOffline(state);
        if (result.duplicates.length > 0) {
          alertDoubleEntry();
          setConflicts((prev) => [...prev, ...result.duplicates]);
        }
      }
      void loadGuests();
    } catch {
      /* toujours hors ligne : nouvel essai plus tard */
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [eventId, updateOffline, loadGuests]);

  const pendingCount = offline?.queue.length ?? 0;
  useEffect(() => {
    if (pendingCount === 0) return;
    const onOnline = () => void syncOffline();
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) void syncOffline();
    }, 20000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [pendingCount, syncOffline]);

  /** Valide l’arrivée ; la liste est mise à jour sur place, sans tout recharger. */
  const checkIn = useCallback(async (guestId: string, guest: ProtocolGuest) => {
    try {
      const data = await api.post(`/events/${eventId}/guests/${guestId}/check-in`, {});
      const checkedInAt = (data?.guest?.checkedInAt as string | undefined) || new Date().toISOString();
      setMessage({ type: 'success', text: data.message as string });
      setJustCheckedIn(true);
      setSelectedGuest({ ...guest, checkedInAt });
      setGuests((prev) => prev.map((g) => (g.id === guestId ? { ...g, checkedInAt } : g)));
      setCounts((prev) => ({ ...prev, in: prev.in + 1, expected: Math.max(0, prev.expected - 1) }));
      window.setTimeout(() => resetRef.current(), 1500);
    } catch (err: any) {
      if (isNetworkFailure(err) && offlineRef.current) {
        scanOffline(guestId);
        return;
      }
      if (err?.data?.code === 'ALREADY_CHECKED_IN') {
        alertDoubleEntry();
        void loadGuests();
      }
      setMessage({ type: 'error', text: err?.data?.error || 'Confirmation de présence impossible.' });
    }
  }, [eventId, loadGuests, scanOffline]);

  const resolvePayload = useCallback(async (payload: string, fromCamera = false) => {
    const trimmed = payload.trim();
    if (!trimmed) return;

    setBusy(true);
    setMessage(null);
    setJustCheckedIn(false);
    if (fromCamera) setCameraActive(false);

    try {
      const data = await api.post(`/events/${eventId}/protocol/scan`, { payload: trimmed });
      setSelectedGuest(data.guest);
      setScanInput('');
      if (data.guest.checkedInAt) {
        alertDoubleEntry();
        setMessage({
          type: 'error',
          text: `Déjà entré à ${formatKinshasaTime(data.guest.checkedInAt)} : ${data.guest.firstName} ${data.guest.lastName}. Billet déjà utilisé, refusez l'entrée.`,
        });
        return;
      }
      if (autoCheckIn && data.guest.rsvp === 'ACCEPTED') {
        // Un seul geste : le badge lu est validé tout de suite, la caméra repart pour le suivant.
        await checkIn(data.guest.id, data.guest);
        return;
      }
      setMessage({
        type: 'success',
        text: `Invité identifié : ${data.guest.firstName} ${data.guest.lastName}`,
      });
    } catch (err: any) {
      if (isNetworkFailure(err)) {
        // Réseau coupé : la porte continue sur la liste téléchargée.
        scanOffline(trimmed);
        if (fromCamera) window.setTimeout(() => setCameraActive(true), 1500);
        return;
      }
      // Billet d'une autre séance (cinéma) ou d'un autre événement : même alerte qu'un double scan.
      if (err?.data?.code === 'WRONG_SESSION') alertDoubleEntry();
      setMessage({ type: 'error', text: err?.data?.error || 'Scan invalide.' });
      if (fromCamera) window.setTimeout(() => setCameraActive(true), err?.data?.code === 'WRONG_SESSION' ? 1500 : 0);
    } finally {
      setBusy(false);
    }
  }, [eventId, autoCheckIn, checkIn, scanOffline]);

  const handleScan = () => resolvePayload(scanInput);

  const handleCameraScan = useCallback((payload: string) => {
    resolvePayload(payload, true);
  }, [resolvePayload]);

  const resetToScan = useCallback(() => {
    setSelectedGuest(null);
    setJustCheckedIn(false);
    setNote('');
    setCameraActive(scanning);
  }, [scanning]);
  useEffect(() => {
    resetRef.current = resetToScan;
  }, [resetToScan]);

  const handleCheckIn = async (guestId: string) => {
    if (!selectedGuest) return;
    setBusy(true);
    setMessage(null);
    try {
      await checkIn(guestId, selectedGuest);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySeat = async (guestId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const data = await api.post(`/events/${eventId}/guests/${guestId}/verify-seat`, {});
      setMessage({ type: data.seatMatch ? 'success' : 'error', text: data.message as string });
      await loadGuests();
      if (selectedGuest?.id === guestId) {
        setSelectedGuest({ ...selectedGuest, seatVerified: data.seatMatch });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.data?.error || 'Vérification impossible.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async (guestId: string) => {
    if (!note.trim()) return;
    setBusy(true);
    try {
      await api.post(`/events/${eventId}/guests/${guestId}/protocol-notes`, { content: note.trim() });
      setNote('');
      setMessage({ type: 'success', text: 'Commentaire enregistré.' });
      await loadGuests();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.data?.error || 'Erreur commentaire.' });
    } finally {
      setBusy(false);
    }
  };

  if (planFeatures && !planFeatures.protocolQr) {
    return <PlanLimitCallout feature="protocolQr" />;
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  const kioskClasses = isKioskMode 
    ? "fixed inset-0 bg-background/95 overflow-y-auto p-4 sm:p-8 flex flex-col xl:flex-row gap-6 animate-fade-in items-start" 
    : "space-y-5";

  const content = (
    <>
      {isKioskMode && (
        <button 
          onClick={() => setIsKioskMode(false)}
          className="absolute top-4 right-4 p-2 text-muted hover:text-foreground bg-surface border border-border rounded-full shadow-sm z-50 transition"
          title="Quitter le mode Kiosk"
        >
          <XCircle className="w-6 h-6" />
        </button>
      )}

      <div className={cn('space-y-4', isKioskMode && 'w-full xl:w-96 shrink-0 xl:sticky xl:top-8')}>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <RealtimeLiveBadge className="mr-auto" />
          <Button
            type="button"
            onClick={() => {
              const next = !scanning;
              setScanning(next);
              setCameraActive(next);
              setMessage(null);
            }}
            aria-expanded={scanning}
            leftIcon={scanning ? <X className="w-4 h-4" /> : <ScanLine className="w-4 h-4" />}
            className="rounded-full px-5"
          >
            {scanning ? 'Fermer le scanner' : 'Scanner un badge'}
          </Button>
          <Link
            href={eventDashboardHref(eventId, { tab: 'tasks', protocol: true })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-surface px-4 text-sm font-semibold transition hover:border-primary/40"
          >
            <ClipboardList className="w-4 h-4" />
            Tâches
          </Link>
          {!isKioskMode && (
            <button
              type="button"
              onClick={() => setIsKioskMode(true)}
              aria-label="Plein écran"
              title="Plein écran"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface transition hover:border-primary/40"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
        </div>
        <StatFilters
          label="Filtrer les invités"
          value={listFilter}
          onChange={(next) => {
            setListFilter(next);
            setQuery('');
          }}
          options={[
            { id: 'expected', label: 'Attendus', count: counts.expected },
            { id: 'in', label: 'Arrivés', count: counts.in },
            { id: 'pending', label: 'Sans réponse', count: counts.pending },
            { id: 'all', label: 'Tous', count: counts.all },
          ]}
          className={isKioskMode ? 'xl:[&>div]:grid-cols-2' : undefined}
        />
      </div>

      <div className={cn("flex-1 min-w-0 space-y-4", isKioskMode && "w-full max-w-2xl mx-auto")}>
        {scanning ? (
          <div className={cn(PANEL, 'space-y-4 p-4 sm:p-5')}>
            <QrCameraToggle
              cameraActive={cameraActive}
              onToggle={() => setCameraActive((v) => !v)}
            />
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={autoCheckIn}
                onChange={(e) => setAutoCheckIn(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-primary)]"
              />
              Valider l’arrivée dès la lecture du badge
            </label>
            {cameraActive && (
              <QrCameraScanner
                active={cameraActive}
                onScan={handleCameraScan}
                onError={(text) => setMessage({ type: 'error', text })}
              />
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleScan()}
                aria-label="Code ou lien du badge"
                placeholder="Code ou lien du badge"
                className={cn(FIELD, 'flex-1')}
              />
              <Button
                variant="secondary"
                onClick={handleScan}
                disabled={busy || !scanInput.trim()}
              >
                <QrCode className="w-4 h-4" />
                Identifier
              </Button>
            </div>
          </div>
        ) : null}

        <div className={cn(PANEL, 'flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between')}>
          <p className="text-xs text-muted">
            {offline
              ? `Hors connexion prêt : ${offline.snapshot.guests.length.toLocaleString('fr-FR')} invités, liste du ${new Date(offline.snapshot.generatedAt).toLocaleDateString('fr-FR')} à ${formatKinshasaTime(offline.snapshot.generatedAt)}.`
              : 'Avant l’ouverture des portes, téléchargez la liste pour scanner même sans réseau.'}
            {pendingCount > 0 ? (
              <span className="ml-1 font-semibold text-amber-700 dark:text-amber-400">
                {pendingCount.toLocaleString('fr-FR')} entrée{pendingCount > 1 ? 's' : ''} à envoyer.
              </span>
            ) : null}
          </p>
          <div className="flex gap-2 shrink-0">
            {pendingCount > 0 ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => void syncOffline()} disabled={syncing}>
                {syncing ? 'Envoi…' : 'Envoyer maintenant'}
              </Button>
            ) : null}
            <Button type="button" size="sm" variant="secondary" onClick={prepareOffline} disabled={preparingOffline}>
              {preparingOffline ? 'Téléchargement…' : offline ? 'Mettre à jour la liste' : 'Préparer le hors connexion'}
            </Button>
          </div>
        </div>

        {conflicts.length > 0 ? (
          <div role="alert" className={cn(PANEL, 'space-y-2 border border-rose-300 px-4 py-3')}>
            <p className="text-sm font-semibold text-rose-600">
              Doublons détectés à la synchronisation : ces badges avaient déjà été validés à une autre porte.
            </p>
            <ul className="text-xs text-foreground space-y-1">
              {conflicts.map((c) => (
                <li key={c.guestId}>
                  {c.name}
                  {c.checkedInAt ? `, entré à ${formatKinshasaTime(c.checkedInAt)}` : ''}
                  {c.checkedInByName ? ` (${c.checkedInByName})` : ''}
                </li>
              ))}
            </ul>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConflicts([])}>
              J’ai vu
            </Button>
          </div>
        ) : null}

        {message && (
          <p role="status" className={cn(PANEL, 'px-4 py-3 text-sm font-medium', message.type === 'success' ? 'text-emerald-600' : 'text-rose-600')}>
            {message.text}
          </p>
        )}

      {selectedGuest && (
        <div
          ref={selectedRef}
          className={cn(
            'border rounded-[20px] p-4 sm:p-5 space-y-4',
            justCheckedIn
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-primary/10 border-primary/20',
          )}
        >
          {justCheckedIn && (
            <p className="text-xs font-semibold text-emerald-700">
              Arrivée confirmée
            </p>
          )}
          <div>
            <h4 className="font-display font-semibold text-xl text-foreground">
              {selectedGuest.firstName} {selectedGuest.lastName}
            </h4>
            <p className="text-sm text-muted mt-0.5">
              {selectedGuest.email}
              {selectedGuest.phone ? ` · ${selectedGuest.phone}` : ''}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              <StatusPill tone={guestState(selectedGuest).tone}>{guestState(selectedGuest).label}</StatusPill>
              {selectedGuest.category && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full border border-border bg-surface">
                  {selectedGuest.category}
                </span>
              )}
            </div>
            {selectedGuest.rsvp !== 'ACCEPTED' && !selectedGuest.checkedInAt && (
              <p className="text-xs text-muted mt-3 bg-surface-muted border border-border rounded-[var(--radius-button)] px-3 py-2">
                {selectedGuest.rsvp === 'PENDING'
                  ? 'Sans réponse : l’invité doit confirmer sur son lien avant d’entrer.'
                  : selectedGuest.rsvp === 'DECLINED'
                    ? 'Invitation déclinée : entrée impossible.'
                    : 'Présence non confirmée : entrée impossible.'}
              </p>
            )}
            {selectedGuest.assignedSeat ? (
              <p className="text-sm text-primary mt-2 font-medium">
                Table {selectedGuest.assignedSeat.tableName} · siège n°{selectedGuest.assignedSeat.seatIndex + 1}
              </p>
            ) : selectedGuest.seatLabel ? (
              <p className="text-sm text-primary mt-2 font-medium">{selectedGuest.seatLabel}</p>
            ) : null}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              className="sm:flex-1"
              onClick={() => handleCheckIn(selectedGuest.id)}
              disabled={busy || !!selectedGuest.checkedInAt || selectedGuest.rsvp !== 'ACCEPTED'}
            >
              <UserCheck className="w-4 h-4" />
              {selectedGuest.checkedInAt
                ? 'Déjà arrivé'
                : selectedGuest.rsvp !== 'ACCEPTED'
                  ? 'Entrée bloquée'
                  : 'Valider l’arrivée'}
            </Button>
            <Button variant="secondary" onClick={() => handleVerifySeat(selectedGuest.id)} disabled={busy}>
              <Armchair className="w-4 h-4" />
              Siège
            </Button>
            <Button variant="ghost" onClick={resetToScan} disabled={busy}>
              Invité suivant
            </Button>
          </div>
          <div className="flex gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddNote(selectedGuest.id)}
              placeholder="Note (VIP, +1, incident…)"
              className="flex-1 px-3 py-2 rounded-[var(--radius-button)] border border-border bg-surface text-sm"
            />
            <Button size="sm" variant="secondary" onClick={() => handleAddNote(selectedGuest.id)} disabled={busy}>
              <MessageSquare className="w-4 h-4" />
              Noter
            </Button>
          </div>
          {selectedGuest.protocolNotes && selectedGuest.protocolNotes.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-primary/20">
              <p className="text-xs font-semibold text-primary">Notes récentes</p>
              {selectedGuest.protocolNotes.map((n) => (
                <div key={n.id} className="text-sm bg-surface/60 rounded-lg px-3 py-2">
                  <span className="font-semibold text-foreground">{n.user?.name || 'Protocole'}</span>
                  <span className="text-muted text-xs ml-2">
                    {new Date(n.createdAt).toLocaleString('fr-FR')}
                  </span>
                  <p className="text-muted mt-0.5">{n.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={cn(PANEL, 'overflow-hidden')}>
        <div className="relative p-3 sm:p-4">
          <Search className="w-4 h-4 text-muted absolute left-6 sm:left-7 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Rechercher un invité"
            placeholder="Nom, e-mail ou téléphone"
            className={cn(FIELD, 'pl-10')}
          />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {guests.length === 0 ? (
            <li className="px-5 py-8 text-center text-sm text-muted">
              {counts.all === 0 ? 'Votre liste d’invités est encore vide.' : 'Aucun invité ici.'}
            </li>
          ) : (
            guests.map((g) => {
              const state = guestState(g);
              const name = `${g.firstName} ${g.lastName}`;
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGuest(g);
                      setJustCheckedIn(false);
                      setCameraActive(false);
                      setMessage(null);
                      window.setTimeout(() => selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-muted',
                      selectedGuest?.id === g.id && 'bg-primary/5',
                    )}
                  >
                    <UserAvatar name={name} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-foreground">{name}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {g.assignedSeat
                          ? `${g.assignedSeat.tableName} · siège ${g.assignedSeat.seatIndex + 1}`
                          : 'Sans place'}
                      </span>
                    </span>
                    {g.seatVerified && <Armchair className="w-4 h-4 shrink-0 text-primary" aria-label="Siège vérifié" />}
                    <StatusPill tone={state.tone} className="shrink-0">{state.label}</StatusPill>
                    <ChevronRight className="w-4 h-4 shrink-0 text-muted" aria-hidden />
                  </button>
                </li>
              );
            })
          )}
        </ul>
        {hasMore ? (
          <div className="border-t border-border p-3 flex justify-center">
            <Button type="button" variant="secondary" size="sm" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Chargement…' : 'Afficher plus'}
            </Button>
          </div>
        ) : null}
      </div>
      </div>
    </>
  );

  // Mode kiosque : rendu dans <body>, au-dessus du header et de la barre latérale.
  if (isKioskMode) return <OverlayLayer className={kioskClasses}>{content}</OverlayLayer>;
  return <div className={kioskClasses}>{content}</div>;
}
