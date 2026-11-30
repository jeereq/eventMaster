/**
 * Données fictives pour les tests de charge « grands événements ».
 * À lancer UNIQUEMENT sur une base de test : le script refuse une base qui ne s'appelle pas
 * *test*, *staging* ou *loadtest*, sauf LOADTEST_ALLOW_ANY_DB=1.
 *
 *   cd backend && npx ts-node --transpile-only scripts/loadtest/seed.ts
 *
 * Variables : LOADTEST_BUYERS (2000), LOADTEST_TICKETS (15000), LOADTEST_SEAT_TABLES (60),
 * LOADTEST_ENTRY_GUESTS (15000), LOADTEST_AGENTS (12), LOADTEST_OUT (../loadtests/.data/run.json).
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { prisma } from '../../src/db';
import { signUserToken } from '../../src/middleware/auth';

const env = (name: string, fallback: number) => {
  const n = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const BUYERS = env('LOADTEST_BUYERS', 2000);
const TICKETS = env('LOADTEST_TICKETS', 15000);
const SEAT_TABLES = env('LOADTEST_SEAT_TABLES', 60);
const SEATS_PER_TABLE = 10;
const ENTRY_GUESTS = env('LOADTEST_ENTRY_GUESTS', 15000);
const AGENTS = env('LOADTEST_AGENTS', 12);
const OUT = resolve(process.env.LOADTEST_OUT || resolve(__dirname, '../../../loadtests/.data/run.json'));

function assertTestDatabase() {
  const url = process.env.DATABASE_URL || '';
  const name = url.split('/').pop()?.split('?')[0] || '';
  if (process.env.LOADTEST_ALLOW_ANY_DB === '1') return;
  if (!/test|staging|loadtest/i.test(name)) {
    throw new Error(`Base « ${name} » refusée : lancez les tests de charge sur une base de test (nom contenant test, staging ou loadtest).`);
  }
}

async function createInBatches<T>(rows: T[], size: number, write: (batch: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await write(rows.slice(i, i + size));
}

async function main() {
  assertTestDatabase();
  const run = Date.now().toString(36);
  const inFuture = new Date(Date.now() + 30 * 24 * 3600 * 1000);
  const passwordHash = 'loadtest-no-login';
  console.log(`[seed] run ${run}`);

  const tenant = await prisma.tenant.create({
    data: { name: `Test de charge ${run}`, plan: 'ENTERPRISE_3', licenseActive: true },
  });

  // Agents d'accueil : membres MANAGER de l'organisation (accès protocole).
  const agents = [];
  for (let i = 0; i < AGENTS; i++) {
    const u = await prisma.user.create({
      data: {
        email: `agent${i}-${run}@loadtest.invalid`,
        name: `Agent ${i + 1}`,
        passwordHash,
        tenantId: tenant.id,
        orgRole: 'MANAGER',
      },
      select: { id: true, tokenVersion: true },
    });
    agents.push(u);
  }
  await prisma.tenant.update({ where: { id: tenant.id }, data: { managerId: agents[0].id } });

  const buyerRows = Array.from({ length: BUYERS }, (_, i) => ({
    id: randomUUID(),
    email: `acheteur${i}-${run}@loadtest.invalid`,
    name: `Acheteur ${i + 1}`,
    passwordHash,
  }));
  await createInBatches(buyerRows, 1000, (batch) => prisma.user.createMany({ data: batch }));
  console.log(`[seed] ${AGENTS} agents, ${BUYERS} acheteurs`);

  // 1. Ouverture de billetterie : 3 zones, billets gratuits (pas de paiement externe), pass actif.
  const zoneSplit = [0.15, 0.35, 0.5];
  const zones = [
    { id: 'or', name: 'Or', priceFc: 0, maxSeats: Math.round(TICKETS * zoneSplit[0]) },
    { id: 'argent', name: 'Argent', priceFc: 0, maxSeats: Math.round(TICKETS * zoneSplit[1]) },
    { id: 'bronze', name: 'Bronze', priceFc: 0, maxSeats: 0 },
  ];
  zones[2].maxSeats = TICKETS - zones[0].maxSeats - zones[1].maxSeats;
  const opening = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      title: `Concert test ${run}`,
      slug: `loadtest-ouverture-${run}`,
      date: inFuture,
      location: 'Stade de test',
      eventKind: 'CONCERT',
      isPublic: true,
      ticketingEnabled: true,
      ticketPriceFc: 0,
      ticketPricingMode: 'by_zone',
      ticketsTotal: TICKETS,
      bigEventCapacity: TICKETS,
      bigEventActivatedAt: new Date(),
      tablePlan: { tables: [], pricingZones: zones },
    },
  });

  // 2. Places attribuées : plan de tables, choix du siège.
  const tables = Array.from({ length: SEAT_TABLES }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Rang ${i + 1}`,
    capacity: SEATS_PER_TABLE,
    shape: 'rect',
    x: 40 + (i % 10) * 90,
    y: 40 + Math.floor(i / 10) * 90,
    seats: {} as Record<string, string | null>,
  }));
  const seated = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      title: `Spectacle placé test ${run}`,
      slug: `loadtest-places-${run}`,
      date: inFuture,
      location: 'Salle de test',
      eventKind: 'SHOW',
      isPublic: true,
      ticketingEnabled: true,
      ticketPriceFc: 0,
      ticketsTotal: SEAT_TABLES * SEATS_PER_TABLE,
      seatSelectionEnabled: true,
      bigEventCapacity: 5000,
      bigEventActivatedAt: new Date(),
      tablePlan: { tables },
    },
  });

  // 3. Entrée : liste d'invités confirmés, contrôlés par les agents.
  const entry = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      title: `Entrée test ${run}`,
      date: inFuture,
      location: 'Stade de test',
      eventKind: 'CONCERT',
      bigEventCapacity: ENTRY_GUESTS,
      bigEventActivatedAt: new Date(),
    },
  });
  const guestIds: string[] = [];
  const guestRows = Array.from({ length: ENTRY_GUESTS }, (_, i) => {
    const id = randomUUID();
    guestIds.push(id);
    return {
      id,
      eventId: entry.id,
      firstName: 'Invité',
      lastName: String(i + 1).padStart(5, '0'),
      email: `invite${i}-${run}@loadtest.invalid`,
      rsvp: 'ACCEPTED',
    };
  });
  await createInBatches(guestRows, 2000, (batch) => prisma.guest.createMany({ data: batch }));

  // 4. Réseau coupé : petit événement à part, pour compter exactement les entrées.
  const offline = await prisma.event.create({
    data: { tenantId: tenant.id, title: `Hors ligne test ${run}`, date: inFuture, location: 'Porte de test' },
  });
  const offlineIds: string[] = [];
  const offlineRows = Array.from({ length: 2000 }, (_, i) => {
    const id = randomUUID();
    offlineIds.push(id);
    return {
      id,
      eventId: offline.id,
      firstName: 'Invité',
      lastName: `HL${i + 1}`,
      email: `hl${i}-${run}@loadtest.invalid`,
      rsvp: 'ACCEPTED',
    };
  });
  await prisma.guest.createMany({ data: offlineRows });
  console.log(`[seed] événements créés ; ${ENTRY_GUESTS} invités à l'entrée`);

  const buyers = buyerRows.map((b) => signUserToken({ userId: b.id, tenantId: null, role: 'USER', tv: 0 }, '12h'));
  const agentTokens = agents.map((a) => signUserToken({ userId: a.id, tenantId: tenant.id, role: 'USER', tv: a.tokenVersion }, '12h'));

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        run,
        tenantId: tenant.id,
        opening: { eventId: opening.id, slug: opening.slug, tickets: TICKETS, zones },
        seated: { eventId: seated.id, slug: seated.slug, tables: tables.map((t) => ({ id: t.id, capacity: t.capacity })) },
        entry: { eventId: entry.id, guestIds },
        offline: { eventId: offline.id, guestIds: offlineIds },
        buyers,
        agents: agentTokens,
      },
      null,
      0,
    ),
  );
  console.log(`[seed] jetons et identifiants écrits dans ${OUT}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
