/** Message minimal pour la fusion (identifiant et date). */
type ConversationMessageLike = { id: string; createdAt: string };

/**
 * Fusionne la liste reçue du serveur avec l'affichage courant : jamais de doublon (un message
 * envoyé peut revenir par le relevé ou le temps réel), ordre chronologique, et la même
 * référence quand rien n'a changé (pas de rendu inutile).
 */
export function mergeConversationMessages<T extends ConversationMessageLike>(current: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return current;
  const byId = new Map<string, T>();
  for (const message of current) byId.set(message.id, message);
  let changed = false;
  for (const message of incoming) {
    if (!byId.has(message.id)) changed = true;
    byId.set(message.id, message);
  }
  if (!changed) return current;
  return [...byId.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}
