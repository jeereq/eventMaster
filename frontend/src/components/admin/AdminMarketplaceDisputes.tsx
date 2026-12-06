'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2 } from '@/components/icons';
import { api } from '@/lib/api';
import { Alert, Badge, Button, EmptyState, Input, Modal, Pagination } from '@/components/ui';
import { cn } from '@/lib/cn';
import { segmentedItem, SEGMENTED_TRACK } from '@/components/ui/segmented';
import { formatFc } from '@/config/landingPricing';
import type { BookingDispute } from '@/lib/marketplace';

interface AdminDisputeRow {
  id: string;
  title: string;
  status: string;
  eventDate: string;
  vendorName: string;
  organizerName: string | null;
  amountFc: number;
  depositFc: number;
  cancelledBy: 'ORGANIZER' | 'VENDOR' | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  refundDueFc: number | null;
  refundedAt: string | null;
  dispute: BookingDispute | null;
  paidDeposit: {
    id: string;
    amountFc: number;
    commissionFc: number;
    payoutAmountFc: number;
    payoutStatus: string;
    paymentMethod: string;
    payerPhoneMasked: string | null;
  } | null;
}

const FILTERS = [
  { id: 'todo', label: 'À traiter' },
  { id: 'all', label: 'Historique' },
] as const;

const PARTY = { ORGANIZER: 'l’organisateur', VENDOR: 'le prestataire' } as const;

/** Litiges marketplace et remboursements d'acompte à faire (Super Admin). */
export default function AdminMarketplaceDisputes() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('todo');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<{ items: AdminDisputeRow[]; total: number; summary: { openCount: number; refundCount: number } } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resolveRow, setResolveRow] = useState<AdminDisputeRow | null>(null);
  const [resolution, setResolution] = useState('');
  const [refundInput, setRefundInput] = useState('');
  const [refundRow, setRefundRow] = useState<AdminDisputeRow | null>(null);
  const [cancelPayout, setCancelPayout] = useState(true);
  const [busy, setBusy] = useState(false);
  const pageSize = 20;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), limit: String(pageSize), filter });
    api
      .get(`/admin/catalog/disputes?${params}`)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setError('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Impossible de charger les litiges.');
      });
    return () => {
      cancelled = true;
    };
  }, [page, filter, reload]);

  const submit = async (path: string, body: Record<string, unknown>, close: () => void) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post(path, body);
      setNotice(res.message || 'Enregistré.');
      close();
      setReload((n) => n + 1);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusy(false);
    }
  };

  const summary = data?.summary;

  return (
    <div className="space-y-4">
      {summary ? (
        <div className="grid grid-cols-2 gap-3 max-w-md">
          {[
            { label: 'Litiges ouverts', value: summary.openCount },
            { label: 'Remboursements à faire', value: summary.refundCount },
          ].map((tile) => (
            <div key={tile.label} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
              <p className="text-xs text-muted">{tile.label}</p>
              <p className="text-lg font-semibold tabular-nums text-foreground">{tile.value}</p>
            </div>
          ))}
        </div>
      ) : null}

      <p className="text-xs text-muted">
        Barème d’annulation : l’organisateur récupère 100 % de l’acompte à 30 jours ou plus, 50 % entre 7 et 29 jours, rien en dessous.
        Si le prestataire annule, tout est rendu. Le reversement au prestataire reste suspendu tant qu’un litige est ouvert ou qu’un remboursement est dû.
      </p>

      <div className={cn('inline-flex flex-wrap', SEGMENTED_TRACK)} role="radiogroup" aria-label="Filtre">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={filter === item.id}
            className={segmentedItem(filter === item.id, 'px-3 py-1.5 text-xs')}
            onClick={() => {
              setFilter(item.id);
              setPage(1);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="info">{notice}</Alert> : null}

      {!data ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          illustration="payments"
          icon={<AlertTriangle className="w-5 h-5" />}
          title={filter === 'todo' ? 'Rien à traiter' : 'Aucun litige'}
          description="Les litiges signalés et les remboursements d’acompte apparaîtront ici."
        />
      ) : (
        <ul className="space-y-3">
          {data.items.map((row) => {
            const refund = row.refundDueFc ?? 0;
            const refundPending = refund > 0 && !row.refundedAt;
            return (
              <li key={row.id} className="rounded-[var(--radius-card)] border border-border bg-surface p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{row.title}</p>
                    <p className="text-xs text-muted">
                      {row.vendorName}
                      {row.organizerName ? ` · client ${row.organizerName}` : ''} · événement le{' '}
                      {new Date(row.eventDate).toLocaleDateString('fr-FR')}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {row.dispute?.status === 'OPEN' ? <Badge variant="danger">Litige ouvert</Badge> : null}
                      {row.dispute?.status === 'RESOLVED' ? <Badge variant="default">Litige tranché</Badge> : null}
                      {row.cancelledBy ? <Badge variant="warning">Annulée par {PARTY[row.cancelledBy]}</Badge> : null}
                      {refundPending ? <Badge variant="warning">À rembourser {formatFc(refund)}</Badge> : null}
                      {refund > 0 && row.refundedAt ? <Badge variant="success">Remboursé {formatFc(refund)}</Badge> : null}
                    </div>
                  </div>
                  <div className="text-right text-xs text-muted tabular-nums">
                    <p className="text-sm font-semibold text-foreground">{formatFc(row.amountFc)}</p>
                    {row.paidDeposit ? (
                      <p>
                        acompte en ligne {formatFc(row.paidDeposit.amountFc)} · reversement {row.paidDeposit.payoutStatus}
                      </p>
                    ) : (
                      <p>acompte hors plateforme</p>
                    )}
                    {row.paidDeposit?.payerPhoneMasked ? <p>payé depuis {row.paidDeposit.payerPhoneMasked}</p> : null}
                  </div>
                </div>
                {row.dispute?.reason ? (
                  <p className="text-xs text-foreground/80 whitespace-pre-line">
                    Signalé par {row.dispute.openedBy ? PARTY[row.dispute.openedBy] : '—'} : {row.dispute.reason}
                  </p>
                ) : null}
                {row.cancelReason && row.cancelledBy ? (
                  <p className="text-xs text-muted">Motif d’annulation : {row.cancelReason}</p>
                ) : null}
                {row.dispute?.resolution ? (
                  <p className="text-xs text-foreground/80 whitespace-pre-line">Décision : {row.dispute.resolution}</p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {row.dispute?.status === 'OPEN' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setResolveRow(row);
                        setResolution('');
                        setRefundInput(row.refundDueFc != null ? String(row.refundDueFc) : '');
                      }}
                    >
                      Trancher le litige
                    </Button>
                  ) : null}
                  {refundPending && row.dispute?.status !== 'OPEN' ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setRefundRow(row);
                        setCancelPayout(row.paidDeposit?.payoutStatus === 'NONE');
                      }}
                    >
                      Marquer remboursé
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data && data.total > pageSize ? (
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} itemLabel="dossiers" />
      ) : null}

      <Modal
        open={Boolean(resolveRow)}
        onClose={() => {
          if (!busy) setResolveRow(null);
        }}
        title="Trancher le litige"
        description={resolveRow ? `« ${resolveRow.title} » · ${resolveRow.vendorName}. La décision est envoyée aux deux parties.` : undefined}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="ghost" disabled={busy} onClick={() => setResolveRow(null)}>
              Retour
            </Button>
            <Button
              loading={busy}
              disabled={resolution.trim().length < 5}
              onClick={() =>
                resolveRow &&
                void submit(
                  `/admin/catalog/disputes/${resolveRow.id}/resolve`,
                  { resolution: resolution.trim(), refundDueFc: refundInput.trim() === '' ? null : Number(refundInput) },
                  () => setResolveRow(null),
                )
              }
            >
              Enregistrer la décision
            </Button>
          </div>
        }
      >
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <label htmlFor="dispute-resolution" className="text-xs font-semibold text-foreground">
              Décision *
            </label>
            <textarea
              id="dispute-resolution"
              rows={4}
              maxLength={1000}
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary focus:border-transparent transition resize-none"
            />
          </div>
          <Input
            label={`Acompte à rembourser (FC)${resolveRow?.paidDeposit ? `, au plus ${resolveRow.paidDeposit.amountFc}` : ''}`}
            type="number"
            min={0}
            max={resolveRow?.paidDeposit?.amountFc}
            disabled={!resolveRow?.paidDeposit}
            value={refundInput}
            onChange={(e) => setRefundInput(e.target.value)}
            hint={resolveRow?.paidDeposit ? 'Laissez vide pour garder le montant actuel, 0 pour ne rien rembourser.' : 'Acompte réglé hors plateforme : rien à rembourser via EventMaster.'}
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(refundRow)}
        onClose={() => {
          if (!busy) setRefundRow(null);
        }}
        title="Marquer l’acompte remboursé"
        description={refundRow ? `Confirmez que ${formatFc(refundRow.refundDueFc ?? 0)} ont été rendus à l’organisateur.` : undefined}
        size="md"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <Button variant="ghost" disabled={busy} onClick={() => setRefundRow(null)}>
              Retour
            </Button>
            <Button
              loading={busy}
              onClick={() =>
                refundRow &&
                void submit(`/admin/catalog/disputes/${refundRow.id}/refunded`, { cancelPayout }, () => setRefundRow(null))
              }
            >
              Confirmer le remboursement
            </Button>
          </div>
        }
      >
        {refundRow?.paidDeposit?.payoutStatus === 'NONE' ? (
          <label className="flex items-start gap-2.5 py-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-primary"
              checked={cancelPayout}
              onChange={(e) => setCancelPayout(e.target.checked)}
            />
            <span>
              <span className="block font-semibold text-foreground">Annuler le reversement au prestataire</span>
              <span className="block text-muted">
                Le reversement de {formatFc(refundRow.paidDeposit.payoutAmountFc)} n’est pas encore parti. Décochez pour le laisser partir quand même.
              </span>
            </span>
          </label>
        ) : (
          <p className="py-2 text-xs text-muted">
            Le reversement au prestataire est déjà parti : récupérez la somme auprès de lui si nécessaire.
          </p>
        )}
      </Modal>
    </div>
  );
}
