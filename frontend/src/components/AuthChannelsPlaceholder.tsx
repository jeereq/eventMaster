/**
 * Emplacement du choix « E-mail / WhatsApp / SMS » pendant le chargement des réglages de la plateforme,
 * pour ne jamais afficher un moyen de connexion qui n'y est pas ouvert (ni en cacher un qui l'est).
 */
export default function AuthChannelsPlaceholder() {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Chargement des moyens de connexion</span>
      <div className="h-4 w-32 rounded bg-surface-muted animate-pulse" />
      <div className="h-12 rounded-[var(--radius-button)] bg-surface-muted animate-pulse" />
      <div className="h-4 w-28 rounded bg-surface-muted animate-pulse" />
      <div className="h-11 rounded-[var(--radius-button)] bg-surface-muted animate-pulse" />
    </div>
  );
}
