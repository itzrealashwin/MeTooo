import type { ReactNode } from 'react';
import { cn } from '../../lib/utils/cn';

export interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-sm backdrop-blur',
        className,
      )}
    >
      {children}
    </section>
  );
}
