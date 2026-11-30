// Scénario 3 : entrée. 12 agents, 200 scans par minute pendant 45 min (durée réglable).
// Critères : réponse en moins de 1 s, aucun agent bloqué, chaque double scan détecté.
import { Stats, call, criterion, finish, loadRun, pick, runWorkers, sleep } from './lib.mjs';

const run = loadRun();
const { eventId, guestIds } = run.entry;
const agents = run.agents;
const minutes = Number(process.env.LOADTEST_MINUTES || 45);
const perMinute = Number(process.env.LOADTEST_SCANS_PER_MINUTE || 200);
const doubleRate = 0.05;
const scan = new Stats('Lecture du badge');
const checkIn = new Stats('Validation');
const admitted = [];
let doubles = 0;
let doublesCaught = 0;
let next = 0;
const end = Date.now() + minutes * 60_000;
const gapMs = Math.round((60_000 * agents.length) / perMinute);

console.log(`Entrée : ${agents.length} agents, ${perMinute} scans/min pendant ${minutes} min.`);

await runWorkers(agents.length, async (i) => {
  if (Date.now() > end || next >= guestIds.length) return false;
  const t0 = Date.now();
  const replay = admitted.length > 0 && Math.random() < doubleRate;
  const guestId = replay ? pick(admitted) : guestIds[next++];
  const token = agents[i];
  const s = await call(scan, 'POST', `/events/${eventId}/protocol/scan`, { token, body: { payload: `https://eventmaster.cd/rsvp/${guestId}` } });
  if (replay) doubles++;
  if (s.status === 200 && s.data?.guest?.checkedInAt) {
    if (replay) doublesCaught++;
  } else if (s.status === 200) {
    const c = await call(checkIn, 'POST', `/events/${eventId}/guests/${guestId}/check-in`, { token, body: {} });
    if (c.status === 200) admitted.push(guestId);
    else if (c.status === 409 && replay) doublesCaught++;
  }
  await sleep(Math.max(0, gapMs - (Date.now() - t0)));
  return true;
});

console.log(`\n${scan.summary()}\n${checkIn.summary()}\n${admitted.length} entrées, ${doubles} doubles scans tentés.\n`);
const worst = Math.max(scan.percentile(95), checkIn.percentile(95));
finish([
  criterion('Réponse en moins de 1 s (p95)', worst < 1000, `p95 ${worst} ms`),
  criterion('Aucun agent bloqué (pas d’erreur serveur ni réseau)', scan.count(500) + checkIn.count(500) + scan.networkErrors + checkIn.networkErrors === 0),
  criterion('Chaque double scan est détecté', doublesCaught === doubles, `${doublesCaught} / ${doubles}`),
]);
