import { localize } from '@umbral/schema';
import { Glass, IconButton, Tooltip, cn, iconButtonClassName } from '@umbral/ui';
import { Link } from '@tanstack/react-router';
import {
  Check,
  ChevronDown,
  Glasses,
  House,
  MapPinned,
  Maximize2,
  Minimize2,
  Route,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { useLocale } from '../../i18n/use-locale';
import { useTourStore } from './tour-store';
import type { GuidedProgress } from './use-guided-tour';
import { useViewer } from './viewer-context';

export type GuidedControls = {
  available: boolean;
  running: boolean;
  progress: GuidedProgress | null;
  start: () => void;
  stop: () => void;
};

function useFullscreen(): boolean {
  const [active, setActive] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const update = (): void => {
      setActive(document.fullscreenElement !== null);
    };
    document.addEventListener('fullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
    };
  }, []);
  return active;
}

export function TopBar({ guided }: { guided: GuidedControls }): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const viewer = useViewer();
  const doc = useTourStore((state) => state.doc);
  const muted = useTourStore((state) => state.muted);
  const setMuted = useTourStore((state) => state.setMuted);
  const presenting = useTourStore((state) => state.xrPresenting);
  const fullscreen = useFullscreen();
  const [xrSupported, setXrSupported] = useState(false);

  useEffect(() => {
    if (!viewer) return;
    let active = true;
    void viewer.isXRSupported().then((supported) => {
      if (active) setXrSupported(supported);
    });
    return () => {
      active = false;
    };
  }, [viewer]);

  return (
    <Glass
      strong
      className="pointer-events-auto flex items-center gap-1 p-1.5 motion-drop min-[380px]:gap-1.5 sm:gap-2"
    >
      <Tooltip content={t('tour.home')}>
        <Link to="/" aria-label={t('tour.home')} className={iconButtonClassName({ size: 'sm' })}>
          <House aria-hidden />
        </Link>
      </Tooltip>

      <div className="flex min-w-0 flex-col justify-center px-1 leading-tight" translate="no">
        <span className="truncate font-display text-[16px] font-semibold tracking-tight">
          {doc.tenant.brand.wordmark}
        </span>
        <span className="hidden truncate text-[11.5px] text-fg-muted lg:block">
          {localize(doc.tenant.brand.tagline, locale)}
        </span>
      </div>

      <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
      <SceneMenu />
      <span className="flex-1" />

      {guided.available ? <GuidedButton guided={guided} /> : null}
      <LanguageSwitch />
      <IconButton
        label={muted ? t('tour.soundOn') : t('tour.soundOff')}
        size="sm"
        onClick={() => {
          setMuted(!muted);
        }}
      >
        {muted ? <VolumeX /> : <Volume2 />}
      </IconButton>
      {xrSupported && viewer ? (
        <IconButton
          label={presenting ? t('tour.exitVr') : t('tour.enterVr')}
          tooltipDetail={presenting ? undefined : t('tour.vrHint')}
          size="sm"
          active={presenting}
          onClick={() => {
            void (presenting ? viewer.exitXR() : viewer.enterXR());
          }}
        >
          <Glasses />
        </IconButton>
      ) : null}
      <IconButton
        label={fullscreen ? t('tour.exitFullscreen') : t('tour.fullscreen')}
        size="sm"
        className="hidden sm:inline-grid"
        onClick={() => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen().catch(() => undefined);
        }}
      >
        {fullscreen ? <Minimize2 /> : <Maximize2 />}
      </IconButton>
    </Glass>
  );
}

function SceneMenu(): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const doc = useTourStore((state) => state.doc);
  const sceneId = useTourStore((state) => state.navigation.sceneId);
  const goToScene = useTourStore((state) => state.goToScene);
  const scenes = doc.tour.scenes;
  const sceneIndex = scenes.findIndex((scene) => scene.id === sceneId);
  const scene = scenes[sceneIndex];

  return (
    <DropdownMenu.Root>
      <Tooltip content={t('tour.changeScene')} detail={t('tour.changeSceneHint')}>
        <DropdownMenu.Trigger
          aria-label={`${t('tour.scenes')}: ${scene ? localize(scene.name, locale) : ''}`}
          className="group inline-flex h-8 min-w-0 shrink-0 items-center gap-1.5 sm:shrink sm:gap-2 rounded-[var(--radius-control)] border border-line bg-white/6 pr-1.5 pl-2 text-[13px] font-medium motion-press hover:border-line-strong sm:pr-2 sm:pl-2.5 hover:bg-white/12 data-[state=open]:border-accent data-[state=open]:bg-accent-soft"
        >
          <MapPinned aria-hidden className="size-4 shrink-0 text-fg-muted" />
          <span key={sceneId} className="hidden min-w-0 truncate motion-swap sm:inline">
            {scene ? localize(scene.name, locale) : ''}
          </span>
          <span
            className="font-mono text-[11px] text-fg-muted tabular-nums"
            aria-label={t('tour.sceneOf', { current: sceneIndex + 1, total: scenes.length })}
          >
            {sceneIndex + 1}/{scenes.length}
          </span>
          <ChevronDown
            aria-hidden
            className="size-3.5 shrink-0 text-fg-muted transition-[rotate] group-data-[state=open]:rotate-180"
          />
        </DropdownMenu.Trigger>
      </Tooltip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="z-40 min-w-60 rounded-[var(--radius-panel)] border border-line bg-ink-850/95 p-1.5 shadow-pop backdrop-blur-xl motion-pop origin-(--radix-dropdown-menu-content-transform-origin)"
        >
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-2 font-mono text-[10.5px] tracking-[0.14em] text-fg-subtle uppercase">
            {t('tour.scenes')}
          </DropdownMenu.Label>
          {scenes.map((candidate, index) => {
            const current = candidate.id === sceneId;
            return (
              <DropdownMenu.Item
                key={candidate.id}
                disabled={current}
                onSelect={() => {
                  goToScene(candidate.id);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm outline-none data-[disabled]:cursor-default data-[highlighted]:bg-white/10"
              >
                <span className="font-mono text-[11px] text-fg-subtle tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate', current && 'text-accent')}>
                    {localize(candidate.name, locale)}
                  </span>
                  <span className="block truncate text-xs text-fg-muted">
                    {localize(candidate.description, locale)}
                  </span>
                </span>
                {current ? <Check aria-hidden className="size-4 text-accent" /> : null}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function GuidedButton({ guided }: { guided: GuidedControls }): ReactNode {
  const { t } = useTranslation();
  const progress = guided.progress;
  const share = progress ? progress.current / progress.total : 0;

  return (
    <Tooltip
      content={guided.running ? t('tour.guidedStop') : t('tour.guidedStart')}
      detail={guided.running ? t('tour.guidedStopHint') : t('tour.guidedHint')}
    >
      <button
        type="button"
        onClick={guided.running ? guided.stop : guided.start}
        aria-label={guided.running ? t('tour.guidedStop') : t('tour.guidedStart')}
        className={cn(
          'relative inline-flex h-8 shrink-0 items-center gap-2 overflow-hidden rounded-[var(--radius-control)] border px-2 text-[13px] font-medium motion-press sm:px-3',
          guided.running
            ? 'border-accent bg-accent text-on-accent hover:bg-accent-hover'
            : 'border-line bg-white/6 text-fg hover:border-line-strong hover:bg-white/12',
        )}
      >
        {guided.running ? (
          <Square aria-hidden className="size-3.5 fill-current" />
        ) : (
          <Route aria-hidden className="size-4" />
        )}
        <span className="hidden sm:inline">
          {guided.running ? t('tour.guidedStop') : t('tour.guidedStart')}
        </span>
        {progress ? (
          <span
            className="font-mono text-[11px] tabular-nums opacity-85"
            aria-label={t('tour.guidedProgress', progress)}
          >
            {progress.current}/{progress.total}
          </span>
        ) : null}
        {progress ? (
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-black/20">
            <span
              className="block h-full origin-left bg-on-accent/80 transition-[scale]"
              style={{ scale: `${String(share)} 1` }}
            />
          </span>
        ) : null}
      </button>
    </Tooltip>
  );
}
