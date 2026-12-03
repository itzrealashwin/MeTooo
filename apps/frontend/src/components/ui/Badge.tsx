import type { ReactNode } from 'react';
import { cn } from '../../lib/utils/cn';

type BadgeVariant = 'neutral' | 'success' | 'warning' | 'danger';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-800 text-slate-200 border-slate-700',
  success: 'bg-emerald-950/80 text-emerald-300 border-emerald-700/70',
  warning: 'bg-amber-950/80 text-amber-300 border-amber-700/70',
  danger: 'bg-rose-950/80 text-rose-300 border-rose-700/70',
};

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

export function Badge({ variant = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
