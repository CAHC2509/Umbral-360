import type { PortraitRig } from './portrait-brain';

export type PortraitView = { zoom: number; focusY: number };

export type PortraitRenderer = {
  readonly kind: 'webgl' | 'canvas';
  draw(rig: PortraitRig, view: PortraitView): void;
  dispose(): void;
};
