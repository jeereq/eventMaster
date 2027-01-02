'use client';

import Image from 'next/image';
import { Check } from '@/components/icons';
import { cn } from '@/lib/cn';
import { LISTING_EVENT_TYPES, type ListingEventTypeId } from '@/lib/listingDetails';

/** Photo de chaque type de fête : celles de l’accueil, cadrées pour une carte en hauteur. */
const EVENT_PHOTOS: Record<ListingEventTypeId, { src: string; position?: string }> = {
  wedding: { src: '/images/landing/card-media-souvenirs.jpg', position: '55% 30%' },
  birthday: { src: '/images/site/photo-anniversaire.jpg' },
  corporate: { src: '/images/site/equipe.jpg', position: '96% 50%' },
  gala: { src: '/images/site/photo-table-reception.jpg' },
  religious: { src: '/images/site/photo-cortege-entree.jpg', position: '60% 40%' },
  private: { src: '/images/site/hero-reception-soiree.webp', position: '62% 50%' },
  shooting: { src: '/images/site/card-trouver-lieu-talent.jpg', position: '40% 30%' },
};

function EventPhoto({ type, sizes }: { type: ListingEventTypeId; sizes: string }) {
  const photo = EVENT_PHOTOS[type];
  return (
    <Image
      src={photo.src}
      alt=""
      fill
      sizes={sizes}
      loading="eager"
      className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
      style={photo.position ? { objectPosition: photo.position } : undefined}
    />
  );
}

/** Choix du type de fête, en cartes photo comme les rayons de l’accueil. */
export function StudioEventTiles({
  value,
  onChange,
  name,
  labelledBy,
}: {
  value: ListingEventTypeId;
  onChange: (next: ListingEventTypeId) => void;
  name: string;
  labelledBy: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-7"
    >
      {LISTING_EVENT_TYPES.map((item) => {
        const selected = item.id === value;
        return (
          <label
            key={item.id}
            className={cn(
              'group relative flex h-[112px] cursor-pointer items-end overflow-hidden rounded-[8px] bg-[#012b24] p-3 text-[#fff] touch-manipulation sm:h-[180px] sm:p-3.5 lg:h-[260px] max-sm:last:col-span-2',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-primary-solid dark:has-[:focus-visible]:outline-primary',
              selected && 'ring-[3px] ring-primary-solid ring-offset-2 ring-offset-background dark:ring-primary',
            )}
          >
            <input
              type="radio"
              name={name}
              value={item.id}
              checked={selected}
              onChange={() => onChange(item.id)}
              className="sr-only"
            />
            <EventPhoto type={item.id} sizes="(min-width: 1024px) 170px, (min-width: 640px) 25vw, 50vw" />
            <span
              aria-hidden
              className="absolute inset-0 bg-[linear-gradient(to_top,rgba(1,28,23,0.92)_8%,rgba(1,28,23,0.5)_38%,rgba(1,28,23,0)_72%)]"
            />
            <span className="relative text-[16px] font-semibold leading-tight tracking-[-0.01em] sm:text-[17px]">
              {item.label}
            </span>
            {selected ? (
              <span
                aria-hidden
                className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-[5px] bg-primary-solid text-[#fff]"
              >
                <Check className="h-4 w-4" />
              </span>
            ) : null}
          </label>
        );
      })}
    </div>
  );
}

/** Photo de la fête choisie, avec ce qui est déjà rempli posé dessus. */
export function StudioBriefPhoto({
  type,
  title,
  rows,
}: {
  type: ListingEventTypeId;
  title: string;
  rows: Array<{ label: string; value?: string }>;
}) {
  return (
    <div className="group sticky top-24 flex h-full max-h-[600px] min-h-[420px] items-end overflow-hidden rounded-l-[8px] rounded-br-[56px] bg-[#012b24] p-5">
      <span className="absolute inset-0">
        <EventPhoto type={type} sizes="340px" />
      </span>
      <div className="relative w-full rounded-[8px] bg-surface p-[18px]">
        <p className="font-display text-xl text-foreground">{title}</p>
        {rows.length > 0 ? (
          <dl className="mt-2 text-sm">
            {rows.map((row) => (
              <div key={row.label} className="flex justify-between gap-3 border-t border-border py-2 last:pb-0">
                <dt className="text-muted">{row.label}</dt>
                <dd className="text-right font-semibold text-foreground tabular-nums">{row.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </div>
  );
}

/** La même chose sur une ligne, pour le téléphone. */
export function StudioBriefLine({ type, text }: { type: ListingEventTypeId; text: string }) {
  return (
    <p className="flex items-center gap-3 text-sm text-foreground">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-[6px] bg-[#012b24]">
        <EventPhoto type={type} sizes="48px" />
      </span>
      {text}
    </p>
  );
}
