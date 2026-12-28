'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AlertTriangle, Minus, Plus, Ruler, Trash2, Undo2 } from '@/components/icons';
import ImportedObjectGlyph from '@/components/room/ImportedObjectGlyph';
import ImportedPlanPicker, { type ImportedSpot } from '@/components/room/ImportedPlanPicker';
import ImportedSeatingReview from '@/components/room/ImportedSeatingReview';
import ImportedSpacePlacement from '@/components/room/ImportedSpacePlacement';
import { seatingTotal, type RoomPlanSeatingBlock } from '@/lib/roomImportedSeating';
import RoomPlanTopView from '@/components/RoomPlanTopView';
import { Button, Input, Modal } from '@/components/ui';
import { cn } from '@/lib/cn';
import { canJoinSpace, nextRoomName, type SpacePlacement } from '@/lib/roomBuildingImport';
import { canTurnImported, importedSide } from '@/lib/roomImportOrientation';
import { previewRoomPlanDraft, type RoomPlanVisionDraft, type RoomPlanVisionItem } from '@/lib/roomPlanAi';
import { createBlueprintFixture, type RoomLayoutBlueprint } from '@/lib/roomLayoutUtils';
import {
  ROOM_CEILING_MAX_M,
  ROOM_CEILING_MIN_M,
  ROOM_SIZE_MAX_M,
  ROOM_SIZE_MIN_M,
  applyRoomVideoEdits,
  isRoomStructure,
  parseMeters,
  roomVideoFindings,
  roomVideoSizeSource,
  type RoomVideoEdits,
} from '@/lib/roomVideoImport';

/** Noms courts, pour les rares objets que l’IA n’a pas nommés. */
const KIND_NAMES: Partial<Record<RoomPlanVisionItem['kind'], string>> = {
  table: 'Table', row: 'Rangée', chair: 'Chaise', zone: 'Zone', coffeeTable: 'Table basse', loungeSofa: 'Canapé',
  door: 'Porte', entrance: 'Entrée', column: 'Colonne', stairs: 'Escalier', balcony: 'Balcon', partition: 'Cloison',
  chandelier: 'Luminaire', bar: 'Bar', buffet: 'Buffet', screen: 'Écran', stage: 'Scène', flower: 'Plante', carpet: 'Tapis',
};

/** Sols et tapis : ils couvrent tout le plan et cacheraient les objets posés dessus. */
const FLOOR_KINDS = new Set<RoomPlanVisionItem['kind']>(['zone', 'carpet', 'aisle', 'corridor', 'perimeter', 'decal', 'chandelier', 'stringLight']);

const ROUND_BUTTON = 'w-11 h-11 shrink-0 rounded-full border border-border flex items-center justify-center text-foreground hover:bg-surface-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50';

const numbersOf = (ids: string[], prefix: 'i' | 'c') => ids.filter((id) => id.startsWith(prefix)).map((id) => Number(id.slice(1)));
const turnsOf = (turns: Record<string, number>, prefix: 'i' | 'c') => Object.fromEntries(
  Object.entries(turns).filter(([id, count]) => id.startsWith(prefix) && count > 0).map(([id, count]) => [Number(id.slice(1)), count]),
);
/** Image expirée ou hors ligne : rien plutôt qu’une icône cassée. */
const hideBroken = (event: React.SyntheticEvent<HTMLImageElement>) => { event.currentTarget.style.display = 'none'; };

const inMeters = (value: number | undefined) => (value == null ? '' : String(Math.round(value * 100) / 100).replace('.', ','));

function ViewChoice({ emptyRoom, onChange }: { emptyRoom: boolean; onChange: (next: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="Ce qui est gardé" className="grid grid-cols-2 gap-1 p-1 rounded-[var(--radius-card)] bg-surface-muted border border-border">
      {[{ value: false, label: 'Salle et mobilier' }, { value: true, label: 'Salle vide' }].map((option) => (
        <button
          key={option.label}
          type="button"
          role="radio"
          aria-checked={emptyRoom === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 px-3 rounded-[var(--radius-button)] text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
            emptyRoom === option.value ? 'bg-surface shadow-[var(--shadow-soft)] text-foreground' : 'text-muted hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * « Ce que l’IA a vu » : la taille mesurée et chaque type d’objet, face aux images de la vidéo.
 * La personne corrige la taille ou retire un objet en un geste, sans relancer (ni repayer) la lecture.
 */
export default function RoomVideoReviewModal({
  draft,
  roomType,
  reopened = false,
  base,
  placement: startPlacement = null,
  pending = false,
  onClose,
  onApply,
}: {
  draft: RoomPlanVisionDraft;
  roomType: RoomLayoutBlueprint['roomType'];
  /** Rouvert depuis l’éditeur : le plan a pu être modifié à la main depuis l’import. */
  reopened?: boolean;
  /** Plan d’avant l’import : on peut y ajouter l’espace filmé comme une salle de plus. */
  base?: RoomLayoutBlueprint;
  placement?: SpacePlacement | null;
  /** Rien n’est encore posé sur le plan : la salle attend sa place dans le bâtiment. */
  pending?: boolean;
  onClose: () => void;
  onApply: (edited: RoomPlanVisionDraft, placement: SpacePlacement | null) => void;
}) {
  const { room } = draft;
  const onlyRoom = draft.scope === 'architecture';
  const [width, setWidth] = useState(inMeters(draft.canvas.widthM));
  const [length, setLength] = useState(inMeters(draft.canvas.heightM));
  const [ceiling, setCeiling] = useState(inMeters(room?.ceilingM));
  const [emptyRoom, setEmptyRoom] = useState(false);
  /** Objets retirés : « i3 » pour le quatrième du plan, « c0 » pour le premier hors catalogue. */
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [turns, setTurns] = useState<Record<string, number>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<SpacePlacement | null>(startPlacement);
  const [blocks, setBlocks] = useState<RoomPlanSeatingBlock[]>(draft.seating ?? []);
  const startSeats = draft.venue?.capacity ?? seatingTotal(draft.seating);
  const [seats, setSeats] = useState(startSeats ? String(startSeats) : '');
  const capacity = /^\s*[\d\s]+$/.test(seats) ? Math.min(200_000, Number(seats.replace(/\s/g, ''))) : undefined;
  /** Un rang ajouté ajoute ses places au total : sinon la capacité annoncée annulerait la correction. */
  const recount = (next: RoomPlanSeatingBlock[]) => {
    const before = seatingTotal(blocks);
    if (before > 0 && capacity) setSeats(String(Math.max(1, Math.round((capacity * seatingTotal(next)) / before))));
    setBlocks(next);
  };

  const findings = useMemo(() => roomVideoFindings(draft, (item) => KIND_NAMES[item.kind] ?? 'Élément'), [draft]);
  const shown = emptyRoom ? findings.filter((finding) => finding.structure) : findings;

  const edits: RoomVideoEdits = {
    widthM: parseMeters(width, ROOM_SIZE_MIN_M, ROOM_SIZE_MAX_M),
    lengthM: parseMeters(length, ROOM_SIZE_MIN_M, ROOM_SIZE_MAX_M),
    ceilingM: parseMeters(ceiling, ROOM_CEILING_MIN_M, ROOM_CEILING_MAX_M),
    emptyRoom,
    ...(blocks.length && blocks !== draft.seating && JSON.stringify(blocks) !== JSON.stringify(draft.seating) ? { seating: blocks } : {}),
    ...(blocks.length && capacity && capacity !== startSeats ? { capacity } : {}),
    removedItems: numbersOf([...removed], 'i'),
    removedCustom: numbersOf([...removed], 'c'),
    turns: turnsOf(turns, 'i'),
    customTurns: turnsOf(turns, 'c'),
  };
  const edited = applyRoomVideoEdits(draft, edits);
  // Même plan sans les retraits : les numéros des objets restent ceux de la lecture.
  const whole = applyRoomVideoEdits(draft, { ...edits, emptyRoom: false, removedItems: [], removedCustom: [] });
  const spots: ImportedSpot[] = blocks.length ? [] : [
    ...whole.items.flatMap((item, index): ImportedSpot[] => {
      if (removed.has(`i${index}`) || item.w == null || item.h == null || FLOOR_KINDS.has(item.kind) || (emptyRoom && !isRoomStructure(item))) return [];
      const centered = item.anchor === 'center';
      return [{
        id: `i${index}`,
        name: item.label || (KIND_NAMES[item.kind] ?? 'Élément'),
        box: { x: centered ? item.x - item.w / 2 : item.x, y: centered ? item.y - item.h / 2 : item.y, w: item.w, h: item.h },
        side: canTurnImported(item) ? importedSide(item, whole.canvas, whole.items, whole.outline) : undefined,
        canTurn: canTurnImported(item),
      }];
    }),
    ...(emptyRoom ? [] : whole.customObjects ?? []).flatMap((object, index): ImportedSpot[] => {
      if (removed.has(`c${index}`)) return [];
      const w = object.w ?? (object.widthM / whole.canvas.widthM) * 100;
      const h = object.h ?? (object.depthM / whole.canvas.heightM) * 100;
      // Tourné d’un quart, l’emprise au sol est couchée dans l’autre sens.
      const aside = Math.round((object.rotation ?? 0) / 90) % 2 !== 0;
      const wide = aside ? (h * whole.canvas.heightM) / whole.canvas.widthM : w;
      const deep = aside ? (w * whole.canvas.widthM) / whole.canvas.heightM : h;
      return [{
        id: `c${index}`,
        name: object.name,
        box: { x: object.x + (w - wide) / 2, y: object.y + (h - deep) / 2, w: wide, h: deep },
        canTurn: true,
      }];
    }),
  ];
  const toggle = (id: string, out: boolean) => {
    setRemoved((prev) => {
      const next = new Set(prev);
      if (out) next.add(id);
      else next.delete(id);
      return next;
    });
    if (out && picked === id) setPicked(null);
  };
  const planBase = previewRoomPlanDraft(edited, roomType).blueprint;
  // Un stade ou un théâtre se lit d’un seul tenant : pas de salle à poser à côté.
  const joinable = base && !blocks.length && canJoinSpace(base) ? base : null;
  // Objets découpés dans la vidéo : créés dans l’éditeur, seule leur emprise est montrée ici.
  const plan: RoomLayoutBlueprint = edited.customObjects?.length
    ? {
        ...planBase,
        fixtures: [...planBase.fixtures, ...edited.customObjects.map((object, index) => ({
          ...createBlueprintFixture('customElement'),
          id: `video-object-${index}`,
          label: object.name,
          x: object.x,
          y: object.y,
          w: object.w ?? (object.widthM / edited.canvas.widthM) * 100,
          h: object.h ?? (object.depthM / edited.canvas.heightM) * 100,
          rotation: object.rotation,
        }))],
      }
    : planBase;
  const changed = pending || (joinable != null && JSON.stringify(placement) !== JSON.stringify(startPlacement))
    || emptyRoom
    || Boolean(edits.seating) || edits.capacity != null
    || removed.size > 0
    || Object.values(turns).some((count) => count % 4 !== 0)
    || edited.canvas.widthM !== draft.canvas.widthM
    || edited.canvas.heightM !== draft.canvas.heightM
    || (edits.ceilingM ?? room?.ceilingM) !== room?.ceilingM;
  const unsure = !room || (blocks.length > 0 && Boolean(draft.venue?.exteriorOnly)) || room.sizeSource === 'estimated' || room.sizeConfidence < 0.5;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={draft.source === 'video' ? 'Ce que l’IA a vu dans la vidéo' : 'Ce que l’IA a compté sur la photo'}
      description={pending
        ? 'Vérifiez la salle filmée, puis choisissez sa place : votre plan ne change pas avant votre accord.'
        : reopened
        ? 'Appliquer une correction repart du plan importé : vos changements faits à la main depuis seront remplacés (Ctrl+Z les rétablit).'
        : `Corrigez la taille ou les ${blocks.length ? 'rangs' : 'objets'} : le plan se met à jour sans utiliser de jetons.`}
      footer={(
        <div className="flex w-full justify-end gap-2">
          {changed ? (
            <>
              <Button type="button" variant="secondary" className="min-h-11" onClick={onClose}>Annuler</Button>
              <Button type="button" className="min-h-11 flex-1 sm:flex-none" onClick={() => onApply(edited, joinable && placement ? { ...placement, name: placement.name.trim() || nextRoomName(joinable, room?.use) } : null)}>
                {joinable && placement ? 'Ajouter au bâtiment' : pending ? 'Remplacer le plan' : 'Appliquer les corrections'}
              </Button>
            </>
          ) : (
            <Button type="button" className="min-h-11 flex-1 sm:flex-none" onClick={onClose}>
              {reopened ? 'Fermer' : 'Le plan est bon'}
            </Button>
          )}
        </div>
      )}
    >
      {/* Focus sur le panneau, pas sur un champ : au téléphone, le clavier cacherait le plan. */}
      <div data-modal-initial-focus tabIndex={-1} className="grid scroll-mt-6 grid-cols-1 gap-4 outline-none! lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div ref={planRef} className="min-w-0 scroll-mt-4 space-y-3 lg:sticky lg:top-0 lg:self-start">
          {blocks.length ? (
            <div className="rounded-[var(--radius-card)] border border-border bg-surface-muted/50 p-2">
              <div className="mx-auto max-h-[38dvh] lg:max-h-[52dvh]" style={{ aspectRatio: `${plan.canvas.widthM} / ${plan.canvas.heightM}`, maxWidth: '100%' }}>
                <RoomPlanTopView blueprint={plan} showLabels={false} className="h-full w-full" />
              </div>
            </div>
          ) : (
            <ImportedPlanPicker
              plan={plan}
              spots={spots}
              picked={picked}
              onPick={setPicked}
              onTurn={(id) => setTurns((prev) => ({ ...prev, [id]: ((prev[id] ?? 0) + 1) % 4 }))}
              onRemove={(id) => toggle(id, true)}
            />
          )}
          <p className="text-xs text-muted tabular-nums" role="status" aria-live="polite">
            {inMeters(plan.canvas.widthM)} × {inMeters(plan.canvas.heightM)} m
            {blocks.length
              ? ` · ${(plan.metadata.totalSeats ?? 0).toLocaleString('fr-FR')} places`
              : ` · ${inMeters(Math.round(plan.canvas.widthM * plan.canvas.heightM))} m²`}
            {` · ${edited.items.length + (edited.customObjects?.length ?? 0)} éléments`}
          </p>
          {draft.frameUrls?.length ? (
            <div className="space-y-2">
              {frame ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={frame} alt="Image de la vidéo agrandie" className="w-full max-h-72 object-contain rounded-[var(--radius-button)] border border-border bg-black" />
              ) : null}
              <ul className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Images lues par l’IA">
                {draft.frameUrls.map((url, index) => (
                  <li key={url} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={frame === url}
                      aria-label={`Agrandir l’image ${index + 1}`}
                      onClick={() => setFrame(frame === url ? null : url)}
                      className={cn(
                        'block rounded-md border-2 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                        frame === url ? 'border-primary' : 'border-transparent',
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" loading="lazy" onError={(event) => { event.currentTarget.closest('li')!.hidden = true; }} className="h-16 w-12 object-cover bg-black" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          {joinable ? (
            <ImportedSpacePlacement base={joinable} space={plan} defaultName={nextRoomName(joinable, room?.use)} value={placement} onChange={setPlacement} />
          ) : null}

          <section className="space-y-2" aria-labelledby="room-video-size">
            <h3 id="room-video-size" className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Ruler className="w-4 h-4 text-primary-solid" aria-hidden />
              Taille de la salle
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <Input label="Largeur (m)" inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
              <Input label="Longueur (m)" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} />
              <Input label="Plafond (m)" inputMode="decimal" value={ceiling} placeholder="3" onChange={(e) => setCeiling(e.target.value)} />
            </div>
            <p className={cn('text-xs leading-relaxed', unsure ? 'text-amber-800 dark:text-amber-300 font-medium' : 'text-muted')}>
              {roomVideoSizeSource(room)}
              {room?.partial ? ' Une partie de la salle n’a pas été filmée.' : ''}
              {' '}Les meubles gardent leur vraie taille quand vous la changez.
              {plan.canvas.widthM - edited.canvas.widthM > 0.5 || plan.canvas.heightM - edited.canvas.heightM > 0.5
                ? ` Le plan passe à ${inMeters(plan.canvas.widthM)} × ${inMeters(plan.canvas.heightM)} m pour loger tous les rangs et leurs passages.`
                : ''}
            </p>
          </section>

          {blocks.length ? (
            <ImportedSeatingReview venue={draft.venue} blocks={blocks} capacity={seats} onBlocks={recount} onCapacity={setSeats} />
          ) : null}

          {onlyRoom ? null : <ViewChoice emptyRoom={emptyRoom} onChange={setEmptyRoom} />}

          <section className="space-y-2" aria-labelledby="room-video-items">
            <h3 id="room-video-items" className="text-sm font-semibold text-foreground">
              {emptyRoom || onlyRoom ? 'Éléments du bâtiment' : 'Objets repérés'}
            </h3>
            {shown.length === 0 ? (
              <p className="text-xs text-muted">Aucun élément repéré en dehors des murs.</p>
            ) : (
              <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border">
                {shown.map((finding) => {
                  const ids = finding.members.map((index) => `${finding.custom ? 'c' : 'i'}${index}`);
                  const left = ids.filter((id) => !removed.has(id));
                  const active = picked != null && ids.includes(picked);
                  const first = finding.custom ? undefined : whole.items[finding.members[0]];
                  return (
                    <li key={finding.key} className={cn('flex items-center gap-2 pr-2 transition-colors', active && 'bg-primary/8', left.length === 0 && 'opacity-60')}>
                      <button
                        type="button"
                        aria-pressed={active}
                        disabled={left.length === 0 || !spots.some((spot) => spot.id === left[0])}
                        aria-label={`Montrer « ${finding.name} » sur le plan`}
                        onClick={() => {
                          setPicked(active ? null : left[0]);
                          if (finding.frameUrl) setFrame(active ? null : finding.frameUrl);
                          // Au téléphone le plan est au-dessus de la liste : on y remonte pour voir l’objet.
                          if (!active) planRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                        }}
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-[var(--radius-card)] py-2 pl-2.5 text-left enabled:hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
                      >
                        {first ? <ImportedObjectGlyph item={first} canvas={whole.canvas} /> : (
                          <span className="h-12 w-12 shrink-0 overflow-hidden rounded-[var(--radius-button)] border border-border bg-surface-muted" aria-hidden>
                            {finding.frameUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={finding.frameUrl} alt="" loading="lazy" onError={hideBroken} className="h-full w-full object-cover" />
                            ) : null}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className={cn('block text-sm font-semibold text-foreground truncate', left.length === 0 && 'line-through')}>{finding.name}</span>
                          {finding.doubt ? (
                            <span className="flex items-center gap-1 text-xs text-amber-800 dark:text-amber-300">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                              <span className="truncate">À vérifier : {finding.doubt}</span>
                            </span>
                          ) : null}
                        </span>
                      </button>
                      {ids.length === 1 ? (
                        <button
                          type="button"
                          onClick={() => toggle(ids[0], left.length > 0)}
                          aria-label={left.length ? `Retirer « ${finding.name} »` : `Remettre « ${finding.name} »`}
                          className={ROUND_BUTTON}
                        >
                          {left.length ? <Trash2 className="w-4 h-4" aria-hidden /> : <Undo2 className="w-4 h-4" aria-hidden />}
                        </button>
                      ) : (
                        <span className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Retirer un élément « ${finding.name} »`}
                            disabled={left.length === 0}
                            onClick={() => toggle(left[left.length - 1], true)}
                            className={ROUND_BUTTON}
                          >
                            <Minus className="w-4 h-4" aria-hidden />
                          </button>
                          <span className="w-7 text-center text-sm font-semibold tabular-nums" aria-live="polite">{left.length}</span>
                          <button
                            type="button"
                            aria-label={`Remettre un élément « ${finding.name} »`}
                            disabled={left.length === ids.length}
                            onClick={() => toggle(ids.find((id) => removed.has(id))!, false)}
                            className={ROUND_BUTTON}
                          >
                            <Plus className="w-4 h-4" aria-hidden />
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Modal>
  );
}
