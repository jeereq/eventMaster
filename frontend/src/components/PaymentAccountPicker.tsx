'use client';

import React, { useEffect, useId, useRef } from 'react';
import PaymentLogo, { type PaymentLogoId } from '@/components/PaymentLogo';
import { Input } from '@/components/ui';
import { formatFc } from '@/config/landingPricing';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { cn } from '@/lib/cn';
import {
  convertFcToUsd,
  formatUsd,
  type FlexPayChargeCurrency,
} from '@/lib/flexPayCurrency';
import { resolveUsdExchangeRateCdf } from '@/lib/platformCities';
import {
  FLEXPAY_MOBILE_ACCOUNTS,
  suggestMobileOperator,
  type FlexPayMobileOperatorId,
} from '@/lib/flexPayOperators';

export type PaymentAccountMethod = 'mobile' | 'card';

/** Choix unique : le vrai bouton radio reste dans la page (clavier, lecteur d’écran), la tuile l’habille. */
function ChoiceTile({
  name,
  checked,
  onSelect,
  className,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center justify-center rounded-[6px] border-[1.5px] px-2 transition-colors touch-manipulation has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50',
        className,
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {children}
    </label>
  );
}

function LogoTile({
  name,
  label,
  logos,
  checked,
  onSelect,
  className,
}: {
  name: string;
  label: string;
  logos: PaymentLogoId[];
  checked: boolean;
  onSelect: () => void;
  className?: string;
}) {
  return (
    <ChoiceTile
      name={name}
      checked={checked}
      onSelect={onSelect}
      // Les logos sont dessinés pour un fond blanc, y compris en thème sombre.
      className={cn(
        'min-h-14 gap-4 bg-[#fff]',
        checked ? 'border-primary-solid ring-1 ring-primary-solid' : 'border-border hover:border-muted',
        className,
      )}
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden className="contents">
        {logos.map((id) => <PaymentLogo key={id} id={id} />)}
      </span>
    </ChoiceTile>
  );
}

/** Moyen de paiement : les quatre comptes Mobile Money et la carte, en une seule rangée de logos. */
export default function PaymentAccountPicker({
  method,
  onMethodChange,
  operator,
  onOperatorChange,
  phone,
  onPhoneChange,
  amountFc,
  amountHint,
  currency = 'CDF',
  onCurrencyChange,
  fixedCharge,
}: {
  method: PaymentAccountMethod;
  onMethodChange: (method: PaymentAccountMethod) => void;
  operator: FlexPayMobileOperatorId;
  onOperatorChange: (operator: FlexPayMobileOperatorId) => void;
  phone: string;
  onPhoneChange: (phone: string) => void;
  amountFc?: number;
  /** Libellé du total ; absent, le total n’est pas répété (le bouton de paiement le porte déjà). */
  amountHint?: string;
  currency?: FlexPayChargeCurrency;
  onCurrencyChange?: (currency: FlexPayChargeCurrency) => void;
  /**
   * Montant déjà fixé dans sa devise (ex. don en dollars) : affiché tel quel,
   * sans choix de devise ni conversion, pour le Mobile Money comme pour la carte.
   */
  fixedCharge?: { currency: FlexPayChargeCurrency; amount: number; label: string };
}) {
  const uid = useId();
  const { site } = usePlatformSite();
  const rate = resolveUsdExchangeRateCdf(site.usdExchangeRateCdf);
  const usdAmount = typeof amountFc === 'number' && amountFc > 0 ? convertFcToUsd(amountFc, rate) : 0;
  const usdAvailable = usdAmount >= 0.01;
  const userPickedOperator = useRef(false);
  const suggested = suggestMobileOperator(phone);

  useEffect(() => {
    if (userPickedOperator.current || !suggested || suggested === operator) return;
    onOperatorChange(suggested);
  }, [suggested, operator, onOperatorChange]);

  useEffect(() => {
    if (fixedCharge) return;
    if (currency === 'USD' && !usdAvailable) onCurrencyChange?.('CDF');
  }, [currency, usdAvailable, onCurrencyChange, fixedCharge]);

  const accountLabel = (id: FlexPayMobileOperatorId) =>
    FLEXPAY_MOBILE_ACCOUNTS.find((account) => account.id === id)?.label ?? 'Mobile Money';
  const accountPrefix = (id: FlexPayMobileOperatorId) =>
    FLEXPAY_MOBILE_ACCOUNTS.find((account) => account.id === id)?.prefixes[0] ?? '089';
  /** Le choix de devise montre déjà les deux montants : il remplace la ligne du total. */
  const choosesCurrency = method === 'mobile' && !fixedCharge && usdAvailable && Boolean(onCurrencyChange);
  const total = fixedCharge
    ? fixedCharge.amount > 0 ? fixedCharge.label : ''
    : typeof amountFc === 'number' && amountFc > 0 ? formatFc(amountFc) : '';

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="sr-only">Moyen de paiement</legend>
        <div className="grid grid-cols-3 gap-2">
          {FLEXPAY_MOBILE_ACCOUNTS.map((account) => (
            <LogoTile
              key={account.id}
              name={`${uid}-moyen`}
              label={account.label}
              logos={[account.id]}
              checked={method === 'mobile' && operator === account.id}
              onSelect={() => {
                userPickedOperator.current = true;
                onMethodChange('mobile');
                onOperatorChange(account.id);
              }}
            />
          ))}
          <LogoTile
            name={`${uid}-moyen`}
            label="Carte Visa ou Mastercard"
            logos={['visa', 'mastercard']}
            checked={method === 'card'}
            onSelect={() => {
              onMethodChange('card');
              if (!fixedCharge) onCurrencyChange?.('CDF');
            }}
            className="col-span-2"
          />
        </div>
      </fieldset>

      {method === 'mobile' ? (
        <Input
          label={`Numéro ${accountLabel(operator)}`}
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => onPhoneChange(event.target.value)}
          placeholder={`Ex. ${accountPrefix(operator)} 000 00 00`}
          className="min-h-12"
          hint={suggested && suggested !== operator ? `Ce numéro est un compte ${accountLabel(suggested)}.` : undefined}
        />
      ) : (
        <p className="text-sm text-muted">Vous saisirez votre carte sur la page FlexPay.</p>
      )}

      {(choosesCurrency || total) && amountHint ? (
        <div className="flex min-h-11 items-center justify-between gap-3">
          <p className="text-sm text-muted">{amountHint}</p>
          {choosesCurrency ? null : <p className="text-base font-semibold tabular-nums text-foreground">{total}</p>}
        </div>
      ) : null}

      {choosesCurrency ? (
        <fieldset className={amountHint ? '!mt-0' : undefined}>
          <legend className="sr-only">Payer en francs congolais ou en dollars</legend>
          <div className="grid grid-cols-2 gap-0.5 rounded-[8px] bg-surface-muted p-1">
            {([
              { id: 'CDF', label: formatFc(amountFc!) },
              { id: 'USD', label: formatUsd(usdAmount) },
            ] as const).map((option) => (
              <ChoiceTile
                key={option.id}
                name={`${uid}-devise`}
                checked={currency === option.id}
                onSelect={() => onCurrencyChange?.(option.id)}
                className={cn(
                  'min-h-11 border-transparent text-sm tabular-nums',
                  currency === option.id ? 'bg-surface font-semibold text-foreground' : 'text-muted hover:text-foreground',
                )}
              >
                {option.label}
              </ChoiceTile>
            ))}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
