'use client';

import React, { useState } from 'react';

/** Photo distante : si l’adresse ne répond plus, le repli prend sa place, jamais l’icône d’image cassée. */
export default function CoverImage({
  src,
  alt = '',
  fallback,
  onBroken,
  ...props
}: Omit<React.ComponentProps<'img'>, 'src' | 'onError' | 'ref'> & {
  src: string;
  fallback: React.ReactNode;
  /** Prévient le parent, pour qu’il adapte la place réservée à la photo. */
  onBroken?: () => void;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const fail = () => {
    setBroken(src);
    onBroken?.();
  };
  if (broken === src) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...props}
      src={src}
      alt={alt}
      onError={fail}
      // Page rendue par le serveur : l’échec a pu survenir avant que onError soit branché.
      ref={(img) => {
        if (img?.complete && img.currentSrc && img.naturalWidth === 0) fail();
      }}
    />
  );
}
