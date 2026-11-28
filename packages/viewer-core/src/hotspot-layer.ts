import * as THREE from 'three';
import { yawPitchToDirection } from './math';

export type HotspotKind = 'scene-link' | 'product' | 'info' | 'video' | 'link';

export type HotspotAnchor = {
  id: string;
  yaw: number;
  pitch: number;
  label: string;
  kind: HotspotKind;
  element: HTMLElement;
};

type AnchorEntry = { anchor: HotspotAnchor; direction: THREE.Vector3; visible: boolean | null };

const EDGE_MARGIN_NDC = 1.15;

export class HotspotLayer {
  readonly element: HTMLDivElement;
  private readonly anchors = new Map<string, AnchorEntry>();
  private readonly projected = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private revision = 0;

  constructor(container: HTMLElement) {
    this.element = document.createElement('div');
    this.element.dataset.umbralOverlay = '';
    Object.assign(this.element.style, {
      position: 'absolute',
      inset: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
    });
    container.appendChild(this.element);
  }

  get version(): number {
    return this.revision;
  }

  attach(anchor: HotspotAnchor): () => void {
    const direction = new THREE.Vector3();
    const point = yawPitchToDirection(anchor.yaw, anchor.pitch);
    direction.set(point.x, point.y, point.z);
    Object.assign(anchor.element.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      pointerEvents: 'auto',
      willChange: 'transform',
    });
    this.anchors.set(anchor.id, { anchor, direction, visible: null });
    this.revision++;
    return () => {
      const entry = this.anchors.get(anchor.id);
      if (entry?.anchor.element !== anchor.element) return;
      this.anchors.delete(anchor.id);
      this.revision++;
    };
  }

  list(): HotspotAnchor[] {
    return [...this.anchors.values()].map((entry) => entry.anchor);
  }

  update(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    camera.getWorldDirection(this.forward);
    for (const entry of this.anchors.values()) {
      const facing = entry.direction.dot(this.forward) > 0;
      this.projected.copy(entry.direction).project(camera);
      const visible =
        facing &&
        Math.abs(this.projected.x) <= EDGE_MARGIN_NDC &&
        Math.abs(this.projected.y) <= EDGE_MARGIN_NDC;
      const element = entry.anchor.element;
      if (visible !== entry.visible) {
        element.style.visibility = visible ? 'visible' : 'hidden';
        element.dataset.visible = String(visible);
        entry.visible = visible;
      }
      if (!visible) continue;
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  dispose(): void {
    this.anchors.clear();
    this.element.remove();
  }
}
