import type { HTMLAttributes } from 'react';
import { forwardRef } from 'react';
import { cn } from './cn';

export type GlassProps = HTMLAttributes<HTMLDivElement> & { strong?: boolean };

export const Glass = forwardRef<HTMLDivElement, GlassProps>(function Glass(
  { strong = false, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'rounded-[var(--radius-panel)] border border-line shadow-glass backdrop-blur-xl backdrop-saturate-150',
        strong ? 'bg-glass-strong' : 'bg-glass',
        className,
      )}
      {...props}
    />
  );
});
