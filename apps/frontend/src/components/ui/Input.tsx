import type { InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export function Input({ hasError = false, className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'w-full rounded-xl border bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
        hasError
          ? 'border-rose-700/70 focus:border-rose-500 focus:ring-rose-500/30'
          : 'border-slate-800 focus:border-violet-500 focus:ring-violet-500/30',
        className,
      )}
      {...props}
    />
  );
}
