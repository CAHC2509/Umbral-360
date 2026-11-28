import type { TourDocument } from '@umbral/schema';
import { createContext, useContext } from 'react';
import type { StoreApi } from 'zustand';
import { createStore, useStore } from 'zustand';

export const MAX_SELECTED = 2;

export type ChatEntry = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  status: 'streaming' | 'done' | 'error';
  missingInfo?: boolean;
  sources?: string[];
};

export type Navigation = {
  sceneId: string;
  toward: { yaw: number; pitch: number } | null;
  seq: number;
};
export type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

export type TourState = {
  doc: TourDocument;
  navigation: Navigation;
  selected: string[];
  focusedHotspotId: string | null;
  avatarId: string | null;
  chat: ChatEntry[];
  voice: VoiceState;
  muted: boolean;
  dockOpen: boolean;
  xrPresenting: boolean;
  goToScene: (sceneId: string, toward?: { yaw: number; pitch: number }) => void;
  toggleSelected: (productId: string) => void;
  clearSelection: () => void;
  focusHotspot: (hotspotId: string | null) => void;
  chooseAvatar: (avatarId: string) => void;
  pushEntry: (entry: ChatEntry) => void;
  patchEntry: (id: string, patch: Partial<ChatEntry>) => void;
  appendToEntry: (id: string, text: string) => void;
  setVoice: (voice: VoiceState) => void;
  setMuted: (muted: boolean) => void;
  setDockOpen: (open: boolean) => void;
  setXrPresenting: (presenting: boolean) => void;
};

export function createTourStore(doc: TourDocument): StoreApi<TourState> {
  return createStore<TourState>((set) => ({
    doc,
    navigation: { sceneId: doc.tour.startSceneId, toward: null, seq: 0 },
    selected: [],
    focusedHotspotId: null,
    avatarId: null,
    chat: [],
    voice: 'idle',
    muted: false,
    dockOpen: true,
    xrPresenting: false,
    goToScene: (sceneId, toward) => {
      set((state) => ({
        navigation: { sceneId, toward: toward ?? null, seq: state.navigation.seq + 1 },
        focusedHotspotId: null,
      }));
    },
    toggleSelected: (productId) => {
      set((state) => {
        if (state.selected.includes(productId))
          return { selected: state.selected.filter((id) => id !== productId) };
        return { selected: [...state.selected, productId].slice(-MAX_SELECTED) };
      });
    },
    clearSelection: () => {
      set({ selected: [] });
    },
    focusHotspot: (hotspotId) => {
      set({ focusedHotspotId: hotspotId });
    },
    chooseAvatar: (avatarId) => {
      set({ avatarId, dockOpen: true });
    },
    pushEntry: (entry) => {
      set((state) => ({ chat: [...state.chat, entry] }));
    },
    patchEntry: (id, patch) => {
      set((state) => ({
        chat: state.chat.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
      }));
    },
    appendToEntry: (id, text) => {
      set((state) => ({
        chat: state.chat.map((entry) =>
          entry.id === id ? { ...entry, text: entry.text + text } : entry,
        ),
      }));
    },
    setVoice: (voice) => {
      set({ voice });
    },
    setMuted: (muted) => {
      set({ muted });
    },
    setDockOpen: (dockOpen) => {
      set({ dockOpen });
    },
    setXrPresenting: (xrPresenting) => {
      set({ xrPresenting });
    },
  }));
}

export const TourStoreContext = createContext<StoreApi<TourState> | null>(null);

export function useTourStore<T>(selector: (state: TourState) => T): T {
  const store = useContext(TourStoreContext);
  if (!store) throw new Error('useTourStore must be used inside a TourStoreContext provider');
  return useStore(store, selector);
}

export function useTourStoreApi(): StoreApi<TourState> {
  const store = useContext(TourStoreContext);
  if (!store) throw new Error('useTourStoreApi must be used inside a TourStoreContext provider');
  return store;
}
