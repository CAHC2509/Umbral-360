import type { Hotspot, Scene } from '@umbral/schema';
import { localize } from '@umbral/schema';
import { Presence, cn } from '@umbral/ui';
import type { Viewer } from '@umbral/viewer-core';
import { createViewer } from '@umbral/viewer-core';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../../i18n/use-locale';
import { hybridTextureSource } from '../../../lib/local-tiles';
import { HotspotMarker } from '../../tour/HotspotMarker';

export type EditorMode = 'select' | 'place';

export type EditorViewportProps = {
  scene: Scene;
  accent: string;
  mode: EditorMode;
  selectedHotspotId: string | null;
  readOnly: boolean;
  onSelect: (hotspotId: string | null) => void;
  onPlace: (yaw: number, pitch: number) => void;
  onMove: (hotspotId: string, yaw: number, pitch: number) => void;
  onViewer: (viewer: Viewer | null) => void;
};

const DRAG_THRESHOLD_PX = 4;

export function EditorViewport(props: EditorViewportProps): ReactNode {
  const { scene, accent, mode, onPlace, onViewer } = props;
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const placeRef = useRef(onPlace);
  const modeRef = useRef(mode);

  useEffect(() => {
    placeRef.current = onPlace;
    modeRef.current = mode;
  }, [onPlace, mode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const instance = createViewer({ container, accent, textureSource: hybridTextureSource });
    setViewer(instance);
    onViewer(instance);
    const offTap = instance.events.on('tap', ({ yaw, pitch }) => {
      if (modeRef.current === 'place') placeRef.current(yaw, pitch);
    });
    return () => {
      offTap();
      instance.dispose();
      onViewer(null);
      setViewer(null);
    };
  }, [accent, onViewer]);

  const panoramaKey = JSON.stringify(scene.panorama);
  useEffect(() => {
    if (!viewer) return;
    void viewer.loadScene(
      { id: scene.id, panorama: scene.panorama, initialView: scene.initialView },
      { transition: 'none' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the scene or its panorama changes, not on every hotspot edit
  }, [viewer, scene.id, panoramaKey]);

  return (
    <div
      className={cn(
        'relative size-full overflow-hidden rounded-[var(--radius-panel)] border border-line bg-ink-950',
        mode === 'place' && '[&_canvas]:cursor-crosshair',
      )}
    >
      <div ref={containerRef} className="absolute inset-0" />
      {viewer ? <EditableHotspots viewer={viewer} {...props} /> : null}
      <Presence present={mode === 'place'}>
        <p className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-accent/50 bg-glass-strong px-3 py-1.5 text-xs backdrop-blur-md motion-drop">
          {t('studio.editor.placeHint')}
        </p>
      </Presence>
    </div>
  );
}

function EditableHotspots({
  viewer,
  scene,
  selectedHotspotId,
  readOnly,
  onSelect,
  onMove,
}: EditorViewportProps & { viewer: Viewer }): ReactNode {
  const { locale } = useLocale();
  const [readyScene, setReadyScene] = useState(viewer.sceneId);

  useEffect(
    () =>
      viewer.events.on('scene:change', ({ id }) => {
        setReadyScene(id);
      }),
    [viewer],
  );

  if (readyScene !== scene.id) return null;

  return createPortal(
    scene.hotspots.map((hotspot) => (
      <DraggableHotspot
        key={hotspot.id}
        viewer={viewer}
        hotspot={hotspot}
        label={localize(hotspot.label, locale) || '·'}
        selected={hotspot.id === selectedHotspotId}
        readOnly={readOnly}
        onSelect={onSelect}
        onMove={onMove}
      />
    )),
    viewer.hotspots.element,
  );
}

function DraggableHotspot({
  viewer,
  hotspot,
  label,
  selected,
  readOnly,
  onSelect,
  onMove,
}: {
  viewer: Viewer;
  hotspot: Hotspot;
  label: string;
  selected: boolean;
  readOnly: boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, yaw: number, pitch: number) => void;
}): ReactNode {
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  return (
    <span
      onPointerDownCapture={(event) => {
        if (readOnly || event.button !== 0) return;
        event.stopPropagation();
        (event.target as HTMLElement).setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMoveCapture={(event) => {
        const state = drag.current;
        if (!state) return;
        if (
          !state.moved &&
          Math.hypot(event.clientX - state.x, event.clientY - state.y) < DRAG_THRESHOLD_PX
        )
          return;
        state.moved = true;
        const { yaw, pitch } = viewer.pick(event.clientX, event.clientY);
        onMove(hotspot.id, yaw, pitch);
      }}
      onPointerUpCapture={(event) => {
        const state = drag.current;
        drag.current = null;
        if (state?.moved) event.preventDefault();
      }}
      onClickCapture={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onSelect(hotspot.id);
      }}
      className="contents"
    >
      <HotspotMarker
        viewer={viewer}
        hotspot={hotspot}
        label={label}
        selected={selected}
        focused={selected}
        onActivate={() => undefined}
      />
    </span>
  );
}
