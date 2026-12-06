'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Box as Archive, ArrowLeft, CheckCircle2, Loader2, RotateCcw, Users } from '@/components/icons';
import { Alert, Badge, Button } from '@/components/ui';
import { api } from '@/lib/api';

type OverageKind = 'rooms' | 'services' | 'templates';

interface OverageItem {
  id: string;
  name: string;
  archivedAt: string | null;
  detail: string | null;
}

interface OverageCategory {
  key: OverageKind;
  label: string;
  used: number;
  max: number | null;
  excess: number;
  items: OverageItem[];
}

interface OverageResponse {
  planName: string;
  categories: OverageCategory[];
  managers: { used: number; max: number | null; excess: number; items: { id: string; name: string | null; email: string }[] };
}

const TITLES: Record<OverageKind, string> = { rooms: 'Salles', services: 'Prestations', templates: 'Modèles' };

/**
 * Après une rétrogradation : le client choisit ce qu'il archive. Un élément archivé reste
 * consultable (lecture seule), ne compte plus dans le forfait et sort du catalogue.
 */
export default function PlanOveragePage() {
  const [data, setData] = useState<OverageResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get('/billing/overage')
      .then((res: OverageResponse) => {
        if (!cancelled) setData(res);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Chargement impossible.');
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const act = useCallback(async (key: string, run: () => Promise<{ message?: string } | null>) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const res = await run();
      setNotice(res?.message || 'C’est fait.');
      setReload((n) => n + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusy('');
    }
  }, []);

  const totalExcess = data ? data.categories.reduce((n, c) => n + c.excess, 0) + data.managers.excess : 0;

  return (
    <div className="space-y-5 max-w-3xl">
      <Link href="/dashboard/billing" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ArrowLeft className="w-4 h-4" aria-hidden />
        Facturation
      </Link>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      {!data ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {totalExcess > 0 ? `Votre forfait ${data.planName} est dépassé` : `Vous êtes dans votre forfait ${data.planName}`}
            </p>
            <p className="text-xs text-muted">
              Archiver ne supprime rien : l’élément reste consultable, ne compte plus dans le forfait et quitte le catalogue.
              Vous le réactivez quand il y a de la place, ou après être passé à un forfait supérieur.
            </p>
          </div>

          {data.categories
            .filter((c) => c.excess > 0 || c.items.some((i) => i.archivedAt))
            .map((cat) => (
              <section key={cat.key} className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-foreground">{TITLES[cat.key]}</h2>
                  <p className="text-xs text-muted tabular-nums">
                    {cat.used} actif{cat.used > 1 ? 's' : ''} pour {cat.max ?? 'illimité'} inclus
                    {cat.excess > 0 ? ` · ${cat.excess} à archiver` : ''}
                  </p>
                </div>
                <ul className="rounded-[var(--radius-card)] border border-border bg-surface divide-y divide-border">
                  {cat.items.map((item) => {
                    const key = `${cat.key}:${item.id}`;
                    return (
                      <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                          {item.detail ? <p className="text-xs text-muted">{item.detail}</p> : null}
                        </div>
                        {item.archivedAt ? <Badge variant="default">Archivé</Badge> : null}
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={busy === key}
                          disabled={Boolean(busy)}
                          leftIcon={item.archivedAt ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                          onClick={() =>
                            void act(key, () =>
                              api.post(`/billing/overage/${cat.key}/${item.id}/${item.archivedAt ? 'unarchive' : 'archive'}`, {}),
                            )
                          }
                        >
                          {item.archivedAt ? 'Réactiver' : 'Archiver'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}

          {data.managers.excess > 0 ? (
            <section className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-foreground">Managers</h2>
                <p className="text-xs text-muted tabular-nums">
                  {data.managers.used} pour {data.managers.max ?? 'illimité'} inclus (propriétaire compris) · {data.managers.excess} en trop
                </p>
              </div>
              <p className="text-xs text-muted">
                Un manager passé en agent protocole garde son compte et peut toujours scanner les invités le jour J.
              </p>
              <ul className="rounded-[var(--radius-card)] border border-border bg-surface divide-y divide-border">
                {data.managers.items.map((m) => {
                  const key = `manager:${m.id}`;
                  return (
                    <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <Users className="w-4 h-4 text-muted shrink-0" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{m.name || m.email}</p>
                        {m.name ? <p className="truncate text-xs text-muted">{m.email}</p> : null}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={busy === key}
                        disabled={Boolean(busy)}
                        onClick={() =>
                          void act(key, async () => {
                            await api.put(`/team/${m.id}`, { orgRole: 'PROTOCOL' });
                            return { message: `${m.name || m.email} est maintenant agent protocole.` };
                          })
                        }
                      >
                        Passer en agent protocole
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {totalExcess === 0 ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-foreground">
              <CheckCircle2 className="w-4 h-4 text-primary" aria-hidden />
              Plus rien ne dépasse : vous pouvez de nouveau ajouter des éléments.
            </p>
          ) : (
            <Link href="/dashboard/billing" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">
              Ou passer à un forfait supérieur
            </Link>
          )}
        </>
      )}
    </div>
  );
}
