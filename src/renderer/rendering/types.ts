export interface Vec3Like { x: number; y: number; z: number }

export interface FishView {
  id: string;
  speciesId: string;
  position: Vec3Like;
  velocity: Vec3Like;
  state: string;
  size: number;
  speed: number;
  mouthOpen: number;
}

export interface FoodView {
  id: string;
  position: Vec3Like;
  age: number;
  opacity: number;
}

export interface SimulationView {
  getFish(): readonly FishView[];
  getFood(): readonly FoodView[];
  resize(width: number, height: number): void;
  getSurfaceY(): number;
  getBottomY(): number;
  getWorld(): { width: number; height: number; depth: number };
  update(delta: number): void;
}

export type Quality = 'high' | 'medium' | 'low';
