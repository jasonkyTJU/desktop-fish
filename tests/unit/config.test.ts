import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_FISH_COUNTS,
  countFish,
  sanitizeConfig,
} from '../../src/renderer/persistence/config';

describe('sanitizeConfig', () => {
  it('uses the full default for missing or non-object input', () => {
    expect(sanitizeConfig(null)).toEqual(DEFAULT_APP_CONFIG);
    expect(sanitizeConfig('broken json')).toEqual(DEFAULT_APP_CONFIG);
    expect(sanitizeConfig({})).toEqual(DEFAULT_APP_CONFIG);
    expect(sanitizeConfig(null)).not.toBe(DEFAULT_APP_CONFIG);
  });

  it('sanitizes each known fish independently and ignores unknown species', () => {
    const result = sanitizeConfig({
      fish: {
        guppy: 5,
        neonTetra: -1,
        zebraDanio: 21,
        betta: 2.5,
        goldfish: '3',
        angelfish: 99,
      },
    });
    expect(result.fish).toEqual({
      ...DEFAULT_FISH_COUNTS,
      guppy: 5,
    });
    expect(result.fish).not.toHaveProperty('angelfish');
  });

  it('keeps valid counts when possible and caps their sum at 30', () => {
    const result = sanitizeConfig({ fish: Object.fromEntries(
      Object.keys(DEFAULT_FISH_COUNTS).map((id) => [id, 20]),
    ) });
    expect(countFish(result.fish)).toBe(30);
    expect(result.fish.goldfish).toBe(20);
    expect(result.fish.guppy).toBe(10);
    for (const count of Object.values(result.fish)) {
      expect(Number.isInteger(count)).toBe(true);
      expect(count).toBeGreaterThanOrEqual(0);
      expect(count).toBeLessThanOrEqual(20);
    }
  });

  it('falls back per field for graphics, window, and UI settings', () => {
    const result = sanitizeConfig({
      schemaVersion: 999,
      playing: 'yes',
      graphics: { quality: 'ultra', fpsLimit: 144 },
      window: { width: -10, height: 900, x: 'left', y: 100, maximized: 'yes' },
      ui: { toolbarVisible: false, alwaysOnTop: 'invalid' },
    });
    expect(result).toEqual({
      ...DEFAULT_APP_CONFIG,
      window: { ...DEFAULT_APP_CONFIG.window, height: 900, y: 100 },
      ui: { ...DEFAULT_APP_CONFIG.ui, toolbarVisible: false },
    });
  });

  it('accepts the minimum window boundary and optional fields', () => {
    const result = sanitizeConfig({
      playing: false,
      window: { width: 240, height: 180, x: -200, y: 0, maximized: true },
      graphics: { quality: 'low', fpsLimit: 30 },
      ui: { toolbarVisible: true, alwaysOnTop: true },
    });
    expect(result.playing).toBe(false);
    expect(result.window).toEqual({ width: 240, height: 180, x: -200, y: 0, maximized: true });
    expect(result.graphics).toEqual({ quality: 'low', fpsLimit: 30 });
    expect(result.ui).toEqual({ toolbarVisible: true, alwaysOnTop: true });
  });

  it('defaults missing feeding settings and rejects invalid pellet counts', () => {
    expect(sanitizeConfig({}).feeding).toEqual({ pelletCount: 5 });
    expect(sanitizeConfig({ feeding: { pelletCount: 1 } }).feeding.pelletCount).toBe(1);
    expect(sanitizeConfig({ feeding: { pelletCount: 20 } }).feeding.pelletCount).toBe(20);
    for (const pelletCount of [0, 21, -1, 2.5, '10', null]) {
      expect(sanitizeConfig({ feeding: { pelletCount } }).feeding.pelletCount).toBe(5);
    }
  });

  it('does not share nested objects with the default configuration', () => {
    const result = sanitizeConfig(undefined);
    result.fish.guppy = 19;
    result.window.width = 500;
    expect(DEFAULT_APP_CONFIG.fish.guppy).toBe(2);
    expect(DEFAULT_APP_CONFIG.window.width).toBe(1100);
  });
});
