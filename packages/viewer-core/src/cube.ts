import type { Vec3 } from './math';

export const CUBE_FACES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const;
export type CubeFace = (typeof CUBE_FACES)[number];

export type FaceBasis = { forward: Vec3; right: Vec3; up: Vec3 };

export const FACE_BASIS: Record<CubeFace, FaceBasis> = {
  nz: { forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } },
  px: { forward: { x: 1, y: 0, z: 0 }, right: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } },
  pz: { forward: { x: 0, y: 0, z: 1 }, right: { x: -1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } },
  nx: { forward: { x: -1, y: 0, z: 0 }, right: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } },
  py: { forward: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 } },
  ny: { forward: { x: 0, y: -1, z: 0 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 0, z: -1 } },
};

export function faceDirection(
  face: CubeFace,
  s: number,
  t: number,
  out: Vec3 = { x: 0, y: 0, z: 0 },
): Vec3 {
  const { forward, right, up } = FACE_BASIS[face];
  out.x = forward.x + s * right.x - t * up.x;
  out.y = forward.y + s * right.y - t * up.y;
  out.z = forward.z + s * right.z - t * up.z;
  return out;
}

export function directionToFace(direction: Vec3): { face: CubeFace; s: number; t: number } {
  const ax = Math.abs(direction.x);
  const ay = Math.abs(direction.y);
  const az = Math.abs(direction.z);
  let face: CubeFace;
  if (ax >= ay && ax >= az) face = direction.x > 0 ? 'px' : 'nx';
  else if (ay >= az) face = direction.y > 0 ? 'py' : 'ny';
  else face = direction.z > 0 ? 'pz' : 'nz';

  const { forward, right, up } = FACE_BASIS[face];
  const depth = direction.x * forward.x + direction.y * forward.y + direction.z * forward.z;
  const s = (direction.x * right.x + direction.y * right.y + direction.z * right.z) / depth;
  const t = -(direction.x * up.x + direction.y * up.y + direction.z * up.z) / depth;
  return { face, s, t };
}
