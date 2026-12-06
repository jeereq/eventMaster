'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Loader2 } from '@/components/icons';
import { Alert, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';

const GuestProtocolPanel = dynamic(() => import('@/app/dashboard/events/GuestProtocolPanel'), { ssr: false });

interface SharedProtocolEvent {
  bookingId: string;
  event: { id: string; title: string; date: string };
  organizerName: string | null;
  roomName: string | null;
}

/**
 * Desk protocole de la salle sur l'événement d'un client : l'organisateur a ouvert l'accès,
 * l'équipe de la salle scanne les invités avec les mêmes outils que pour ses propres événements.
 */
export default function SharedEventProtocolPage() {
  const params = useParams();
  const eventId = String(params.eventId || '');
  const [item, setItem] = useState<SharedProtocolEvent | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .get('/marketplace/protocol-events')
      .then((res: { items: SharedProtocolEvent[] }) => {
        if (cancelled) return;
        const found = res.items.find((row) => row.event?.id === eventId) || null;
        setItem(found);
        setState(found ? 'ready' : 'denied');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Chargement impossible.');
        setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  return (
    <div className="space-y-4">
      <Link
        href="/dashboard/bookings?tab=bookings&role=vendor"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden />
        Réservations
      </Link>
      {state === 'loading' ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : state === 'error' ? (
        <Alert variant="error">{error}</Alert>
      ) : state === 'denied' || !item ? (
        <EmptyState
          title="Accès protocole fermé"
          description="L’organisateur n’a pas ouvert l’accès protocole à votre salle pour cet événement, ou l’événement est terminé."
        />
      ) : (
        <>
          <div className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
            <p className="text-sm font-semibold text-foreground">{item.event.title}</p>
            <p className="text-xs text-muted">
              {new Date(item.event.date).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}
              {item.roomName ? ` · ${item.roomName}` : ''}
              {item.organizerName ? ` · client ${item.organizerName}` : ''}
            </p>
          </div>
          <GuestProtocolPanel eventId={item.event.id} />
        </>
      )}
    </div>
  );
}
