'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, QrCode } from '@/components/icons';
import { api } from '@/lib/api';

interface SharedProtocolEvent {
  bookingId: string;
  event: { id: string; title: string; date: string };
  organizerName: string | null;
  roomName: string | null;
}

/**
 * Desk protocole d'une salle : événements de clients dont l'organisateur a ouvert l'accès
 * protocole. Rien ne s'affiche quand il n'y en a pas.
 */
export default function SharedProtocolEventsStrip() {
  const [items, setItems] = useState<SharedProtocolEvent[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/marketplace/protocol-events')
      .then((res: { items?: SharedProtocolEvent[] }) => {
        if (!cancelled) setItems(res.items || []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="space-y-2" aria-label="Événements de clients à accueillir">
      <h2 className="text-sm font-semibold text-foreground">Événements de clients dans votre salle</h2>
      <div className="space-y-2">
        {items.map((item) => (
          <Link
            key={item.bookingId}
            href={`/dashboard/bookings/protocol/${item.event.id}`}
            className="flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 transition hover:bg-[var(--card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <QrCode className="w-5 h-5 text-primary shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">{item.event.title}</span>
              <span className="block truncate text-xs text-muted">
                {new Date(item.event.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                {item.roomName ? ` · ${item.roomName}` : ''}
                {item.organizerName ? ` · ${item.organizerName}` : ''}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-muted shrink-0" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}
