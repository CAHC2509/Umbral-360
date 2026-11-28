import type { CameraController } from './camera-controller';

export type TapEvent = { clientX: number; clientY: number };

const TAP_MAX_TRAVEL_PX = 6;
const KEY_ROTATE_DEGREES = 6;
const KEY_ZOOM_FACTOR = 0.9;
const WHEEL_ZOOM_SENSITIVITY = 0.0012;

type PointerState = { x: number; y: number; startX: number; startY: number; time: number };

export class InputSystem {
  private readonly pointers = new Map<number, PointerState>();
  private pinchDistance = 0;
  private readonly abort = new AbortController();

  constructor(
    private readonly element: HTMLElement,
    private readonly controller: CameraController,
    private readonly onTap: (event: TapEvent) => void,
    private readonly onInteract: () => void,
  ) {
    const options = { signal: this.abort.signal };
    element.addEventListener('pointerdown', this.handlePointerDown, options);
    element.addEventListener('pointermove', this.handlePointerMove, options);
    element.addEventListener('pointerup', this.handlePointerUp, options);
    element.addEventListener('pointercancel', this.handlePointerUp, options);
    element.addEventListener('wheel', this.handleWheel, { ...options, passive: false });
    element.addEventListener('keydown', this.handleKeyDown, options);
    element.style.touchAction = 'none';
    if (!element.hasAttribute('tabindex')) element.tabIndex = 0;
  }

  dispose(): void {
    this.abort.abort();
    this.pointers.clear();
  }

  private degreesPerPixel(): number {
    return this.controller.view.fov / Math.max(1, this.element.clientHeight);
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    this.element.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      time: event.timeStamp,
    });
    if (this.pointers.size === 1) this.controller.beginDrag();
    if (this.pointers.size === 2) this.pinchDistance = this.currentPinchDistance();
    this.onInteract();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;

    if (this.pointers.size === 2) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      const distance = this.currentPinchDistance();
      if (this.pinchDistance > 0 && distance > 0)
        this.controller.zoomBy(this.pinchDistance / distance);
      this.pinchDistance = distance;
      this.onInteract();
      return;
    }

    const scale = this.degreesPerPixel();
    const deltaSeconds = Math.max(0.001, (event.timeStamp - pointer.time) / 1000);
    this.controller.dragBy(
      -(event.clientX - pointer.x) * scale,
      (event.clientY - pointer.y) * scale,
      deltaSeconds,
    );
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.time = event.timeStamp;
    this.onInteract();
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    this.pointers.delete(event.pointerId);
    if (this.element.hasPointerCapture(event.pointerId))
      this.element.releasePointerCapture(event.pointerId);

    const travel = Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY);
    if (this.pointers.size === 0) {
      this.controller.endDrag();
      if (travel <= TAP_MAX_TRAVEL_PX && event.type === 'pointerup') {
        this.onTap({ clientX: event.clientX, clientY: event.clientY });
      }
    }
    if (this.pointers.size < 2) this.pinchDistance = 0;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.controller.zoomBy(Math.exp(event.deltaY * WHEEL_ZOOM_SENSITIVITY));
    this.onInteract();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => {
        this.controller.rotateBy(-KEY_ROTATE_DEGREES, 0);
      },
      ArrowRight: () => {
        this.controller.rotateBy(KEY_ROTATE_DEGREES, 0);
      },
      ArrowUp: () => {
        this.controller.rotateBy(0, KEY_ROTATE_DEGREES);
      },
      ArrowDown: () => {
        this.controller.rotateBy(0, -KEY_ROTATE_DEGREES);
      },
      '+': () => {
        this.controller.zoomBy(KEY_ZOOM_FACTOR);
      },
      '=': () => {
        this.controller.zoomBy(KEY_ZOOM_FACTOR);
      },
      '-': () => {
        this.controller.zoomBy(1 / KEY_ZOOM_FACTOR);
      },
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
    this.onInteract();
  };

  private currentPinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
