declare module '*/fish-kit.js' {
  import type { Group } from 'three';
  export interface FishActor {
    object: Group;
    drive: { speed: number; turnRate: number } | null;
    setMotion(motion: string): void;
    setDetail(detail: 'high' | 'low' | 'auto'): void;
    update(delta: number): void;
    dispose(): void;
  }
  export function loadFish(folder: string, ids?: string[]): Promise<void>;
  export function fishStats(id: string): unknown | null;
  export function createFish(id: string, lengthCm?: number): FishActor;
}
