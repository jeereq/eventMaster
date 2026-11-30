import SoberUi from '@/components/ui/SoberUi';

/** Pages Marketplace et Organisation : présentation allégée des composants partagés (voir SoberUi). */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <SoberUi>{children}</SoberUi>;
}
