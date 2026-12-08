'use client';

import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui';
import { Coins, Info, Send, XCircle } from '@/components/icons';
import { cn } from '@/lib/cn';
import type { MarketplaceInquiryThreadMessage } from '@/lib/marketplace';

export { mergeConversationMessages } from '@/lib/marketplaceConversation';

/**
 * Discussion devis / réservation, commune aux deux écrans (Devis et Réservations) :
 * bulles, séparateurs de jour, devis et étapes de réservation mis en forme, saisie rapide.
 */

export const CONVERSATION_MAX_CHARS = 2000;

function dayLabel(date: Date): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(date, today)) return 'Aujourd’hui';
  if (same(date, yesterday)) return 'Hier';
  return date.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}),
  });
}

function timeLabel(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function ConversationMessageList({
  messages,
  viewerSide,
  clientName,
  vendorName,
  loading,
  intro,
  emptyHint,
  className,
}: {
  messages: MarketplaceInquiryThreadMessage[];
  /** Côté de la personne qui lit : ses messages sont à droite. */
  viewerSide: 'CLIENT' | 'VENDOR';
  clientName: string;
  vendorName: string;
  loading?: boolean;
  /** Bloc affiché avant les messages (demande initiale, note de réservation…). */
  intro?: React.ReactNode;
  emptyHint?: string;
  className?: string;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastId = messages[messages.length - 1]?.id;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastId, loading]);

  return (
    <div
      className={cn('space-y-2 max-h-[50vh] overflow-y-auto overscroll-contain pr-1', className)}
      aria-live="polite"
      aria-busy={loading || undefined}
    >
      {intro}
      {loading && messages.length === 0 ? (
        <p className="text-xs text-muted">Chargement de la discussion…</p>
      ) : null}
      {!loading && messages.length === 0 && emptyHint ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-3 text-center text-xs text-muted">
          {emptyHint}
        </p>
      ) : null}
      {messages.map((message, index) => {
        const created = new Date(message.createdAt);
        const previous = index > 0 ? new Date(messages[index - 1].createdAt).toDateString() : '';
        const separator = created.toDateString() !== previous ? (
          <div className="flex items-center gap-2 py-1" aria-hidden>
            <span className="h-px flex-1 bg-border" />
            <span className="text-[11px] font-medium text-muted first-letter:uppercase">{dayLabel(created)}</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        ) : null;

        if (message.authorRole === 'SYSTEM' || message.kind === 'EVENT') {
          return (
            <React.Fragment key={message.id}>
              {separator}
              <div className="flex justify-center">
                <p className="inline-flex max-w-[92%] items-start gap-1.5 rounded-full border border-border bg-surface-muted/70 px-3 py-1.5 text-xs text-muted">
                  <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                  <span>
                    {message.body}
                    <span className="ml-1.5 opacity-70">{timeLabel(created)}</span>
                  </span>
                </p>
              </div>
            </React.Fragment>
          );
        }

        const mine = message.authorRole === viewerSide;
        const author = message.authorRole === 'CLIENT' ? clientName : vendorName;
        const isQuote = message.kind === 'QUOTE';
        const isDecline = message.kind === 'DECLINE';
        return (
          <React.Fragment key={message.id}>
            {separator}
            <div
              className={cn(
                'rounded-2xl px-3 py-2.5 text-sm max-w-[88%] border',
                mine ? 'ml-auto' : 'mr-auto',
                isQuote
                  ? 'border-emerald-500/30 bg-emerald-500/10'
                  : isDecline
                    ? 'border-rose-500/30 bg-rose-500/10'
                    : mine
                      ? 'bg-primary/12 border-primary/20'
                      : 'bg-surface-muted border-border',
              )}
            >
              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted">
                {isQuote ? <Coins className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : null}
                {isDecline ? <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" /> : null}
                <span>{mine ? 'Vous' : author}</span>
                <span aria-hidden>·</span>
                <time dateTime={message.createdAt} title={created.toLocaleString('fr-FR')}>{timeLabel(created)}</time>
              </p>
              <p className="whitespace-pre-line break-words text-foreground">{message.body}</p>
            </div>
          </React.Fragment>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}

export function ConversationComposer({
  value,
  onChange,
  onSubmit,
  sending,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  sending?: boolean;
  placeholder?: string;
}) {
  const length = value.trim().length;
  const tooLong = value.length > CONVERSATION_MAX_CHARS;
  const submit = () => {
    if (!sending && length > 0 && !tooLong) onSubmit();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex w-full flex-col gap-1"
    >
      <div className="flex w-full flex-col sm:flex-row gap-2">
        <textarea
          rows={2}
          value={value}
          maxLength={CONVERSATION_MAX_CHARS + 200}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            // Entrée envoie, Maj + Entrée passe à la ligne (sauf saisie en cours d'un caractère composé).
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder || 'Votre message'}
          className="flex-1 min-h-11 px-3 py-2 rounded-xl border border-border bg-surface text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary resize-none"
        />
        <Button type="submit" loading={sending} disabled={!length || tooLong} leftIcon={<Send className="w-4 h-4" />}>
          Envoyer
        </Button>
      </div>
      <p className={cn('text-[11px]', tooLong ? 'text-rose-600 dark:text-rose-400' : 'text-muted')}>
        {tooLong
          ? `Message trop long : ${value.length} / ${CONVERSATION_MAX_CHARS} caractères.`
          : 'Entrée pour envoyer · Maj + Entrée pour aller à la ligne'}
      </p>
    </form>
  );
}

/** Pastille « nouveaux messages » sur une carte. */
export function UnreadBadge({ count, className }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold leading-5 text-white',
        className,
      )}
      aria-label={`${count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
