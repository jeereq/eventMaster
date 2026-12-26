import type { Metadata } from 'next';
import FluidityTestLoader from '@/components/room/FluidityTestLoader';

export const metadata: Metadata = {
  title: 'Test de fluidité 3D',
  robots: { index: false, follow: false },
};

export default function FluidityTestPage() {
  return <FluidityTestLoader />;
}
