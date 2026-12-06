/**
 * Dépassement du forfait actuel (après une rétrogradation ou la fin d'une offre) :
 * rien n'est supprimé, mais on ne peut plus rien ajouter tant qu'on dépasse.
 * Seuls les éléments « stockés » comptent ; événements et invités se renouvellent par période.
 */

export type PlanOverageItem = {
  key: 'templates' | 'rooms' | 'services' | 'orgManagers';
  label: string;
  used: number;
  max: number;
};

type Quota = {
  usage: { templates: number; rooms: number; services: number; orgManagers: number };
  limits: { maxTemplates: number; maxRooms: number; maxServices: number; maxOrgManagers: number };
};

const UNLIMITED = 9999;

const ITEMS: Array<{
  key: PlanOverageItem['key'];
  usage: keyof Quota['usage'];
  limit: keyof Quota['limits'];
  label: (n: number) => string;
}> = [
  { key: 'rooms', usage: 'rooms', limit: 'maxRooms', label: (n) => (n > 1 ? 'salles' : 'salle') },
  { key: 'services', usage: 'services', limit: 'maxServices', label: (n) => (n > 1 ? 'prestations' : 'prestation') },
  { key: 'templates', usage: 'templates', limit: 'maxTemplates', label: (n) => (n > 1 ? 'modèles' : 'modèle') },
  { key: 'orgManagers', usage: 'orgManagers', limit: 'maxOrgManagers', label: (n) => (n > 1 ? 'managers' : 'manager') },
];

export function planOverageItems(quota: Quota | null | undefined): PlanOverageItem[] {
  if (!quota) return [];
  const out: PlanOverageItem[] = [];
  for (const item of ITEMS) {
    const used = quota.usage[item.usage] ?? 0;
    const max = quota.limits[item.limit] ?? 0;
    if (max >= UNLIMITED || max < 0) continue;
    if (used > max) out.push({ key: item.key, label: item.label(used), used, max });
  }
  return out;
}

/** Phrase du bandeau : « 5 salles pour 2 incluses, 3 managers pour 1 inclus ». */
export function planOverageSummary(items: PlanOverageItem[]): string | null {
  if (items.length === 0) return null;
  const parts = items.map((i) => {
    const feminine = i.key === 'rooms' || i.key === 'services';
    const included = feminine ? (i.max > 1 ? 'incluses' : 'incluse') : 'inclus';
    return `${i.used} ${i.label} pour ${i.max} ${included}`;
  });
  return `Vous dépassez votre forfait actuel : ${parts.join(', ')}. Rien n’est supprimé, mais vous ne pouvez plus en ajouter. Retirez-en ou passez à un forfait supérieur.`;
}

/**
 * Ce que le client dépasserait en passant au forfait visé (limites lues dans le catalogue).
 * Une limite absente du catalogue compte comme illimitée.
 */
export function targetPlanOverage(
  usage: Quota['usage'] | null | undefined,
  target: Partial<Quota['limits']> | null | undefined,
): PlanOverageItem[] {
  if (!usage || !target) return [];
  return planOverageItems({
    usage,
    limits: {
      maxTemplates: target.maxTemplates ?? UNLIMITED,
      maxRooms: target.maxRooms ?? UNLIMITED,
      maxServices: target.maxServices ?? UNLIMITED,
      maxOrgManagers: target.maxOrgManagers ?? UNLIMITED,
    },
  });
}

/** Avertissement avant une rétrogradation : « Avec ce forfait : 5 salles pour 2 incluses… ». */
export function downgradeWarning(items: PlanOverageItem[]): string | null {
  const summary = planOverageSummary(items);
  if (!summary) return null;
  const detail = summary.replace(/^Vous dépassez votre forfait actuel : /, '').replace(/\. Rien n’est supprimé.*$/, '');
  return `Avec ce forfait, vous dépasseriez : ${detail}. Rien ne sera supprimé : vous archiverez le surplus (lecture seule) ou garderez les managers en trop comme agents protocole.`;
}
