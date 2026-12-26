'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Armchair, Box, Building2, Clapperboard, GlassWater, LayoutTemplate, Mail, Ticket, Truck, Users, Wallet, type LucideIcon } from '@/components/icons';
import { usePlatformSite } from '@/context/PlatformSiteContext';
import { MARKET_LINKS, MODEL_LINKS, STUDIO_LINKS } from '@/content/site/discover';
import { cn } from '@/lib/cn';

const ICONS: Record<string, LucideIcon> = {
  armchair: Armchair,
  box: Box,
  'building-2': Building2,
  clapperboard: Clapperboard,
  'glass-water': GlassWater,
  'layout-template': LayoutTemplate,
  mail: Mail,
  ticket: Ticket,
  truck: Truck,
  users: Users,
  wallet: Wallet,
};

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

/**
 * Accès directs des accueils du tableau de bord : rayons du marketplace, simulateurs et modèles.
 * `showMarketplace={false}` quand la page montre déjà les rayons (accueil client).
 */
export default function DashboardDiscover({ showMarketplace = true, className }: { showMarketplace?: boolean; className?: string }) {
  const { site } = usePlatformSite();
  const studios = STUDIO_LINKS.filter((s) => site?.studioVisibility?.[s.id] !== false);
  const tools = [
    ...studios.map((s) => ({ key: s.id, name: s.name, short: s.short, icon: s.icon, href: s.dashboardHref })),
    ...MODEL_LINKS.map((m) => ({ key: m.id, name: m.name, short: m.short, icon: m.icon, href: m.href })),
  ];

  return (
    <div className={cn('space-y-6', className)}>
      {showMarketplace ? (
        <section aria-labelledby="discover-market" className="rounded-3xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="discover-market" className="text-base font-semibold text-foreground">Trouver sur le marketplace</h2>
            <Link href="/dashboard/catalogue" className={cn('inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg text-sm font-semibold text-primary hover:underline', FOCUS)}>
              Tout explorer
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <ul className="mt-2 grid grid-cols-3 gap-2 lg:grid-cols-6">
            {MARKET_LINKS.map((item) => {
              const Icon = ICONS[item.icon];
              return (
                <li key={item.id}>
                  <Link
                    href={item.dashboardHref}
                    className={cn('group flex h-full min-h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-surface-muted/60 px-1 py-3 text-center transition hover:bg-primary/10', FOCUS)}
                  >
                    <Icon className="h-6 w-6 text-primary" aria-hidden />
                    <span className="text-xs font-semibold text-foreground sm:text-sm">{item.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="discover-tools" className="rounded-3xl border border-border bg-surface p-4 sm:p-5">
        <h2 id="discover-tools" className="text-base font-semibold text-foreground">Simulateurs et modèles</h2>
        <ul className="mt-2 grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
          {tools.map((tool) => {
            const Icon = ICONS[tool.icon];
            return (
              <li key={tool.key}>
                <Link
                  href={tool.href}
                  className={cn('group -mx-2 flex min-h-16 items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-muted', FOCUS)}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">{tool.name}</span>
                    <span className="block text-xs text-muted">{tool.short}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
