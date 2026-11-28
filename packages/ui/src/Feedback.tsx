import { Tooltip as Primitive } from 'radix-ui';
import type { ReactNode } from 'react';
import { cn } from './cn';

export function Spinner({ className, label }: { className?: string; label: string }): ReactNode {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block size-5 animate-spin rounded-full border-2 border-white/20 border-t-accent',
        className,
      )}
    />
  );
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
  className?: string;
}): ReactNode {
  const tones = {
    neutral: 'bg-white/8 text-fg-muted border-line',
    accent: 'bg-accent-soft text-fg border-accent/50',
    success: 'bg-success/15 text-success border-success/35',
    warning: 'bg-warning/15 text-warning border-warning/35',
    danger: 'bg-danger/15 text-danger border-danger/35',
  } as const;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Tags({
  items,
  label,
  variant = 'default',
  className,
}: {
  items: readonly ReactNode[];
  label?: string;
  variant?: 'default' | 'eyebrow' | 'data';
  className?: string;
}): ReactNode {
  const variants = {
    default: 'border-line bg-white/5 px-2.5 py-0.5 text-[12.5px] text-fg-muted',
    eyebrow:
      'border-line bg-white/5 px-2.5 py-1 font-mono text-[10.5px] tracking-[0.12em] text-fg-muted uppercase',
    data: 'border-line bg-white/5 px-1.5 py-px font-mono text-[11px] text-fg-muted tabular-nums',
  } as const;
  return (
    <ul aria-label={label} className={cn('flex flex-wrap items-center gap-1.5', className)}>
      {items.map((item, index) => (
        <li key={index} className={cn('rounded-full border', variants[variant])}>
          {item}
        </li>
      ))}
    </ul>
  );
}

export const TOOLTIP_DELAY_MS = 350;
export const TOOLTIP_SKIP_DELAY_MS = 250;

export function TooltipProvider({ children }: { children: ReactNode }): ReactNode {
  return (
    <Primitive.Provider delayDuration={TOOLTIP_DELAY_MS} skipDelayDuration={TOOLTIP_SKIP_DELAY_MS}>
      {children}
    </Primitive.Provider>
  );
}

export type TooltipProps = {
  content: ReactNode;
  detail?: ReactNode | undefined;
  side?: 'top' | 'right' | 'bottom' | 'left' | undefined;
  children: ReactNode;
};

export function Tooltip({ content, detail, side = 'bottom', children }: TooltipProps): ReactNode {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content
          side={side}
          sideOffset={8}
          collisionPadding={12}
          className="z-50 max-w-64 rounded-[var(--radius-control)] border border-line-strong bg-ink-800/95 px-2.5 py-1.5 text-[12.5px] leading-snug text-fg shadow-pop backdrop-blur-md motion-pop origin-(--radix-tooltip-content-transform-origin)"
        >
          <span className="block font-medium">{content}</span>
          {detail ? <span className="mt-0.5 block text-fg-muted">{detail}</span> : null}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export function Kbd({ children }: { children: ReactNode }): ReactNode {
  return (
    <kbd className="rounded border border-line bg-white/6 px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
      {children}
    </kbd>
  );
}
