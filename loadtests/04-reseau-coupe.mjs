// Scénario 4 : 4 agents hors ligne pendant 10 min, puis synchronisation au retour du réseau.
// Les agents valident chacun leur file, avec des badges en commun (même invité à deux portes).
// Critères : aucune entrée perdue, chaque doublon signalé.
import { Stats, call, criterion, finish, loadRun } from './lib.mjs';

const run = loadRun();
const { eventId, guestIds } = run.offline;
const agents = run.agents.slice(0, 4);
const sync = new Stats('Synchronisation');
const snapshot = new Stats('Liste hors connexion');

// Chaque agent télécharge la liste avant la coupure.
await Promise.all(agents.map((token) => call(snapshot, 'GET', `/events/${eventId}/protocol/offline-snapshot`, { token })));

// Pendant la coupure : 300 entrées par agent ; 40 badges passent à deux portes.
const perAgent = 300;
const shared = guestIds.slice(0, 40);
const queues = agents.map((_, a) => {
  const own = guestIds.slice(40 + a * perAgent, 40 + (a + 1) * perAgent - (a < 2 ? 20 : 0));
  const dup = a < 2 ? shared.slice(a * 20, a * 20 + 20) : shared.slice((a - 2) * 20, (a - 2) * 20 + 20);
  const base = Date.now() - 10 * 60_000;
  return [...own, ...dup].map((guestId, k) => ({ guestId, at: new Date(base + k * 1500).toISOString() }));
});
const expectedUnique = new Set(queues.flat().map((q) => q.guestId)).size;
const expectedDuplicates = queues.flat().length - expectedUnique;

// Retour du réseau : les 4 portes envoient en même temps.
const results = await Promise.all(
  agents.map((token, a) => call(sync, 'POST', `/events/${eventId}/protocol/offline-sync`, { token, body: { checkIns: queues[a] } })),
);
const accepted = results.reduce((s, r) => s + (r.data?.accepted?.length || 0), 0);
const duplicates = results.reduce((s, r) => s + (r.data?.duplicates?.length || 0), 0);
const rejected = results.reduce((s, r) => s + (r.data?.rejected?.length || 0), 0);

console.log(`\n${snapshot.summary()}\n${sync.summary()}\n${accepted} acceptées, ${duplicates} doublons, ${rejected} refusées.\n`);
finish([
  criterion('Listes téléchargées par les 4 agents', snapshot.count(200) === agents.length),
  criterion('Aucune entrée perdue', accepted === expectedUnique, `${accepted} / ${expectedUnique}`),
  criterion('Chaque doublon signalé', duplicates === expectedDuplicates, `${duplicates} / ${expectedDuplicates}`),
  criterion('Aucune entrée refusée à tort', rejected === 0),
]);
