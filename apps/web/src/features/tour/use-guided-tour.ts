import type { Hotspot, Locale, TourDocument } from '@umbral/schema';
import { localize } from '@umbral/schema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '../../i18n/use-locale';
import type { SpeechOutput } from '../avatar/speech-output';
import { useTourStoreApi } from './tour-store';
import { useViewer } from './viewer-context';

const LOOK_MS = 1600;
const PAUSE_MS = 700;
const SCENE_SETTLE_MS = 1800;
const GUIDED_FOV = 62;

export type GuidedStop = { sceneId: string; hotspot: Hotspot; line: string };

export function narration(doc: TourDocument, hotspot: Hotspot, locale: Locale): string | null {
  if (hotspot.type === 'product') {
    const product = doc.products.find((candidate) => candidate.id === hotspot.productId);
    return product
      ? `${localize(product.name, locale)}. ${localize(product.summary, locale)}`
      : null;
  }
  if (hotspot.type === 'info')
    return `${localize(hotspot.label, locale)}. ${localize(hotspot.body, locale)}`;
  return null;
}

export function planGuidedTour(
  doc: TourDocument,
  startSceneId: string,
  locale: Locale,
): GuidedStop[] {
  const order: string[] = [];
  const queue = [startSceneId];
  while (queue.length > 0) {
    const id = queue.shift() ?? '';
    if (order.includes(id)) continue;
    order.push(id);
    const scene = doc.tour.scenes.find((candidate) => candidate.id === id);
    for (const hotspot of scene?.hotspots ?? []) {
      if (hotspot.type === 'scene-link' && !order.includes(hotspot.targetSceneId))
        queue.push(hotspot.targetSceneId);
    }
  }
  return order.flatMap((sceneId) => {
    const scene = doc.tour.scenes.find((candidate) => candidate.id === sceneId);
    return (scene?.hotspots ?? []).flatMap((hotspot) => {
      const line = narration(doc, hotspot, locale);
      return line ? [{ sceneId, hotspot, line }] : [];
    });
  });
}

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

export type GuidedProgress = { current: number; total: number };

export function useGuidedTour(speech: SpeechOutput): {
  running: boolean;
  progress: GuidedProgress | null;
  start: () => void;
  stop: () => void;
} {
  const store = useTourStoreApi();
  const viewer = useViewer();
  const { locale } = useLocale();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<GuidedProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    speech.stop();
    setRunning(false);
    setProgress(null);
  }, [speech]);

  const start = useCallback(() => {
    if (!viewer) return;
    stop();
    const abort = new AbortController();
    abortRef.current = abort;
    const stopped = (): boolean => abort.signal.aborted;
    setRunning(true);
    const state = store.getState();
    const avatar = state.doc.avatars.find((candidate) => candidate.id === state.avatarId);
    const stops = planGuidedTour(state.doc, state.navigation.sceneId, locale);

    void (async () => {
      for (const [index, stopItem] of stops.entries()) {
        if (stopped()) return;
        setProgress({ current: index + 1, total: stops.length });
        const current = store.getState();
        if (current.navigation.sceneId !== stopItem.sceneId) {
          current.goToScene(stopItem.sceneId);
          await wait(SCENE_SETTLE_MS, abort.signal);
        }
        if (stopped()) return;
        await viewer.lookAt(
          { yaw: stopItem.hotspot.yaw, pitch: stopItem.hotspot.pitch, fov: GUIDED_FOV },
          LOOK_MS,
        );
        if (stopped()) return;
        store.getState().focusHotspot(stopItem.hotspot.id);
        if (!store.getState().muted && avatar) {
          store.getState().setVoice('speaking');
          await speech.speak(stopItem.line, avatar.voice[locale], locale);
          store.getState().setVoice('idle');
        } else {
          await wait(2500, abort.signal);
        }
        await wait(PAUSE_MS, abort.signal);
      }
      if (abortRef.current === abort) {
        store.getState().focusHotspot(null);
        setRunning(false);
        setProgress(null);
        abortRef.current = null;
      }
    })();
  }, [viewer, store, locale, speech, stop]);

  useEffect(() => {
    if (!viewer || !running) return undefined;
    return viewer.events.on('interact', stop);
  }, [viewer, running, stop]);

  useEffect(() => stop, [stop]);

  return { running, progress, start, stop };
}
