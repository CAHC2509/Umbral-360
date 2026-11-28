import type { AvatarPortrait, PortraitLayer } from '@umbral/schema';
import type { LayerMix, PortraitRig } from './portrait-brain';
import type { PortraitRenderer, PortraitView } from './portrait-renderer';

const PIVOT_BELOW = 0.35;
const OVERSCAN = 0.02;
const HEAD_SHARE = 0.4;
const DEGREES = Math.PI / 180;

export function createCanvasRenderer(
  canvas: HTMLCanvasElement,
  portrait: AvatarPortrait,
  image: HTMLImageElement,
): PortraitRenderer {
  const found = canvas.getContext('2d');
  if (!found) throw new Error('Canvas 2D is not available');
  const context = found;
  const size = portrait.frameSize;

  function drawVariant(layer: PortraitLayer, index: number | null, alpha: number): void {
    const variant = index === null ? undefined : layer.variants[index];
    if (!variant || alpha <= 0) return;
    context.globalAlpha = alpha;
    context.drawImage(
      image,
      variant.x,
      variant.y,
      layer.width,
      layer.height,
      layer.x,
      layer.y,
      layer.width,
      layer.height,
    );
  }

  function drawLayer(layer: PortraitLayer, state: LayerMix): void {
    drawVariant(layer, state.from, 1 - state.mix);
    drawVariant(layer, state.to, state.mix);
  }

  return {
    kind: 'canvas',
    draw(rig: PortraitRig, view: PortraitView): void {
      const width = canvas.width;
      const height = canvas.height;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.clearRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';

      context.scale(width / size, height / size);
      const focusY = view.focusY * size;
      context.translate(size / 2, focusY);
      context.scale(view.zoom, view.zoom);
      context.translate(-size / 2, -focusY);
      const pivotY = size * (1 + PIVOT_BELOW);
      context.translate(size / 2, pivotY);
      context.rotate((rig.bodyAngle + rig.headAngle * HEAD_SHARE) * DEGREES);
      context.translate(0, size - pivotY);
      context.scale(rig.grow, rig.grow * rig.stretch);
      context.translate(-size / 2, -size * (1 - OVERSCAN));

      context.drawImage(image, 0, 0, size, size, 0, 0, size, size);
      drawLayer(portrait.eyes, rig.eyes);
      drawLayer(portrait.mouth, rig.mouth);
    },
    dispose(): void {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
