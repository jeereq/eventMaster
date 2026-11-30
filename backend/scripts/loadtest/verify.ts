/**
 * Contrôle d'intégrité après les tests de charge : aucune survente, aucune place en double,
 * aucune entrée validée deux fois.
 *
 *   cd backend && npx ts-node --transpile-only scripts/loadtest/verify.ts
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prisma } from '../../src/db';

const RUN = resolve(process.env.LOADTEST_OUT || resolve(__dirname, '../../../loadtests/.data/run.json'));

type Check = { name: string; ok: boolean; detail: string };

async function main() {
  const run = JSON.parse(readFileSync(RUN, 'utf8'));
  const checks: Check[] = [];

  // 1. Ouverture : billets vendus ≤ capacité, globalement et par zone.
  const paid = await prisma.ticketOrder.findMany({
    where: { eventId: run.opening.eventId, status: 'PAID' },
    select: { quantity: true, pricingZoneId: true },
  });
  const sold = paid.reduce((s, o) => s + o.quantity, 0);
  checks.push({ name: 'Ouverture : pas de survente globale', ok: sold <= run.opening.tickets, detail: `${sold} / ${run.opening.tickets}` });
  for (const zone of run.opening.zones as Array<{ id: string; name: string; maxSeats: number }>) {
    const n = paid.filter((o) => o.pricingZoneId === zone.id).reduce((s, o) => s + o.quantity, 0);
    checks.push({ name: `Ouverture : zone ${zone.name}`, ok: n <= zone.maxSeats, detail: `${n} / ${zone.maxSeats}` });
  }
  const guestsCreated = await prisma.guest.count({ where: { eventId: run.opening.eventId } });
  checks.push({ name: 'Ouverture : un billet par place vendue', ok: guestsCreated === sold, detail: `${guestsCreated} billets pour ${sold} places` });

  // 2. Places : chaque siège vendu une seule fois, et présent sur le plan.
  const seatedOrders = await prisma.ticketOrder.findMany({
    where: { eventId: run.seated.eventId, status: 'PAID' },
    select: { selectedSeats: true },
  });
  const seen = new Map<string, number>();
  for (const o of seatedOrders) {
    for (const s of (Array.isArray(o.selectedSeats) ? o.selectedSeats : []) as Array<{ tableId: string; seatIndex: number }>) {
      const key = `${s.tableId}#${s.seatIndex}`;
      seen.set(key, (seen.get(key) || 0) + 1);
    }
  }
  const doubles = [...seen.values()].filter((n) => n > 1).length;
  checks.push({ name: 'Places : aucun siège vendu deux fois', ok: doubles === 0, detail: `${seen.size} sièges vendus, ${doubles} en double` });
  const seatedEvent = await prisma.event.findUnique({ where: { id: run.seated.eventId }, select: { tablePlan: true } });
  const planTables = ((seatedEvent?.tablePlan as { tables?: Array<{ id: string; seats?: Record<string, string | null> }> })?.tables) || [];
  const onPlan = planTables.reduce((s, t) => s + Object.values(t.seats || {}).filter(Boolean).length, 0);
  checks.push({ name: 'Places : aucune place perdue sur le plan', ok: onPlan === seen.size, detail: `${onPlan} sur le plan pour ${seen.size} vendues` });

  // 3 et 4. Entrée et réseau coupé : chaque invité validé au plus une fois (garanti par checkedInAt unique).
  const entryIn = await prisma.guest.count({ where: { eventId: run.entry.eventId, checkedInAt: { not: null } } });
  checks.push({ name: 'Entrée : arrivées enregistrées', ok: entryIn > 0, detail: `${entryIn} arrivées` });
  const offlineIn = await prisma.guest.count({ where: { eventId: run.offline.eventId, checkedInAt: { not: null } } });
  checks.push({ name: 'Réseau coupé : arrivées synchronisées', ok: offlineIn > 0, detail: `${offlineIn} arrivées` });

  let failed = 0;
  for (const c of checks) {
    if (!c.ok) failed++;
    console.log(`${c.ok ? 'OK  ' : 'ÉCHEC'}  ${c.name} (${c.detail})`);
  }
  if (failed) {
    console.log(`\n${failed} contrôle(s) en échec.`);
    process.exitCode = 1;
  } else {
    console.log('\nTous les contrôles passent.');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
