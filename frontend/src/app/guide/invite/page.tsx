import Link from 'next/link';
import type { Metadata } from 'next';
import UserGuideView from '@/components/guide/UserGuideView';
import GuestPortalShell from '@/components/GuestPortalShell';
import { ArrowLeft } from '@/components/icons';
import { fetchPublicSiteSnapshot } from '@/lib/publicSiteServer';
import { publicPageMetadata } from '@/lib/pageMetadata';

export async function generateMetadata(): Promise<Metadata> {
  const site = await fetchPublicSiteSnapshot();
  return {
    ...publicPageMetadata(
      'Aide invité',
      `Confirmer votre réponse à l’invitation, consulter votre placement et utiliser l’espace invité ${site.platformName}.`,
      '/guide/invite',
    ),
  };
}

export default function GuestGuidePage() {
  return (
    <GuestPortalShell
      showBrand
      title="Aide invité"
      contentClassName="max-w-3xl"
    >
      <div className="mb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 min-h-11 text-xs font-semibold text-muted hover:text-primary transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Accueil
        </Link>
      </div>
      <UserGuideView guideId="guest" />
    </GuestPortalShell>
  );
}
