import type { ButtonHTMLAttributes, ReactElement, ReactNode } from 'react';
import { forwardRef } from 'react';
import { cn } from './cn';
import { Tooltip } from './Feedback';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'glass';
type Size = 'sm' | 'md' | 'lg';

type TooltipOptions = {
  tooltip?: ReactNode | false | undefined;
  tooltipDetail?: ReactNode | undefined;
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left' | undefined;
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  TooltipOptions & {
    variant?: Variant;
    size?: Size;
    icon?: ReactNode;
  };

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'bg-white/8 text-fg border border-line hover:bg-white/14 hover:border-line-strong',
  ghost: 'text-fg-muted hover:text-fg hover:bg-white/8',
  danger: 'bg-danger/15 text-danger border border-danger/40 hover:bg-danger/25',
  glass: 'bg-white/6 text-fg border border-line hover:bg-white/12 hover:border-line-strong',
};

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-[15px] gap-2',
};

function withTooltip(element: ReactElement, options: TooltipOptions): ReactElement {
  if (!options.tooltip) return element;
  return (
    <Tooltip content={options.tooltip} detail={options.tooltipDetail} side={options.tooltipSide}>
      {element}
    </Tooltip>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    icon,
    className,
    children,
    type = 'button',
    tooltip,
    tooltipDetail,
    tooltipSide,
    ...props
  },
  ref,
) {
  return withTooltip(
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center rounded-[var(--radius-control)] font-medium whitespace-nowrap motion-press disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>,
    { tooltip, tooltipDetail, tooltipSide },
  );
});

export type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  TooltipOptions & {
    label: string;
    active?: boolean;
    size?: 'sm' | 'md';
  };

export function iconButtonClassName({
  size = 'md',
  active = false,
}: {
  size?: 'sm' | 'md';
  active?: boolean;
}): string {
  return cn(
    'inline-grid shrink-0 place-items-center rounded-[var(--radius-control)] border motion-press disabled:opacity-45 [&_svg]:size-[18px]',
    size === 'sm' ? 'size-8' : 'size-10',
    active
      ? 'border-accent bg-accent text-on-accent'
      : 'border-line bg-white/6 text-fg hover:border-line-strong hover:bg-white/12',
  );
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    active = false,
    size = 'md',
    className,
    children,
    type = 'button',
    tooltip,
    tooltipDetail,
    tooltipSide,
    ...props
  },
  ref,
) {
  return withTooltip(
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={props['aria-pressed'] ?? (active ? true : undefined)}
      className={cn(iconButtonClassName({ size, active }), className)}
      {...props}
    >
      {children}
    </button>,
    { tooltip: tooltip === undefined ? label : tooltip, tooltipDetail, tooltipSide },
  );
});
