/** Lien WhatsApp vers le numéro du support (réglage de la plateforme), avec un message prérempli facultatif. */
export function whatsappUrl(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
