import { prisma } from '../db';
import { PLATFORM_NOTIFICATION_TYPE } from '../config/platformNotificationTypes';
import { notifyPlatformStaff } from './platformNotificationService';
import { logAdminAction } from './adminAuditService';

/**
 * Anomalies d'encaissement FlexPay qui demandent une action de l'équipe EventMaster :
 * - `duplicate`    : le client a payé deux fois la même commande (deux tentatives confirmées) ;
 * - `amount_short` : FlexPay confirme un montant inférieur à celui de la commande.
 * Chaque anomalie n'est signalée qu'une fois par transaction (PaymentTrace.reference unique).
 */
export type PaymentAnomalyReason = 'duplicate' | 'amount_short';
export type PaymentAnomalyTarget = 'ticket' | 'subscription';

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

function isUniqueConstraint(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === 'P2002');
}

function formatAmount(amount: number | null | undefined, currency: string | null | undefined): string {
  if (amount == null || !Number.isFinite(Number(amount))) return 'montant inconnu';
  const cur = String(currency || 'CDF').toUpperCase();
  const label = cur === 'CDF' || cur === 'FC' ? 'FC' : cur === 'USD' ? '$' : cur;
  return `${Number(amount).toLocaleString('fr-FR')} ${label}`;
}

export async function reportFlexPayPaymentAnomaly(input: {
  reason: PaymentAnomalyReason;
  target: PaymentAnomalyTarget;
  targetId: string;
  orderNumber: string;
  expectedFc: number;
  checkedAmount?: number | null;
  checkedCurrency?: string | null;
  payerEmail?: string | null;
  payerPhone?: string | null;
  label: string;
  tenantId?: string | null;
}): Promise<void> {
  const reference = `anomaly:${input.reason}:${input.orderNumber}`;
  const amountLabel = formatAmount(input.checkedAmount, input.checkedCurrency);
  const summary =
    input.reason === 'duplicate'
      ? `Paiement en double à rembourser : ${input.label} (${amountLabel}, transaction FlexPay ${input.orderNumber}).`
      : `Montant payé inférieur au prix : ${input.label} (${amountLabel} reçus pour ${formatAmount(input.expectedFc, 'CDF')}, transaction FlexPay ${input.orderNumber}).`;

  try {
    await prisma.paymentTrace.create({
      data: {
        kind: 'payment_anomaly',
        reference,
        amountFc: Number(input.checkedAmount) || 0,
        currency: String(input.checkedCurrency || 'CDF'),
        payerEmail: input.payerEmail || null,
        payerPhone: input.payerPhone || null,
        summary,
        metadata: {
          reason: input.reason,
          target: input.target,
          targetId: input.targetId,
          orderNumber: input.orderNumber,
          expectedFc: input.expectedFc,
        },
      },
    });
  } catch (error) {
    if (isUniqueConstraint(error)) return;
    console.error('[FlexPay] enregistrement anomalie:', error);
  }

  console.warn('[FlexPay] anomalie de paiement', { reason: input.reason, target: input.target, targetId: input.targetId, orderNumber: input.orderNumber });

  await logAdminAction({
    actorId: 'system',
    actorRole: 'SYSTEM',
    action: 'PAYMENT_ANOMALY',
    targetType: input.target,
    targetId: input.targetId,
    tenantId: input.tenantId ?? null,
    summary,
    metadata: {
      reason: input.reason,
      orderNumber: input.orderNumber,
      checkedAmount: input.checkedAmount ?? null,
      checkedCurrency: input.checkedCurrency ?? null,
      expectedFc: input.expectedFc,
      payerEmail: input.payerEmail ?? null,
      payerPhone: input.payerPhone ?? null,
    },
  });

  await notifyPlatformStaff({
    type: PLATFORM_NOTIFICATION_TYPE.PAYMENT_ANOMALY,
    title: input.reason === 'duplicate' ? 'Paiement en double à rembourser' : 'Paiement incomplet à vérifier',
    message: summary,
    metadata: {
      reason: input.reason,
      target: input.target,
      targetId: input.targetId,
      orderNumber: input.orderNumber,
      href: `${FRONTEND_URL}/dashboard/admin/payments?kind=${input.target}`,
    },
  }).catch((err) => console.error('[FlexPay] notification anomalie:', err));
}
