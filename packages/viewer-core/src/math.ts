export type Vec3 = { x: number; y: number; z: number };
export type YawPitch = { yaw: number; pitch: number };

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const MAX_PITCH_DEGREES = 89;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function wrapYaw(yaw: number): number {
  const wrapped = ((((yaw + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function shortestYawDelta(from: number, to: number): number {
  return wrapYaw(to - from);
}

export function clampPitch(pitch: number): number {
  return clamp(pitch, -MAX_PITCH_DEGREES, MAX_PITCH_DEGREES);
}

export function yawPitchToDirection(
  yaw: number,
  pitch: number,
  out: Vec3 = { x: 0, y: 0, z: 0 },
): Vec3 {
  const yawRad = yaw * DEG_TO_RAD;
  const pitchRad = pitch * DEG_TO_RAD;
  const cosPitch = Math.cos(pitchRad);
  out.x = Math.sin(yawRad) * cosPitch;
  out.y = Math.sin(pitchRad);
  out.z = -Math.cos(yawRad) * cosPitch;
  return out;
}

export function directionToYawPitch(direction: Vec3): YawPitch {
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
  const y = clamp(direction.y / length, -1, 1);
  return {
    yaw: wrapYaw(Math.atan2(direction.x, -direction.z) * RAD_TO_DEG),
    pitch: Math.asin(y) * RAD_TO_DEG,
  };
}

export function equirectUvToYawPitch(u: number, v: number): YawPitch {
  return { yaw: wrapYaw((u - 0.5) * 360), pitch: (0.5 - v) * 180 };
}

export function yawPitchToEquirectUv(yaw: number, pitch: number): { u: number; v: number } {
  return { u: wrapYaw(yaw) / 360 + 0.5, v: 0.5 - pitch / 180 };
}

export function angularDistance(a: YawPitch, b: YawPitch): number {
  const da = yawPitchToDirection(a.yaw, a.pitch);
  const db = yawPitchToDirection(b.yaw, b.pitch);
  const dot = clamp(da.x * db.x + da.y * db.y + da.z * db.z, -1, 1);
  return Math.acos(dot) * RAD_TO_DEG;
}

export function damp(
  current: number,
  target: number,
  smoothing: number,
  deltaSeconds: number,
): number {
  return target + (current - target) * Math.exp(-smoothing * deltaSeconds);
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function horizontalFov(verticalFovDegrees: number, aspect: number): number {
  const half = (verticalFovDegrees * DEG_TO_RAD) / 2;
  return 2 * Math.atan(Math.tan(half) * aspect) * RAD_TO_DEG;
}
