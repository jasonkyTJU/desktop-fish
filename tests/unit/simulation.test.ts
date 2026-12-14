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
    expect(fish.position.y).toBeGreaterThanOrEqual(simulation.getFishFloorY(fish));
    expect(fish.position.y).toBeLessThanOrEqual(simulation.getSurfaceY() - 0.3);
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

  it('feeds an exact configurable number of floating particles from the surface', () => {
    const simulation = new AquariumSimulation({ seed: 1, fishCounts: oneFish() });
    for (const count of [1, 5, 20]) {
      const result = simulation.feed(0.5, 0.01, count);
      expect(result).toEqual({ ok: true, count });
    }
    expect(simulation.getFood()).toHaveLength(26);
    const initialY = simulation.getFood()[0]!.position.y;
    expect(initialY).toBeGreaterThan(simulation.getWorld().height * 0.95);
    simulation.setFishCounts(emptyCounts());
    advance(simulation, 2);
    for (const food of simulation.getFood()) {
      expect(food.position.y).toBeGreaterThan(simulation.getWorld().height * 0.95);
      expect(Math.abs(food.position.y - initialY)).toBeLessThan(0.3);
    }
    expect(simulation.feed(0.5, 1, 0).ok).toBe(false);
    expect(simulation.feed(0.5, 1, 21).ok).toBe(false);
    expect(simulation.feed(0.5, 1, 1.5).ok).toBe(false);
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
    for (let i = 0; i < 14 && lastResult.ok; i += 1) lastResult = simulation.feed((i % 4) / 4, 0.5);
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
    expect(simulation.getFood()).toHaveLength(5);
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
    expect(['WANDER', 'AVOID']).toContain(simulation.getFish()[0]!.state);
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

  it('keeps fish and food velocity stable through repeated resizes', () => {
    const simulation = new AquariumSimulation({ seed: 22, width: 28, height: 16, units: 'world' });
    simulation.feed(0.5, 1, 5);
    const beforeFish = simulation.getFish().map((fish) => fish.velocity);
    const beforeFood = simulation.getFood().map((food) => food.position);
    simulation.resize(36, 20);
    simulation.resize(20, 12);
    simulation.resize(28, 16);
    simulation.resize(28, 16);
    expect(simulation.getFish().map((fish) => fish.velocity)).toEqual(beforeFish);
    simulation.getFood().forEach((food, index) => {
      expect(food.position.x).toBeCloseTo(beforeFood[index]!.x, 10);
      expect(food.position.y).toBeCloseTo(beforeFood[index]!.y, 10);
      expect(food.position.z).toBeCloseTo(beforeFood[index]!.z, 10);
    });
    const before = simulation.getFish().map((fish) => Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z));
    simulation.update(0.1);
    const after = simulation.getFish().map((fish) => Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z));
    expect(Math.max(...after)).toBeLessThan(25);
    expect(Math.max(...before)).toBeLessThan(25);
    assertFishAreFiniteAndContained(simulation);
  });

  it('keeps every fish above the sand floor after long runs and repeated resizes', () => {
    const simulation = new AquariumSimulation({ seed: 19, width: 28, height: 16, units: 'world' });
    const initialBottom = simulation.getBottomY();
    for (let frame = 0; frame < 12_000; frame += 1) {
      simulation.update(1 / 60);
      if (frame % 600 === 0) simulation.resize(frame % 1200 === 0 ? 22 : 32, frame % 1200 === 0 ? 13 : 18);
      for (const fish of simulation.getFish()) {
        expect(fish.position.y).toBeGreaterThanOrEqual(simulation.getFishFloorY(fish));
      }
    }
    expect(simulation.getBottomY()).not.toBe(initialBottom);
  });

  it('travels across the tank with species-specific cruising speeds', () => {
    const simulation = new AquariumSimulation({ seed: 7, width: 28, height: 16, units: 'world' });
    const before = simulation.getFish().map((fish) => ({ id: fish.id, x: fish.position.x, pace: fish.pace }));
    for (let frame = 0; frame < 60 * 12; frame += 1) simulation.update(1 / 60);
    const distances = simulation.getFish().map((fish) => Math.abs(fish.position.x - before.find((item) => item.id === fish.id)!.x));
    expect(Math.max(...distances)).toBeGreaterThan(3);
    const paces = simulation.getFish().map((fish) => fish.pace);
    expect(Math.max(...paces) / Math.min(...paces)).toBeGreaterThan(2);
  });

  it('stays finite and in bounds over long runs with varying frame deltas', () => {
    const simulation = new AquariumSimulation({ seed: 99 });
    for (let i = 0; i < 20_000; i += 1) {
      simulation.update([1 / 120, 1 / 60, 1 / 30, 0.25, 0][i % 5]!);
      if (i % 500 === 0) simulation.feed(0.2, 0.5);
    }
    assertFishAreFiniteAndContained(simulation);
  });

  it('moves fish through the tank depth instead of a narrow z band', () => {
    const simulation = new AquariumSimulation({ seed: 37, width: 28, height: 16, units: 'world' });
    const initialDepths = new Map(simulation.getFish().map((fish) => [fish.id, fish.position.z]));
    for (let frame = 0; frame < 60 * 24; frame += 1) simulation.update(1 / 60);
    const fish = simulation.getFish();
    const depthSpan = Math.max(...fish.map((item) => item.position.z)) - Math.min(...fish.map((item) => item.position.z));
    const greatestTravel = Math.max(...fish.map((item) => Math.abs(item.position.z - initialDepths.get(item.id)!)));
    expect(depthSpan).toBeGreaterThan(1.2);
    expect(greatestTravel).toBeGreaterThan(0.6);
  });

  it('lets the school cruise across the water column height', () => {
    const simulation = new AquariumSimulation({ seed: 53, width: 28, height: 16, units: 'world' });
    const initialHeights = new Map(simulation.getFish().map((fish) => [fish.id, fish.position.y]));
    for (let frame = 0; frame < 60 * 36; frame += 1) simulation.update(1 / 60);
    const fish = simulation.getFish();
    const heightSpan = Math.max(...fish.map((item) => item.position.y)) - Math.min(...fish.map((item) => item.position.y));
    const greatestTravel = Math.max(...fish.map((item) => Math.abs(item.position.y - initialHeights.get(item.id)!)));
    expect(heightSpan).toBeGreaterThan(5);
    expect(greatestTravel).toBeGreaterThan(3);
  });

  it('keeps swimming fish from intersecting each other or the aquarium rocks', () => {
    const simulation = new AquariumSimulation({ seed: 71, width: 28, height: 16, units: 'world' });
    const world = simulation.getWorld();
    const rockSeeds = [
      { x: -9, y: 1.55, z: -6.8, radius: 1.9 },
      { x: -7.7, y: 0.8, z: -6.4, radius: 1.1 },
      { x: 7, y: 1.4, z: -7.1, radius: 1.7 },
      { x: 8.5, y: 0.7, z: -6.6, radius: 1.1 },
    ];
    const consecutiveRockContact = new Map<string, number>();
    let longestRockContact = 0;
    for (let frame = 0; frame < 60 * 45; frame += 1) {
      simulation.update(1 / 60);
      const fish = simulation.getFish();
      for (const item of fish) {
        const scale = Math.max(0.85, Math.min(1.25, item.size / 15));
        let nearRock = false;
        for (const rock of rockSeeds) {
          const center = {
            x: world.width / 2 + rock.x,
            y: simulation.getBottomY() + rock.y,
            z: world.depth * (0.5 + (rock.z - 1.2) / 8),
          };
          const clearance = Math.hypot(
            (item.position.x - center.x) / (rock.radius * 1.25 + scale * 1.15),
            (item.position.y - center.y) / (rock.radius * 0.68 + scale * 0.55),
            ((item.position.z - center.z) * 8 / world.depth) / (rock.radius * 0.9 + scale * 0.55),
          );
          if (clearance < 1.08) nearRock = true;
        }
        const contact = nearRock ? (consecutiveRockContact.get(item.id) ?? 0) + 1 : 0;
        consecutiveRockContact.set(item.id, contact);
        longestRockContact = Math.max(longestRockContact, contact);
      }
      if (frame % 30 !== 0) continue;
      for (let i = 0; i < fish.length; i += 1) {
        const item = fish[i]!;
        const scale = Math.max(0.85, Math.min(1.25, item.size / 15));
        for (const other of fish.slice(i + 1)) {
          const otherScale = Math.max(0.85, Math.min(1.25, other.size / 15));
          const visualDistance = Math.hypot(
            item.position.x - other.position.x,
            item.position.y - other.position.y,
            (item.position.z - other.position.z) * 8 / world.depth,
          );
          expect(visualDistance).toBeGreaterThanOrEqual((scale + otherScale) * 1.15);
        }
        for (const rock of rockSeeds) {
          const center = {
            x: world.width / 2 + rock.x,
            y: simulation.getBottomY() + rock.y,
            z: world.depth * (0.5 + (rock.z - 1.2) / 8),
          };
          const clearance = Math.hypot(
            (item.position.x - center.x) / (rock.radius * 1.25 + scale),
            (item.position.y - center.y) / (rock.radius * 0.68 + scale * 0.55),
            ((item.position.z - center.z) * 8 / world.depth) / (rock.radius * 0.9 + scale * 0.55),
          );
          expect(clearance).toBeGreaterThanOrEqual(1);
        }
      }
    }
    expect(longestRockContact).toBeLessThan(15);
  });

  it('does not leave a fish oscillating around one point for several seconds', () => {
    const simulation = new AquariumSimulation({ seed: 89, width: 28, height: 16, units: 'world' });
    const fishId = simulation.getFish()[0]!.id;
    const initial = simulation.getFish()[0]!.position;
    const positions: { x: number; y: number; z: number }[] = [];
    for (let frame = 0; frame < 60 * 12; frame += 1) {
      simulation.update(1 / 60);
      if (frame % 15 === 0) {
        const fish = simulation.getFish().find((item) => item.id === fishId)!;
        positions.push({ x: fish.position.x, y: fish.position.y, z: fish.position.z * 8 / simulation.getWorld().depth });
      }
    }
    let pathLength = 0;
    for (let index = 1; index < positions.length; index += 1) {
      pathLength += Math.hypot(positions[index]!.x - positions[index - 1]!.x, positions[index]!.y - positions[index - 1]!.y, positions[index]!.z - positions[index - 1]!.z);
    }
    const farthestFromStart = Math.max(...positions.map((position) => Math.hypot(position.x - initial.x, position.y - initial.y, position.z - initial.z)));
    expect(pathLength).toBeGreaterThan(8);
    expect(farthestFromStart).toBeGreaterThan(2.5);
  });

  it('keeps fish above the visible sand band', () => {
    const simulation = new AquariumSimulation({ seed: 97, width: 28, height: 16, units: 'world' });
    const world = simulation.getWorld();
    expect(simulation.getFishFloorY(simulation.getFish()[0]!)).toBeGreaterThan(world.height * 0.19);
    for (let frame = 0; frame < 60 * 20; frame += 1) {
      simulation.update(1 / 60);
      for (const fish of simulation.getFish()) {
        expect(fish.position.y).toBeGreaterThanOrEqual(simulation.getFishFloorY(fish));
      }
    }
  });

  it('releases fish pinned to the aquarium edge in a narrow viewport', () => {
    const simulation = new AquariumSimulation({ seed: 1, fishCounts: DEFAULT_FISH_COUNTS, units: 'world' });
    simulation.resize(14, 8.12);
    advance(simulation, 20);
    const before = simulation.getFish();
    advance(simulation, 5);
    const after = simulation.getFish();
    const movingFish = before.filter((fish) => {
      const next = after.find((item) => item.id === fish.id)!;
      return Math.hypot(next.position.x - fish.position.x, next.position.y - fish.position.y, next.position.z - fish.position.z) > 0.5;
    });

    expect(movingFish.length).toBeGreaterThanOrEqual(Math.ceil(before.length / 2));
  });

  it('steers smoothly along arcs without sudden speed bursts or zero-speed pivot turns', () => {
    const simulation = new AquariumSimulation({ seed: 12, fishCounts: oneFish(), width: 28, height: 16, units: 'world' });
    const dt = 1 / 60;
    let previousVelocity = simulation.getFish()[0]!.velocity;
    let maxSpeedJump = 0;
    let maxTurnStep = 0;
    let minSpeedDuringRun = Number.POSITIVE_INFINITY;
    let headingTurned = 0;
    const initialHeading = Math.atan2(previousVelocity.z, previousVelocity.x);

    for (let frame = 0; frame < 60 * 20; frame += 1) {
      simulation.update(dt);
      const fish = simulation.getFish()[0]!;
      const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
      const prevSpeed = Math.hypot(previousVelocity.x, previousVelocity.y, previousVelocity.z);
      minSpeedDuringRun = Math.min(minSpeedDuringRun, speed);
      maxSpeedJump = Math.max(maxSpeedJump, Math.abs(speed - prevSpeed));

      if (speed > 1e-4 && prevSpeed > 1e-4) {
        const dot = Math.max(-1, Math.min(1,
          (fish.velocity.x * previousVelocity.x + fish.velocity.y * previousVelocity.y + fish.velocity.z * previousVelocity.z)
          / (speed * prevSpeed),
        ));
        maxTurnStep = Math.max(maxTurnStep, Math.acos(dot));
      }
      const currentHeading = Math.atan2(fish.velocity.z, fish.velocity.x);
      const diff = Math.abs(Math.atan2(Math.sin(currentHeading - initialHeading), Math.cos(currentHeading - initialHeading)));
      headingTurned = Math.max(headingTurned, diff);
      previousVelocity = fish.velocity;
    }

    // Fish should turn significantly over 20s, never snap-turn in one frame, and keep forward momentum.
    expect(headingTurned).toBeGreaterThan(Math.PI * 0.5);
    expect(maxTurnStep).toBeLessThan(0.15);
    expect(maxSpeedJump).toBeLessThan(0.25);
    expect(minSpeedDuringRun).toBeGreaterThan(0.5);
  });

  it('swims upward and downward across available water depth', () => {
    const simulation = new AquariumSimulation({ seed: 44, fishCounts: oneFish(), width: 28, height: 16, units: 'world' });
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let hasAscended = false;
    let hasDescended = false;

    for (let frame = 0; frame < 60 * 25; frame += 1) {
      simulation.update(1 / 60);
      const fish = simulation.getFish()[0]!;
      minY = Math.min(minY, fish.position.y);
      maxY = Math.max(maxY, fish.position.y);
      if (fish.velocity.y > 0.25) hasAscended = true;
      if (fish.velocity.y < -0.25) hasDescended = true;
    }

    expect(hasAscended).toBe(true);
    expect(hasDescended).toBe(true);
    expect(maxY - minY).toBeGreaterThan(2.5);
  });

  it('requires fish to swim close to food before consuming it', () => {
    const simulation = new AquariumSimulation({ seed: 14, fishCounts: oneFish(), width: 28, height: 16, units: 'world' });
    const fishBefore = simulation.getFish()[0]!;
    const farX = fishBefore.position.x < 14 ? 0.9 : 0.1;
    simulation.feed(farX, 0.01, 1);
    const pellet = simulation.getFood()[0]!;
    let consumedDistance = Number.POSITIVE_INFINITY;

    for (let frame = 0; frame < 60 * 25; frame += 1) {
      simulation.update(1 / 60);
      const currentFish = simulation.getFish()[0]!;
      if (currentFish.state === 'EAT') {
        consumedDistance = Math.hypot(
          currentFish.position.x - pellet.position.x,
          currentFish.position.y - pellet.position.y,
          currentFish.position.z - pellet.position.z,
        );
        break;
      }
    }

    expect(consumedDistance).toBeLessThan(2.2);
  });

  it('clusters fed pellets near the requested normalizedX in world units', () => {
    const simulation = new AquariumSimulation({ seed: 21, fishCounts: oneFish(), width: 28, height: 16, units: 'world' });
    simulation.feed(0.25, 1, 12);
    const targetX = 0.25 * 28;
    for (const pellet of simulation.getFood()) {
      expect(Math.abs(pellet.position.x - targetX)).toBeLessThan(2);
    }
  });
});
