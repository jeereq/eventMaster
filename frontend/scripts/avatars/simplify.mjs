/** Allège les maillages détaillés (3 niveaux de détail partageant les mêmes sommets) et les range dans un seul fichier. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [, , simplifierPath, src, out] = process.argv;
const { MeshoptSimplifier: S } = await import(pathToFileURL(simplifierPath).href);
await S.ready;
// Triangles visés : de près, à table, au fond de la salle.
const TARGET = { corps: [4600, 1900, 640], tete: [5600, 1000, 300] };
const MORE = { 'm-costume': [6600, 2700, 760], 'm-smoking': [6200, 2600, 760], 'f-tailleur': [6000, 2500, 760], 'f-tresses': [4400, 950, 260], 'f-carre': [6400, 1300, 320], 'f-long': [4200, 900, 240], 'f-foulard': [6400, 1300, 340], 'f-robe': [5400, 2000, 640], 'f-evasee': [5600, 2100, 700], 'f-boubou': [4800, 2100, 760], 'm-boubou': [4800, 2100, 760] };
const names = fs.readdirSync(src).filter((f) => f.endsWith('.hi')).map((f) => f.slice(0, -3)).sort();
const manifest = {}; const chunks = []; let offset = 0;
const pad = (b) => { const r = b.length % 4; return r ? Buffer.concat([b, Buffer.alloc(4 - r)]) : b; };
let total = 0;
for (const name of names) {
  const meta = JSON.parse(fs.readFileSync(path.join(src, `${name}.json`))); const buf = fs.readFileSync(path.join(src, `${name}.hi`));
  const n = meta.v; let o = 0; const take = (T, c) => { const a = new T(buf.buffer.slice(buf.byteOffset + o, buf.byteOffset + o + c * T.BYTES_PER_ELEMENT)); o += c * T.BYTES_PER_ELEMENT; return a; };
  const pos = take(Float32Array, n * 3), nor = take(Float32Array, n * 3), uv = take(Float32Array, n * 2), zone = take(Float32Array, n), si = take(Uint8Array, n * 4), sw = take(Uint8Array, n * 4), expr = take(Float32Array, n * 4), idx = take(Uint32Array, meta.t * 3);
  // Poids : la coiffure, les yeux et les bijoux se réduisent plus fort que le visage.
  const attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { attr.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2] * 3, uv[i * 2 + 1] * 3], i * 5); }
  // Cheveux crépus : chaque couche est allégée à part, et l'on en garde moins de loin.
  const COIL = 8; const layers = new Set(zone.filter((z) => z >= COIL)).size;
  const keepLayer = (z, level) => { const r = (z - COIL + 1) / layers; return level === 0 || (level === 1 ? z === COIL + layers - 1 || Math.abs(r - .6) < .51 / layers : z === COIL + Math.max(0, Math.round(layers * .7) - 1)); };
  const byZone = new Map();
  for (let t = 0; t < idx.length; t += 3) { const z = zone[idx[t]]; if (!byZone.has(z)) byZone.set(z, []); byZone.get(z).push(idx[t], idx[t + 1], idx[t + 2]); }
  const area = (l) => { let a = 0; for (let t = 0; t < l.length; t += 3) { const [A, B, C] = [l[t] * 3, l[t + 1] * 3, l[t + 2] * 3]; const u = [0, 1, 2].map((k) => pos[B + k] - pos[A + k]), v = [0, 1, 2].map((k) => pos[C + k] - pos[A + k]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; } return a; };
  const lods = [];
  for (const target of MORE[name] ?? TARGET[meta.kind]) {
    const all = []; const level = lods.length;
    // Part de chaque matière : selon sa surface, avec un bonus au visage et aux mains vus de près.
    const boost = meta.kind === 'tete' ? { 0: level === 0 ? 3 : 2.2, 4: 3, 3: 1.6, 5: 3, 6: 3, 7: 1.4 } : { 0: [2.4, 1.3, .9][level], 5: .8, 6: .8 };
    const share = new Map(); let sum = 0;
    for (const [z, l] of byZone) {
      if (z >= COIL || meta.fixed?.[z]) continue; const w = Math.sqrt(area(l)) * (boost[z] ?? 1); share.set(z, w); sum += w; }
    const wn = [.35, .14, .06][level], wu = [.25, .16, .12][level];
    for (const [z, l] of byZone) {
      if (z >= COIL && !keepLayer(z, level)) continue;
      if (meta.fixed?.[z]) { all.push(...meta.fixed[z][level]); continue; }      // nattes : découpées d'avance, brin par brin
      const want = z >= COIL ? Math.min(l.length, [name === 'f-chignon' ? 640 : layers > 6 ? 330 : 260, name === 'f-chignon' ? 240 : 170, 90][level] * 3) : Math.min(l.length, Math.max(z === 6 && meta.kind === 'tete' ? 0 : 24, Math.floor((target * share.get(z)) / sum) * 3));
      if (want < 12) continue;
      // Loin, les bijoux et les yeux ne se voient plus que comme une tache : on garde le minimum.
      const [r] = l.length > want ? S.simplifyWithAttributes(new Uint32Array(l), pos, 3, attr, 5, [wn, wn, wn, wu, wu], null, want, 1, z === 1 && target > 3000 && /^f-(robe|evasee|tunique)$/.test(name) ? ['LockBorder'] : []) : [new Uint32Array(l)];
      let res = r;
      if (res.length > want * 1.35 && S.simplifySloppy && target < 1200) { const [q] = S.simplifySloppy(new Uint32Array(l), pos, 3, null, want, 1); if (q.length >= 12) res = q; }
      all.push(...res);
    }
    lods.push(all);
  }
  // Sommets utilisés, rangés du niveau le plus léger au plus détaillé.
  const map = new Map(); for (const l of [...lods].reverse()) for (const i of l) if (!map.has(i)) map.set(i, map.size);
  const m = map.size; const P = new Int16Array(m * 4), N = new Int8Array(m * 4), U = new Uint16Array(m * 2), SI = new Uint8Array(m * 4), SW = new Uint8Array(m * 4), X = new Int8Array(m * 4);
  for (const [i, j] of map) {
    for (let k = 0; k < 3; k++) { P[j * 4 + k] = Math.round((pos[i * 3 + k] / 2.2) * 32767); X[j * 4 + k] = Math.round(Math.max(-1, Math.min(1, expr[i * 4 + k] / (expr[i * 4 + 3] === 3 ? 0.25 : 0.03))) * 127); N[j * 4 + k] = Math.round(Math.max(-1, Math.min(1, nor[i * 3 + k])) * 127); }
    N[j * 4 + 3] = Math.min(COIL, zone[i]); X[j * 4 + 3] = expr[i * 4 + 3]; for (let k = 0; k < 2; k++) U[j * 2 + k] = Math.round(Math.max(0, Math.min(1, uv[i * 2 + k])) * 65535);
    for (let k = 0; k < 4; k++) { SI[j * 4 + k] = si[i * 4 + k]; SW[j * 4 + k] = sw[i * 4 + k]; }
  }
  const flat = []; const ranges = []; for (const l of lods) { ranges.push([flat.length, l.length]); for (const i of l) flat.push(map.get(i)); }
  if (m > 65535) throw new Error('trop de sommets');
  const parts = [P, N, U, SI, SW, ...(meta.kind === 'tete' ? [X] : []), new Uint16Array(flat)].map((a) => pad(Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
  const b = Buffer.concat(parts); manifest[name] = { sexe: meta.sex, genre: meta.kind, a: meta.mapA, b: meta.mapB, c: meta.mapC ?? null, boucle: meta.coil ?? 0, debut: offset, sommets: m, indices: flat.length, niveaux: ranges }; chunks.push(b); offset += b.length; total += m;
  console.log(name.padEnd(12), 'sommets', String(m).padStart(5), 'triangles', lods.map((l) => l.length / 3).join(' / '));
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'avatars.bin'), Buffer.concat(chunks)); fs.writeFileSync(path.join(out, 'avatars.json'), JSON.stringify(manifest));
console.log('octets', offset);
