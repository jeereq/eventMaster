'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Alert, Button, Input } from '@/components/ui';
import ZonePricingEditor from '@/components/cinema/ZonePricingEditor';
import {
  cancelSummaryText,
  defaultRowZones,
  defaultZones,
  expandRowZones,
  formatFc,
  kinshasaDayAndTime,
  rowZonesFromTableZones,
  zoneGridChanged,
  type SeatRow,
  type SessionOrderRow,
  type ZoneDraft,
} from '@/lib/cinema';

type Tab = 'edit' | 'tickets' | 'cancel';

export interface ManagedSession {
  id: string;
  date: string;
  label: string;
  isPublic: boolean;
  ticketPriceFc: number | null;
  ticketPricingMode?: string | null;
  ticketsSold: number;
  revenueFc: number;
  cancellation: { at: string; reason: string; refund: string } | null;
}

function errorText(err: unknown, fallback: string) {
  const e = err as { data?: { error?: string }; message?: string };
  return e?.data?.error || e?.message || fallback;
}

const TAB_CLASS = (on: boolean) =>
  `min-h-[40px] rounded-[calc(var(--radius-button)-2px)] px-3 text-sm ${on ? 'bg-surface font-semibold text-foreground shadow-sm' : 'text-muted'}`;

/**
 * Gestion d'une séance depuis la liste des ventes : modifier (horaire, prix, visibilité), voir et
 * rembourser les billets, annuler la séance avec ou sans remboursement.
 */
export default function SessionManagePanel({
  filmId,
  session,
  onDone,
}: {
  filmId: string;
  session: ManagedSession;
  /** Message à afficher, puis rechargement de la liste. */
  onDone: (msg: { type: 'success' | 'error'; text: string }) => void;
}) {
  const cancelled = Boolean(session.cancellation);
  const [tab, setTab] = useState<Tab>(cancelled ? 'tickets' : 'edit');
  const base = `/films/${filmId}/sessions/${session.id}`;

  return (
    <div className="space-y-4 rounded-[var(--radius-card)] border border-border bg-surface-muted p-3 sm:p-4">
      <div className="inline-flex flex-wrap rounded-[var(--radius-button)] border border-border bg-surface-muted p-1" role="tablist" aria-label="Gérer la séance">
        {!cancelled ? (
          <button type="button" role="tab" aria-selected={tab === 'edit'} className={TAB_CLASS(tab === 'edit')} onClick={() => setTab('edit')}>
            Modifier
          </button>
        ) : null}
        <button type="button" role="tab" aria-selected={tab === 'tickets'} className={TAB_CLASS(tab === 'tickets')} onClick={() => setTab('tickets')}>
          Billets et remboursements
        </button>
        {!cancelled ? (
          <button type="button" role="tab" aria-selected={tab === 'cancel'} className={TAB_CLASS(tab === 'cancel')} onClick={() => setTab('cancel')}>
            Annuler la séance
          </button>
        ) : null}
      </div>

      {cancelled ? (
        <Alert variant="info">
          Séance annulée{session.cancellation?.reason ? ` : ${session.cancellation.reason}` : ''}.
        </Alert>
      ) : null}

      {tab === 'edit' && !cancelled ? <EditForm base={base} session={session} onDone={onDone} /> : null}
      {tab === 'tickets' ? <TicketsList base={base} onDone={onDone} /> : null}
      {tab === 'cancel' && !cancelled ? <CancelForm base={base} session={session} onDone={onDone} /> : null}
    </div>
  );
}

function EditForm({ base, session, onDone }: { base: string; session: ManagedSession; onDone: (m: { type: 'success' | 'error'; text: string }) => void }) {
  const initial = kinshasaDayAndTime(session.date);
  const [day, setDay] = useState(initial.day);
  const [time, setTime] = useState(initial.time);
  const [price, setPrice] = useState(String(session.ticketPriceFc ?? 0));
  const [isPublic, setIsPublic] = useState(session.isPublic);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const wasZoned = session.ticketPricingMode === 'by_zone';
  // Le type de prix peut changer : prix unique → prix par zone, ou l'inverse.
  const [mode, setMode] = useState<'global' | 'by_zone'>(wasZoned ? 'by_zone' : 'global');
  const zoned = mode === 'by_zone';
  const modeChanged = zoned !== wasZoned;
  const moved = day !== initial.day || time !== initial.time;

  // Séance par zone : la grille (prix des zones, zone de chaque rangée) se modifie ici.
  const [grid, setGrid] = useState<{ rows: SeatRow[]; zones: ZoneDraft[]; rowZones: Record<string, string>; siblings: number } | null>(null);
  const [initialGrid, setInitialGrid] = useState<{ zones: ZoneDraft[]; rowZones: Record<string, string> } | null>(null);
  const [gridError, setGridError] = useState('');
  const [applyToSeries, setApplyToSeries] = useState(false);
  useEffect(() => {
    if (!zoned || grid) return;
    let cancelled = false;
    api
      .get(`${base}/pricing`)
      .then((data) => {
        if (cancelled) return;
        const rows = (data?.rows || []) as SeatRow[];
        let zones: ZoneDraft[] = ((data?.zones || []) as Array<{ id: string; name: string; priceFc: number; color: string }>).map((z) => ({
          id: z.id,
          name: z.name,
          priceFc: String(z.priceFc),
          color: z.color,
        }));
        if (zones.length === 0) {
          // Séance au prix unique : grille proposée (deux zones, le fond de la salle en Confort).
          zones = defaultZones();
          setGrid({ rows, zones, rowZones: defaultRowZones(rows, zones), siblings: Number(data?.upcomingSiblings || 0) });
          setInitialGrid({ zones: [], rowZones: {} });
          return;
        }
        const rowZones = rowZonesFromTableZones(rows, (data?.tableZones || {}) as Record<string, string>, zones);
        setGrid({ rows, zones, rowZones, siblings: Number(data?.upcomingSiblings || 0) });
        setInitialGrid({ zones, rowZones });
      })
      .catch((err) => {
        if (!cancelled) setGridError(errorText(err, 'Impossible de lire les prix de la séance.'));
      });
    return () => {
      cancelled = true;
    };
  }, [base, zoned, grid]);
  const gridChanged = Boolean(grid && initialGrid && zoneGridChanged(initialGrid, grid));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const data = await api.put(base, {
        ...(moved ? { day, time } : {}),
        ...(!zoned && (modeChanged || Number(price) !== (session.ticketPriceFc ?? 0)) ? { priceFc: Number(price) || 0 } : {}),
        ...(!zoned && modeChanged ? { pricingMode: 'global' } : {}),
        ...(isPublic !== session.isPublic ? { isPublic } : {}),
        ...(zoned && grid && (gridChanged || modeChanged)
          ? {
              zones: grid.zones.map((z) => ({ id: z.id, name: z.name, priceFc: Number(z.priceFc) || 0, color: z.color })),
              tableZones: expandRowZones(grid.rows, grid.rowZones),
              applyToSeries: applyToSeries && grid.siblings > 0,
            }
          : {}),
      });
      const n = Number(data?.notified || 0);
      const series = Number(data?.seriesUpdated || 0);
      const parts = [
        'Séance modifiée.',
        n > 0 ? `${n} acheteur${n > 1 ? 's' : ''} prévenu${n > 1 ? 's' : ''} du nouvel horaire par e-mail.` : '',
        series > 0 ? `Nouveaux prix appliqués aussi à ${series} autre${series > 1 ? 's' : ''} séance${series > 1 ? 's' : ''}.` : '',
      ].filter(Boolean);
      onDone({ type: 'success', text: parts.join(' ') });
    } catch (err) {
      setError(errorText(err, 'Modification impossible.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={save}>
      <div className="inline-flex rounded-[var(--radius-button)] border border-border bg-surface p-1" role="radiogroup" aria-label="Type de prix">
        {([
          ['global', 'Prix unique'],
          ['by_zone', 'Prix par zone'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={`min-h-[40px] rounded-[calc(var(--radius-button)-2px)] px-4 text-sm ${
              mode === value ? 'bg-surface-muted font-semibold text-foreground shadow-sm' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Input label="Date" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <Input label="Heure" type="time" value={time} onChange={(e) => setTime(e.target.value)} hint="Heure de Kinshasa." />
        {zoned ? null : (
          <Input label="Prix de la place (FC)" type="number" min={0} step={500} value={price} onChange={(e) => setPrice(e.target.value)} />
        )}
      </div>
      {zoned ? (
        <fieldset className="space-y-3">
          <legend className="text-xs font-semibold text-muted">Prix par zone</legend>
          {gridError ? (
            <Alert variant="error">{gridError}</Alert>
          ) : grid ? (
            <>
              <ZonePricingEditor
                rows={grid.rows}
                zones={grid.zones}
                rowZones={grid.rowZones}
                onZones={(zones) => setGrid((g) => (g ? { ...g, zones } : g))}
                onRowZones={(rowZones) => setGrid((g) => (g ? { ...g, rowZones } : g))}
              />
              {(gridChanged || modeChanged) && session.ticketsSold > 0 ? (
                <p className="text-xs text-muted">Les billets déjà vendus gardent le prix payé. Les nouveaux prix valent pour les prochains achats.</p>
              ) : null}
              {(gridChanged || modeChanged) && grid.siblings > 0 ? (
                <label className="flex items-start gap-2 text-sm text-foreground">
                  <input type="checkbox" className="mt-1" checked={applyToSeries} onChange={(e) => setApplyToSeries(e.target.checked)} />
                  Appliquer aussi aux {grid.siblings} autre{grid.siblings > 1 ? 's' : ''} séance{grid.siblings > 1 ? 's' : ''} à venir de ce film dans cette salle
                </label>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted">Lecture des prix de la séance…</p>
          )}
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
        En vente sur la marketplace
      </label>
      {moved && session.ticketsSold > 0 ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {session.ticketsSold} billet{session.ticketsSold > 1 ? 's' : ''} déjà vendu{session.ticketsSold > 1 ? 's' : ''} : les acheteurs recevront le nouvel horaire par e-mail. Leur siège est conservé.
        </p>
      ) : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
      <Button type="submit" size="sm" loading={saving}>Enregistrer</Button>
    </form>
  );
}

function CancelForm({ base, session, onDone }: { base: string; session: ManagedSession; onDone: (m: { type: 'success' | 'error'; text: string }) => void }) {
  const [refund, setRefund] = useState<'all' | 'none'>('all');
  const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const sold = session.ticketsSold;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const data = await api.post(`${base}/cancel`, { refund, reason });
      onDone({ type: 'success', text: cancelSummaryText(data.summary, refund) });
    } catch (err) {
      setError(errorText(err, 'Annulation impossible.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <p className="text-sm text-foreground">
        La séance est retirée de la vente et ses billets ne passent plus à l’entrée.
        {sold > 0 ? ` ${sold} billet${sold > 1 ? 's' : ''} vendu${sold > 1 ? 's' : ''} (${formatFc(session.revenueFc)}).` : ' Aucun billet vendu.'}
      </p>
      {sold > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-muted">Les spectateurs</legend>
          <label className="flex items-start gap-2 text-sm text-foreground">
            <input type="radio" name="refund" className="mt-1" checked={refund === 'all'} onChange={() => setRefund('all')} />
            <span>
              <span className="font-semibold">Rembourser tout le monde.</span> Payé par Mobile Money : renvoyé sur le numéro de l’acheteur. Payé par carte, ou recette déjà reversée : remboursé par l’équipe EventMaster.
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-foreground">
            <input type="radio" name="refund" className="mt-1" checked={refund === 'none'} onChange={() => setRefund('none')} />
            <span>
              <span className="font-semibold">Sans remboursement.</span> Pour une séance gratuite, ou si vous réglez avec les spectateurs vous-même (report, avoir…).
            </span>
          </label>
        </fieldset>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-muted">Raison (envoyée aux acheteurs)</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          rows={2}
          placeholder="Ex. panne du projecteur, coupure de courant…"
          className="w-full rounded-[var(--radius-button)] border border-border bg-surface px-3 py-2 text-sm"
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        Je confirme l’annulation : elle ne peut pas être défaite.
      </label>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <Button type="submit" size="sm" variant="danger" loading={saving} disabled={!confirm || !reason.trim()}>
        {sold > 0 && refund === 'all' ? 'Annuler et rembourser' : 'Annuler la séance'}
      </Button>
    </form>
  );
}

function TicketsList({ base, onDone }: { base: string; onDone: (m: { type: 'success' | 'error'; text: string }) => void }) {
  const [orders, setOrders] = useState<SessionOrderRow[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api
        .get(`${base}/orders`)
        .then((data) => setOrders(data.orders || []))
        .catch((err) => {
          setOrders([]);
          setError(errorText(err, 'Impossible de charger les billets.'));
        }),
    [base],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refund = async (order: SessionOrderRow) => {
    setBusy(true);
    try {
      const data = await api.post(`${base}/orders/${order.id}/refund`, { reason, phone: phone || undefined });
      setOpenId(null);
      setReason('');
      setPhone('');
      onDone({ type: 'success', text: `Billet de ${order.buyerName} : ${String(data?.refund?.label || 'remboursement demandé').toLowerCase()}.` });
      void load();
    } catch (err) {
      onDone({ type: 'error', text: errorText(err, 'Remboursement impossible.') });
    } finally {
      setBusy(false);
    }
  };

  const retry = async (order: SessionOrderRow) => {
    if (!order.refund) return;
    setBusy(true);
    try {
      await api.post(`${base}/refunds/${order.refund.id}/retry`, { phone: phone || undefined });
      setPhone('');
      setOpenId(null);
      onDone({ type: 'success', text: `Remboursement de ${order.buyerName} relancé.` });
      void load();
    } catch (err) {
      onDone({ type: 'error', text: errorText(err, 'Relance impossible.') });
    } finally {
      setBusy(false);
    }
  };

  if (!orders) return <p className="text-sm text-muted">Chargement des billets…</p>;
  if (error) return <Alert variant="error">{error}</Alert>;
  if (orders.length === 0) return <p className="text-sm text-muted">Aucun billet payé pour cette séance.</p>;

  return (
    <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border bg-surface">
      {orders.map((o) => {
        const open = openId === o.id;
        const failed = o.refund?.status === 'FAILED';
        return (
          <li key={o.id} className="space-y-2 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-foreground">{o.buyerName}</span>
                <span className="block text-xs text-muted">
                  {[o.buyerEmail, o.buyerPhone, o.paidBy].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="tabular-nums text-muted">{o.quantity} pl.</span>
              <span className="tabular-nums font-semibold">{formatFc(o.amountFc)}</span>
              {o.status === 'REFUNDED' ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    o.refund?.status === 'SUCCESS'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                      : failed
                        ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                  }`}
                  title={o.refund?.lastMessage || undefined}
                >
                  {o.refund?.label || 'Remboursé'}
                </span>
              ) : o.checkedIn ? (
                <span className="text-xs text-muted">Entré</span>
              ) : null}
              {o.status === 'PAID' || failed ? (
                <Button size="sm" variant="ghost" onClick={() => setOpenId(open ? null : o.id)}>
                  {open ? 'Fermer' : failed ? 'Relancer' : 'Rembourser'}
                </Button>
              ) : null}
            </div>
            {failed && o.refund?.lastMessage ? <p className="text-xs text-danger">{o.refund.lastMessage}</p> : null}
            {open ? (
              <div className="space-y-2 rounded-[var(--radius-button)] border border-border bg-surface-muted p-3">
                {!failed ? (
                  <Input label="Raison (envoyée à l’acheteur)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                ) : null}
                <Input
                  label="Autre numéro Mobile Money (facultatif)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="243 8X XXX XXXX"
                  hint="Si le spectateur a payé avec un autre numéro que le sien."
                />
                <p className="text-xs text-muted">
                  Le billet ne passera plus à l’entrée et la place sera remise en vente. Le montant est retiré de votre reversement.
                </p>
                <Button size="sm" loading={busy} onClick={() => (failed ? retry(o) : refund(o))}>
                  {failed ? 'Relancer le remboursement' : `Rembourser ${formatFc(o.amountFc)}`}
                </Button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
