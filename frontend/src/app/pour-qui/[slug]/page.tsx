import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteShell from '@/components/site/SiteShell';
import { Audiences, FaqSection, PageHero, ProductChips, ProofCards, SiteCta, Trio } from '@/components/site/sections';
import { AUDIENCES } from '@/content/site/site';
import { USE_CASES } from '@/content/site/usecases';
import { publicPageMetadata } from '@/lib/pageMetadata';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return USE_CASES.map((uc) => ({ slug: uc.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const uc = USE_CASES.find((u) => u.slug === slug);
  if (!uc) return {};
  // « EventMaster pour les mariages » devient « Pour les mariages — EventMaster ».
  const title = uc.metaTitle.replace(/^EventMaster pour /, 'Pour ');
  return publicPageMetadata(title, uc.description, `/pour-qui/${uc.slug}`);
}

export default async function UseCasePage({ params }: Props) {
  const { slug } = await params;
  const uc = USE_CASES.find((u) => u.slug === slug);
  if (!uc) notFound();
  const others = AUDIENCES.filter((a) => a.slug !== slug).slice(0, 6).map((a) => a.slug);

  return (
    <SiteShell>
      <PageHero
        title={uc.title}
        lead={uc.lead}
        cta={uc.cta}
        ctaHref="/register"
        secondary="Voir les tarifs"
        secondaryHref="/tarifs"
        image={uc.image}
        imageAlt={uc.imageAlt}
        float={uc.float}
        crumb="Pour qui"
        crumbHref="/#pour-qui"
      />
      <ProofCards title={uc.highlightsTitle} items={uc.highlights} />
      <ProductChips slugs={uc.products} />
      <Trio title="Tout ce qu'il faut,<br />au même endroit" />
      <FaqSection ids={uc.faq} />
      <Audiences title="D'autres façons<br />d'utiliser EventMaster" slugs={others} id="autres" />
      <SiteCta />
    </SiteShell>
  );
}
