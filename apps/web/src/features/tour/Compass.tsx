import { localize } from '@umbral/schema';
import { Glass } from '@umbral/ui';
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { useTourStore } from './tour-store';
import { useViewer } from './viewer-context';

const SIZE = 76;
const CENTER = SIZE / 2;
const RADIUS = 30;

export function Compass(): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const viewer = useViewer();
  const doc = useTourStore((state) => state.doc);
  const sceneId = useTourStore((state) => state.navigation.sceneId);
  const goToScene = useTourStore((state) => state.goToScene);
  const dialRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!viewer) return undefined;
    const apply = (yaw: number): void => {
      dialRef.current?.setAttribute(
        'transform',
        `rotate(${(-yaw).toFixed(1)} ${CENTER} ${CENTER})`,
      );
    };
    apply(viewer.getView().yaw);
    return viewer.events.on('view', (view) => {
      apply(view.yaw);
    });
  }, [viewer]);

  const scene = doc.tour.scenes.find((candidate) => candidate.id === sceneId);
  const exits = scene?.hotspots.filter((hotspot) => hotspot.type === 'scene-link') ?? [];

  return (
    <Glass
      className="pointer-events-auto grid size-[84px] place-items-center rounded-full p-1"
      role="group"
      aria-label={t('tour.compass')}
    >
      <svg
        viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
        className="size-[76px]"
        aria-hidden={exits.length === 0}
      >
        <circle
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.18"
        />
        <g ref={dialRef}>
          <text
            x={CENTER}
            y={CENTER - RADIUS + 9}
            textAnchor="middle"
            className="fill-fg-subtle font-mono text-[8px]"
          >
            N
          </text>
          {exits.map((exit) => {
            const angle = ((exit.yaw - 90) * Math.PI) / 180;
            const x = CENTER + Math.cos(angle) * RADIUS;
            const y = CENTER + Math.sin(angle) * RADIUS;
            const target = doc.tour.scenes.find((candidate) => candidate.id === exit.targetSceneId);
            const label = target ? t('tour.goTo', { name: localize(target.name, locale) }) : '';
            return (
              <g
                key={exit.id}
                role="button"
                tabIndex={0}
                aria-label={label}
                className="cursor-pointer focus:outline-none [&:focus-visible>circle]:stroke-white"
                onClick={() => {
                  goToScene(exit.targetSceneId, { yaw: exit.yaw, pitch: exit.pitch });
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    goToScene(exit.targetSceneId, { yaw: exit.yaw, pitch: exit.pitch });
                  }
                }}
              >
                <title>{label}</title>
                <circle
                  cx={x}
                  cy={y}
                  r={6}
                  className="fill-accent stroke-ink-950"
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </g>
        <path
          d={`M ${CENTER} ${CENTER} L ${CENTER - 13} ${CENTER - 26} A 29 29 0 0 1 ${CENTER + 13} ${CENTER - 26} Z`}
          className="fill-accent/35"
        />
        <circle cx={CENTER} cy={CENTER} r={3.5} className="fill-fg" />
      </svg>
    </Glass>
  );
}
