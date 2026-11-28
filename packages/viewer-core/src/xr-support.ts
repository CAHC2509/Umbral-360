import * as THREE from 'three';
import type { HotspotAnchor, HotspotKind } from './hotspot-layer';
import { yawPitchToDirection } from './math';

const SPRITE_DISTANCE = 8;
const SPRITE_SCALE = 0.9;
const RAY_LENGTH = 20;
const HOTSPOT_RENDER_ORDER = 100_000;

const KIND_GLYPH: Record<HotspotKind, string> = {
  'scene-link': '↑',
  product: '+',
  info: 'i',
  video: '▶',
  link: '↗',
};

type XRHotspot = { id: string; sprite: THREE.Sprite };

function createLabelTexture(label: string, kind: HotspotKind, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = accent;
    context.beginPath();
    context.arc(256, 84, 60, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#ffffff';
    context.font = '600 64px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(KIND_GLYPH[kind], 256, 86);
    context.fillStyle = 'rgba(14, 18, 26, 0.82)';
    context.beginPath();
    context.roundRect(16, 166, 480, 72, 36);
    context.fill();
    context.fillStyle = '#ffffff';
    context.font = '500 40px system-ui, sans-serif';
    context.fillText(label.length > 22 ? `${label.slice(0, 21)}…` : label, 256, 204);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class XRSupport {
  readonly root = new THREE.Group();
  private hotspots: XRHotspot[] = [];
  private readonly controllers: THREE.XRTargetRaySpace[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private session: XRSession | null = null;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly onSelect: (id: string) => void,
    private readonly onSessionChange: (presenting: boolean) => void,
    private readonly accent: () => string,
  ) {
    this.root.visible = false;
    scene.add(this.root);
    for (let index = 0; index < 2; index++) {
      const controller = renderer.xr.getController(index);
      const ray = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, -RAY_LENGTH),
        ]),
        new THREE.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.6,
          depthTest: false,
        }),
      );
      ray.renderOrder = HOTSPOT_RENDER_ORDER + 1;
      controller.add(ray);
      controller.addEventListener('select', () => {
        this.select(controller);
      });
      scene.add(controller);
      this.controllers.push(controller);
    }
  }

  static async isSupported(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('xr' in navigator) || !navigator.xr) return false;
    try {
      return await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      return false;
    }
  }

  get presenting(): boolean {
    return this.session !== null;
  }

  async enter(anchors: HotspotAnchor[]): Promise<void> {
    if (this.session || !navigator.xr) return;
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor'],
    });
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);
    this.session = session;
    session.addEventListener('end', () => {
      this.session = null;
      this.root.visible = false;
      this.clearHotspots();
      this.onSessionChange(false);
    });
    this.syncHotspots(anchors);
    this.root.visible = true;
    this.onSessionChange(true);
  }

  async exit(): Promise<void> {
    await this.session?.end();
  }

  syncHotspots(anchors: HotspotAnchor[]): void {
    this.clearHotspots();
    for (const anchor of anchors) {
      const material = new THREE.SpriteMaterial({
        map: createLabelTexture(anchor.label, anchor.kind, this.accent()),
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      const direction = yawPitchToDirection(anchor.yaw, anchor.pitch);
      sprite.position.set(direction.x, direction.y, direction.z).multiplyScalar(SPRITE_DISTANCE);
      sprite.scale.set(SPRITE_SCALE * 2, SPRITE_SCALE, 1);
      sprite.renderOrder = HOTSPOT_RENDER_ORDER;
      sprite.userData.hotspotId = anchor.id;
      this.root.add(sprite);
      this.hotspots.push({ id: anchor.id, sprite });
    }
  }

  dispose(): void {
    void this.exit();
    this.clearHotspots();
    for (const controller of this.controllers) {
      controller.traverse((object) => {
        if (!(object instanceof THREE.Line)) return;
        const line = object as THREE.Line<THREE.BufferGeometry, THREE.Material>;
        line.geometry.dispose();
        line.material.dispose();
      });
      this.scene.remove(controller);
    }
    this.root.removeFromParent();
  }

  private select(controller: THREE.XRTargetRaySpace): void {
    this.raycaster.setFromXRController(controller);
    const hits = this.raycaster.intersectObjects(
      this.hotspots.map((hotspot) => hotspot.sprite),
      false,
    );
    const id = hits[0]?.object.userData.hotspotId as string | undefined;
    if (id) this.onSelect(id);
  }

  private clearHotspots(): void {
    for (const { sprite } of this.hotspots) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
      sprite.removeFromParent();
    }
    this.hotspots = [];
  }
}
