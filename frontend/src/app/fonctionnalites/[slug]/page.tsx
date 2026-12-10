import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteShell from '@/components/site/SiteShell';
import SiteIcon from '@/components/site/SiteIcon';
import { Audiences, FaqSection, Lines, Notes, PageHero, ProductChips, SiteCta } from '@/components/site/sections';
import { PRODUCT_LINKS } from '@/content/site/site';
import { PRODUCTS } from '@/content/site/products';
import { publicPageMetadata } from '@/lib/pageMetadata';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return PRODUCTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const p = PRODUCTS.find((x) => x.slug === slug);
  if (!p) return {};
  return publicPageMetadata(p.metaTitle.replace(/ · EventMaster$/, ''), p.description, `/fonctionnalites/${p.slug}`);
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const p = PRODUCTS.find((x) => x.slug === slug);
  if (!p) notFound();
  const others = PRODUCT_LINKS.filter((l) => l.slug !== slug).map((l) => l.slug);

  return (
    <SiteShell>
      <PageHero
        title={p.title}
        lead={p.lead}
        cta="Essayer gratuitement"
        ctaHref="/register"
        secondary="Voir les tarifs"
        secondaryHref="/tarifs"
        image={p.image}
        imageAlt={p.imageAlt}
        float={p.float}
        crumb="Fonctionnalités"
        crumbHref="/#fonctionnalites"
      />
      <section className="pair">
        <div className="section-head section-head--center"><h2 className="h1"><Lines text={p.pairTitle} /></h2></div>
        <div className="pair__grid">
          {p.pair.map((card) => (
            <article className={`tcard tcard--${card.tone} reveal`} key={card.title}>
              <div className="tcard__stage tcard__stage--short">
                <div className="mock mock--list">
                  <p className="mock__title"><span className="mock__icon"><SiteIcon name={card.icon} /></span>{card.title}</p>
                  <ul>
                    {card.points.map((pt) => <li key={pt}><SiteIcon name="circle-check" />{pt}</li>)}
                  </ul>
                </div>
              </div>
              <div className="tcard__text">
                <h3 className="h2">{card.title}</h3>
                <p>{card.text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <Notes title={p.featuresTitle} items={p.features} />
      <section className="details">
        <h2 className="h1">Tout ce qui<br />est inclus</h2>
        <ul className="details__list">
          {p.details.map((d) => (
            <li className="reveal" key={d}><span className="details__check"><SiteIcon name="check" /></span>{d}</li>
          ))}
        </ul>
      </section>
      <Audiences title="Qui s'en sert" slugs={p.audiences} id="usages" />
      <ProductChips slugs={others} title="Les autres fonctionnalités" />
      <FaqSection ids={p.faq} />
      <SiteCta />
    </SiteShell>
  );
}
