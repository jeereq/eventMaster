// Scénario 2 : 500 acheteurs choisissent leurs sièges dans la même minute, souvent les mêmes.
// Critère : aucune place perdue ni attribuée deux fois (le contrôle final est dans verify.ts).
import { Stats, call, criterion, finish, loadRun, pick, randInt, runWorkers } from './lib.mjs';

const run = loadRun();
const { slug, tables } = run.seated;
const buyers = run.buyers.slice(0, Number(process.env.LOADTEST_SEATED_BUYERS || 500));
const checkout = new Stats('Commandes avec siège');
const taken = new Map();
let doubleConfirmed = 0;

// Une partie des sièges est très demandée (premiers rangs) pour provoquer des collisions.
const hotTables = tables.slice(0, Math.max(1, Math.ceil(tables.length / 6)));

console.log(`Places : ${buyers.length} acheteurs sur « ${slug} » (${tables.length} rangs).`);

await runWorkers(buyers.length, async (i) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const table = Math.random() < 0.6 ? pick(hotTables) : pick(tables);
    const count = randInt(1, 2);
    const start = randInt(0, table.capacity - count);
    const seats = Array.from({ length: count }, (_, k) => ({ tableId: table.id, seatIndex: start + k }));
    const res = await call(checkout, 'POST', `/public/events/${slug}/checkout`, {
      token: buyers[i],
      body: { buyerName: `Acheteur ${i + 1}`, buyerPhone: '243810000000', quantity: count, seats },
    });
    if (res.status === 201 || res.status === 200) {
      for (const s of seats) {
        const key = `${s.tableId}#${s.seatIndex}`;
        if (taken.has(key)) doubleConfirmed++;
        taken.set(key, i);
      }
      return false;
    }
  }
  return false;
});

console.log(`\n${checkout.summary()}\n${taken.size} sièges confirmés.\n`);
finish([
  criterion('Aucun siège confirmé à deux acheteurs', doubleConfirmed === 0, `${doubleConfirmed} doublons`),
  criterion('Aucune erreur serveur', checkout.count(500) === 0 && checkout.networkErrors === 0, `${checkout.count(500)} erreurs 500`),
  criterion('Les collisions sont refusées proprement', checkout.count(409) + checkout.count(400) > 0, `${checkout.count(409) + checkout.count(400)} refus`),
]);
