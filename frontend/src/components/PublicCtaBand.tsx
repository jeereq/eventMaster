'use client';

import Link from 'next/link';
import { ArrowRight } from '@/components/icons';
import { useMessagingChannels } from '@/hooks/useMessagingChannels';

/** Appel final des pages publiques, comme sur l'accueil : un titre, un bouton. */
export default function PublicCtaBand({
  title,
  primaryHref,
  primaryLabel,
}: {
  title: string;
  primaryHref: string;
  primaryLabel: string;
}) {
  const messaging = useMessagingChannels();
  return (
    <section className="mt-[clamp(24px,3vw,40px)] bg-[#341500] py-[clamp(56px,6vw,84px)] text-white">
      <div className="page-container flex flex-col items-center gap-7 text-center">
        <h2 className="em-landing-heading em-cta-title max-w-3xl">
          {messaging.adapt(title).replace(/ ([?!:;»])/g, '\u00a0$1')}
        </h2>
        <Link
          href={primaryHref}
          className="group inline-flex min-h-[50px] items-center gap-3.5 rounded-[6px] bg-[#b94c1e] py-1.5 pl-5 pr-1.5 text-base font-semibold tracking-[-0.01em] text-white transition-colors hover:bg-[#9f3f16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#341500]"
        >
          {primaryLabel}
          <span className="grid size-[38px] shrink-0 place-items-center rounded-[5px] bg-[#1a3d35] transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none">
            <ArrowRight className="size-5" aria-hidden />
          </span>
        </Link>
      </div>
    </section>
  );
}
