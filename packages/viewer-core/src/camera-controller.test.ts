import { describe, expect, it } from 'vitest';
import { CameraController } from './camera-controller';

const FRAME = 1 / 60;

function run(controller: CameraController, seconds: number): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) controller.update(FRAME);
}

describe('CameraController', () => {
  it('clamps pitch and field of view on creation', () => {
    const controller = new CameraController({ yaw: 0, pitch: 120, fov: 10 });
    expect(controller.view.pitch).toBe(89);
    expect(controller.view.fov).toBe(30);
  });

  it('keeps moving after a drag and then comes to rest', () => {
    const controller = new CameraController({ yaw: 0, pitch: 0, fov: 75 });
    controller.beginDrag();
    controller.dragBy(2, 0, FRAME);
    controller.endDrag();
    const released = controller.view.yaw;
    controller.update(FRAME);
    expect(controller.view.yaw).toBeGreaterThan(released);
    run(controller, 3);
    expect(controller.isMoving).toBe(false);
  });

  it('stops immediately without inertia', () => {
    const controller = new CameraController(
      { yaw: 0, pitch: 0, fov: 75 },
      { minFov: 30, maxFov: 100, inertia: false },
    );
    controller.beginDrag();
    controller.dragBy(2, 0, FRAME);
    controller.endDrag();
    expect(controller.update(FRAME)).toBe(false);
  });

  it('animates through the shortest yaw path', async () => {
    const controller = new CameraController({ yaw: 170, pitch: 0, fov: 75 });
    const done = controller.animateTo({ yaw: -170, fov: 50 }, 400);
    controller.update(0.2);
    expect(Math.abs(controller.view.yaw)).toBeGreaterThan(170);
    run(controller, 0.5);
    await done;
    expect(controller.view.yaw).toBeCloseTo(-170);
    expect(controller.view.fov).toBeCloseTo(50);
    expect(controller.isAnimating).toBe(false);
  });

  it('resolves a running animation when the visitor grabs the camera', async () => {
    const controller = new CameraController({ yaw: 0, pitch: 0, fov: 75 });
    const done = controller.animateTo({ yaw: 90 }, 1000);
    controller.beginDrag();
    await expect(done).resolves.toBeUndefined();
    expect(controller.isAnimating).toBe(false);
  });

  it('zooms within limits', () => {
    const controller = new CameraController({ yaw: 0, pitch: 0, fov: 75 });
    controller.zoomBy(10);
    expect(controller.view.fov).toBe(100);
    controller.zoomBy(0.01);
    expect(controller.view.fov).toBe(30);
  });
});
