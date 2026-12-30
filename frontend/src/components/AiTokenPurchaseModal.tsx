'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Loader2 } from '@/components/icons';
import { STUDIO_LINK, studioChoiceTone } from '@/components/StudioAiTabs';
import { Modal, Button, Input, Alert } from '@/components/ui';
import { formatFc } from '@/config/landingPricing';
import { formatChargeAmount, type FlexPayChargeCurrency } from '@/lib/flexPayCurrency';
import { resolveUsdExchangeRateCdf } from '@/lib/platformCities';
import {
  aiTokenAmountPresets,
  calculateTokensForAmount,
  addPurchasedAiTokens,
  getOrCreateDeviceId,
  resolveAiTokenPricing,
  syncDeviceAiTokensWithBackend,
} from '@/lib/aiTokens';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { usePaymentStream } from '@/hooks/usePaymentStream';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import PaymentAccountPicker from '@/components/PaymentAccountPicker';
import type { FlexPayMobileOperatorId } from '@/lib/flexPayOperators';

interface AiTokenPurchaseModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: (addedTokens: number) => void;
}

type CheckoutStep = 'form' | 'waiting_mobile' | 'success';

const POLL_MAX = 30;

export default function AiTokenPurchaseModal({
  open,
  onClose,
  onSuccess,
}: AiTokenPurchaseModalProps) {
  const { site } = usePlatformSite();
  const pricing = resolveAiTokenPricing(site);
  const presets = aiTokenAmountPresets(pricing);
  const [step, setStep] = useState<CheckoutStep>('form');
  const [paymentMethod, setPaymentMethod] = useState<'mobile' | 'card'>('mobile');
  const [currency, setCurrency] = useState<FlexPayChargeCurrency>('CDF');
  const [operator, setOperator] = useState<FlexPayMobileOperatorId>('orange');
  const [phone, setPhone] = useState('');
  const [amountInput, setAmountInput] = useState('');
  /** Montant libre : fermé tant qu’un des quatre choix suffit. */
  const [customOpen, setCustomOpen] = useState(false);
  const [checkoutAmountFc, setCheckoutAmountFc] = useState(0);
  const [checkoutTokens, setCheckoutTokens] = useState(0);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);

  const errorRef = useRef<HTMLDivElement>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const parsedAmount = parseInt(amountInput.replace(/\s+/g, ''), 10);
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount >= pricing.minAmountCdf;
  const previewTokens = isValidAmount ? calculateTokensForAmount(parsedAmount, pricing) : 0;
  const tokensLabel = (count: number) => `${count.toLocaleString('fr-FR')} jeton${count > 1 ? 's' : ''}`;
  /** Montant dans la devise réellement débitée : la carte est toujours débitée en francs. */
  const chargeLabel = (amountFc: number) =>
    formatChargeAmount(amountFc, paymentMethod === 'mobile' ? currency : 'CDF', resolveUsdExchangeRateCdf(site.usdExchangeRateCdf));

  const clearTimer = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimer();
  }, []);

  useEffect(() => {
    if (open && step === 'form') {
      setAmountInput((current) => current || String(pricing.minAmountCdf));
    }
  }, [open, step]);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.focus();
    }
  }, [error]);

  const resetToForm = (keepError = false) => {
    clearTimer();
    setStep('form');
    setPollTimedOut(false);
    setVerifyError('');
    if (!keepError) setError('');
  };

  const handleSuccess = useCallback(
    (tokensCount = checkoutTokens, orderId?: string | null) => {
      const credited = Math.max(pricing.minCount, tokensCount);
      clearTimer();
      addPurchasedAiTokens(credited, orderId || activeOrderId);
      void syncDeviceAiTokensWithBackend(api);
      setCheckoutTokens(credited);
      setPollTimedOut(false);
      setVerifyError('');
      setStep('success');
      if (onSuccess) {
        onSuccess(credited);
      }
    },
    [activeOrderId, checkoutTokens, onSuccess, pricing.minCount],
  );

  const checkPaymentStatus = useCallback(
    async (orderId: string) => {
      if (!orderId) return;
      setVerifying(true);
      setVerifyError('');
      try {
        const res = (await api.get(`/public/ai-tokens/orders/${orderId}/verify`)) as {
          paid?: boolean;
          status?: string;
          tokensCount?: number;
        };

        if (res?.paid || res?.status === 'PAID') {
          handleSuccess(res.tokensCount || checkoutTokens, orderId);
        } else if (res?.status === 'FAILED') {
          clearTimer();
          setError(
            'Le paiement a échoué ou a été refusé par l’opérateur Mobile Money. Vérifiez votre solde puis réessayez.',
          );
          setStep('form');
          setPollTimedOut(false);
          setVerifyError('');
        }
      } catch {
        setVerifyError('Vérifiez votre connexion. La confirmation n’a pas pu aboutir — réessayez.');
      } finally {
        setVerifying(false);
      }
    },
    [handleSuccess, checkoutTokens],
  );

  // Temps réel : dès que l'opérateur confirme ou refuse, on vérifie sans attendre le prochain relevé.
  usePaymentStream('ai_tokens', activeOrderId, () => {
    if (activeOrderId) void checkPaymentStatus(activeOrderId);
  }, { enabled: step === 'waiting_mobile' });

  const checkPaymentStatusRef = useRef(checkPaymentStatus);
  checkPaymentStatusRef.current = checkPaymentStatus;

  useEffect(() => {
    if (step !== 'waiting_mobile' || !activeOrderId || pollTimedOut) {
      return;
    }
    clearTimer();
    let count = 0;
    pollTimerRef.current = setInterval(async () => {
      count += 1;
      await checkPaymentStatusRef.current(activeOrderId);
      if (count >= POLL_MAX) {
        clearTimer();
        setPollTimedOut(true);
      }
    }, 3000);
    return () => clearTimer();
  }, [step, activeOrderId, pollTimedOut]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanPhone = phone.trim().replace(/\s+/g, '').replace(/^\+/, '');
    if (paymentMethod === 'mobile' && !cleanPhone) {
      setError('Veuillez renseigner votre numéro Mobile Money (ex: 24389XXXXXXX).');
      return;
    }
    if (!isValidAmount) {
      setError(
        `Le montant minimum payable est de ${formatFc(pricing.minAmountCdf)} (soit ${pricing.minCount} jeton${pricing.minCount > 1 ? 's' : ''}).`,
      );
      return;
    }

    const amountFc = Math.round(parsedAmount);
    const tokensCount = calculateTokensForAmount(amountFc, pricing);
    setCheckoutAmountFc(amountFc);
    setCheckoutTokens(tokensCount);

    setLoading(true);
    try {
      const deviceId = getOrCreateDeviceId();
      const res = (await api.post('/public/ai-tokens/checkout', {
        paymentMethod,
        phone: cleanPhone || undefined,
        operator: paymentMethod === 'mobile' ? operator : undefined,
        currency: paymentMethod === 'mobile' ? currency : undefined,
        amountFc,
        deviceId,
      })) as {
        success?: boolean;
        orderId?: string;
        orderNumber?: string;
        redirectUrl?: string | null;
        paymentMethod?: 'mobile' | 'card';
        status?: string;
        tokensCount?: number;
        amountFc?: number;
        message?: string;
      };

      if (!res?.success) {
        throw new Error(res?.message || 'Impossible d’initialiser le paiement.');
      }

      const credited = res.tokensCount && res.tokensCount > 0 ? res.tokensCount : tokensCount;
      if (typeof res.amountFc === 'number' && res.amountFc > 0) {
        setCheckoutAmountFc(res.amountFc);
      }
      setCheckoutTokens(credited);

      if (paymentMethod === 'card') {
        if (res.redirectUrl) {
          window.location.href = res.redirectUrl;
          return;
        }
        handleSuccess(credited, res.orderId);
        return;
      }

      if (res.orderId) {
        setActiveOrderId(res.orderId);
        setPollTimedOut(false);
        setVerifyError('');
        setStep('waiting_mobile');
      } else {
        handleSuccess(credited, res.orderId);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de lancer le paiement.');
    } finally {
      setLoading(false);
    }
  };

  const handleModalClose = () => {
    clearTimer();
    setStep('form');
    setError('');
    setVerifyError('');
    setPollTimedOut(false);
    setActiveOrderId(null);
    onClose();
  };

  const restartPolling = () => {
    if (!activeOrderId) return;
    setVerifyError('');
    setPollTimedOut(false);
  };

  return (
    <Modal
      open={open}
      onClose={handleModalClose}
      title={step === 'success' ? 'Jetons ajoutés' : step === 'waiting_mobile' ? 'Validez sur votre téléphone' : 'Recharger des jetons'}
      size="sm"
    >
      {step === 'success' && (
        <div className="space-y-6 animate-fade-in motion-reduce:animate-none" role="status" aria-live="polite">
          <p className="font-display text-4xl text-foreground tabular-nums">+{tokensLabel(checkoutTokens)}</p>
          <Button type="button" variant="primary" onClick={handleModalClose} fullWidth className="min-h-12">
            Continuer
          </Button>
        </div>
      )}

      {step === 'waiting_mobile' && (
        <div className="space-y-5 animate-fade-in motion-reduce:animate-none">
          <p className="text-[15px] leading-relaxed text-foreground">
            Tapez votre code PIN pour payer <strong className="font-semibold tabular-nums">{chargeLabel(checkoutAmountFc)}</strong> depuis le{' '}
            <strong className="font-semibold tabular-nums">{phone}</strong>.
          </p>

          {pollTimedOut ? (
            <Alert variant="warning" title="Toujours pas de réponse" className="!p-3 text-left text-sm">
              Le paiement peut encore aboutir. Vérifiez à nouveau, ou changez de numéro.
            </Alert>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted" role="status">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
              En attente de votre validation
            </p>
          )}

          {verifyError ? (
            <Alert variant="error" className="!p-3 text-left text-sm">
              {verifyError}
            </Alert>
          ) : null}

          <div className="space-y-1">
            <Button
              type="button"
              variant="primary"
              fullWidth
              className="min-h-12"
              loading={verifying}
              onClick={() => {
                if (pollTimedOut) {
                  restartPolling();
                } else if (activeOrderId) {
                  void checkPaymentStatus(activeOrderId);
                }
              }}
            >
              {pollTimedOut ? 'Vérifier à nouveau' : 'J’ai validé'}
            </Button>
            <Button type="button" variant="ghost" fullWidth className="min-h-11" onClick={() => resetToForm()}>
              Changer de numéro
            </Button>
          </div>
        </div>
      )}

      {step === 'form' && (
        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset>
            <legend className="sr-only">Nombre de jetons</legend>
            <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-4">
              {presets.map((preset) => {
                const selected = !customOpen && parsedAmount === preset;
                return (
                  <label
                    key={preset}
                    className={cn(
                      'flex min-h-[68px] cursor-pointer flex-col items-center justify-center rounded-[6px] border-[1.5px] px-1 transition-colors touch-manipulation has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50',
                      studioChoiceTone(selected),
                    )}
                  >
                    <input
                      type="radio"
                      name="ai-token-amount"
                      className="sr-only"
                      checked={selected}
                      onChange={() => {
                        setCustomOpen(false);
                        setAmountInput(String(preset));
                        setError('');
                      }}
                    />
                    <span className="text-base font-semibold tabular-nums">{tokensLabel(calculateTokensForAmount(preset, pricing))}</span>
                    <span className="text-[13px] tabular-nums text-muted">{formatFc(preset)}</span>
                  </label>
                );
              })}
            </div>
            {customOpen ? (
              <div className="mt-4">
                <Input
                  label="Montant en francs"
                  type="number"
                  min={pricing.minAmountCdf}
                  step={1}
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  value={amountInput}
                  className="min-h-12 pr-28 tabular-nums"
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setError('');
                  }}
                  rightIcon={isValidAmount ? (
                    <span className="text-sm font-semibold text-foreground tabular-nums" aria-live="polite">{tokensLabel(previewTokens)}</span>
                  ) : undefined}
                  error={amountInput !== '' && !isValidAmount ? `Minimum ${formatFc(pricing.minAmountCdf)}` : undefined}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCustomOpen(true)}
                className={cn(STUDIO_LINK, '-ml-2 mt-1')}
              >
                Autre montant
              </button>
            )}
          </fieldset>

          <PaymentAccountPicker
            method={paymentMethod}
            onMethodChange={setPaymentMethod}
            operator={operator}
            onOperatorChange={setOperator}
            phone={phone}
            onPhoneChange={setPhone}
            amountFc={isValidAmount ? parsedAmount : pricing.minAmountCdf}
            currency={currency}
            onCurrencyChange={setCurrency}
          />

          {error ? (
            <div ref={errorRef} tabIndex={-1} className="outline-none">
              <Alert variant="error" className="!p-3 text-sm">{error}</Alert>
            </div>
          ) : null}

          <Button type="submit" variant="primary" fullWidth disabled={!isValidAmount} loading={loading} className="min-h-[52px] text-base">
            Payer {chargeLabel(isValidAmount ? Math.round(parsedAmount) : pricing.minAmountCdf)}
          </Button>
        </form>
      )}
    </Modal>
  );
}
