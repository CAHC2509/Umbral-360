import { localize } from '@umbral/schema';
import type { Viewer } from '@umbral/viewer-core';
import { createViewer } from '@umbral/viewer-core';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale } from '../../i18n/use-locale';
import { hybridTextureSource } from '../../lib/local-tiles';
import { HotspotMarker } from './HotspotMarker';
import { useHotspotActivation } from './use-hotspot-activation';
import { useTourStore, useTourStoreApi } from './tour-store';
import { ViewerContext, prefersReducedMotion } from './viewer-context';

export function ViewerStage({ children }: { children?: ReactNode }): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const doc = useTourStore((state) => state.doc);
  const navigation = useTourStore((state) => state.navigation);
  const store = useTourStoreApi();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const instance = createViewer({
      container,
      reducedMotion: prefersReducedMotion(),
      accent: doc.tenant.brand.accent,
      textureSource: hybridTextureSource,
    });
    setViewer(instance);
    const offXr = instance.events.on('xr:change', ({ presenting }) => {
      store.getState().setXrPresenting(presenting);
    });
    return () => {
      offXr();
      instance.dispose();
      setViewer(null);
    };
  }, [doc.tenant.brand.accent, store]);

  useEffect(() => {
    if (!viewer) return;
    const scene = doc.tour.scenes.find((candidate) => candidate.id === navigation.sceneId);
    if (!scene) return;
    void viewer.loadScene(
      { id: scene.id, panorama: scene.panorama, initialView: scene.initialView },
      navigation.seq === 0 || !navigation.toward
        ? { transition: navigation.seq === 0 ? 'none' : 'fade' }
        : { transition: 'zoom', toward: navigation.toward },
    );
  }, [viewer, doc, navigation]);

  return (
    <ViewerContext.Provider value={viewer}>
      <div
        ref={containerRef}
        className="absolute inset-0 overflow-hidden bg-ink-950"
        data-testid="viewer-stage"
      />
      {viewer ? <HotspotPortal viewer={viewer} /> : null}
      {children}
    </ViewerContext.Provider>
  );
}

function HotspotPortal({ viewer }: { viewer: Viewer }): ReactNode {
  const { locale } = useLocale();
  const doc = useTourStore((state) => state.doc);
  const sceneId = useTourStore((state) => state.navigation.sceneId);
  const selected = useTourStore((state) => state.selected);
  const focused = useTourStore((state) => state.focusedHotspotId);
  const activate = useHotspotActivation();
  const [readySceneId, setReadySceneId] = useState<string | null>(viewer.sceneId);

  useEffect(() => {
    const off = viewer.events.on('scene:change', ({ id }) => {
      setReadySceneId(id);
    });
    const offSelect = viewer.events.on('hotspot:select', ({ id }) => {
      const hotspot = doc.tour.scenes
        .flatMap((scene) => scene.hotspots)
        .find((candidate) => candidate.id === id);
      if (hotspot) activate(hotspot);
    });
    return () => {
      off();
      offSelect();
    };
  }, [viewer, doc, activate]);

  const scene = doc.tour.scenes.find((candidate) => candidate.id === (readySceneId ?? sceneId));
  if (!scene || readySceneId !== sceneId) return null;

  return createPortal(
    scene.hotspots.map((hotspot, index) => (
      <HotspotMarker
        key={hotspot.id}
        index={index}
        viewer={viewer}
        hotspot={hotspot}
        label={localize(hotspot.label, locale)}
        selected={hotspot.type === 'product' && selected.includes(hotspot.productId)}
        focused={focused === hotspot.id}
        onActivate={activate}
      />
    )),
    viewer.hotspots.element,
  );
}
