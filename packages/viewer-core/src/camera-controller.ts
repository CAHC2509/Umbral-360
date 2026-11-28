import { clamp, clampPitch, easeInOutCubic, shortestYawDelta, wrapYaw } from './math';

export type CameraView = { yaw: number; pitch: number; fov: number };

export type CameraControllerOptions = {
  minFov: number;
  maxFov: number;
  inertia: boolean;
};

type Animation = {
  from: CameraView;
  delta: CameraView;
  elapsedMs: number;
  durationMs: number;
  resolve: () => void;
};

const INERTIA_DAMPING_PER_SECOND = 4.5;
const MIN_VELOCITY_DEGREES = 0.5;
const MAX_VELOCITY_DEGREES = 720;

export const DEFAULT_CAMERA_OPTIONS: CameraControllerOptions = {
  minFov: 30,
  maxFov: 100,
  inertia: true,
};

export class CameraController {
  private readonly current: CameraView;
  private velocityYaw = 0;
  private velocityPitch = 0;
  private dragging = false;
  private animation: Animation | null = null;

  constructor(
    initial: CameraView,
    private readonly options: CameraControllerOptions = DEFAULT_CAMERA_OPTIONS,
  ) {
    this.current = this.normalize(initial);
  }

  get view(): Readonly<CameraView> {
    return this.current;
  }

  get isAnimating(): boolean {
    return this.animation !== null;
  }

  get isMoving(): boolean {
    return this.isAnimating || this.velocityYaw !== 0 || this.velocityPitch !== 0;
  }

  setView(view: Partial<CameraView>): void {
    this.cancelAnimation();
    this.stop();
    Object.assign(this.current, this.normalize({ ...this.current, ...view }));
  }

  beginDrag(): void {
    this.cancelAnimation();
    this.stop();
    this.dragging = true;
  }

  dragBy(deltaYaw: number, deltaPitch: number, deltaSeconds: number): void {
    this.current.yaw = wrapYaw(this.current.yaw + deltaYaw);
    this.current.pitch = clampPitch(this.current.pitch + deltaPitch);
    if (deltaSeconds <= 0) return;
    this.velocityYaw = clamp(deltaYaw / deltaSeconds, -MAX_VELOCITY_DEGREES, MAX_VELOCITY_DEGREES);
    this.velocityPitch = clamp(
      deltaPitch / deltaSeconds,
      -MAX_VELOCITY_DEGREES,
      MAX_VELOCITY_DEGREES,
    );
  }

  endDrag(): void {
    this.dragging = false;
    if (!this.options.inertia) this.stop();
  }

  rotateBy(deltaYaw: number, deltaPitch: number): void {
    this.cancelAnimation();
    this.current.yaw = wrapYaw(this.current.yaw + deltaYaw);
    this.current.pitch = clampPitch(this.current.pitch + deltaPitch);
  }

  zoomBy(factor: number): void {
    this.current.fov = clamp(this.current.fov * factor, this.options.minFov, this.options.maxFov);
  }

  animateTo(target: Partial<CameraView>, durationMs: number): Promise<void> {
    this.cancelAnimation();
    this.stop();
    const goal = this.normalize({ ...this.current, ...target });
    if (durationMs <= 0) {
      Object.assign(this.current, goal);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.animation = {
        from: { ...this.current },
        delta: {
          yaw: shortestYawDelta(this.current.yaw, goal.yaw),
          pitch: goal.pitch - this.current.pitch,
          fov: goal.fov - this.current.fov,
        },
        elapsedMs: 0,
        durationMs,
        resolve,
      };
    });
  }

  update(deltaSeconds: number): boolean {
    if (this.animation) return this.stepAnimation(deltaSeconds);
    if (this.dragging) return false;
    if (this.velocityYaw === 0 && this.velocityPitch === 0) return false;

    const decay = Math.exp(-INERTIA_DAMPING_PER_SECOND * deltaSeconds);
    this.velocityYaw *= decay;
    this.velocityPitch *= decay;
    if (Math.hypot(this.velocityYaw, this.velocityPitch) < MIN_VELOCITY_DEGREES) {
      this.stop();
      return false;
    }
    this.current.yaw = wrapYaw(this.current.yaw + this.velocityYaw * deltaSeconds);
    this.current.pitch = clampPitch(this.current.pitch + this.velocityPitch * deltaSeconds);
    return true;
  }

  private stepAnimation(deltaSeconds: number): boolean {
    const animation = this.animation;
    if (!animation) return false;
    animation.elapsedMs += deltaSeconds * 1000;
    const progress = Math.min(1, animation.elapsedMs / animation.durationMs);
    const eased = easeInOutCubic(progress);
    this.current.yaw = wrapYaw(animation.from.yaw + animation.delta.yaw * eased);
    this.current.pitch = clampPitch(animation.from.pitch + animation.delta.pitch * eased);
    this.current.fov = animation.from.fov + animation.delta.fov * eased;
    if (progress >= 1) {
      this.animation = null;
      animation.resolve();
    }
    return true;
  }

  private cancelAnimation(): void {
    const animation = this.animation;
    this.animation = null;
    animation?.resolve();
  }

  private stop(): void {
    this.velocityYaw = 0;
    this.velocityPitch = 0;
  }

  private normalize(view: CameraView): CameraView {
    return {
      yaw: wrapYaw(view.yaw),
      pitch: clampPitch(view.pitch),
      fov: clamp(view.fov, this.options.minFov, this.options.maxFov),
    };
  }
}
