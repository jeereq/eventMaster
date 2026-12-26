import type { GuestSex } from './roomGuestSimulation.ts';

/** Clés sous lesquelles un formulaire d'invitation peut ranger la réponse « Femme / Homme / Autre ». */
const KEYS = new Set(['genre', 'gender', 'sexe', 'sex']);

const plain = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\.$/, '') : '';

function readAnswer(value: unknown): GuestSex | null {
  const v = plain(value);
  if (/^(femme|feminin|female|woman|f|madame|mme|mademoiselle|mlle)$/.test(v)) return 'female';
  if (/^(homme|masculin|male|man|m|h|monsieur|mr)$/.test(v)) return 'male';
  return null;
}

function readRecord(source: unknown): GuestSex | null {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  for (const [key, value] of Object.entries(source)) {
    if (!KEYS.has(plain(key))) continue;
    const sex = readAnswer(value);
    if (sex) return sex;
  }
  return null;
}

/**
 * Sexe indiqué par l'invité lui-même dans sa réponse, pour choisir son avatar.
 * « Autre », pas de réponse ou réponse inconnue : `null`, l'avatar reste tiré au sort.
 * On ne devine jamais à partir du prénom ; seule une civilité écrite devant le nom compte (« Mme Ilunga »).
 */
export function guestSexFromAnswers(preferences: unknown, name?: string | null): GuestSex | null {
  if (preferences && typeof preferences === 'object') {
    const p = preferences as Record<string, unknown>;
    const direct = readRecord(p.customFields) ?? readRecord(p);
    if (direct) return direct;
    if (Array.isArray(p.rsvpFormData)) {
      for (const field of p.rsvpFormData as Array<Record<string, unknown> | null>) {
        if (!field || (!KEYS.has(plain(field.analyticsKey)) && !KEYS.has(plain(field.label)))) continue;
        const sex = readAnswer(field.value);
        if (sex) return sex;
      }
    }
    // « Autre » est une réponse : la civilité ne la contredit pas.
    const answered = [p.customFields, p].some((r) => r && typeof r === 'object' && Object.entries(r).some(([k, v]) => KEYS.has(plain(k)) && plain(v)));
    if (answered) return null;
  }
  const title = /^\s*(mme\b|mlle\b|madame\b|mademoiselle\b|m\.|mr\b|monsieur\b)\.?\s*\S/i.exec(name ?? '');
  return title ? readAnswer(title[1]) : null;
}
