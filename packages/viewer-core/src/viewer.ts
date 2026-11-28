import * as THREE from 'three';
import type { CameraView } from './camera-controller';
import { CameraController } from './camera-controller';
import { Emitter } from './emitter';
import { HotspotLayer } from './hotspot-layer';
import { InputSystem } from './input-system';
import type { YawPitch } from './math';
import { DEG_TO_RAD, clamp, directionToYawPitch, yawPitchToDirection } from './math';
import type { LayerStats, PanoramaSource, TextureSource } from './panorama-layer';
import { PanoramaLayer, loadImageBitmapTexture } from './panorama-layer';
import { XRSupport } from './xr-support';

export type ViewerScene = { id: string; panorama: PanoramaSource; initialView: CameraView };
export type TransitionKind = 'none' | 'fade' | 'zoom';
export type LoadSceneOptions = { transition?: TransitionKind; toward?: YawPitch };

export type ViewerEvents = {
  view: CameraView;
  interact: null;
  'scene:change': { id: string };
  'scene:ready': { id: string };
  tap: YawPitch & { clientX: number; clientY: number };
  'hotspot:select': { id: string };
  'xr:change': { presenting: boolean };
};

export type ViewerOptions = {
  container: HTMLElement;
  reducedMotion?: boolean;
  maxPixelRatio?: number;
  textureSource?: TextureSource;
  accent?: string;
};

export type ViewerStats = LayerStats & {
  sceneId: string | null;
  textures: number;
  drawCalls: number;
};

type Tween = {
  elapsedMs: number;
  durationMs: number;
  step: (t: number) => void;
  resolve: () => void;
};

const PREVIEW_TIMEOUT_MS = 4000;
const ZOOM_DURATION_MS = 480;
const DIP_OUT_MS = 160;
const DIP_IN_MS = 360;
const ZOOM_FOV_FACTOR = 0.62;
const ARRIVAL_FOV_FACTOR = 0.82;
const MAX_DELTA_SECONDS = 0.1;

function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  return Promise.race([promise, new Promise<void>((resolve) => setTimeout(resolve, ms))]);
}

export class Viewer {
  readonly events = new Emitter<ViewerEvents>();
  readonly hotspots: HotspotLayer;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly world = new THREE.Group();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controller: CameraController;
  private readonly input: InputSystem;
  private readonly xr: XRSupport;
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly lookTarget = new THREE.Vector3();
  private readonly textureSource: TextureSource;
  private readonly reducedMotion: boolean;
  private layer: PanoramaLayer | null = null;
  private currentSceneId: string | null = null;
  private tweens: Tween[] = [];
  private lastTime = 0;
  private dirty = true;
  private width = 1;
  private height = 1;
  private sceneToken = 0;
  private renderOrderBase = 0;
  private lastHotspotVersion = -1;
  private accent: string;

  constructor(private readonly options: ViewerOptions) {
    const { container } = options;
    this.reducedMotion = options.reducedMotion ?? false;
    this.textureSource = options.textureSource ?? loadImageBitmapTexture;
    this.accent = options.accent ?? '#3A5BFF';

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio ?? 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x0b0e14);
    this.renderer.xr.enabled = true;
    Object.assign(this.renderer.domElement.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      display: 'block',
      outline: 'none',
    });
    this.renderer.domElement.setAttribute('aria-label', 'Panorama 360');
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 200);
    this.scene.add(this.world);
    this.controller = new CameraController(
      { yaw: 0, pitch: 0, fov: 75 },
      { minFov: 30, maxFov: 100, inertia: !this.reducedMotion },
    );
    this.hotspots = new HotspotLayer(container);
    this.input = new InputSystem(
      this.renderer.domElement,
      this.controller,
      (tap) => {
        this.events.emit('tap', { ...this.pick(tap.clientX, tap.clientY), ...tap });
      },
      () => {
        this.dirty = true;
        this.events.emit('interact', null);
      },
    );
    this.xr = new XRSupport(
      this.renderer,
      this.scene,
      (id) => {
        this.events.emit('hotspot:select', { id });
      },
      (presenting) => {
        this.world.rotation.y = presenting ? this.controller.view.yaw * DEG_TO_RAD : 0;
        this.dirty = true;
        this.events.emit('xr:change', { presenting });
      },
      () => this.accent,
    );
    this.world.add(this.xr.root);

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(container);
    this.resize();
    this.renderer.setAnimationLoop(this.tick);
  }

  get sceneId(): string | null {
    return this.currentSceneId;
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  getView(): CameraView {
    return { ...this.controller.view };
  }

  setView(view: Partial<CameraView>): void {
    this.controller.setView(view);
    this.dirty = true;
  }

  lookAt(view: Partial<CameraView>, durationMs = 700): Promise<void> {
    this.dirty = true;
    return this.controller.animateTo(view, this.reducedMotion ? 0 : durationMs);
  }

  setAccent(accent: string): void {
    this.accent = accent;
  }

  async loadScene(scene: ViewerScene, options: LoadSceneOptions = {}): Promise<void> {
    const token = ++this.sceneToken;
    const previous = this.layer;
    const transition = this.reducedMotion || !previous ? 'none' : (options.transition ?? 'fade');

    this.renderOrderBase = (this.renderOrderBase + 200) % 2000;
    const next = new PanoramaLayer(
      scene.panorama,
      this.textureSource,
      () => {
        this.dirty = true;
      },
      this.renderOrderBase,
    );
    next.setOpacity(transition === 'none' && !previous ? 1 : 0);

    const zoom =
      transition === 'zoom' && options.toward
        ? this.controller.animateTo(
            {
              yaw: options.toward.yaw,
              pitch: clamp(options.toward.pitch, -35, 35),
              fov: this.controller.view.fov * ZOOM_FOV_FACTOR,
            },
            ZOOM_DURATION_MS,
          )
        : Promise.resolve();
    this.dirty = true;
    await Promise.all([zoom, withTimeout(next.ready, PREVIEW_TIMEOUT_MS)]);

    if (token !== this.sceneToken) {
      next.dispose();
      return;
    }

    if (previous && transition !== 'none')
      await this.tween(DIP_OUT_MS, (t) => {
        previous.setOpacity(1 - t);
      });
    if (token !== this.sceneToken) {
      next.dispose();
      return;
    }

    previous?.dispose();
    this.world.add(next.group);
    this.layer = next;
    this.currentSceneId = scene.id;
    const arrivalFov =
      transition === 'zoom' ? scene.initialView.fov * ARRIVAL_FOV_FACTOR : scene.initialView.fov;
    this.controller.setView({ ...scene.initialView, fov: arrivalFov });
    this.events.emit('scene:change', { id: scene.id });

    if (transition === 'none') {
      next.setOpacity(1);
    } else {
      const settle = this.controller.animateTo({ fov: scene.initialView.fov }, DIP_IN_MS);
      await Promise.all([
        this.tween(DIP_IN_MS, (t) => {
          next.setOpacity(t);
        }),
        settle,
      ]);
    }
    this.dirty = true;
    this.events.emit('scene:ready', { id: scene.id });
  }

  pick(clientX: number, clientY: number): YawPitch {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const { yaw, pitch } = directionToYawPitch(this.raycaster.ray.direction);
    return { yaw: Math.round(yaw * 10) / 10, pitch: Math.round(pitch * 10) / 10 };
  }

  isXRSupported(): Promise<boolean> {
    return XRSupport.isSupported();
  }

  enterXR(): Promise<void> {
    return this.xr.enter(this.hotspots.list());
  }

  exitXR(): Promise<void> {
    return this.xr.exit();
  }

  stats(): ViewerStats {
    const layerStats = this.layer?.stats ?? { level: 0, ready: 0, loading: 0, queued: 0 };
    return {
      ...layerStats,
      sceneId: this.currentSceneId,
      textures: this.renderer.info.memory.textures,
      drawCalls: this.renderer.info.render.calls,
    };
  }

  dispose(): void {
    this.sceneToken++;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.input.dispose();
    this.xr.dispose();
    this.layer?.dispose();
    this.layer = null;
    this.hotspots.dispose();
    this.tweens.forEach((tween) => {
      tween.resolve();
    });
    this.tweens = [];
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.events.clear();
  }

  private tween(durationMs: number, step: (t: number) => void): Promise<void> {
    if (durationMs <= 0) {
      step(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      step(0);
      this.tweens.push({ elapsedMs: 0, durationMs, step, resolve });
      this.dirty = true;
    });
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.options.container;
    this.width = Math.max(1, clientWidth);
    this.height = Math.max(1, clientHeight);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private readonly tick = (time: number): void => {
    const deltaSeconds = Math.min(
      MAX_DELTA_SECONDS,
      this.lastTime ? (time - this.lastTime) / 1000 : 0,
    );
    this.lastTime = time;

    const moved = this.controller.update(deltaSeconds);
    if (this.tweens.length > 0) this.stepTweens(deltaSeconds * 1000);

    const presenting = this.renderer.xr.isPresenting;
    const hotspotsChanged = this.hotspots.version !== this.lastHotspotVersion;
    const layerBusy = (this.layer?.stats.loading ?? 0) > 0 || (this.layer?.stats.queued ?? 0) > 0;
    if (
      !moved &&
      !this.dirty &&
      !presenting &&
      !hotspotsChanged &&
      !layerBusy &&
      this.tweens.length === 0
    )
      return;

    this.applyCamera();
    if (presenting) this.world.position.setFromMatrixPosition(this.camera.matrixWorld);
    this.layer?.update(this.camera, this.height, this.renderer.getPixelRatio());
    this.renderer.render(this.scene, this.camera);
    if (!presenting) this.hotspots.update(this.camera, this.width, this.height);
    if (hotspotsChanged && presenting) this.xr.syncHotspots(this.hotspots.list());
    this.lastHotspotVersion = this.hotspots.version;

    if (moved || this.dirty) this.events.emit('view', this.getView());
    this.dirty = false;
  };

  private applyCamera(): void {
    const view = this.controller.view;
    if (this.camera.fov !== view.fov) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }
    const direction = yawPitchToDirection(view.yaw, view.pitch);
    this.lookTarget.set(direction.x, direction.y, direction.z);
    this.camera.position.set(0, 0, 0);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld();
  }

  private stepTweens(deltaMs: number): void {
    const finished: Tween[] = [];
    for (const tween of this.tweens) {
      tween.elapsedMs += deltaMs;
      const t = Math.min(1, tween.elapsedMs / tween.durationMs);
      tween.step(t);
      if (t >= 1) finished.push(tween);
    }
    if (finished.length === 0) return;
    this.tweens = this.tweens.filter((tween) => !finished.includes(tween));
    finished.forEach((tween) => {
      tween.resolve();
    });
  }
}

export function createViewer(options: ViewerOptions): Viewer {
  return new Viewer(options);
}
