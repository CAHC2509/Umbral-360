import type { TourDocument } from '@umbral/schema';
import { readableTextOn } from '@umbral/ui';
import { Button, Presence, Spinner } from '@umbral/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../i18n/use-locale';
import { ApiError, fetchPublishedTour } from '../../lib/api';
import { track } from '../../lib/observability';
import { AvatarDock } from '../avatar/AvatarDock';
import { AvatarPicker } from '../avatar/AvatarPicker';
import { useAvatarChat } from '../avatar/use-avatar-chat';
import { FocusPanel } from './FocusPanel';
import { SelectionTray } from './SelectionTray';
import { Compass } from './Compass';
import { TopBar } from './TopBar';
import { useGuidedTour } from './use-guided-tour';
import { TourStoreContext, createTourStore, useTourStore, useTourStoreApi } from './tour-store';
import { ViewerStage } from './ViewerStage';
import { useViewer } from './viewer-context';

async function loadPublishedTour(
  tenant: string,
  tour: string,
  signal: AbortSignal,
): Promise<TourDocument> {
  if (import.meta.env.VITE_DATA_MODE !== 'supabase') {
    const { createStudioRepository } = await import('../studio/data/repository-context');
    const local = await createStudioRepository()
      .getPublished(tenant, tour)
      .catch(() => null);
    if (local) return local;
  }
  return fetchPublishedTour(tenant, tour, signal);
}

export function TourPage({ tenant, tour }: { tenant: string; tour: string }): ReactNode {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['tour', tenant, tour],
    queryFn: ({ signal }) => loadPublishedTour(tenant, tour, signal),
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (query.isPending) {
    return (
      <div className="fixed inset-0 grid place-items-center bg-ink-950">
        <div className="flex flex-col items-center gap-3 text-sm text-fg-muted">
          <Spinner label={t('tour.loadingTour')} className="size-7" />
          {t('tour.loadingTour')}
        </div>
      </div>
    );
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="fixed inset-0 grid place-items-center bg-ink-950 p-6">
        <div className="max-w-sm text-center">
          <p className="text-fg-muted">{notFound ? t('tour.notFound') : t('tour.loadFailed')}</p>
          <div className="mt-4 flex justify-center gap-2">
            {!notFound ? (
              <Button
                variant="primary"
                onClick={() => {
                  void query.refetch();
                }}
              >
                {t('common.retry')}
              </Button>
            ) : null}
            <Link
              to="/"
              className="inline-flex h-10 items-center rounded-[var(--radius-control)] border border-line px-4 text-sm"
            >
              {t('common.back')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <TourExperience key={`${query.data.tour.id}:${query.data.version}`} doc={query.data} />;
}

export function TourExperience({ doc }: { doc: TourDocument }): ReactNode {
  const [store] = useState(() => createTourStore(doc));
  const { locale } = useLocale();
  const brand = doc.tenant.brand.accent;

  useEffect(() => {
    document.title = `${doc.tenant.name} | Umbral`;
    track({
      name: 'tour_opened',
      tenant: doc.tenant.slug,
      tour: doc.tour.slug,
      version: doc.version,
    });
  }, [doc.tenant.name, doc.tenant.slug, doc.tour.slug, doc.version]);

  const style = {
    '--brand-accent': brand,
    '--brand-on-accent': readableTextOn(brand),
  } as CSSProperties;

  return (
    <TourStoreContext.Provider value={store}>
      <main
        className="brand-scope fixed inset-0 overflow-hidden motion-fade"
        style={style}
        lang={locale}
      >
        <ViewerStage>
          <TourHud />
        </ViewerStage>
      </main>
    </TourStoreContext.Provider>
  );
}

function TourHud(): ReactNode {
  const { t } = useTranslation();
  const avatarId = useTourStore((state) => state.avatarId);
  const chooseAvatar = useTourStore((state) => state.chooseAvatar);
  const selected = useTourStore((state) => state.selected);
  const [picking, setPicking] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const viewer = useViewer();
  const store = useTourStoreApi();
  const { ask, stopSpeaking, speech } = useAvatarChat();
  const guided = useGuidedTour(speech);

  useEffect(() => {
    if (!viewer) return undefined;
    return viewer.events.on('interact', () => {
      setHintVisible(false);
    });
  }, [viewer]);

  const showPicker = avatarId === null || picking;

  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 sm:p-4">
        <TopBar guided={{ ...guided, available: !showPicker }} />
        <Presence present={!showPicker}>
          <div className="flex items-start justify-end gap-2 motion-drop">
            <Compass />
          </div>
        </Presence>
        <div className="flex-1" />
        <Presence present={hintVisible && !showPicker}>
          <p className="pointer-events-none self-center rounded-full border border-line bg-glass px-3 py-1.5 text-xs text-fg-muted backdrop-blur-md motion-fade">
            {t('tour.dragHint')}
          </p>
        </Presence>
        <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col items-start gap-2">
            <FocusPanel onAsk={ask} />
            <SelectionTray
              onCompare={() => {
                ask(t('avatar.suggestions.compare'));
              }}
            />
          </div>
          <Presence present={!showPicker}>
            <div className="flex justify-end motion-rise">
              <AvatarDock
                ask={ask}
                stopSpeaking={stopSpeaking}
                speech={speech}
                onChangeAvatar={() => {
                  setPicking(true);
                }}
              />
            </div>
          </Presence>
        </div>
      </div>
      <Presence present={showPicker}>
        <AvatarPicker
          onChosen={(id) => {
            chooseAvatar(id);
            track({ name: 'guide_chosen', tenant: store.getState().doc.tenant.slug, avatar: id });
            setPicking(false);
            if (selected.length === 0) setHintVisible(true);
          }}
        />
      </Presence>
    </>
  );
}
