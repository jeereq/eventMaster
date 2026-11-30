/**
 * Grands événements : au lieu d'une alerte par billet (15 000 alertes pour un concert),
 * l'organisateur reçoit un récapitulatif toutes les 10 minutes pendant les ventes.
 */
export const SALE_DIGEST_WINDOW_MS = 10 * 60 * 1000;

export type SaleDigestEntry = {
  eventId: string;
  eventTitle: string;
  recipients: Set<string>;
  orders: number;
  quantity: number;
  amountFc: number;
  since: number;
  href: string;
};

export type SaleInput = {
  eventId: string;
  eventTitle: string;
  recipients: string[];
  quantity: number;
  amountFc: number;
  href: string;
};

/** Ajoute une vente au récapitulatif en cours ; renvoie true si c'est le premier de la fenêtre. */
export function addSaleToDigest(digests: Map<string, SaleDigestEntry>, sale: SaleInput, now: number): boolean {
  const current = digests.get(sale.eventId);
  if (current) {
    current.orders += 1;
    current.quantity += sale.quantity;
    current.amountFc += sale.amountFc;
    for (const r of sale.recipients) current.recipients.add(r);
    return false;
  }
  digests.set(sale.eventId, {
    eventId: sale.eventId,
    eventTitle: sale.eventTitle,
    recipients: new Set(sale.recipients),
    orders: 1,
    quantity: sale.quantity,
    amountFc: sale.amountFc,
    since: now,
    href: sale.href,
  });
  return true;
}

export function digestMessage(entry: SaleDigestEntry, formatAmount: (fc: number) => string): { title: string; message: string } {
  const places = entry.quantity.toLocaleString('fr-FR');
  const orders = entry.orders.toLocaleString('fr-FR');
  const paid = entry.amountFc > 0;
  return {
    title: paid ? `Ventes en cours — ${entry.eventTitle}` : `Inscriptions en cours — ${entry.eventTitle}`,
    message: paid
      ? `${places} place${entry.quantity > 1 ? 's' : ''} vendue${entry.quantity > 1 ? 's' : ''} (${orders} commande${entry.orders > 1 ? 's' : ''}) ces 10 dernières minutes · ${formatAmount(entry.amountFc)}`
      : `${places} place${entry.quantity > 1 ? 's' : ''} réservée${entry.quantity > 1 ? 's' : ''} (${orders} inscription${entry.orders > 1 ? 's' : ''}) ces 10 dernières minutes`,
  };
}
