import React from 'react';
import type { FlexPayMobileOperatorId } from '@/lib/flexPayOperators';

export type PaymentLogoId = FlexPayMobileOperatorId | 'visa' | 'mastercard';

/** Hauteurs réglées à l’œil : chaque logo occupe la même place, quelles que soient ses marges. */
const LOGOS: Record<PaymentLogoId, { name: string; file: string; width: number; height: number }> = {
  orange: { name: 'Orange Money', file: 'orange-money.svg', width: 82, height: 22 },
  mpesa: { name: 'M-Pesa', file: 'mpesa.svg', width: 64, height: 34 },
  airtel: { name: 'Airtel Money', file: 'airtel.svg', width: 24, height: 24 },
  afrimoney: { name: 'Afrimoney', file: 'afrimoney.png', width: 68, height: 16 },
  visa: { name: 'Visa', file: 'visa.svg', width: 45, height: 17 },
  mastercard: { name: 'Mastercard', file: 'mastercard.svg', width: 36, height: 22 },
};

/** Logo officiel d’un moyen de paiement, à poser sur fond blanc. */
export default function PaymentLogo({ id }: { id: PaymentLogoId }) {
  const { name, file, width, height } = LOGOS[id];
  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/images/paiement/${file}`}
      alt={id === 'airtel' ? '' : name}
      width={width}
      height={height}
      style={{ width, height }}
      className="max-w-none shrink-0"
    />
  );
  if (id === 'afrimoney') {
    // Logo blanc : il se pose sur le fond qu’il a sur le site d’Africell.
    return <span className="inline-flex h-7 items-center rounded-[4px] bg-[#a01775] px-2">{image}</span>;
  }
  if (id !== 'airtel') return image;
  // Le symbole d’Airtel ne porte pas de nom : il s’écrit à côté, comme sur le logo d’Orange Money.
  return (
    <span className="inline-flex items-center gap-1.5 text-left text-xs font-semibold leading-[1.1] text-[#14201e]">
      {image}
      <span>Airtel<br />Money</span>
    </span>
  );
}
