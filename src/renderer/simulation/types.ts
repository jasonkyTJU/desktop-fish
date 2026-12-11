export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type FishState = 'WANDER' | 'NOTICE' | 'SEEK' | 'EAT' | 'AVOID';

export interface AquariumWorld {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function cloneVec3(vector: Readonly<Vec3>): Vec3 {
  return { x: vector.x, y: vector.y, z: vector.z };
}

export function distance(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
