import { redirect } from 'next/navigation';
import { filmPublicHref } from '@/lib/cinema';

/** Ancienne adresse des fiches films : elles vivent maintenant dans la marketplace. */
export default async function FilmRedirectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirect(filmPublicHref(decodeURIComponent(slug)));
}
