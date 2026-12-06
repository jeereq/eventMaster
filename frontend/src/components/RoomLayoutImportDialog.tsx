'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Alert, Button, Modal } from '@/components/ui';
import RoomLayoutChoiceList from '@/components/RoomLayoutChoiceList';
import { cn } from '@/lib/cn';
import { ensureBlueprintDefaults, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import { initialEventLayoutId } from '@/lib/eventRoomLayoutChoice';
import { useEventRoomLayouts } from '@/lib/useEventRoomLayouts';

const RoomLayoutPreview = dynamic(() => import('@/components/RoomLayoutPreview'), {
  ssr: false,
  loading: () => <div className="h-56 rounded-xl bg-surface-muted animate-pulse" aria-hidden />,
});

export interface RoomLayoutImportChoice {
  layoutId: string;
  layoutName: string;
  /** Garder les invités déjà placés sur les tables qui existent dans la disposition choisie. */
  preserveAssignments: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  roomId: string | null;
  eventId: string | null;
  roomName?: string | null;
  /** Disposition déjà importée dans l'événement. */
  currentLayoutId?: string | null;
  /** L'événement a déjà un plan de tables. */
  hasTables: boolean;
  importing?: boolean;
  onConfirm: (choice: RoomLayoutImportChoice) => void | Promise<void>;
}

/** Choix de la disposition de la salle à importer dans le plan d'un événement. */
export default function RoomLayoutImportDialog({
  open,
  onClose,
  roomId,
  eventId,
  roomName,
  currentLayoutId,
  hasTables,
  importing,
  onConfirm,
}: Props) {
  const { options, loading, error, loadBlueprint } = useEventRoomLayouts(roomId, eventId, open);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [preserve, setPreserve] = useState(true);
  const [fetched, setFetched] = useState<{ id: string; blueprint?: RoomLayoutBlueprint; error?: string } | null>(null);

  const selectedId = pickedId && options.some((o) => o.id === pickedId)
    ? pickedId
    : options.length ? initialEventLayoutId(options, currentLayoutId) : '';
  const selected = useMemo(() => options.find((o) => o.id === selectedId) ?? null, [options, selectedId]);
  // Vignettes : plans des dispositions sans image (dont la principale, qui n'en a jamais), chargés à part
  // car le plan de l'événement peut venir d'une autre disposition.
  const [thumbs, setThumbs] = useState<Record<string, RoomLayoutBlueprint>>({});
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    for (const option of options.filter((o) => !o.thumbnailUrl).slice(0, 8)) {
      loadBlueprint(option.id)
        .then((bp) => {
          if (!cancelled) setThumbs((prev) => ({ ...prev, [option.id]: ensureBlueprintDefaults(bp) }));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [open, options, loadBlueprint]);

  useEffect(() => {
    if (!open || !selected) return;
    let cancelled = false;
    loadBlueprint(selected.id)
      .then((bp) => {
        if (!cancelled) setFetched({ id: selected.id, blueprint: ensureBlueprintDefaults(bp) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setFetched({ id: selected.id, error: err instanceof Error && err.message ? err.message : 'Aperçu indisponible.' });
      });
    return () => {
      cancelled = true;
    };
  }, [open, selected, loadBlueprint]);

  const fetchedForSelected = fetched && selected && fetched.id === selected.id ? fetched : null;
  const preview = fetchedForSelected?.blueprint
    ? { id: fetchedForSelected.id, blueprint: fetchedForSelected.blueprint }
    : null;
  const previewError = fetchedForSelected?.error ?? null;
  const switching = Boolean(hasTables && currentLayoutId && selected && selected.id !== currentLayoutId);

  return (
    <Modal
      open={open}
      onClose={() => !importing && onClose()}
      title="Choisir l’agencement à importer"
      description={
        roomName
          ? `Le plan de l’événement reprendra la disposition choisie de « ${roomName} » : tables, rangées, scène et décor.`
          : 'Le plan de l’événement reprendra la disposition choisie : tables, rangées, scène et décor.'
      }
      size="xl"
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Button type="button" variant="ghost" onClick={onClose} disabled={importing}>
            Annuler
          </Button>
          <Button
            type="button"
            loading={importing}
            disabled={!selected || importing}
            onClick={() =>
              selected &&
              onConfirm({ layoutId: selected.id, layoutName: selected.name, preserveAssignments: !hasTables || preserve })
            }
          >
            {selected ? `Importer « ${selected.name} »` : 'Importer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {!loading && !error && options.length === 0 ? (
          <Alert variant="info">Cette salle n’a encore aucune disposition. Dessinez-la dans Salles pour l’importer ici.</Alert>
        ) : null}

        <RoomLayoutChoiceList
          options={options}
          value={selectedId}
          onChange={setPickedId}
          blueprints={thumbs}
          loading={loading}
          currentId={hasTables ? currentLayoutId : null}
        />

        {selected ? (
          <div className="mx-auto w-full max-w-md overflow-hidden rounded-xl border border-border bg-surface-muted">
            {previewError ? (
              <p className="p-6 text-center text-xs text-muted">{previewError}</p>
            ) : preview ? (
              <RoomLayoutPreview
                key={preview.id}
                blueprint={preview.blueprint}
                quality="standard"
                showMeta={false}
                force2d
                className="[&_.em-floor-canvas]:rounded-none"
              />
            ) : (
              <div className="h-56 animate-pulse bg-surface-muted" aria-hidden />
            )}
          </div>
        ) : null}

        {hasTables ? (
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-muted">Le plan de l’événement a déjà des tables</legend>
            {[
              {
                value: true,
                label: 'Garder les places déjà assignées',
                hint: switching
                  ? 'Les invités restent à leur table si elle existe dans cette disposition ; les autres seront à replacer.'
                  : 'Les tables sont mises à jour, les invités gardent leur place.',
              },
              {
                value: false,
                label: 'Repartir d’un plan vide',
                hint: 'Toutes les assignations de sièges seront retirées.',
              },
            ].map((choice) => (
              <label
                key={String(choice.value)}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5',
                  preserve === choice.value ? 'border-primary bg-primary/5' : 'border-border bg-surface hover:bg-surface-muted',
                )}
              >
                <input
                  type="radio"
                  name="layout-import-mode"
                  className="mt-0.5 accent-[var(--color-primary)]"
                  checked={preserve === choice.value}
                  onChange={() => setPreserve(choice.value)}
                />
                <span>
                  <span className={cn('block text-sm font-semibold', choice.value ? 'text-foreground' : 'text-rose-700 dark:text-rose-400')}>
                    {choice.label}
                  </span>
                  <span className="block text-xs text-muted">{choice.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
      </div>
    </Modal>
  );
}
