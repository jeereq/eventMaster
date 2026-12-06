'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, ChevronRight, LogOut, QrCode, Ticket } from '@/components/icons';
import GuestPortalShell, { GuestPortalCard } from '@/components/GuestPortalShell';
import { Alert, Button, Input, Modal, PhoneInput } from '@/components/ui';
import { Skeleton } from '@/components/ui/Skeleton';
import { composeE164, DEFAULT_PHONE_COUNTRY_CODE } from '@/lib/phone';
import { guestDateBlock, guestShortDate } from '@/lib/guestDates';
import { getGuestQrImageUrl } from '@/lib/guestQr';
import { cn } from '@/lib/cn';
import {
  fetchGuestSpaceInvitations,
  GuestSpaceSessionExpired,
  guestSpaceStatusLabel,
  readGuestSpaceToken,
  requestGuestSpaceCode,
  saveGuestSpaceToken,
  verifyGuestSpaceCode,
  type GuestSpaceItem,
  type GuestSpaceList,
} from '@/lib/guestSpace';

type Phase = 'checking' | 'phone' | 'code' | 'list';

function ItemRow({ item, onShowQr }: { item: GuestSpaceItem; onShowQr: (item: GuestSpaceItem) => void }) {
  const block = guestDateBlock(item.event.date);
  const label = guestSpaceStatusLabel(item);
  const pending = item.kind === 'invitation' && item.rsvp === 'PENDING' && !item.eventPassed;
  const canShowQr = !item.eventPassed && (item.kind === 'ticket' || item.rsvp === 'ACCEPTED');
  return (
    <div
      className={cn(
        'flex items-center gap-3 p-3 rounded-[1.125rem] border border-border bg-surface',
        item.eventPassed && 'opacity-80',
      )}
    >
      <span className="em-guest-date" aria-hidden>
        <span className="em-guest-date__month">{block.month}</span>
        <span className="em-guest-date__day">{block.day}</span>
      </span>
      <Link
        href={`/rsvp/${item.guestId}`}
        className="min-w-0 flex-1 space-y-0.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <span className="block font-semibold text-base text-foreground leading-snug truncate">{item.event.title}</span>
        <span className="block text-xs text-muted truncate">
          {guestShortDate(item.event.date)}
          {item.event.location ? ` · ${item.event.location}` : ''}
        </span>
        <span className="block text-xs text-muted truncate">Par {item.organizationName}</span>
      </Link>
      <span
        className={cn(
          'inline-flex items-center gap-1 shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full',
          pending ? 'bg-festive-accent-soft text-[#92400e] dark:text-festive-on-stage' : 'bg-primary/10 text-primary',
        )}
      >
        {item.kind === 'ticket' ? <Ticket className="w-3.5 h-3.5" aria-hidden /> : null}
        {label}
      </span>
      {canShowQr ? (
        <button
          type="button"
          onClick={() => onShowQr(item)}
          aria-label={`Afficher le QR code pour ${item.event.title}`}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <QrCode className="w-5 h-5" aria-hidden />
        </button>
      ) : (
        <ChevronRight className="w-4 h-4 text-muted shrink-0 hidden min-[400px]:block" aria-hidden />
      )}
    </div>
  );
}

export default function GuestSpacePage() {
  const [phase, setPhase] = useState<Phase>('checking');
  const [countryCode, setCountryCode] = useState(DEFAULT_PHONE_COUNTRY_CODE);
  const [national, setNational] = useState('');
  const [code, setCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [data, setData] = useState<GuestSpaceList | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [qrItem, setQrItem] = useState<GuestSpaceItem | null>(null);

  const phone = composeE164(countryCode, national) || '';

  const loadList = async (token: string) => {
    try {
      const list = await fetchGuestSpaceInvitations(token);
      setData(list);
      setPhase('list');
    } catch (err: unknown) {
      if (err instanceof GuestSpaceSessionExpired) saveGuestSpaceToken(null);
      setError(err instanceof GuestSpaceSessionExpired ? '' : err instanceof Error ? err.message : 'Chargement impossible.');
      setPhase('phone');
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = readGuestSpaceToken();
      if (cancelled) return;
      if (!token) {
        setPhase('phone');
        return;
      }
      await loadList(token);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!phone) {
      setError('Saisissez votre numéro de téléphone.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await requestGuestSpaceCode(phone);
      setMaskedPhone(res.maskedPhone);
      setNotice(res.message);
      setCode('');
      setPhase('code');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await verifyGuestSpaceCode(phone, code);
      saveGuestSpaceToken(res.token);
      setNotice('');
      await loadList(res.token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Code invalide.');
    } finally {
      setBusy(false);
    }
  };

  const logout = () => {
    saveGuestSpaceToken(null);
    setData(null);
    setCode('');
    setPhase('phone');
  };

  if (phase === 'checking') {
    return (
      <div className="em-guest-page flex flex-col items-center p-4 pt-20" role="status" aria-busy="true">
        <span className="sr-only">Chargement…</span>
        <div className="w-full max-w-xl space-y-3">
          <Skeleton className="h-8 w-48 rounded-lg" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (phase === 'list' && data) {
    const upcoming = data.items.filter((i) => !i.eventPassed);
    const past = data.items.filter((i) => i.eventPassed);
    return (
      <GuestPortalShell
        showBrand
        title="Mes invitations"
        eyebrow={data.maskedPhone}
        headerRight={
          <Button variant="ghost" size="sm" leftIcon={<LogOut className="w-4 h-4" />} onClick={logout}>
            Se déconnecter
          </Button>
        }
        contentClassName="space-y-6"
      >
        {upcoming.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="px-1 font-display text-lg font-semibold text-foreground">À venir</h2>
            <div className="space-y-2">
              {upcoming.map((item) => (
                <ItemRow key={item.guestId} item={item} onShowQr={setQrItem} />
              ))}
            </div>
          </section>
        ) : null}
        {past.length > 0 ? (
          <section className="space-y-2.5">
            <h2 className="px-1 font-display text-lg font-semibold text-foreground">Passées</h2>
            <div className="space-y-2">
              {past.map((item) => (
                <ItemRow key={item.guestId} item={item} onShowQr={setQrItem} />
              ))}
            </div>
          </section>
        ) : null}
        {data.items.length === 0 ? (
          <div className="text-center py-12 space-y-3">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Calendar className="w-7 h-7" aria-hidden />
            </span>
            <p className="font-display text-lg font-semibold text-foreground">Aucune invitation pour ce numéro</p>
            <p className="text-sm text-muted max-w-xs mx-auto">
              Les organisateurs vous retrouvent par le numéro qu’ils ont enregistré. Demandez-leur de vérifier votre numéro.
            </p>
          </div>
        ) : null}

        <Modal
          open={Boolean(qrItem)}
          onClose={() => setQrItem(null)}
          title={qrItem?.event.title || 'QR code'}
          description={qrItem?.name ? `Au nom de ${qrItem.name}. Présentez ce code à l’entrée.` : 'Présentez ce code à l’entrée.'}
          size="sm"
        >
          {qrItem ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={getGuestQrImageUrl(qrItem.guestId, 280)}
              alt="QR code à présenter à l’entrée"
              width={240}
              height={240}
              className="mx-auto my-2 rounded-xl bg-white p-2"
            />
          ) : null}
        </Modal>
      </GuestPortalShell>
    );
  }

  return (
    <GuestPortalShell showBrand title="Mes invitations" eyebrow="Toutes vos invitations au même endroit" contentClassName="space-y-4">
      <GuestPortalCard padding="lg" className="space-y-4">
        {phase === 'phone' ? (
          <form onSubmit={sendCode} className="space-y-4">
            <p className="text-sm text-muted">
              Saisissez le numéro sur lequel vous recevez vos invitations. Nous vous envoyons un code sur WhatsApp
              (ou par SMS) pour retrouver toutes vos invitations, billets et QR codes, quel que soit l’organisateur.
            </p>
            <PhoneInput
              id="guest-space-phone"
              label="Votre numéro"
              showRecorded={false}
              countryCode={countryCode}
              national={national}
              onCountryCodeChange={setCountryCode}
              onNationalChange={setNational}
              required
              disabled={busy}
            />
            {error ? <Alert variant="error">{error}</Alert> : null}
            <Button type="submit" loading={busy} className="w-full">
              Recevoir mon code
            </Button>
          </form>
        ) : (
          <form onSubmit={checkCode} className="space-y-4">
            {notice ? <Alert variant="info">{notice}</Alert> : null}
            <Input
              id="guest-space-code"
              label={`Code reçu au ${maskedPhone}`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              disabled={busy}
            />
            {error ? <Alert variant="error">{error}</Alert> : null}
            <Button type="submit" loading={busy} disabled={code.length !== 6} className="w-full">
              Ouvrir mes invitations
            </Button>
            <div className="flex flex-wrap justify-between gap-2 text-xs">
              <button type="button" className="min-h-11 font-semibold text-primary hover:underline" onClick={() => void sendCode()} disabled={busy}>
                Renvoyer le code
              </button>
              <button
                type="button"
                className="min-h-11 text-muted hover:underline"
                onClick={() => {
                  setPhase('phone');
                  setError('');
                }}
              >
                Changer de numéro
              </button>
            </div>
          </form>
        )}
      </GuestPortalCard>
    </GuestPortalShell>
  );
}
