import SiteShell from '@/components/site/SiteShell';
import SiteIcon from '@/components/site/SiteIcon';
import PricingSection from '@/components/site/pricing/PricingSection';
import { FaqSection, SiteCta } from '@/components/site/sections';
import { formatFc } from '@/content/site/plans';
import { BIG_EVENT_PASS_TIERS, formatPassCapacity } from '@/lib/bigEventPass';
import Link from 'next/link';

export default function TarifsPage() {
  return (
    <SiteShell>
      <PricingSection />
      <section className="pass" id="pass">
        <div className="pass__copy">
          <h2 className="h1">Pass Grand événement</h2>
          <p>
            Pour un concert ou un festival de plusieurs milliers de personnes, les billets ne comptent plus dans le
            quota d&apos;invités de votre forfait. L&apos;équipe active le pass après paiement.
          </p>
          <p className="pass__note">
            <SiteIcon name="ticket" /> Commission de 3 à 10 % sur les billets et les dons, en plus de l&apos;abonnement.
          </p>
        </div>
        <div className="pass__grid">
          {BIG_EVENT_PASS_TIERS.map((tier) => (
            <div className="pass__tile reveal" key={tier.capacity}>
              <strong>{formatPassCapacity(tier.capacity)}</strong>
              <span>places</span>
              <em>{formatFc(tier.priceFc)}</em>
            </div>
          ))}
          <Link className="pass__tile pass__tile--more reveal" href="/entreprise">
            <strong>20 000+</strong>
            <span>places</span>
            <em>Sur devis <SiteIcon name="arrow-up-right" /></em>
          </Link>
        </div>
      </section>
      <FaqSection
        ids={['plans-quotas', 'guest-quota-period', 'b2c-annual', 'upgrade', 'big-event-pass', 'free-trial']}
        title="Questions<br />sur les tarifs"
      />
      <SiteCta />
    </SiteShell>
  );
}
