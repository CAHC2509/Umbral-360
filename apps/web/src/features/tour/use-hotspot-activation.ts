import type { Hotspot } from '@umbral/schema';
import { isSafeWebUrl } from '@umbral/schema';
import { useCallback } from 'react';
import { track } from '../../lib/observability';
import { useTourStoreApi } from './tour-store';

export function useHotspotActivation(): (hotspot: Hotspot) => void {
  const store = useTourStoreApi();
  return useCallback(
    (hotspot: Hotspot) => {
      const { toggleSelected, focusHotspot, goToScene, focusedHotspotId } = store.getState();
      if (hotspot.type === 'scene-link') {
        goToScene(hotspot.targetSceneId, { yaw: hotspot.yaw, pitch: hotspot.pitch });
        return;
      }
      if (hotspot.type === 'product') {
        toggleSelected(hotspot.productId);
        const state = store.getState();
        track({
          name: 'product_selected',
          tenant: state.doc.tenant.slug,
          product: hotspot.productId,
          selectedCount: state.selected.length,
        });
        focusHotspot(hotspot.id);
        return;
      }
      if (hotspot.type === 'link') {
        if (isSafeWebUrl(hotspot.url)) window.open(hotspot.url, '_blank', 'noopener,noreferrer');
        return;
      }
      focusHotspot(focusedHotspotId === hotspot.id ? null : hotspot.id);
    },
    [store],
  );
}
