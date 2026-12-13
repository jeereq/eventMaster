'use client';

import React from 'react';
import { cn } from '@/lib/cn';
import { useSoberUi } from './SoberUi';
import CountryCodePicker from '@/components/ui/CountryCodePicker';
import {
  DEFAULT_PHONE_COUNTRY_CODE,
  composeE164,
  normalizeCountryCode,
  normalizeNationalNumber,
  splitPhone,
} from '@/lib/phone';

export interface PhoneInputValue {
  countryCode: string;
  national: string;
  /** Numéro E.164 complet, ou chaîne vide */
  e164: string;
}

interface PhoneInputProps {
  id?: string;
  label?: string;
  hint?: string;
  error?: string;
  /** Affiche sous le champ le numéro complet enregistré (« Enregistré : +243… »). */
  showRecorded?: boolean;
  countryCode: string;
  national: string;
  onCountryCodeChange: (code: string) => void;
  onNationalChange: (national: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}

export function phonePartsToValue(countryCode: string, national: string): PhoneInputValue {
  const cc = normalizeCountryCode(countryCode);
  const nat = normalizeNationalNumber(national);
  return {
    countryCode: cc,
    national: nat,
    e164: composeE164(cc, nat) || '',
  };
}

export function parseStoredPhone(
  phone?: string | null,
  phoneCountryCode?: string | null,
): { countryCode: string; national: string } {
  if (phoneCountryCode && phone) {
    // phone peut déjà être E.164 ou national
    if (phone.trim().startsWith('+')) {
      return splitPhone(phone, phoneCountryCode);
    }
    return {
      countryCode: normalizeCountryCode(phoneCountryCode),
      national: normalizeNationalNumber(phone),
    };
  }
  return splitPhone(phone, phoneCountryCode || DEFAULT_PHONE_COUNTRY_CODE);
}

export default function PhoneInput({
  id,
  label = 'Téléphone',
  hint,
  error,
  showRecorded,
  countryCode,
  national,
  onCountryCodeChange,
  onNationalChange,
  required,
  disabled,
  className,
  placeholder = '812345678',
}: PhoneInputProps) {
  const sober = useSoberUi();
  // La ligne « Enregistré : … » est masquée par défaut en présentation sobre.
  const showRecordedLine = showRecorded ?? !sober;
  const selectId = id ? `${id}-cc` : undefined;
  const inputId = id || undefined;
  const errorId = id ? `${id}-error` : undefined;
  const hintId = id ? `${id}-hint` : undefined;

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={inputId} className={sober ? 'block text-sm font-medium text-foreground' : 'block text-xs font-semibold text-muted'}>
          {label}
          {required ? <span className="text-danger"> *</span> : null}
        </label>
      )}
      <div
        className={cn(
          'em-phone-field flex items-stretch rounded-[var(--radius-button)] border bg-surface-muted',
          'focus-within:ring-2 focus-within:ring-primary/25 focus-within:border-primary',
          disabled && 'opacity-60',
          error ? 'border-danger/40' : 'border-border',
        )}
      >
        <CountryCodePicker
          id={selectId}
          value={normalizeCountryCode(countryCode)}
          onChange={onCountryCodeChange}
          disabled={disabled}
          invalid={Boolean(error)}
          describedBy={error ? errorId : hint ? hintId : undefined}
          embedded
        />
        <span aria-hidden className="my-2 w-px shrink-0 bg-border" />
        <input
          id={inputId}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={national}
          onChange={(e) => onNationalChange(e.target.value.replace(/[^\d\s]/g, ''))}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className="block min-w-0 flex-1 min-h-10 bg-transparent px-3 text-sm text-foreground placeholder:text-muted focus:outline-none"
        />
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-muted leading-relaxed">{hint}</p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-danger font-medium" role="alert">{error}</p>
      )}
      {showRecordedLine && (countryCode || national) && (
        <p className="text-xs font-mono text-muted">
          Enregistré : {composeE164(countryCode, national) || '—'}
        </p>
      )}
    </div>
  );
}
