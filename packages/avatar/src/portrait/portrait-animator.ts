import type { AvatarPortrait, PortraitGesture } from '@umbral/schema';
import type { AvatarMood } from '../rig';
import type { PortraitInput } from './portrait-brain';
import { PortraitBrain } from './portrait-brain';
import { createCanvasRenderer } from './portrait-canvas-renderer';
import { createGlRenderer } from './portrait-gl-renderer';
import type { PortraitRenderer, PortraitView } from './portrait-renderer';

export type PortraitVoice = {
  level(time: number): number;
  frequencyData(): Uint8Array | null;
  sampleRate: number;
};

export type PortraitFraming = 'bust' | 'face';

export type PortraitAnimatorOptions = {
  canvas: HTMLCanvasElement;
  portrait: AvatarPortrait;
  seed: string;
  framing?: PortraitFraming;
  reducedMotion?: boolean;
};

const MAX_PIXEL_RATIO = 2;
const MAX_DELTA_SECONDS = 0.1;
const VIEWS: Record<PortraitFraming, PortraitView> = {
  face: { zoom: 1.22, focusY: 0.42 },
  bust: { zoom: 1, focusY: 0.5 },
};

export class PortraitAnimator {
  private readonly brain: PortraitBrain;
  private readonly image = new Image();
  private readonly view: PortraitView;
  private readonly input: PortraitInput = {
    mood: 'idle',
    level: 0,
    spectrum: null,
    sampleRate: 48_000,
  };
  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;
  private renderer: PortraitRenderer | null = null;
  private voice: PortraitVoice | null = null;
  private visible = true;
  private frameRequest = 0;
  private lastTime = -1;
  private disposed = false;

  constructor(private readonly options: PortraitAnimatorOptions) {
    this.brain = new PortraitBrain(options.portrait, options.seed, options.reducedMotion ?? false);
    this.view = VIEWS[options.framing ?? 'bust'];

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(options.canvas);
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.visible = entries.some((entry) => entry.isIntersecting);
      this.schedule();
    });
    this.intersectionObserver.observe(options.canvas);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.image.decoding = 'async';
    this.image.src = options.portrait.sheetUrl;
    void this.image.decode().then(
      () => {
        if (this.disposed) return;
        this.renderer = this.createRenderer();
        this.resize();
        this.schedule();
      },
      () => undefined,
    );
  }

  get rendererKind(): PortraitRenderer['kind'] | null {
    return this.renderer?.kind ?? null;
  }

  setMood(mood: AvatarMood): void {
    this.input.mood = mood;
  }

  setVoice(voice: PortraitVoice | null): void {
    this.voice = voice;
  }

  play(gesture: PortraitGesture | 'signature' = 'signature'): void {
    this.brain.play(gesture, this.clock());
    this.schedule();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameRequest);
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer?.dispose();
    this.renderer = null;
    this.image.src = '';
  }

  private createRenderer(): PortraitRenderer {
    const { canvas, portrait } = this.options;
    return (
      createGlRenderer(canvas, portrait, this.image) ??
      createCanvasRenderer(canvas, portrait, this.image)
    );
  }

  private readonly onVisibilityChange = (): void => {
    this.schedule();
  };

  private readonly tick = (now: number): void => {
    this.frameRequest = 0;
    if (!this.running()) return;
    const time = now / 1000;
    const delta = this.lastTime < 0 ? 0 : Math.min(MAX_DELTA_SECONDS, time - this.lastTime);
    this.lastTime = time;

    this.input.level = this.voice?.level(now) ?? 0;
    this.input.spectrum = this.voice?.frequencyData() ?? null;
    this.input.sampleRate = this.voice?.sampleRate ?? this.input.sampleRate;
    this.brain.update(time, delta, this.input);
    this.renderer?.draw(this.brain.rig, this.view);
    this.schedule();
  };

  private clock(): number {
    return performance.now() / 1000;
  }

  private running(): boolean {
    return (
      !this.disposed &&
      this.renderer !== null &&
      this.visible &&
      document.visibilityState !== 'hidden'
    );
  }

  private schedule(): void {
    if (this.frameRequest || !this.running()) {
      if (!this.running()) this.lastTime = -1;
      return;
    }
    this.frameRequest = requestAnimationFrame(this.tick);
  }

  private resize(): void {
    const canvas = this.options.canvas;
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.renderer?.draw(this.brain.rig, this.view);
  }
}
