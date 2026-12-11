import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FISH_COUNTS,
  MAX_FISH_PER_SPECIES,
  MAX_TOTAL_FISH,
  SPECIES,
  SPECIES_IDS,
  changeFishCount,
  countFish,
} from '../../src/renderer/species/catalog';

describe('species catalog and fish counts', () => {
  it('contains exactly the 12 PRD species with behavioral data', () => {
    expect(SPECIES_IDS).toEqual([
      'goldfish', 'guppy', 'neonTetra', 'cardinalTetra', 'redNoseTetra',
      'zebraDanio', 'tigerBarb', 'blackSkirtTetra', 'molly', 'platy',
      'swordtail', 'betta',
    ]);
    expect(Object.keys(SPECIES)).toHaveLength(12);
    for (const id of SPECIES_IDS) {
      const species = SPECIES[id];
      expect(species.nameZh.length).toBeGreaterThan(0);
      expect(species.name).toBe(species.nameZh);
      expect(species.englishName?.length).toBeGreaterThan(0);
      expect(species.maxSpeed).toBeGreaterThan(0);
      expect(species.size).toBeGreaterThan(0);
      expect(species.perceptionRange).toBeGreaterThan(0);
      expect(species.colors.length).toBeGreaterThan(1);
    }
  });

  it('defaults to eight fish across the four required species', () => {
    expect(countFish(DEFAULT_FISH_COUNTS)).toBe(8);
    for (const id of ['guppy', 'neonTetra', 'zebraDanio', 'betta'] as const) {
      expect(DEFAULT_FISH_COUNTS[id]).toBe(2);
    }
    expect(Object.values(DEFAULT_FISH_COUNTS).filter((n) => n > 0)).toHaveLength(4);
  });

  it('changes counts immutably and enforces per-species limits', () => {
    const original = { ...DEFAULT_FISH_COUNTS };
    const added = changeFishCount(original, 'guppy', 1);
    expect(added.ok).toBe(true);
    expect(added.counts.guppy).toBe(3);
    expect(original.guppy).toBe(2);
    expect(added.counts).not.toBe(original);

    const empty = changeFishCount({ ...original, guppy: 0 }, 'guppy', -1);
    expect(empty).toMatchObject({ ok: false, reason: 'minimum-species-count' });
    expect(empty.counts.guppy).toBe(0);

    const full = changeFishCount({ ...original, guppy: MAX_FISH_PER_SPECIES }, 'guppy', 1);
    expect(full).toMatchObject({ ok: false, reason: 'maximum-species-count' });
  });

  it('enforces the total 30-fish boundary without changing other species', () => {
    const counts = { ...DEFAULT_FISH_COUNTS };
    for (const id of SPECIES_IDS) counts[id] = 0;
    counts.goldfish = MAX_FISH_PER_SPECIES;
    counts.guppy = MAX_TOTAL_FISH - MAX_FISH_PER_SPECIES;
    const result = changeFishCount(counts, 'guppy', 1);
    expect(result).toMatchObject({ ok: false, reason: 'maximum-total-count' });
    expect(countFish(result.counts)).toBe(30);
    expect(result.counts).not.toBe(counts);
  });

  it('rejects non-integer or zero deltas', () => {
    expect(changeFishCount(DEFAULT_FISH_COUNTS, 'guppy', 0).ok).toBe(false);
    expect(changeFishCount(DEFAULT_FISH_COUNTS, 'guppy', 0.5).ok).toBe(false);
  });
});
