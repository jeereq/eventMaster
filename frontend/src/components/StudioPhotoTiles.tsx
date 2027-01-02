'use client';

import React, { useState } from 'react';
import { ImagePlus, X } from '@/components/icons';
import { cn } from '@/lib/cn';

/** Vignettes des studios publics : même format que les modèles, pour tenir sur une seule rangée. */
export const STUDIO_TILE = 'h-28 w-20 shrink-0 overflow-hidden rounded-[6px] border-[1.5px]';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export function StudioAddPhotoTile({
  label,
  onPick,
  onDropFiles,
  disabled,
}: {
  label: string;
  onPick: () => void;
  onDropFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const dropped = Array.from(event.dataTransfer.files || []);
        if (dropped.length) onDropFiles(dropped);
      }}
      className={cn(
        STUDIO_TILE,
        'flex flex-col items-center justify-center gap-2 bg-background px-1.5 text-center text-[13px] font-semibold leading-tight text-foreground transition-colors touch-manipulation disabled:opacity-60',
        dragging ? 'border-primary-solid' : 'border-border hover:border-primary/50',
        FOCUS,
      )}
    >
      <ImagePlus className="h-5 w-5 text-primary-solid dark:text-primary" aria-hidden />
      {label}
    </button>
  );
}

export function StudioPhotoTile({
  url,
  alt,
  onRemove,
  removeLabel,
  disabled,
  children,
}: {
  url: string;
  alt: string;
  onRemove: () => void;
  removeLabel: string;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="w-20 shrink-0">
      <div className={cn(STUDIO_TILE, 'relative border-primary-solid')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt} className="h-full w-full object-cover" />
        <button
          type="button"
          disabled={disabled}
          onClick={onRemove}
          aria-label={removeLabel}
          className={cn('absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1 touch-manipulation', FOCUS)}
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background">
            <X className="h-3.5 w-3.5" aria-hidden />
          </span>
        </button>
      </div>
      {children}
    </div>
  );
}
