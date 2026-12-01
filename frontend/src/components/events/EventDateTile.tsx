'use client';

import React from 'react';
import AlternatingTile from '@/components/events/AlternatingTile';
import { eventImages } from '@/lib/eventConfig';

/** Pastille de l’en-tête d’un événement : elle alterne entre la date et la photo de l’événement. */
export default function EventDateTile({
  date,
  photos,
  kind,
}: {
  date: string;
  photos?: unknown;
  kind?: string | null;
}) {
  const day = new Date(date).toLocaleDateString('fr-FR', { day: 'numeric' });
  const month = new Date(date).toLocaleDateString('fr-FR', { month: 'short' });
  return (
    <AlternatingTile
      className="h-[84px] w-[84px] shrink-0 rounded-[20px] sm:h-24 sm:w-24"
      frontClassName="em-header-wash flex flex-col items-center justify-center"
      frontLabel={`${day} ${month}`}
      images={eventImages(photos, kind)}
      front={
        <>
          <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-foreground sm:text-[32px]">
            {day}
          </span>
          <span className="mt-1 text-xs font-medium text-muted">{month}</span>
        </>
      }
    />
  );
}
