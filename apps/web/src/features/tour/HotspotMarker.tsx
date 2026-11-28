import type { Hotspot } from '@umbral/schema';
import { cn, stagger } from '@umbral/ui';
import type { Viewer } from '@umbral/viewer-core';
import { ArrowUp, Check, Info, Play, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';

export type HotspotMarkerProps = {
  viewer: Viewer;
  hotspot: Hotspot;
  label: string;
  selected: boolean;
  focused: boolean;
  index?: number;
  onActivate: (hotspot: Hotspot) => void;
};

const ICONS: Record<Hotspot['type'], ReactNode> = {
  product: <Plus aria-hidden />,
  info: <Info aria-hidden />,
  video: <Play aria-hidden className="translate-x-px" />,
  'scene-link': <ArrowUp aria-hidden />,
  link: <ArrowUp aria-hidden className="rotate-45" />,
};

export function HotspotMarker({
  viewer,
  hotspot,
  label,
  selected,
  focused,
  index = 0,
  onActivate,
}: HotspotMarkerProps): ReactNode {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    return viewer.hotspots.attach({
      id: hotspot.id,
      yaw: hotspot.yaw,
      pitch: hotspot.pitch,
      label,
      kind: hotspot.type,
      element,
    });
  }, [viewer, hotspot, label]);

  const isNav = hotspot.type === 'scene-link';
  const isProduct = hotspot.type === 'product';

  return (
    <button
      ref={ref}
      type="button"
      data-hotspot={hotspot.id}
      data-kind={hotspot.type}
      style={stagger(index)}
      aria-label={label}
      aria-pressed={isProduct ? selected : undefined}
      onClick={() => {
        onActivate(hotspot);
      }}
      className="group flex cursor-pointer flex-col items-center gap-1.5 focus-visible:outline-none"
    >
      <span
        className={cn(
          'relative grid place-items-center rounded-full border-2 shadow-[0_4px_18px_rgb(0_0_0/0.45)] transition-[scale,box-shadow] motion-marker group-hover:scale-110 group-focus-visible:scale-110 group-focus-visible:ring-2 group-focus-visible:ring-white [&_svg]:size-[15px]',
          isNav &&
            'size-11 border-white/90 bg-white/15 text-white backdrop-blur-sm [transform:perspective(80px)_rotateX(42deg)] [&_svg]:size-5',
          isProduct && 'size-8 border-white/90 bg-accent text-on-accent',
          !isNav && !isProduct && 'size-8 border-white/80 bg-glass-strong text-fg backdrop-blur-md',
          (selected || focused) && 'scale-110 ring-4 ring-accent/40',
        )}
      >
        {isProduct && !selected ? (
          <span
            aria-hidden
            className="absolute inset-0 rounded-full border-2 border-accent motion-beacon"
          />
        ) : null}
        {isProduct && selected ? <Check aria-hidden /> : ICONS[hotspot.type]}
      </span>
      <span
        className={cn(
          'pointer-events-none rounded-full border border-line bg-glass-strong px-2.5 py-1 text-[11.5px] font-medium whitespace-nowrap text-fg backdrop-blur-md transition-opacity motion-fade',
          isNav || isProduct || focused
            ? 'opacity-100'
            : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
        )}
      >
        {label}
      </span>
    </button>
  );
}
