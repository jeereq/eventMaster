// Scénario 1 : ouverture de billetterie. 2 000 acheteurs simultanés, 15 000 billets sur 3 zones.
// Critères : aucune survente (contrôlée ensuite par verify.ts), 95 % des commandes créées en moins de 2 s.
import { Stats, call, criterion, finish, loadRun, pick, randInt, runWorkers } from './lib.mjs';

const run = loadRun();
const { slug, zones, tickets } = run.opening;
const buyers = run.buyers;
const checkout = new Stats('Commandes');
const queue = new Stats('File d’attente');
let sold = 0;
const soldOutZones = new Set();
const started = Date.now();

console.log(`Ouverture : ${buyers.length} acheteurs sur « ${slug} » (${tickets} billets).`);

await runWorkers(buyers.length, async (i) => {
  const token = buyers[i];
  // Chaque acheteur prend un numéro et attend son tour, comme sur le site.
  const joined = await call(queue, 'POST', `/public/events/${slug}/queue`, {});
  let ticket = joined.data?.ticket || null;
  let admitted = joined.data?.admitted !== false;
  // Le site interroge la position toutes les 5 s.
  for (let wait = 0; !admitted && wait < 120; wait++) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await call(queue, 'GET', `/public/events/${slug}/queue?ticket=${encodeURIComponent(ticket || '')}`);
    admitted = st.data?.admitted !== false;
  }

  // Comme un vrai acheteur : une ou deux commandes, réessai seulement si la zone choisie se remplit.
  let nextQuantity = null;
  let orders = 0;
  const wanted = randInt(1, 2);
  for (let attempt = 0; attempt < 6 && orders < wanted; attempt++) {
    const open = zones.filter((z) => !soldOutZones.has(z.id));
    if (!open.length) return false;
    const zone = pick(open);
    const quantity = nextQuantity ?? randInt(2, 8);
    nextQuantity = null;
    const res = await call(checkout, 'POST', `/public/events/${slug}/checkout`, {
      token,
      body: { buyerName: `Acheteur ${i + 1}`, buyerPhone: '243810000000', quantity, pricingZoneId: zone.id, queueTicket: ticket },
    });
    const message = res.data?.error || '';
    const left = /ne reste que (\d+)/i.exec(message);
    if (res.status === 201 || res.status === 200) {
      sold += quantity;
      orders++;
    }
    else if (left) nextQuantity = Number(left[1]);
    else if (res.status === 409 || /complet|plus de place|épuis/i.test(message)) soldOutZones.add(zone.id);
    else if (res.status === 429 && res.data?.code === 'SALES_QUEUE') {
      const again = await call(queue, 'POST', `/public/events/${slug}/queue`, {});
      ticket = again.data?.ticket || ticket;
    }
  }
  return false;
});

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n${checkout.summary()}\n${queue.summary()}\nDurée ${seconds} s, ${sold} billets vendus selon les réponses.\n`);
const created = checkout.count(201) + checkout.count(200);
finish([
  criterion('95 % des commandes créées en moins de 2 s', checkout.percentile(95) < 2000, `p95 ${checkout.percentile(95)} ms`),
  criterion('Aucune erreur serveur', checkout.count(500) === 0 && checkout.networkErrors === 0, `${checkout.count(500)} erreurs 500`),
  criterion('Peu de demandes refusées pour surcharge', checkout.count(503) <= created * 0.01, `${checkout.count(503)} réponses 503`),
  criterion('Des commandes ont abouti', created > 0, `${created} commandes`),
  criterion('Pas plus de billets vendus que de places', sold <= tickets, `${sold} / ${tickets}, vérifier aussi avec verify.ts`),
]);
