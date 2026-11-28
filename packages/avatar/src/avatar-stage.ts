import * as THREE from 'three';
import type { VisemeWeights } from './lipsync';
import { SILENT, smoothVisemes, visemesFromSpectrum } from './lipsync';
import type { ProceduralLook } from './procedural-avatar';
import { createProceduralAvatar } from './procedural-avatar';
import type { AvatarMood, AvatarRig } from './rig';

export type VoiceSource = {
  level(time: number): number;
  frequencyData(): Uint8Array | null;
  sampleRate: number;
};

export type AvatarStageOptions = {
  container: HTMLElement;
  look: ProceduralLook;
  modelUrl?: string | undefined;
  accent: string;
  reducedMotion?: boolean;
};

async function modelExists(url: string, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD', signal });
    return response.ok && !(response.headers.get('content-type') ?? '').includes('text/html');
  } catch {
    return false;
  }
}

const BLINK_DURATION = 0.14;
const CAMERA_DISTANCE_PROCEDURAL = 0.74;
const CAMERA_DISTANCE_VRM = 0.8;

export class AvatarStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
  private readonly resizeObserver: ResizeObserver;
  private readonly timer = new THREE.Timer();
  private rig: AvatarRig | null = null;
  private mood: AvatarMood = 'idle';
  private voice: VoiceSource | null = null;
  private visemes: VisemeWeights = { ...SILENT };
  private nextBlink = 1.5;
  private blinkStart = -1;
  private gaze = { x: 0, y: 0, targetX: 0, targetY: 0, nextShift: 2 };
  private disposed = false;
  private readonly abort = new AbortController();

  constructor(private readonly options: AvatarStageOptions) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    Object.assign(this.renderer.domElement.style, {
      width: '100%',
      height: '100%',
      display: 'block',
    });
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    options.container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight('#f3f1ff', '#2a2230', 1.6));
    const key = new THREE.DirectionalLight('#fff4e8', 2.4);
    key.position.set(0.6, 0.8, 1.2);
    const rim = new THREE.DirectionalLight(options.accent, 3.2);
    rim.position.set(-0.8, 0.5, -1);
    const fill = new THREE.DirectionalLight('#9fb4ff', 0.6);
    fill.position.set(-1, -0.2, 0.8);
    this.scene.add(key, rim, fill);

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(options.container);
    this.resize();
    void this.loadRig();
    this.renderer.setAnimationLoop(this.tick);
  }

  get kind(): AvatarRig['kind'] | null {
    return this.rig?.kind ?? null;
  }

  setMood(mood: AvatarMood): void {
    this.mood = mood;
  }

  setVoice(voice: VoiceSource | null): void {
    this.voice = voice;
  }

  dispose(): void {
    this.disposed = true;
    this.abort.abort();
    this.renderer.setAnimationLoop(null);
    this.timer.dispose();
    this.resizeObserver.disconnect();
    this.rig?.dispose();
    this.rig = null;
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private async loadRig(): Promise<void> {
    let rig: AvatarRig | null = null;
    if (
      this.options.modelUrl?.endsWith('.vrm') &&
      (await modelExists(this.options.modelUrl, this.abort.signal))
    ) {
      try {
        const { loadVrmAvatar } = await import('./vrm-avatar');
        rig = await loadVrmAvatar(this.options.modelUrl, this.abort.signal);
      } catch {
        rig = null;
      }
    }
    rig ??= createProceduralAvatar(this.options.look);
    if (this.disposed) {
      rig.dispose();
      return;
    }
    this.rig = rig;
    this.scene.add(rig.root);
    const distance = rig.kind === 'vrm' ? CAMERA_DISTANCE_VRM : CAMERA_DISTANCE_PROCEDURAL;
    this.camera.position.set(rig.focus.x, rig.focus.y - 0.02, rig.focus.z + distance);
    this.camera.lookAt(rig.focus.x, rig.focus.y - 0.075, rig.focus.z);
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.options.container;
    const width = Math.max(1, clientWidth);
    const height = Math.max(1, clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private readonly tick = (): void => {
    this.timer.update();
    const deltaSeconds = Math.min(0.1, this.timer.getDelta());
    const time = this.timer.getElapsed();
    const rig = this.rig;
    if (!rig) return;

    const now = performance.now();
    const level = this.voice?.level(now) ?? 0;
    const target = this.voice
      ? visemesFromSpectrum(this.voice.frequencyData(), this.voice.sampleRate, level)
      : SILENT;
    this.visemes = smoothVisemes(this.visemes, target, deltaSeconds);

    if (time >= this.nextBlink && this.blinkStart < 0) this.blinkStart = time;
    let blink = 0;
    if (this.blinkStart >= 0) {
      const progress = (time - this.blinkStart) / BLINK_DURATION;
      blink = progress < 0.5 ? progress * 2 : Math.max(0, 2 - progress * 2);
      if (progress >= 1) {
        this.blinkStart = -1;
        this.nextBlink = time + 2.2 + Math.random() * 3.2;
      }
    }

    if (!this.options.reducedMotion && time > this.gaze.nextShift) {
      this.gaze.targetX = (Math.random() - 0.5) * 0.25;
      this.gaze.targetY = (Math.random() - 0.5) * 0.12;
      this.gaze.nextShift = time + 1.5 + Math.random() * 2.5;
    }
    this.gaze.x += (this.gaze.targetX - this.gaze.x) * Math.min(1, deltaSeconds * 4);
    this.gaze.y += (this.gaze.targetY - this.gaze.y) * Math.min(1, deltaSeconds * 4);

    rig.update({
      time: this.options.reducedMotion ? 0 : time,
      deltaSeconds,
      visemes: this.visemes,
      mood: this.mood,
      gazeX: this.gaze.x,
      gazeY: this.gaze.y,
      blink,
    });
    this.renderer.render(this.scene, this.camera);
  };
}
