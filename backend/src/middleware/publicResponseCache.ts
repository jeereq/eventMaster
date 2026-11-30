import type { NextFunction, Request, Response } from 'express';

/**
 * Cache court des pages publiques (fiche événement, liste, plan des places).
 *
 * À l'ouverture des ventes d'un concert, des milliers de téléphones ouvrent la même fiche
 * dans la même minute. Ici, une seule requête va en base ; les autres reçoivent sa réponse,
 * puis la copie sert quelques secondes. L'achat, lui, revérifie toujours tout en base.
 * Seules les réponses 200 sont gardées. À ne poser que sur des routes dont la réponse ne dépend
 * pas de qui la demande (pas d'optionalAuth ni de requireAuth).
 */
type Entry = { body: unknown; expiresAt: number };

export class ResponseCache {
  private entries = new Map<string, Entry>();
  private inflight = new Map<string, Promise<unknown | undefined>>();

  private readonly maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now()): unknown | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.body;
  }

  set(key: string, body: unknown, ttlMs: number, now = Date.now()) {
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { body, expiresAt: now + ttlMs });
  }

  /** Requête en cours pour cette clé : les suivantes attendent sa réponse. */
  pending(key: string) {
    return this.inflight.get(key);
  }

  track(key: string): (body: unknown | undefined) => void {
    let resolve!: (b: unknown | undefined) => void;
    this.inflight.set(key, new Promise((r) => (resolve = r)));
    return (body) => {
      this.inflight.delete(key);
      resolve(body);
    };
  }

  clear() {
    this.entries.clear();
  }
}

const shared = new ResponseCache();

export function publicResponseCache(ttlMs: number, cache: ResponseCache = shared) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') return next();
    const key = req.originalUrl;
    const browserMaxAge = Math.max(1, Math.floor(ttlMs / 1000));
    const sendCached = (body: unknown) => {
      res.setHeader('Cache-Control', `public, max-age=${browserMaxAge}`);
      res.setHeader('X-Public-Cache', 'HIT');
      return res.json(body);
    };

    const hit = cache.get(key);
    if (hit !== undefined) return sendCached(hit);

    const waiting = cache.pending(key);
    if (waiting) {
      const body = await waiting;
      if (body !== undefined) return sendCached(body);
      return next();
    }

    const done = cache.track(key);
    const originalJson = res.json.bind(res);
    res.json = (body: unknown) => {
      if (res.statusCode === 200) {
        cache.set(key, body, ttlMs);
        res.setHeader('Cache-Control', `public, max-age=${browserMaxAge}`);
        done(body);
      } else {
        done(undefined);
      }
      return originalJson(body);
    };
    res.on('close', () => done(undefined));
    return next();
  };
}
