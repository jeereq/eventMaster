'use client';

import React, { useState } from 'react';
import { cn } from '@/lib/cn';
import { studioChoiceTone } from '@/components/StudioAiTabs';

type StudioExample = { id: string; title: string; summary: string; category: string };

/** Exemples des studios publics : une famille à la fois, un clic remplit le formulaire. */
export default function StudioExampleList<T extends StudioExample>({
  examples,
  categories,
  defaultCategory,
  isSelected,
  onSelect,
  disabled = false,
}: {
  examples: ReadonlyArray<T>;
  categories: ReadonlyArray<{ id: string; label: string }>;
  defaultCategory: string;
  isSelected: (example: T) => boolean;
  onSelect: (example: T) => void;
  disabled?: boolean;
}) {
  const [category, setCategory] = useState(defaultCategory);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Familles d’exemples">
        {categories.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={category === item.id}
            disabled={disabled}
            onClick={() => setCategory(item.id)}
            className={cn(
              'min-h-11 rounded-[6px] border-[1.5px] px-3.5 text-sm font-medium transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              studioChoiceTone(category === item.id),
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-1 gap-2.5">
        {examples.filter((example) => example.category === category).map((example) => (
          <li key={example.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(example)}
              className={cn(
                'h-full w-full rounded-[6px] border-[1.5px] px-4 py-3 text-left transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                studioChoiceTone(isSelected(example)),
              )}
            >
              <span className="block text-[15px] font-semibold">{example.title}</span>
              <span className="mt-0.5 block text-sm text-muted">{example.summary}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
