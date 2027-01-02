import { cn } from '@/lib/cn';

/**
 * Contrôle segmenté du simulateur (« À chiffrer », mode d’invitation) :
 * rail gris clair, segment choisi en blanc légèrement soulevé.
 * Partagé par les onglets internes des pages publiques pour qu’ils se ressemblent tous.
 */
export const SEGMENTED_TRACK = 'gap-1 rounded-[var(--radius-button)] bg-surface-muted p-1';

export function segmentedItem(selected: boolean, className?: string) {
  return cn(
    'min-h-11 sm:min-h-10 px-4 rounded-[calc(var(--radius-button)-2px)] text-sm font-semibold transition-colors touch-manipulation',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
    selected
      ? 'bg-surface text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-6px_rgba(16,24,40,0.18)]'
      : 'text-muted hover:text-foreground',
    className,
  );
}

/**
 * Languette d’onglet posée sur un bandeau de couleur (marketplace, simulateur) :
 * l’onglet choisi prend la couleur du fond de page et se soude au contenu.
 * `onDark` : bandeau vert nuit ; sinon aplat clair (jaune, rose, bleu).
 */
export function folderTab(selected: boolean, className?: string, onDark = true) {
  return cn(
    'inline-flex items-center justify-center gap-2 min-h-12 rounded-t-[8px] text-[15px] sm:text-base tracking-[-0.01em] transition-colors touch-manipulation',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset',
    onDark ? 'focus-visible:ring-[#ffe680]' : 'focus-visible:ring-[#14201e]',
    selected
      ? 'bg-background text-foreground font-semibold'
      : cn('font-medium', onDark ? 'text-white hover:bg-white/10' : 'text-[#14201e] hover:bg-[#14201e]/[0.07]'),
    className,
  );
}
