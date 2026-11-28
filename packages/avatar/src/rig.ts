import * as THREE from 'three';
import type { VisemeWeights } from './lipsync';

export type AvatarMood = 'idle' | 'listening' | 'thinking' | 'speaking';

export type RigFrame = {
  time: number;
  deltaSeconds: number;
  visemes: VisemeWeights;
  mood: AvatarMood;
  gazeX: number;
  gazeY: number;
  blink: number;
};

export type AvatarRig = {
  readonly kind: 'procedural' | 'vrm';
  readonly root: THREE.Object3D;
  readonly focus: THREE.Vector3;
  update(frame: RigFrame): void;
  dispose(): void;
};

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const mesh = object as THREE.Mesh;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && typeof value === 'object' && 'isTexture' in value)
          (value as THREE.Texture).dispose();
      }
      material.dispose();
    }
  });
}
