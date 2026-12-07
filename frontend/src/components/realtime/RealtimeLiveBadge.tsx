'use client';

import { useRealtimeStatus } from '@/context/RealtimeContext';
import { cn } from '@/lib/cn';
import type { RealtimeStatus } from '@/lib/realtimeStream';

/**
 * Pastille « En direct » : rassure l'équipe que l'écran se met à jour seul.
 * Rien n'est affiché quand le temps réel n'est pas disponible (l'écran se rafraîchit alors périodiquement).
 */
export default function RealtimeLiveBadge({
  status: statusOverride,
  className,
}: {
  /** Pour un flux propre à l'écran (ex. fil des invités) ; sinon la connexion du tableau de bord. */
  status?: RealtimeStatus;
  className?: string;
}) {
  const dashboardStatus = useRealtimeStatus();
  const status = statusOverride ?? dashboardStatus;
  if (status !== 'live' && status !== 'reconnecting') return null;
  const live = status === 'live';
  return (
    <span
      role="status"
      title={live ? 'Mises à jour en temps réel' : 'Connexion temps réel interrompue, nouvelle tentative…'}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        live
          ? 'border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-700/50 dark:bg-emerald-950/40 dark:text-emerald-300'
          : 'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-200',
        className,
      )}
    >
      <span className="relative flex h-2 w-2" aria-hidden>
        {live ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
        ) : null}
        <span className={cn('relative inline-flex h-2 w-2 rounded-full', live ? 'bg-emerald-500' : 'bg-amber-500')} />
      </span>
      {live ? 'En direct' : 'Reconnexion…'}
    </span>
  );
}
