import { buildMessagingChannels } from '@/lib/messagingChannels';

const DEFAULT_NAME = 'EventMaster';
const DEFAULT_TAGLINE = 'Préparez votre événement en un clic.';
const DEFAULT_PRIMARY = '#31714c';
const DEFAULT_ACCENT = '#6ee6b6';
const DEFAULT_DESCRIPTION =
  'Invitez par WhatsApp, SMS ou e-mail, placez, accueillez. Trouvez une salle ou un prestataire. Confirmations de présence, plan de table et scan QR dans le navigateur.';

export type PublicSiteSnapshot = {
  platformName: string;
  /** Canaux activés par le superadmin (prudence : e-mail seul si la plateforme ne répond pas). */
  notificationChannels: string[];
  platformTagline: string;
  description: string;
  brandPrimary: string;
  brandAccent: string;
};

const FALLBACK_CHANNELS = ['EMAIL'];

/** Texte adapté aux canaux activés : aucune mention d’un canal désactivé dans les aperçus de partage. */
export function adaptDescription(text: string, channels: readonly string[]): string {
  return buildMessagingChannels(channels).adapt(text);
}

export function safeBrandHex(value: string | undefined, fallback: string): string {
  const v = (value || '').trim();
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v) ? v : fallback;
}

export function apiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || process.env.API_URL || 'http://localhost:5001/api').replace(
    /\/$/,
    '',
  );
}

export function getMetadataBase(): URL {
  const explicit = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) {
    const withProto = /^https?:\/\//i.test(explicit) ? explicit : `https://${explicit}`;
    return new URL(withProto.replace(/\/$/, ''));
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (process.env.VERCEL_URL) {
    return new URL(`https://${process.env.VERCEL_URL}`);
  }
  return new URL('https://eventmaster.itmafrica.com');
}

function clip(value: string, max: number): string {
  const t = value.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export async function fetchPublicSiteSnapshot(): Promise<PublicSiteSnapshot> {
  const fallback: PublicSiteSnapshot = {
    platformName: DEFAULT_NAME,
    platformTagline: DEFAULT_TAGLINE,
    notificationChannels: FALLBACK_CHANNELS,
    description: adaptDescription(DEFAULT_DESCRIPTION, FALLBACK_CHANNELS),
    brandPrimary: DEFAULT_PRIMARY,
    brandAccent: DEFAULT_ACCENT,
  };
  try {
    const res = await fetch(`${apiBaseUrl()}/public/site`, {
      // Réglages de marque : changent rarement, gardés 5 min pour que les pages publiques restent en cache.
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      platformName?: string;
      platformTagline?: string;
      brandPrimary?: string;
      brandAccent?: string;
      notificationChannels?: string[];
    };
    const platformName = clip(data.platformName || DEFAULT_NAME, 60);
    const platformTagline = clip(data.platformTagline || DEFAULT_TAGLINE, 120);
    const notificationChannels =
      Array.isArray(data.notificationChannels) && data.notificationChannels.length > 0
        ? data.notificationChannels.map(String)
        : FALLBACK_CHANNELS;
    return {
      platformName,
      platformTagline,
      notificationChannels,
      description: adaptDescription(DEFAULT_DESCRIPTION, notificationChannels),
      brandPrimary: safeBrandHex(data.brandPrimary, DEFAULT_PRIMARY),
      brandAccent: safeBrandHex(data.brandAccent || data.brandPrimary, DEFAULT_ACCENT),
    };
  } catch {
    return fallback;
  }
}
