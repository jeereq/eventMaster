import { sendRealEmail, sendRealSms, sendRealWhatsApp } from './notificationService';
import { wrapBrandedEmail } from '../utils/brandedMessaging';
import { escapeHtml, getPlatformBrand } from '../utils/brandingUtils';
import { getContactDestinations } from './platformSettingsService';
import type { VerificationMethod } from './otpService';

/**
 * Envoi d'un message de compte (invitation, code de sécurité) sur le canal choisi,
 * avec repli sur l'e-mail si WhatsApp ou SMS échoue.
 */
export async function sendAccountMessage(params: {
  to: { name: string; email: string; phone?: string | null };
  method: VerificationMethod;
  /** Texte court pour WhatsApp / SMS. */
  shortText: string;
  email: {
    subject: string;
    title: string;
    eyebrow: string;
    headerEmoji: string;
    paragraphs: string[];
    /** Code mis en avant dans l'e-mail (code de sécurité). */
    code?: string;
    cta?: { href: string; label: string };
    footerNote?: string;
  };
}): Promise<{ sentVia: VerificationMethod }> {
  const { to, method } = params;
  if (method === 'WHATSAPP' && to.phone) {
    const result = await sendRealWhatsApp(to.phone, params.shortText);
    if (result.success) return { sentVia: 'WHATSAPP' };
    console.warn(`[accountMessage] WhatsApp en échec, repli e-mail : ${result.error || 'erreur inconnue'}`);
  }
  if (method === 'SMS' && to.phone) {
    const result = await sendRealSms(to.phone, params.shortText.replace(/\*/g, ''));
    if (result.success) return { sentVia: 'SMS' };
    console.warn(`[accountMessage] SMS en échec, repli e-mail : ${result.error || 'erreur inconnue'}`);
  }

  const { platformName } = getContactDestinations();
  const e = params.email;
  const codeBlock = e.code
    ? `<p style="margin:16px 0;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a;text-align:center;">${escapeHtml(e.code)}</p>`
    : '';
  const innerHtml =
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">Bonjour <strong>${escapeHtml(to.name)}</strong>,</p>` +
    e.paragraphs
      .map((p) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#334155;">${escapeHtml(p)}</p>`)
      .join('') +
    codeBlock;
  const html = wrapBrandedEmail({
    branding: getPlatformBrand(),
    orgName: platformName,
    title: e.title,
    eyebrow: e.eyebrow,
    headerEmoji: e.headerEmoji,
    innerHtml,
    ...(e.cta ? { cta: e.cta } : {}),
    ...(e.footerNote ? { footerNote: e.footerNote } : {}),
  });
  const text = [`Bonjour ${to.name},`, ...e.paragraphs, e.code ? `Code : ${e.code}` : '', e.cta ? `${e.cta.label} : ${e.cta.href}` : '']
    .filter(Boolean)
    .join('\n\n');
  await sendRealEmail(to.email, e.subject, text, html);
  return { sentVia: 'EMAIL' };
}
