import React from 'react';
import { cn } from '@/lib/cn';

/** Rien à montrer sur une page publique : un titre et la suite à donner, sans cadre ni illustration. */
export default function PublicEmptyState({
  title,
  action,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-5 py-6 sm:py-10', className)}>
      <h2 className="em-question-title font-display text-2xl text-foreground">{title}</h2>
      {action}
    </div>
  );
}
