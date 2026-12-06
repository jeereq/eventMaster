import { Request, Response } from 'express';
import { prisma } from '../db';
import { resolvePhoneFields } from '../utils/phone';
import { generateOtpCode, hashOtpCode, verifyOtpCode } from '../services/otpService';
import { sendRealSms, sendRealWhatsApp } from '../services/notificationService';
import { buildGuestRsvpUrl, signGuestSpaceToken, verifyGuestSpaceToken } from '../services/guestAccessService';
import {
  GUEST_SPACE_MAX_ATTEMPTS,
  GUEST_SPACE_MAX_ITEMS,
  GUEST_SPACE_OTP_TTL_MS,
  canSendGuestSpaceCode,
  maskGuestPhone,
  orderGuestSpaceItems,
  phoneLookupVariants,
} from '../services/guestSpacePolicy';

const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').trim().replace(/\/$/, '');

/** Un événement reste « à venir » jusqu'à sa fin, ou 12 h après son début si la fin n'est pas connue. */
function eventIsOver(date: Date, endsAt: Date | null): boolean {
  const end = endsAt ?? new Date(date.getTime() + 12 * 60 * 60 * 1000);
  return end.getTime() < Date.now();
}

/** Réponse identique que le numéro soit connu ou non : on ne révèle pas qui est invité. */
const GENERIC_SENT = 'Si ce numéro a reçu une invitation, un code vient de lui être envoyé.';

function readPhone(body: unknown): string | null {
  const b = (body || {}) as { phone?: unknown; phoneCountryCode?: unknown; nationalNumber?: unknown };
  const { phone } = resolvePhoneFields({
    phone: typeof b.phone === 'string' ? b.phone : null,
    phoneCountryCode: typeof b.phoneCountryCode === 'string' ? b.phoneCountryCode : '+243',
    nationalNumber: typeof b.nationalNumber === 'string' ? b.nationalNumber : null,
  });
  if (!phone || !phone.startsWith('+')) return null;
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
}

async function phoneHasInvitations(phone: string): Promise<boolean> {
  const variants = phoneLookupVariants(phone);
  if (variants.length === 0) return false;
  const [guest, order] = await Promise.all([
    prisma.guest.findFirst({ where: { phone: { in: variants } }, select: { id: true } }),
    prisma.ticketOrder.findFirst({ where: { buyerPhone: { in: variants }, status: 'PAID' }, select: { id: true } }),
  ]);
  return Boolean(guest || order);
}

/** POST /api/guest-space/code : envoie un code sur WhatsApp (repli SMS). */
export async function requestGuestSpaceCode(req: Request, res: Response) {
  try {
    const phone = readPhone(req.body);
    if (!phone) return res.status(400).json({ error: 'Numéro de téléphone invalide.' });

    const existing = await prisma.guestSpaceOtp.findUnique({ where: { phone } });
    const now = new Date();
    if (existing && !canSendGuestSpaceCode(existing.sentAt, now)) {
      return res.status(429).json({ error: 'Patientez une minute avant de redemander un code.' });
    }
    if (!(await phoneHasInvitations(phone))) {
      return res.json({ message: GENERIC_SENT, maskedPhone: maskGuestPhone(phone) });
    }

    const code = generateOtpCode();
    const data = {
      codeHash: await hashOtpCode(code),
      expiresAt: new Date(now.getTime() + GUEST_SPACE_OTP_TTL_MS),
      attempts: 0,
      sentAt: now,
    };
    await prisma.guestSpaceOtp.upsert({ where: { phone }, create: { phone, ...data }, update: data });

    const minutes = GUEST_SPACE_OTP_TTL_MS / 60000;
    const whatsapp = await sendRealWhatsApp(
      phone,
      `Votre code pour ouvrir *Mes invitations* sur EventMaster :\n\n🔐 *${code}*\n\nIl expire dans ${minutes} minutes. Ne le partagez avec personne.`,
    );
    if (!whatsapp.success) {
      const sms = await sendRealSms(phone, `EventMaster : votre code Mes invitations est ${code}. Valable ${minutes} min. Ne le partagez pas.`);
      if (!sms.success) console.warn('[Espace invité] Envoi du code impossible (WhatsApp et SMS).');
    }
    return res.json({ message: GENERIC_SENT, maskedPhone: maskGuestPhone(phone) });
  } catch (error) {
    console.error('requestGuestSpaceCode:', error);
    return res.status(500).json({ error: 'Impossible d’envoyer le code pour le moment.' });
  }
}

/** POST /api/guest-space/verify : échange le code contre un jeton de 30 jours. */
export async function verifyGuestSpaceCode(req: Request, res: Response) {
  try {
    const phone = readPhone(req.body);
    const code = String((req.body as { code?: unknown })?.code || '').replace(/\D/g, '');
    if (!phone || code.length !== 6) return res.status(400).json({ error: 'Numéro ou code invalide.' });

    const otp = await prisma.guestSpaceOtp.findUnique({ where: { phone } });
    if (!otp || otp.expiresAt.getTime() < Date.now() || otp.attempts >= GUEST_SPACE_MAX_ATTEMPTS) {
      return res.status(400).json({ error: 'Code expiré. Demandez-en un nouveau.' });
    }
    const ok = await verifyOtpCode(code, otp.codeHash);
    if (!ok) {
      await prisma.guestSpaceOtp.update({ where: { phone }, data: { attempts: { increment: 1 } } });
      const left = GUEST_SPACE_MAX_ATTEMPTS - otp.attempts - 1;
      return res.status(400).json({
        error: left > 0 ? `Code incorrect. Encore ${left} essai${left > 1 ? 's' : ''}.` : 'Code incorrect. Demandez-en un nouveau.',
      });
    }
    await prisma.guestSpaceOtp.delete({ where: { phone } });
    return res.json({ token: signGuestSpaceToken(phone), maskedPhone: maskGuestPhone(phone) });
  } catch (error) {
    console.error('verifyGuestSpaceCode:', error);
    return res.status(500).json({ error: 'Vérification impossible pour le moment.' });
  }
}

function readToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim() || null;
}

/** GET /api/guest-space/invitations : toutes les invitations et billets du numéro vérifié. */
export async function listGuestSpaceInvitations(req: Request, res: Response) {
  let phone: string;
  try {
    const token = readToken(req);
    if (!token) throw new Error('missing');
    phone = verifyGuestSpaceToken(token).phone;
  } catch {
    return res.status(401).json({ error: 'Session expirée. Reconnectez-vous avec votre numéro.' });
  }
  try {
    const variants = phoneLookupVariants(phone);
    const guests = await prisma.guest.findMany({
      where: { phone: { in: variants }, event: { isBlockedByAdmin: false } },
      take: GUEST_SPACE_MAX_ITEMS,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        rsvp: true,
        checkedInAt: true,
        ticketOrderId: true,
        ticketOrder: { select: { status: true, quantity: true } },
        event: {
          select: {
            id: true,
            title: true,
            date: true,
            endsAt: true,
            location: true,
            city: true,
            slug: true,
            isPublic: true,
            tenant: { select: { name: true } },
          },
        },
      },
    });

    const items = orderGuestSpaceItems(
      guests
        .filter((g) => !g.ticketOrderId || g.ticketOrder?.status === 'PAID')
        .map((g) => {
          const eventPassed = eventIsOver(g.event.date, g.event.endsAt);
          return {
            guestId: g.id,
            name: [g.firstName, g.lastName].filter(Boolean).join(' ').trim(),
            kind: g.ticketOrderId ? ('ticket' as const) : ('invitation' as const),
            rsvp: g.rsvp,
            checkedIn: Boolean(g.checkedInAt),
            ticketQuantity: g.ticketOrder?.quantity ?? null,
            event: {
              id: g.event.id,
              title: g.event.title,
              date: g.event.date,
              location: g.event.city ? `${g.event.location}, ${g.event.city}` : g.event.location,
              publicUrl: g.event.isPublic && g.event.slug ? `${FRONTEND_URL}/evenements/${g.event.slug}` : null,
            },
            organizationName: g.event.tenant?.name || 'Organisation',
            eventDate: g.event.date,
            eventPassed,
            rsvpUrl: buildGuestRsvpUrl(FRONTEND_URL, g.id),
          };
        }),
    ).map(({ eventDate: _eventDate, ...rest }) => rest);

    return res.json({
      maskedPhone: maskGuestPhone(phone),
      items,
      upcomingCount: items.filter((i) => !i.eventPassed).length,
      pastCount: items.filter((i) => i.eventPassed).length,
    });
  } catch (error) {
    console.error('listGuestSpaceInvitations:', error);
    return res.status(500).json({ error: 'Impossible de charger vos invitations.' });
  }
}
