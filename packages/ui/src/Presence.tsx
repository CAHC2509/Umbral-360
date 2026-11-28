import type { AnimationEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { cloneElement, useEffect, useState } from 'react';

export const EXIT_FALLBACK_MS = 400;

export type MotionProps = {
  'data-state'?: 'open' | 'closed';
  onAnimationEnd?: (event: AnimationEvent<HTMLElement>) => void;
};

export type PresenceProps = {
  present: boolean;
  children: ReactElement<MotionProps> | null;
};

export function Presence({ present, children }: PresenceProps): ReactNode {
  const [rendered, setRendered] = useState<ReactElement<MotionProps> | null>(
    present ? children : null,
  );
  if (present && children && rendered !== children) setRendered(children);

  useEffect(() => {
    if (present || !rendered) return undefined;
    const timer = setTimeout(() => {
      setRendered(null);
    }, EXIT_FALLBACK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [present, rendered]);

  if (!rendered) return null;
  return cloneElement(rendered, {
    'data-state': present ? 'open' : 'closed',
    onAnimationEnd: (event: AnimationEvent<HTMLElement>) => {
      rendered.props.onAnimationEnd?.(event);
      if (!present && event.target === event.currentTarget) setRendered(null);
    },
  });
}

export function stagger(index: number, style?: CSSProperties): CSSProperties {
  return { ...style, '--motion-index': index } as CSSProperties;
}

export function motionOrigin(origin: string, style?: CSSProperties): CSSProperties {
  return { ...style, '--motion-origin': origin } as CSSProperties;
}
