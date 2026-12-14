import {
  DEFAULT_FISH_COUNTS,
  MAX_FISH_PER_SPECIES,
  MAX_TOTAL_FISH,
  SPECIES_IDS,
  countFish,
  type FishCounts,
} from '../species/catalog.js';

export type GraphicsQuality = 'high' | 'medium' | 'low';
export type FpsLimit = 60 | 30;

export interface AppConfig {
  schemaVersion: 1;
  playing: boolean;
  fish: FishCounts;
  window: {
    width: number;
    height: number;
    x: number;
    y: number;
    maximized: boolean;
  };
  graphics: {
    quality: GraphicsQuality;
    fpsLimit: FpsLimit;
  };
  ui: {
    toolbarVisible: boolean;
    alwaysOnTop: boolean;
  };
  feeding: { pelletCount: number };
}

export const DEFAULT_CONFIG: Readonly<AppConfig> = {
  schemaVersion: 1,
  playing: true,
  fish: { ...DEFAULT_FISH_COUNTS },
  window: { width: 1100, height: 720, x: 120, y: 80, maximized: false },
  graphics: { quality: 'high', fpsLimit: 60 },
  ui: { toolbarVisible: true, alwaysOnTop: false },
  feeding: { pelletCount: 5 },
}

/** Backwards-compatible internal alias used by storage adapters. */
export const DEFAULT_APP_CONFIG = DEFAULT_CONFIG;

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as UnknownRecord
    : undefined;
}

function finiteNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum
    ? value
    : fallback;
}

/** Validates persisted input; JSON parsing/backups belong to the storage adapter. */
export function sanitizeConfig(input: unknown): AppConfig {
  const root = record(input);
  const fishInput = record(root?.fish);
  const fish = { ...DEFAULT_FISH_COUNTS };
  let remaining = MAX_TOTAL_FISH;

  for (const id of SPECIES_IDS) {
    const value = fishInput?.[id];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_FISH_PER_SPECIES) continue;
    fish[id] = Math.min(value, remaining);
    remaining -= fish[id];
  }

  const windowInput = record(root?.window);
  const graphicsInput = record(root?.graphics);
  const uiInput = record(root?.ui);
  const defaults = DEFAULT_APP_CONFIG;
  const quality = graphicsInput?.quality;
  const fpsLimit = graphicsInput?.fpsLimit;

  return {
    schemaVersion: 1,
    playing: typeof root?.playing === 'boolean' ? root.playing : defaults.playing,
    fish,
    window: {
      width: finiteNumber(windowInput?.width, defaults.window.width, 240, 16_384),
      height: finiteNumber(windowInput?.height, defaults.window.height, 180, 16_384),
      x: finiteNumber(windowInput?.x, defaults.window.x, -100_000, 100_000),
      y: finiteNumber(windowInput?.y, defaults.window.y, -100_000, 100_000),
      maximized: typeof windowInput?.maximized === 'boolean' ? windowInput.maximized : defaults.window.maximized,
    },
    graphics: {
      quality: quality === 'high' || quality === 'medium' || quality === 'low' ? quality : defaults.graphics.quality,
      fpsLimit: fpsLimit === 60 || fpsLimit === 30 ? fpsLimit : defaults.graphics.fpsLimit,
    },
    ui: {
      toolbarVisible: typeof uiInput?.toolbarVisible === 'boolean' ? uiInput.toolbarVisible : defaults.ui.toolbarVisible,
      alwaysOnTop: typeof uiInput?.alwaysOnTop === 'boolean' ? uiInput.alwaysOnTop : defaults.ui.alwaysOnTop,
    },
    feeding: {
      pelletCount: Number.isInteger(record(root?.feeding)?.pelletCount)
        ? finiteNumber(record(root?.feeding)?.pelletCount, 5, 1, 20)
        : 5,
    },
  };
}

export { countFish, DEFAULT_FISH_COUNTS };
