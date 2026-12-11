import { describe, expect, it } from 'vitest';
import {
  AquariumSimulation,
  DEFAULT_FISH_COUNTS,
  SPECIES_IDS,
  type FishCounts,
} from '../../src/renderer/simulation';

const emptyCounts = (): FishCounts => Object.fromEntries(
  SPECIES_IDS.map((id) => [id, 0]),
) as FishCounts;

const oneFish = (): FishCounts => ({ ...emptyCounts(), goldfish: 1 });

function advance(simulation: AquariumSimulation, seconds: number, dt = 1 / 60): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += dt) simulation.update(dt);
}

function assertFishAreFiniteAndContained(simulation: AquariumSimulation): void {
  const { width, height, depth } = simulation.getWorld();
  for (const fish of simulation.getFish()) {
    for (const value of [...Object.values(fish.position), ...Object.values(fish.velocity)]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(fish.position.x).toBeGreaterThanOrEqual(0);
    expect(fish.position.x).toBeLessThanOrEqual(width);
    expect(fish.position.y).toBeGreaterThanOrEqual(0);
    expect(fish.position.y).toBeLessThanOrEqual(height);
    expect(fish.position.z).toBeGreaterThanOrEqual(0);
    expect(fish.position.z).toBeLessThanOrEqual(depth);
  }
}

describe('AquariumSimulation', () => {
  it('exposes snapshot data for fish and food', () => {
    const simulation = new AquariumSimulation({ seed: 42 });
    expect(simulation.getFish()).toHaveLength(8);
    const fish = simulation.getFish()[0]!;
    expect(fish).toMatchObject({ speciesId: 'guppy', state: 'WANDER', targetFoodId: null });
    expect(fish.id).toBeTruthy();
    expect(fish.reactionTimer).toBeGreaterThanOrEqual(0.15);
    expect(fish.reactionTimer).toBeLessThanOrEqual(0.6);
    const snapshot = simulation.getFish();
    snapshot[0]!.position.x = -1000;
    expect(simulation.getFish()[0]!.position.x).toBeGreaterThanOrEqual(0);
  });

  it('feeds 8-12 sinking particles near the requested surface position', () => {
    const simulation = new AquariumSimulation({ seed: 1 });
    const result = simulation.feed(0.25, 0.8);
    expect(result).toMatchObject({ ok: true });
    expect(result.count).toBeGreaterThanOrEqual(8);
    expect(result.count).toBeLessThanOrEqual(12);
    expect(simulation.getFood()).toHaveLength(result.count!);
    for (const food of simulation.getFood()) {
      expect(food.position.y).toBeLessThan(45);
      expect(food.position.x).toBeGreaterThan(200);
      expect(food.position.x).toBeLessThan(350);
      expect(food.age).toBe(0);
      expect(food.opacity).toBe(1);
      expect(food.claimedBy).toBeNull();
    }
    const initialY = simulation.getFood()[0]!.position.y;
    advance(simulation, 2);
    expect(simulation.getFood()[0]!.position.y).toBeGreaterThan(initialY);
  });

  it('rejects feeding in an empty or paused aquarium', () => {
    const empty = new AquariumSimulation({ seed: 1, fishCounts: emptyCounts() });
    expect(empty.feed(0.5, 0.5)).toEqual({ ok: false, reason: 'empty-aquarium' });
    expect(empty.getFood()).toHaveLength(0);
    const paused = new AquariumSimulation({ seed: 1 });
    paused.setPaused(true);
    expect(paused.feed(0.5, 0.5)).toEqual({ ok: false, reason: 'paused' });
  });

  it('never exceeds 60 active food particles', () => {
    const simulation = new AquariumSimulation({ seed: 3, fishCounts: emptyCounts() });
    simulation.setFishCounts({ ...emptyCounts(), betta: 1, goldfish: 1 });
    // No update between feed calls, so all particles remain available.
    let lastResult = simulation.feed(0.5, 0.5);
    for (let i = 0; i < 7 && lastResult.ok; i += 1) lastResult = simulation.feed((i % 4) / 4, 0.5);
    expect(lastResult).toEqual({ ok: false, reason: 'food-limit' });
    expect(simulation.getFood().length).toBeLessThanOrEqual(60);
    const before = simulation.getFood().map((food) => food.id);
    expect(simulation.feed(0.5, 0.5)).toEqual({ ok: false, reason: 'food-limit' });
    expect(simulation.getFood().map((food) => food.id)).toEqual(before);
  });

  it('dissolves uneaten food after 45 seconds', () => {
    const simulation = new AquariumSimulation({ seed: 1, fishCounts: emptyCounts() });
    simulation.setFishCounts(oneFish());
    simulation.feed(0.5, 0.5);
    const position = simulation.getFood()[0]!.position;
    simulation.setFishCounts(emptyCounts());
    expect(simulation.getFood().length).toBeGreaterThanOrEqual(8);
    expect(simulation.getFood().length).toBeLessThanOrEqual(12);
    expect(position.x).toBeGreaterThan(0);
    const food = simulation.getFood()[0]!;
    advance(simulation, 44);
    expect(simulation.getFood().some((item) => item.id === food.id)).toBe(true);
    advance(simulation, 1.1);
    expect(simulation.getFood().some((item) => item.id === food.id)).toBe(false);
  });

  it('runs NOTICE, SEEK, EAT and recovery in order', () => {
    const simulation = new AquariumSimulation({ seed: 9, fishCounts: oneFish(), width: 600, height: 400 });
    const fish = simulation.getFish()[0]!;
    simulation.feed(fish.position.x / 600, 0.01);
    const seen = new Set<string>([fish.state]);
    for (let i = 0; i < 60 * 30 && !simulation.getFood().every((food) => food.consumed || food.dissolved); i += 1) {
      simulation.update(1 / 60);
      const current = simulation.getFish()[0]!;
      seen.add(current.state);
      if (current.state === 'EAT') expect(current.mouthOpen).toBeGreaterThan(0);
    }
    expect(seen.has('NOTICE')).toBe(true);
    expect(seen.has('SEEK')).toBe(true);
    expect(seen.has('EAT')).toBe(true);
    expect(simulation.getFish()[0]!.fullness).toBeGreaterThan(0);
    advance(simulation, 2);
    expect(simulation.getFish()[0]!.state).toBe('WANDER');
  });

  it('consumes each particle only once under competition', () => {
    const simulation = new AquariumSimulation({ seed: 5, fishCounts: { ...emptyCounts(), goldfish: 2 } });
    const centerX = simulation.getFish().reduce((sum, fish) => sum + fish.position.x, 0)
      / (simulation.getFish().length * simulation.getWorld().width);
    simulation.feed(centerX, 0.01);
    const consumptionEvents: string[] = [];
    const previousFullness = simulation.getFish().map((fish) => fish.fullness);
    for (let frame = 0; frame < 60 * 30; frame += 1) {
      simulation.update(1 / 60);
      simulation.getFish().forEach((fish, index) => {
        const fullnessGain = fish.fullness - previousFullness[index]!;
        if (fullnessGain > 0.12) {
          expect(fullnessGain).toBeCloseTo(0.13);
          expect(fish.targetFoodId).not.toBeNull();
          consumptionEvents.push(`${fish.id}:${fish.targetFoodId}`);
        }
        previousFullness[index] = fish.fullness;
      });
    }
    expect(consumptionEvents.length).toBeGreaterThan(0);
    expect(new Set(consumptionEvents.map((event) => event.split(':')[1])).size).toBe(consumptionEvents.length);
  });

  it('clears or replaces an invalidated target rather than seeking forever', () => {
    const simulation = new AquariumSimulation({ seed: 3, fishCounts: oneFish() });
    simulation.feed(0.5, 0.01);
    advance(simulation, 45.2);
    const fish = simulation.getFish()[0]!;
    expect(fish.targetFoodId).toBeNull();
    expect(fish.state).not.toBe('SEEK');
    expect(fish.state).not.toBe('NOTICE');
  });

  it('freezes every logical property while paused and resumes smoothly', () => {
    const simulation = new AquariumSimulation({ seed: 15 });
    simulation.feed(0.5, 0.5);
    simulation.update(0.1);
    simulation.setPaused(true);
    const before = simulation.snapshot();
    simulation.update(100);
    expect(simulation.snapshot()).toEqual(before);
    simulation.setPaused(false);
    simulation.update(100);
    for (const fish of simulation.getFish()) {
      expect(Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z)).toBeLessThan(100);
    }
  });

  it('preserves identities on fish changes and remaps coordinates on resize', () => {
    const simulation = new AquariumSimulation({ seed: 22, width: 1000, height: 600 });
    const before = simulation.getFish();
    const next = { ...DEFAULT_FISH_COUNTS, guppy: 3, goldfish: 1 };
    simulation.setFishCounts(next);
    const after = simulation.getFish();
    for (const fish of before) {
      expect(after.find((item) => item.id === fish.id)).toMatchObject(fish);
    }
    const entered = after.find((fish) => !before.some((item) => item.id === fish.id))!;
    expect(entered.position.x === 0 || entered.position.x === 1000).toBe(true);

    const old = simulation.getFish()[0]!;
    const oldRatio = { x: old.position.x / 1000, y: old.position.y / 600, z: old.position.z / simulation.getWorld().depth };
    simulation.feed(0.5, 0.5);
    const foodId = simulation.getFood()[0]!.id;
    const foodCount = simulation.getFood().length;
    simulation.resize(500, 900);
    const resized = simulation.getFish()[0]!;
    expect(resized.position.x / 500).toBeCloseTo(oldRatio.x);
    expect(resized.position.y / 900).toBeCloseTo(oldRatio.y);
    expect(resized.position.z / simulation.getWorld().depth).toBeCloseTo(oldRatio.z);
    expect(resized.size).toBe(old.size);
    expect(simulation.getFish().map((fish) => fish.id)).toEqual(after.map((fish) => fish.id));
    expect(simulation.getFood()).toHaveLength(foodCount);
    expect(simulation.getFood().find((food) => food.id === foodId)).toBeDefined();
    simulation.setFishCounts({ ...next, goldfish: 0 });
    expect(simulation.getFish().some((fish) => fish.speciesId === 'guppy')).toBe(true);
    assertFishAreFiniteAndContained(simulation);
  });

  it('stays finite and in bounds over long runs with varying frame deltas', () => {
    const simulation = new AquariumSimulation({ seed: 99 });
    for (let i = 0; i < 20_000; i += 1) {
      simulation.update([1 / 120, 1 / 60, 1 / 30, 0.25, 0][i % 5]!);
      if (i % 500 === 0) simulation.feed(0.2, 0.5);
    }
    assertFishAreFiniteAndContained(simulation);
  });
});
