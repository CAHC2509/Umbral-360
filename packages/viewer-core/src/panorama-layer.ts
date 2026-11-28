import * as THREE from 'three';
import type { CubeFace } from './cube';
import { CUBE_FACES, FACE_BASIS, faceDirection } from './cube';
import type { TileKey, TileSpec } from './tiles';
import { chooseLevel, tileId, tileRect, tileUrl, tilesPerSide } from './tiles';

export type TiledPanoramaSource = {
  type: 'tiles';
  baseUrl: string;
  tileSize: number;
  levels: readonly number[];
  previewUrl: string;
  format: 'webp' | 'jpg';
};

export type EquirectPanoramaSource = {
  type: 'equirect';
  url: string;
  previewUrl?: string | undefined;
};

export type PanoramaSource = TiledPanoramaSource | EquirectPanoramaSource;

export type TextureSource = (
  url: string,
  signal: AbortSignal,
  flipY: boolean,
) => Promise<THREE.Texture>;

type TileEntry = {
  key: TileKey;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null;
  state: 'queued' | 'loading' | 'ready' | 'failed';
  lastVisibleFrame: number;
  priority: number;
  abort: AbortController | null;
};

export type LayerStats = { level: number; ready: number; loading: number; queued: number };

const RADIUS = 50;
const PREVIEW_RADIUS = 60;
const MAX_CONCURRENT_LOADS = 6;
const MAX_CACHED_TILES = 160;
const RENDER_ORDER_STEP = 10;

export const loadImageBitmapTexture: TextureSource = async (url, signal, flipY) => {
  const response = await fetch(url, { signal, mode: 'cors' });
  if (!response.ok) throw new Error(`Tile request failed with ${response.status}: ${url}`);
  const bitmap = await createImageBitmap(await response.blob(), {
    imageOrientation: flipY ? 'flipY' : 'from-image',
  });
  const texture = new THREE.Texture(bitmap);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

function createTileGeometry(
  face: CubeFace,
  s0: number,
  s1: number,
  t0: number,
  t1: number,
): THREE.BufferGeometry {
  const corners = [
    faceDirection(face, s0, t0),
    faceDirection(face, s1, t0),
    faceDirection(face, s1, t1),
    faceDirection(face, s0, t1),
  ];
  const positions = new Float32Array(
    corners.flatMap((corner) => [corner.x * RADIUS, corner.y * RADIUS, corner.z * RADIUS]),
  );
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export class PanoramaLayer {
  readonly group = new THREE.Group();
  private readonly tiles = new Map<string, TileEntry>();
  private readonly bounds = new Map<string, THREE.Box3>();
  private preview: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly frustum = new THREE.Frustum();
  private readonly projScreen = new THREE.Matrix4();
  private readonly cameraForward = new THREE.Vector3();
  private readonly tileCenter = new THREE.Vector3();
  private frame = 0;
  private level = 0;
  private opacity = 1;
  private disposed = false;
  private previewReady: Promise<void>;
  private resolvePreview: () => void = () => undefined;

  constructor(
    readonly source: PanoramaSource,
    private readonly loadTexture: TextureSource,
    private readonly onChange: () => void,
    private readonly renderOrderBase = 0,
  ) {
    this.group.renderOrder = renderOrderBase;
    this.previewReady = new Promise((resolve) => {
      this.resolvePreview = resolve;
    });
    void this.loadPreview();
  }

  get ready(): Promise<void> {
    return this.previewReady;
  }

  get stats(): LayerStats {
    let ready = 0;
    let loading = 0;
    let queued = 0;
    for (const tile of this.tiles.values()) {
      if (tile.state === 'ready') ready++;
      if (tile.state === 'loading') loading++;
      if (tile.state === 'queued') queued++;
    }
    return { level: this.level, ready, loading, queued };
  }

  setOpacity(opacity: number): void {
    this.opacity = opacity;
    this.group.visible = opacity > 0.001;
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshBasicMaterial) {
        object.material.opacity = opacity;
      }
    });
  }

  update(camera: THREE.PerspectiveCamera, viewportHeight: number, pixelRatio: number): void {
    if (this.disposed || this.source.type !== 'tiles') return;
    this.frame++;
    const source = this.source;

    this.level = chooseLevel(source.levels, viewportHeight, camera.fov, pixelRatio);
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    camera.getWorldDirection(this.cameraForward);

    for (let level = 0; level <= this.level; level++) this.requestVisibleTiles(source, level);
    this.pump(source);
    this.evict();
  }

  dispose(): void {
    this.disposed = true;
    for (const tile of this.tiles.values()) this.releaseTile(tile);
    this.tiles.clear();
    if (this.preview) {
      this.preview.geometry.dispose();
      this.preview.material.map?.dispose();
      this.preview.material.dispose();
      this.preview = null;
    }
    this.group.removeFromParent();
    this.resolvePreview();
  }

  private async loadPreview(): Promise<void> {
    const url =
      this.source.type === 'tiles'
        ? this.source.previewUrl
        : (this.source.previewUrl ?? this.source.url);
    try {
      const texture = await this.loadTexture(url, new AbortController().signal, true);
      if (this.disposed) {
        texture.dispose();
        return;
      }
      const geometry = new THREE.SphereGeometry(PREVIEW_RADIUS, 64, 32);
      geometry.scale(-1, 1, 1);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: this.opacity,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.rotation.y = -Math.PI / 2;
      mesh.renderOrder = this.renderOrderBase;
      this.preview = mesh;
      this.group.add(mesh);
      this.onChange();
      if (this.source.type === 'equirect' && this.source.previewUrl)
        await this.loadFullEquirect(this.source.url);
    } catch (error) {
      console.error('Panorama preview failed to load', error);
    } finally {
      this.resolvePreview();
    }
  }

  private async loadFullEquirect(url: string): Promise<void> {
    const texture = await this.loadTexture(url, new AbortController().signal, true);
    if (this.disposed || !this.preview) {
      texture.dispose();
      return;
    }
    this.preview.material.map?.dispose();
    this.preview.material.map = texture;
    this.preview.material.needsUpdate = true;
    this.onChange();
  }

  private tileBounds(key: TileKey, faceSize: number, tileSize: number): THREE.Box3 {
    const id = tileId(key);
    const cached = this.bounds.get(id);
    if (cached) return cached;
    const rect = tileRect(faceSize, tileSize, key.row, key.col);
    const box = new THREE.Box3();
    for (const [s, t] of [
      [rect.s0, rect.t0],
      [rect.s1, rect.t0],
      [rect.s1, rect.t1],
      [rect.s0, rect.t1],
    ] as const) {
      const corner = faceDirection(key.face, s, t);
      box.expandByPoint(new THREE.Vector3(corner.x * RADIUS, corner.y * RADIUS, corner.z * RADIUS));
    }
    this.bounds.set(id, box);
    return box;
  }

  private requestVisibleTiles(source: TiledPanoramaSource, level: number): void {
    const faceSize = source.levels[level];
    if (faceSize === undefined) return;
    const count = tilesPerSide(faceSize, source.tileSize);

    for (const face of CUBE_FACES) {
      const forward = FACE_BASIS[face].forward;
      if (
        forward.x * this.cameraForward.x +
          forward.y * this.cameraForward.y +
          forward.z * this.cameraForward.z <
        -0.75
      )
        continue;
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          const key = { level, face, row, col };
          const box = this.tileBounds(key, faceSize, source.tileSize);
          if (!this.frustum.intersectsBox(box)) continue;
          box.getCenter(this.tileCenter).normalize();
          const alignment = this.tileCenter.dot(this.cameraForward);
          this.touch(key, level * 10 - alignment);
        }
      }
    }
  }

  private touch(key: TileKey, priority: number): void {
    const id = tileId(key);
    const existing = this.tiles.get(id);
    if (existing) {
      existing.lastVisibleFrame = this.frame;
      existing.priority = priority;
      return;
    }
    this.tiles.set(id, {
      key,
      mesh: null,
      state: 'queued',
      lastVisibleFrame: this.frame,
      priority,
      abort: null,
    });
  }

  private pump(source: TiledPanoramaSource): void {
    let loading = 0;
    const queued: TileEntry[] = [];
    for (const tile of this.tiles.values()) {
      if (tile.state === 'loading') loading++;
      if (tile.state === 'queued' && tile.lastVisibleFrame === this.frame) queued.push(tile);
    }
    if (loading >= MAX_CONCURRENT_LOADS || queued.length === 0) return;
    queued.sort((a, b) => a.priority - b.priority);
    for (const tile of queued.slice(0, MAX_CONCURRENT_LOADS - loading))
      void this.loadTile(source, tile);
  }

  private async loadTile(source: TiledPanoramaSource, tile: TileEntry): Promise<void> {
    tile.state = 'loading';
    tile.abort = new AbortController();
    const spec: TileSpec = source;
    try {
      const texture = await this.loadTexture(tileUrl(spec, tile.key), tile.abort.signal, false);
      if (this.disposed || !this.tiles.has(tileId(tile.key))) {
        texture.dispose();
        return;
      }
      const faceSize = source.levels[tile.key.level] ?? source.tileSize;
      const rect = tileRect(faceSize, source.tileSize, tile.key.row, tile.key.col);
      const geometry = createTileGeometry(tile.key.face, rect.s0, rect.s1, rect.t0, rect.t1);
      const material = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        opacity: this.opacity,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = this.renderOrderBase + 1 + tile.key.level * RENDER_ORDER_STEP;
      mesh.frustumCulled = true;
      tile.mesh = mesh;
      tile.state = 'ready';
      this.group.add(mesh);
      this.onChange();
    } catch (error) {
      if (tile.abort.signal.aborted) return;
      tile.state = 'failed';
      console.warn('Tile failed to load', tileId(tile.key), error);
    } finally {
      tile.abort = null;
    }
  }

  private evict(): void {
    const candidates = [...this.tiles.entries()].filter(
      ([, tile]) => tile.key.level > 0 && tile.lastVisibleFrame !== this.frame,
    );
    for (const [id, tile] of candidates) {
      if (tile.state === 'queued' || tile.state === 'loading') {
        tile.abort?.abort();
        this.tiles.delete(id);
      }
    }
    const excess = this.tiles.size - MAX_CACHED_TILES;
    if (excess <= 0) return;
    candidates
      .filter(([id]) => this.tiles.has(id))
      .sort(([, a], [, b]) => a.lastVisibleFrame - b.lastVisibleFrame)
      .slice(0, excess)
      .forEach(([id, tile]) => {
        this.releaseTile(tile);
        this.tiles.delete(id);
      });
  }

  private releaseTile(tile: TileEntry): void {
    tile.abort?.abort();
    if (!tile.mesh) return;
    tile.mesh.removeFromParent();
    tile.mesh.geometry.dispose();
    tile.mesh.material.map?.dispose();
    tile.mesh.material.dispose();
    tile.mesh = null;
  }
}
