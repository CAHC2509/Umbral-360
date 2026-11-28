import { findDemoTour } from '@umbral/demo-content';
import { describe, expect, it } from 'vitest';
import { createTourStore } from './tour-store';

const doc = findDemoTour('casa-lumen', 'showroom');
if (!doc) throw new Error('missing demo tour');

describe('tour store', () => {
  it('starts in the tour start scene', () => {
    expect(createTourStore(doc).getState().navigation).toEqual({
      sceneId: 'main-room',
      toward: null,
      seq: 0,
    });
  });

  it('keeps the two most recent products selected', () => {
    const store = createTourStore(doc);
    const { toggleSelected } = store.getState();
    toggleSelected('a');
    toggleSelected('b');
    toggleSelected('c');
    expect(store.getState().selected).toEqual(['b', 'c']);
    toggleSelected('b');
    expect(store.getState().selected).toEqual(['c']);
  });

  it('bumps the navigation sequence even when revisiting a scene', () => {
    const store = createTourStore(doc);
    store.getState().goToScene('lounge', { yaw: 10, pitch: -30 });
    store.getState().goToScene('lounge');
    expect(store.getState().navigation).toEqual({ sceneId: 'lounge', toward: null, seq: 2 });
  });

  it('streams text into an assistant entry', () => {
    const store = createTourStore(doc);
    store.getState().pushEntry({ id: 'x', role: 'assistant', text: '', status: 'streaming' });
    store.getState().appendToEntry('x', 'Hola ');
    store.getState().appendToEntry('x', 'mundo');
    store.getState().patchEntry('x', { status: 'done', missingInfo: true });
    expect(store.getState().chat[0]).toEqual({
      id: 'x',
      role: 'assistant',
      text: 'Hola mundo',
      status: 'done',
      missingInfo: true,
    });
  });
});
