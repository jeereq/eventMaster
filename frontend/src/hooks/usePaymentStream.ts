'use client';

import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '@/lib/api';
import { getAuthToken } from '@/lib/authSession';
import { runRealtimeLoop, type RealtimeStatus } from '@/lib/realtimeStream';

/** Paiements qu'un acheteur, même sans compte, peut suivre en direct. */
export type PublicPaymentKind = 'ticket' | 'ai_tokens';

/**
 * Écran « paiement en cours » : prévient dès que le statut du paiement change
 * (confirmation de l'opérateur, refus, annulation), sans attendre le prochain relevé.
 * `onChange` reçoit le nouveau statut annoncé ; l'écran le confirme ensuite par sa vérification
 * habituelle, qui reste la seule source de vérité.
 */
export function usePaymentStream(
  kind: PublicPaymentKind,
  id: string | null | undefined,
  onChange: (status: string) => void,
  opts?: { enabled?: boolean },
): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>('off');
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  const enabled = (opts?.enabled ?? true) && Boolean(id);

  useEffect(() => {
    if (!enabled || !id || typeof ReadableStream === 'undefined') return;
    const controller = new AbortController();
    void runRealtimeLoop({
      url: `${API_BASE_URL}/realtime/payments/${kind}/${encodeURIComponent(id)}`,
      headers: () => {
        const session = getAuthToken();
        const headers: Record<string, string> = {};
        if (session) headers.Authorization = `Bearer ${session}`;
        return headers;
      },
      signal: controller.signal,
      onStatus: setStatus,
      onMessage: (message) => {
        // Après une coupure, on revérifie aussi : le changement a pu arriver pendant ce temps.
        if (message.type === 'payment.changed' || message.type === 'resync') {
          onChangeRef.current(String(message.data.status || ''));
        }
      },
    });
    return () => controller.abort();
  }, [kind, id, enabled]);

  return enabled ? status : 'off';
}
