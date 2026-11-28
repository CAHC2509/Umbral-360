import { buildTourDocument } from '@umbral/demo-content';
import type { Hotspot, Scene, Tour } from '@umbral/schema';
import { localize, roleAtLeast } from '@umbral/schema';
import { Badge, Button, Dialog, Glass, IconButton, Presence, Spinner, cn } from '@umbral/ui';
import type { Viewer } from '@umbral/viewer-core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Eye,
  History,
  MousePointer2,
  Network,
  PlusCircle,
  Redo2,
  Rows3,
  Send,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { track } from '../../../lib/observability';
import { TourExperience } from '../../tour/TourPage';
import { useStudioRepository } from '../data/repository-context';
import type { Membership } from '../data/studio-repository';
import { StudioHeader } from '../StudioApp';
import { usePanoramaUpload } from '../upload/use-panorama-upload';
import { createHistory, record, redo, undo } from './history';
import {
  editorIssues,
  linkScenes,
  newHotspot,
  removeHotspot,
  removeScene,
  unlinkScenes,
  updateHotspot,
  updateScene,
} from './editor-model';
import type { EditorMode } from './EditorViewport';
import { EditorViewport } from './EditorViewport';
import { Inspector } from './Inspector';
import { SceneGraph } from './SceneGraph';

const AUTOSAVE_MS = 700;

type SaveState = 'saved' | 'dirty' | 'saving' | 'error';

export function TourEditor({
  membership,
  tourId,
}: {
  membership: Membership;
  tourId: string;
}): ReactNode {
  const { t } = useTranslation();
  const repository = useStudioRepository();
  const tenantId = membership.tenant.id;
  const summary = useQuery({
    queryKey: ['tour', tenantId, tourId],
    queryFn: () => repository.getTour(tenantId, tourId),
  });
  const session = useQuery({ queryKey: ['session'], queryFn: () => repository.getSession() });

  if (summary.isPending || session.isPending) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner label={t('common.loading')} />
      </div>
    );
  }
  if (!summary.data || !session.data) {
    return (
      <div className="grid min-h-dvh place-items-center text-fg-muted">
        <Link to="/studio">{t('studio.editor.back')}</Link>
      </div>
    );
  }
  return (
    <EditorWorkspace
      key={tourId}
      membership={membership}
      initial={summary.data.tour}
      publishedVersion={summary.data.publishedVersion}
      sessionHeader={<StudioHeader session={session.data} membership={membership} />}
    />
  );
}

function EditorWorkspace({
  membership,
  initial,
  publishedVersion,
  sessionHeader,
}: {
  membership: Membership;
  initial: Tour;
  publishedVersion: number | null;
  sessionHeader: ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const readOnly = !roleAtLeast(membership.role, 'editor');
  const [history, setHistory] = useState(() => createHistory(initial));
  const tour = history.present;
  const [sceneId, setSceneId] = useState(initial.startSceneId);
  const [hotspotId, setHotspotId] = useState<string | null>(null);
  const [mode, setMode] = useState<EditorMode>('select');
  const [panel, setPanel] = useState<'list' | 'graph'>('list');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const firstRender = useRef(true);
  const setTour = useCallback((updater: (current: Tour) => Tour) => {
    setHistory((current) => record(current, updater(current.present), Date.now()));
    setSaveState('dirty');
  }, []);
  const stepHistory = useCallback((direction: 'undo' | 'redo') => {
    setHistory((current) => (direction === 'undo' ? undo(current) : redo(current)));
    setSaveState('dirty');
  }, []);

  useEffect(() => {
    if (readOnly) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        stepHistory(key === 'y' || event.shiftKey ? 'redo' : 'undo');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [readOnly, stepHistory]);
  const fileInput = useRef<HTMLInputElement>(null);
  const saveTiles = useCallback(
    (folder: string, files: Map<string, Blob>) => repository.saveTiles(folder, files),
    [repository],
  );
  const upload = usePanoramaUpload(saveTiles);

  const products = useQuery({
    queryKey: ['products', membership.tenant.id],
    queryFn: () => repository.listProducts(membership.tenant.id),
  });
  const avatars = useQuery({
    queryKey: ['avatars', membership.tenant.id],
    queryFn: () => repository.listAvatars(membership.tenant.id),
  });

  const scene = tour.scenes.find((candidate) => candidate.id === sceneId) ?? tour.scenes[0];
  const hotspot = scene?.hotspots.find((candidate) => candidate.id === hotspotId) ?? null;
  const issues = useMemo(() => editorIssues(tour), [tour]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return undefined;
    }
    if (readOnly) return undefined;
    const timer = window.setTimeout(() => {
      setSaveState('saving');
      repository
        .saveTour(tour)
        .then(() => {
          setSaveState('saved');
          void queryClient.invalidateQueries({ queryKey: ['tours', membership.tenant.id] });
        })
        .catch(() => {
          setSaveState('error');
        });
    }, AUTOSAVE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [tour, readOnly, repository, queryClient, membership.tenant.id]);

  const publish = useMutation({
    mutationFn: async () => {
      await repository.saveTour(tour);
      return repository.publish(membership.tenant.id, tour.id);
    },
    onSuccess: async (version) => {
      setNotice(t('studio.editor.published', { version }));
      track({ name: 'tour_published', tenant: membership.tenant.slug, version });
      setSaveState('saved');
      await queryClient.invalidateQueries();
    },
  });

  const handleViewer = useCallback((instance: Viewer | null) => {
    setViewer(instance);
  }, []);

  const changeHotspot = (next: Hotspot): void => {
    if (!scene) return;
    setTour((current) => updateHotspot(current, scene.id, next.id, () => next));
  };

  const placeHotspot = useCallback(
    (yaw: number, pitch: number) => {
      if (!scene || readOnly) return;
      const label = t('studio.editor.newHotspotLabel');
      const created = newHotspot('info', yaw, pitch, { es: label, en: label }, {});
      setTour((current) =>
        updateScene(current, scene.id, (target) => ({
          ...target,
          hotspots: [...target.hotspots, created],
        })),
      );
      setHotspotId(created.id);
      setMode('select');
    },
    [scene, readOnly, t, setTour],
  );

  const moveHotspot = useCallback(
    (id: string, yaw: number, pitch: number) => {
      if (!scene) return;
      setTour((current) =>
        updateHotspot(current, scene.id, id, (target) => ({ ...target, yaw, pitch })),
      );
      setHotspotId(id);
    },
    [scene, setTour],
  );

  const addScene = async (file: File): Promise<void> => {
    const id = `escena-${crypto.randomUUID().slice(0, 6)}`;
    const panorama = await upload.upload(file, `${membership.tenant.slug}/${tour.id}/${id}`);
    if (!panorama) return;
    const name = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
    const created: Scene = {
      id,
      name: { es: name, en: name },
      description: { es: '', en: '' },
      panorama,
      initialView: { yaw: 0, pitch: 0, fov: 80 },
      hotspots: [],
    };
    setTour((current) => ({ ...current, scenes: [...current.scenes, created] }));
    setSceneId(id);
    setHotspotId(null);
  };

  const draftDocument = useMemo(
    () =>
      previewing
        ? buildTourDocument(
            {
              tenant: membership.tenant,
              products: products.data ?? [],
              avatars: avatars.data ?? [],
            },
            tour,
            Math.max(1, publishedVersion ?? 1),
            new Date().toISOString(),
          )
        : null,
    [previewing, membership.tenant, products.data, avatars.data, tour, publishedVersion],
  );

  if (!scene) return null;
  const brand = { '--brand-accent': membership.tenant.brand.accent } as CSSProperties;
  const uploadPercent =
    upload.state.status === 'working' ? Math.round(upload.state.progress * 100) : 0;

  return (
    <div className="brand-scope flex h-dvh flex-col overflow-hidden" style={brand}>
      {sessionHeader}
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2">
        <Link
          to="/studio"
          className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden /> {t('studio.editor.back')}
        </Link>
        <h1 className="min-w-0 truncate text-base font-semibold">{localize(tour.title, locale)}</h1>
        <Badge
          tone={saveState === 'error' ? 'danger' : saveState === 'saved' ? 'success' : 'neutral'}
        >
          {saveState === 'saving'
            ? t('studio.editor.saving')
            : saveState === 'dirty'
              ? t('studio.editor.unsaved')
              : saveState === 'error'
                ? t('studio.errors.generic')
                : t('studio.editor.saved')}
        </Badge>
        {publishedVersion ? (
          <Badge tone="accent">{t('studio.tours.live', { version: publishedVersion })}</Badge>
        ) : null}
        <span className="flex-1" />
        {notice ? (
          <span className="text-sm text-success motion-rise" role="status">
            {notice}
          </span>
        ) : null}
        {!readOnly ? (
          <>
            <IconButton
              label={t('studio.editor.undo')}
              size="sm"
              disabled={history.past.length === 0}
              onClick={() => {
                stepHistory('undo');
              }}
            >
              <Undo2 />
            </IconButton>
            <IconButton
              label={t('studio.editor.redo')}
              size="sm"
              disabled={history.future.length === 0}
              onClick={() => {
                stepHistory('redo');
              }}
            >
              <Redo2 />
            </IconButton>
          </>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          icon={<History />}
          onClick={() => {
            setVersionsOpen(true);
          }}
        >
          {t('studio.editor.versions')}
        </Button>
        <Button
          size="sm"
          icon={<Eye />}
          onClick={() => {
            setPreviewing(true);
          }}
        >
          {t('studio.editor.preview')}
        </Button>
        {!readOnly ? (
          <Button
            size="sm"
            variant="primary"
            icon={<Send />}
            disabled={issues.length > 0 || publish.isPending}
            onClick={() => {
              publish.mutate();
            }}
          >
            {publish.isPending ? t('studio.editor.publishing') : t('studio.editor.publish')}
          </Button>
        ) : null}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[300px_minmax(0,1fr)_320px]">
        <aside
          className="flex min-h-0 flex-col gap-3 overflow-y-auto scrollbar-thin"
          aria-label={t('studio.editor.scenes')}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium tracking-wide text-fg-muted uppercase">
              {t('studio.editor.scenes')}
            </h2>
            <div className="flex gap-1">
              <IconButton
                label={t('studio.editor.list')}
                size="sm"
                active={panel === 'list'}
                onClick={() => {
                  setPanel('list');
                }}
              >
                <Rows3 />
              </IconButton>
              <IconButton
                label={t('studio.editor.graph')}
                size="sm"
                active={panel === 'graph'}
                onClick={() => {
                  setPanel('graph');
                }}
              >
                <Network />
              </IconButton>
            </div>
          </div>
          {panel === 'list' ? (
            <ul className="flex flex-col gap-1.5">
              {tour.scenes.map((candidate) => (
                <li key={candidate.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSceneId(candidate.id);
                      setHotspotId(null);
                    }}
                    aria-current={candidate.id === scene.id}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-sm',
                      candidate.id === scene.id
                        ? 'border-accent bg-accent-soft'
                        : 'border-line hover:bg-white/5',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {localize(candidate.name, locale)}
                    </span>
                    {candidate.id === tour.startSceneId ? (
                      <Badge tone="accent">{t('studio.editor.start')}</Badge>
                    ) : null}
                    <span className="font-mono text-[11px] text-fg-subtle">
                      {candidate.hotspots.length}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="h-80">
              <SceneGraph
                tour={tour}
                selectedSceneId={scene.id}
                readOnly={readOnly}
                onSelectScene={(id) => {
                  setSceneId(id);
                  setHotspotId(null);
                }}
                onLink={(source, target) => {
                  setTour((current) => linkScenes(current, source, target));
                }}
                onUnlink={(source, target) => {
                  setTour((current) => unlinkScenes(current, source, target));
                }}
              />
            </div>
          )}
          {!readOnly ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-line-strong p-3">
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void addScene(file);
                  event.target.value = '';
                }}
              />
              <Button
                size="sm"
                className="w-full"
                icon={<Upload />}
                disabled={upload.state.status === 'working'}
                onClick={() => fileInput.current?.click()}
              >
                {upload.state.status === 'working'
                  ? t('studio.editor.uploading', { percent: uploadPercent })
                  : t('studio.editor.addScene')}
              </Button>
              {upload.state.status === 'working' ? (
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"
                  role="progressbar"
                  aria-valuenow={uploadPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-accent transition-[width]"
                    style={{ width: `${String(uploadPercent)}%` }}
                  />
                </div>
              ) : null}
              <p className="mt-2 text-xs text-fg-subtle">
                {upload.state.status === 'error'
                  ? t(`studio.editor.uploadErrors.${upload.state.message}`, {
                      defaultValue: upload.state.message,
                    })
                  : t('studio.editor.uploadHint')}
              </p>
            </div>
          ) : null}

          <TourSettings
            tour={tour}
            avatars={avatars.data ?? []}
            readOnly={readOnly}
            onChange={setTour}
          />

          {issues.length > 0 ? (
            <Glass className="border-warning/40 p-3">
              <h2 className="text-sm font-medium text-warning">{t('studio.editor.issuesTitle')}</h2>
              <ul className="mt-1.5 list-disc pl-4 text-xs text-fg-muted">
                {issues.map((issue, index) => (
                  <li key={`${issue.key}-${String(index)}`}>
                    {issue.key === 'graph'
                      ? issue.detail
                      : t(`studio.editor.${issue.key}`, { name: issue.sceneName })}
                  </li>
                ))}
              </ul>
            </Glass>
          ) : null}
        </aside>

        <section
          className="relative min-h-[50vh] min-w-0"
          aria-label={localize(scene.name, locale)}
        >
          <EditorViewport
            scene={scene}
            accent={membership.tenant.brand.accent}
            mode={mode}
            selectedHotspotId={hotspotId}
            readOnly={readOnly}
            onSelect={setHotspotId}
            onPlace={placeHotspot}
            onMove={moveHotspot}
            onViewer={handleViewer}
          />
          {!readOnly ? (
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-[var(--radius-panel)] border border-line bg-glass-strong p-1 backdrop-blur-md">
              <Button
                size="sm"
                variant={mode === 'select' ? 'primary' : 'ghost'}
                icon={<MousePointer2 />}
                onClick={() => {
                  setMode('select');
                }}
              >
                {t('studio.editor.selectMode')}
              </Button>
              <Button
                size="sm"
                variant={mode === 'place' ? 'primary' : 'ghost'}
                icon={<PlusCircle />}
                onClick={() => {
                  setMode('place');
                  setHotspotId(null);
                }}
              >
                {t('studio.editor.placeMode')}
              </Button>
            </div>
          ) : null}
        </section>

        <aside
          className="min-h-0 overflow-y-auto scrollbar-thin"
          aria-label={t('studio.editor.inspector')}
        >
          <Glass strong className="p-4">
            <h2 className="mb-3 text-xs font-medium tracking-wide text-fg-muted uppercase">
              {t('studio.editor.inspector')}
            </h2>
            <Inspector
              tour={tour}
              scene={scene}
              hotspot={hotspot}
              products={products.data ?? []}
              viewer={viewer}
              readOnly={readOnly}
              onHotspotChange={changeHotspot}
              onHotspotDelete={(id) => {
                setTour((current) => removeHotspot(current, scene.id, id));
                setHotspotId(null);
              }}
              onSceneChange={(next) => {
                setTour((current) => updateScene(current, next.id, () => next));
              }}
              onSetStart={(id) => {
                setTour((current) => ({ ...current, startSceneId: id }));
              }}
              onSceneDelete={(id) => {
                setTour((current) => removeScene(current, id));
                setSceneId(
                  tour.startSceneId === id
                    ? (tour.scenes.find((candidate) => candidate.id !== id)?.id ?? id)
                    : tour.startSceneId,
                );
                setHotspotId(null);
              }}
            />
          </Glass>
        </aside>
      </div>

      <Presence present={previewing && draftDocument !== null}>
        {draftDocument ? (
          <div className="fixed inset-0 z-50 motion-fade">
            <TourExperience doc={draftDocument} />
            <IconButton
              label={t('common.close')}
              className="fixed top-20 right-4 z-[60] bg-ink-900 motion-pop"
              onClick={() => {
                setPreviewing(false);
              }}
            >
              <X />
            </IconButton>
          </div>
        ) : null}
      </Presence>

      {versionsOpen ? (
        <VersionsDialog
          tenantId={membership.tenant.id}
          tourId={tour.id}
          readOnly={readOnly}
          onClose={() => {
            setVersionsOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

function TourSettings({
  tour,
  avatars,
  readOnly,
  onChange,
}: {
  tour: Tour;
  avatars: { id: string; name: string }[];
  readOnly: boolean;
  onChange: (updater: (tour: Tour) => Tour) => void;
}): ReactNode {
  const { t } = useTranslation();
  return (
    <fieldset
      disabled={readOnly}
      className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line p-3"
    >
      <legend className="px-1 text-xs font-medium tracking-wide text-fg-muted uppercase">
        {t('studio.editor.avatarsInTour')}
      </legend>
      {avatars.map((avatar) => (
        <label key={avatar.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-accent)]"
            checked={tour.avatarIds.includes(avatar.id)}
            onChange={(event) => {
              const checked = event.target.checked;
              onChange((current) => ({
                ...current,
                avatarIds: checked
                  ? [...current.avatarIds, avatar.id]
                  : current.avatarIds.filter((id) => id !== avatar.id),
              }));
            }}
          />
          {avatar.name}
        </label>
      ))}
    </fieldset>
  );
}

function VersionsDialog({
  tenantId,
  tourId,
  readOnly,
  onClose,
}: {
  tenantId: string;
  tourId: string;
  readOnly: boolean;
  onClose: () => void;
}): ReactNode {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const repository = useStudioRepository();
  const queryClient = useQueryClient();
  const versions = useQuery({
    queryKey: ['versions', tenantId, tourId],
    queryFn: () => repository.listVersions(tenantId, tourId),
  });
  const rollback = useMutation({
    mutationFn: (version: number) => repository.rollback(tenantId, tourId, version),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('studio.editor.versions')}
      closeLabel={t('common.close')}
    >
      <ul className="divide-y divide-line rounded-[var(--radius-control)] border border-line">
        {versions.data?.map((entry) => (
          <li key={entry.version} className="flex items-center gap-3 px-3 py-2.5">
            <span className="font-mono text-sm">v{entry.version}</span>
            <span className="flex-1 text-sm text-fg-muted">
              {new Date(entry.publishedAt).toLocaleString(locale)}
            </span>
            {entry.isLive ? (
              <Badge tone="success">{t('studio.editor.live')}</Badge>
            ) : !readOnly ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  rollback.mutate(entry.version);
                }}
              >
                {t('studio.editor.restore')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {rollback.isSuccess ? (
        <p className="mt-3 text-sm text-success">
          {t('studio.editor.restored', { version: rollback.variables })}
        </p>
      ) : null}
    </Dialog>
  );
}
