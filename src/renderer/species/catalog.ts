export const SPECIES_IDS = [
  'goldfish',
  'guppy',
  'neonTetra',
  'cardinalTetra',
  'redNoseTetra',
  'zebraDanio',
  'tigerBarb',
  'blackSkirtTetra',
  'molly',
  'platy',
  'swordtail',
  'betta',
] as const;

export type SpeciesId = (typeof SPECIES_IDS)[number];
export type FishCounts = Record<SpeciesId, number>;
export type WaterLayer = 'top' | 'upper-middle' | 'middle' | 'lower-middle';

export interface Species {
  readonly id: SpeciesId;
  readonly nameZh: string;
  readonly name: string;
  readonly englishName: string;
  readonly maxSpeed: number;
  readonly cruiseSpeed: number;
  readonly acceleration: number;
  readonly turnRate: number;
  readonly perceptionRange: number;
  readonly size: number;
  readonly colors: readonly string[];
  readonly layer: WaterLayer;
  readonly schooling: number;
}

/** Speeds and sizes are world units, not renderer-specific pixels or meshes. */
export const SPECIES: Readonly<Record<SpeciesId, Omit<Species, 'name' | 'englishName'> & Partial<Pick<Species, 'name' | 'englishName'>>>> = {
  goldfish: { id: 'goldfish', nameZh: '金鱼', maxSpeed: 42, cruiseSpeed: 19, acceleration: 48, turnRate: 2.2, perceptionRange: 125, size: 21, colors: ['#f39a22', '#ffd166', '#fff0ce'], layer: 'middle', schooling: 0.25 },
  guppy: { id: 'guppy', nameZh: '孔雀鱼', maxSpeed: 65, cruiseSpeed: 30, acceleration: 90, turnRate: 4.2, perceptionRange: 145, size: 12, colors: ['#35c6c8', '#f15bb5', '#fee440'], layer: 'upper-middle', schooling: 0.45 },
  neonTetra: { id: 'neonTetra', nameZh: '霓虹灯鱼', maxSpeed: 62, cruiseSpeed: 31, acceleration: 88, turnRate: 4.4, perceptionRange: 140, size: 10, colors: ['#3ee9e1', '#287be0', '#ef476f'], layer: 'lower-middle', schooling: 0.9 },
  cardinalTetra: { id: 'cardinalTetra', nameZh: '宝莲灯鱼', maxSpeed: 55, cruiseSpeed: 27, acceleration: 70, turnRate: 3.7, perceptionRange: 135, size: 11, colors: ['#31c6d4', '#e63956', '#183b73'], layer: 'middle', schooling: 0.75 },
  redNoseTetra: { id: 'redNoseTetra', nameZh: '红鼻剪刀', maxSpeed: 58, cruiseSpeed: 29, acceleration: 75, turnRate: 3.8, perceptionRange: 140, size: 12, colors: ['#e63946', '#eceff1', '#20252b'], layer: 'middle', schooling: 0.85 },
  zebraDanio: { id: 'zebraDanio', nameZh: '斑马鱼', maxSpeed: 72, cruiseSpeed: 36, acceleration: 95, turnRate: 4.8, perceptionRange: 155, size: 11, colors: ['#d9f3f5', '#457b9d', '#ffffff'], layer: 'top', schooling: 0.7 },
  tigerBarb: { id: 'tigerBarb', nameZh: '虎皮鱼', maxSpeed: 64, cruiseSpeed: 29, acceleration: 88, turnRate: 4.4, perceptionRange: 165, size: 14, colors: ['#f4a261', '#202124', '#e76f51'], layer: 'middle', schooling: 0.65 },
  blackSkirtTetra: { id: 'blackSkirtTetra', nameZh: '黑裙鱼', maxSpeed: 48, cruiseSpeed: 22, acceleration: 58, turnRate: 2.9, perceptionRange: 130, size: 15, colors: ['#60656f', '#b8c1cc', '#252932'], layer: 'middle', schooling: 0.55 },
  molly: { id: 'molly', nameZh: '玛丽鱼', maxSpeed: 45, cruiseSpeed: 21, acceleration: 52, turnRate: 2.6, perceptionRange: 125, size: 17, colors: ['#30343f', '#c9d6df', '#edf2f4'], layer: 'upper-middle', schooling: 0.4 },
  platy: { id: 'platy', nameZh: '月光鱼', maxSpeed: 43, cruiseSpeed: 20, acceleration: 50, turnRate: 2.6, perceptionRange: 120, size: 15, colors: ['#f26b3a', '#ff9f68', '#ffe0c2'], layer: 'middle', schooling: 0.4 },
  swordtail: { id: 'swordtail', nameZh: '红剑尾鱼', maxSpeed: 61, cruiseSpeed: 28, acceleration: 72, turnRate: 3.2, perceptionRange: 150, size: 20, colors: ['#e84855', '#ff7b54', '#7a1f2b'], layer: 'upper-middle', schooling: 0.35 },
  betta: { id: 'betta', nameZh: '斗鱼', maxSpeed: 52, cruiseSpeed: 17, acceleration: 65, turnRate: 2.8, perceptionRange: 135, size: 18, colors: ['#3155a6', '#c23b59', '#63c7d5'], layer: 'upper-middle', schooling: 0.08 },
};

export const MAX_TOTAL_FISH = 30;
export const MAX_FISH_PER_SPECIES = 20;

export const SPECIES_NAMES: Readonly<Record<SpeciesId, { name: string; englishName: string }>> = {
  goldfish: { name: '金鱼', englishName: 'Goldfish' },
  guppy: { name: '孔雀鱼', englishName: 'Guppy' },
  neonTetra: { name: '霓虹灯鱼', englishName: 'Neon Tetra' },
  cardinalTetra: { name: '宝莲灯鱼', englishName: 'Cardinal Tetra' },
  redNoseTetra: { name: '红鼻剪刀', englishName: 'Rummy-nose Tetra' },
  zebraDanio: { name: '斑马鱼', englishName: 'Zebra Danio' },
  tigerBarb: { name: '虎皮鱼', englishName: 'Tiger Barb' },
  blackSkirtTetra: { name: '黑裙鱼', englishName: 'Black Skirt Tetra' },
  molly: { name: '玛丽鱼', englishName: 'Molly' },
  platy: { name: '月光鱼', englishName: 'Platy' },
  swordtail: { name: '红剑尾鱼', englishName: 'Swordtail' },
  betta: { name: '斗鱼', englishName: 'Betta' },
};

for (const id of SPECIES_IDS) Object.assign(SPECIES[id], SPECIES_NAMES[id]);

export const DEFAULT_FISH_COUNTS: FishCounts = {
  goldfish: 0,
  guppy: 2,
  neonTetra: 2,
  cardinalTetra: 0,
  redNoseTetra: 0,
  zebraDanio: 2,
  tigerBarb: 0,
  blackSkirtTetra: 0,
  molly: 0,
  platy: 0,
  swordtail: 0,
  betta: 2,
};

export function countFish(counts: Readonly<FishCounts>): number {
  return SPECIES_IDS.reduce((total, id) => total + counts[id], 0);
}

export type FishCountFailure =
  | 'invalid-delta'
  | 'minimum-species-count'
  | 'maximum-species-count'
  | 'maximum-total-count';

export type FishCountResult =
  | { readonly ok: true; readonly counts: FishCounts }
  | { readonly ok: false; readonly reason: FishCountFailure; readonly counts: FishCounts };

export function changeFishCount(
  counts: Readonly<FishCounts>,
  id: SpeciesId,
  delta: number,
): FishCountResult {
  const next = { ...counts };
  if (!Number.isInteger(delta) || delta === 0) return { ok: false, reason: 'invalid-delta', counts: next };
  const value = counts[id] + delta;
  if (value < 0) return { ok: false, reason: 'minimum-species-count', counts: next };
  if (value > MAX_FISH_PER_SPECIES) return { ok: false, reason: 'maximum-species-count', counts: next };
  if (countFish(counts) + delta > MAX_TOTAL_FISH) return { ok: false, reason: 'maximum-total-count', counts: next };
  next[id] = value;
  return { ok: true, counts: next };
}
