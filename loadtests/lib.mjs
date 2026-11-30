// Outils communs aux tests de charge : appels HTTP, mesure des temps, rapport.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export const API = (process.env.LOADTEST_API || 'http://localhost:5001/api').replace(/\/$/, '');

export function loadRun() {
  const file = resolve(process.env.LOADTEST_OUT || resolve(here, '.data/run.json'));
  return JSON.parse(readFileSync(file, 'utf8'));
}

export class Stats {
  constructor(name) {
    this.name = name;
    this.times = [];
    this.codes = new Map();
    this.networkErrors = 0;
  }
  record(ms, status) {
    this.times.push(ms);
    this.codes.set(status, (this.codes.get(status) || 0) + 1);
  }
  percentile(p) {
    if (!this.times.length) return 0;
    const sorted = [...this.times].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
  }
  count(status) {
    return this.codes.get(status) || 0;
  }
  summary() {
    const codes = [...this.codes.entries()].sort((a, b) => a[0] - b[0]).map(([c, n]) => `${c}×${n}`).join(' ');
    return `${this.name} : ${this.times.length} requêtes, p50 ${this.percentile(50)} ms, p95 ${this.percentile(95)} ms, max ${this.percentile(100)} ms — ${codes}${this.networkErrors ? ` — ${this.networkErrors} erreurs réseau` : ''}`;
  }
}

export async function call(stats, method, path, { token, body } = {}) {
  const started = performance.now();
  try {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    stats.record(Math.round(performance.now() - started), res.status);
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  } catch (err) {
    stats.networkErrors++;
    return { status: 0, data: { error: String(err?.message || err) } };
  }
}

/** Lance `workers` tâches en parallèle ; chacune boucle tant que `task` renvoie true. */
export async function runWorkers(workers, task) {
  await Promise.all(
    Array.from({ length: workers }, async (_, i) => {
      // eslint-disable-next-line no-await-in-loop
      while (await task(i)) {
        /* boucle */
      }
    }),
  );
}

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Affiche un critère et renvoie s'il passe. */
export function criterion(label, ok, detail) {
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${label}${detail ? ` (${detail})` : ''}`);
  return ok;
}

export function finish(results) {
  const failed = results.filter((r) => !r).length;
  if (failed) {
    console.log(`\n${failed} critère(s) en échec.`);
    process.exitCode = 1;
  } else {
    console.log('\nTous les critères passent.');
  }
}
