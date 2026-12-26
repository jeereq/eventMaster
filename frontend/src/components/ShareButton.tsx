'use client';

import React, { useState } from 'react';
import { Check, Share2 } from '@/components/icons';
import { cn } from '@/lib/cn';
import { canonicalShareUrl, shareOrCopy } from '@/lib/share';

export default function ShareButton({
  title,
  text,
  url,
  label = 'Partager',
  variant = 'icon',
  className,
  copyText = false,
  copiedLabel = 'Lien copié',
  showLabel = false,
  caption: iconCaption,
}: {
  title: string;
  text?: string;
  url?: string;
  label?: string;
  /** Sans partage natif : copie le texte (ex. la liste des séances) avec le lien. */
  copyText?: boolean;
  copiedLabel?: string;
  /** Libellé visible aussi sur téléphone (variante button). */
  showLabel?: boolean;
  /** Nom court affiché avec l'icône (variante icon). */
  caption?: string;
  variant?: 'icon' | 'button' | 'fab';
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const onShare = async () => {
    try {
      const result = await shareOrCopy({
        title,
        text,
        url: url || canonicalShareUrl(),
        copyText,
      });
      if (result === 'copied') {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* ignore */
    }
  };

  const icon = copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />;
  const caption = copied ? copiedLabel : label;
  const copiedClass = 'bg-primary-solid text-primary-foreground border-primary-solid';

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={() => void onShare()}
        className={cn(
          'inline-flex min-h-11 items-center justify-center gap-1.5 px-3 rounded-[var(--radius-button)] text-xs font-semibold border transition',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
          copied
            ? copiedClass
            : 'border-border bg-surface text-foreground hover:bg-surface-muted',
          className,
        )}
        aria-label={caption}
      >
        {icon}
        <span className={showLabel ? 'inline' : 'hidden sm:inline'}>{caption}</span>
      </button>
    );
  }

  if (variant === 'fab') {
    return (
      <button
        type="button"
        onClick={() => void onShare()}
        className={cn(
          'relative h-11 w-11 shrink-0 rounded-[var(--radius-button)] border shadow-lg inline-flex items-center justify-center transition',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
          copied
            ? copiedClass
            : 'bg-surface/90 text-foreground border-white/25 dark:border-white/10',
          className,
        )}
        aria-label={caption}
        title={caption}
      >
        {icon}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void onShare()}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-button)] border shadow-sm transition',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        copied
          ? copiedClass
          : 'bg-surface border-border text-muted hover:text-foreground',
        className,
      )}
      aria-label={caption}
      title={caption}
    >
      {icon}
      {iconCaption ? <span>{copied ? 'Copié' : iconCaption}</span> : null}
    </button>
  );
}
