import {
  DEFAULT_FISH_COUNTS,
  MAX_FISH_PER_SPECIES,
  MAX_TOTAL_FISH,
  SPECIES,
  SPECIES_IDS,
  type FishCounts,
  type Species,
  type SpeciesId,
} from '../species/catalog';
import { seededRandom } from './random';
import { clamp, cloneVec3, distance, type AquariumWorld, type FishState, type Vec3 } from './types';

export const DEFAULT_WORLD: AquariumWorld = { width: 1100, height: 720, depth: 220 };
export const FOOD_LIFETIME_SECONDS = 45;
export const MAX_ACTIVE_FOOD = 60;

export interface Fish {
  readonly id: string;
  readonly speciesId: SpeciesId;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly state: FishState;
  readonly targetFoodId: string | null;
  readonly size: number;
  readonly speed: number;
  readonly fullness: number;
  readonly mouthOpen: number;
  readonly reactionTimer: number;
  readonly pace: number;
}

export interface Food {
  readonly id: string;
  readonly position: Vec3;
  readonly age: number;
  readonly claimedBy: string | null;
  readonly consumed: boolean;
  readonly dissolved: boolean;
  readonly opacity: number;
}

export interface SimulationSnapshot {
  readonly world: AquariumWorld;
  readonly paused: boolean;
  readonly fish: readonly Fish[];
  readonly food: readonly Food[];
}

export interface AquariumSimulationOptions {
  readonly width?: number;
  readonly height?: number;
  readonly fishCounts?: Readonly<FishCounts>;
  /** Alias for the renderer application's initial persisted counts. */
  readonly counts?: Readonly<FishCounts>;
  readonly units?: 'pixels' | 'world';
  readonly seed?: number;
  readonly random?: () => number;
}

export type FeedResult =
  | { readonly ok: true; readonly count: number }
  | { readonly ok: false; readonly reason: 'empty-aquarium' | 'food-limit' | 'paused' | 'invalid-position'; readonly count?: undefined };

interface FishEntity {
  id: string;
  speciesId: SpeciesId;
  position: Vec3;
  velocity: Vec3;
  state: FishState;
  targetFoodId: string | null;
  size: number;
  speed: number;
  fullness: number;
  mouthOpen: number;
  reactionTimer: number;
  wanderTarget: Vec3;
  wanderTimer: number;
  eatTimer: number;
  avoidTimer: number;
  sizeVariation: number;
  pace: number;
  heading: number;
  cruiseTimer: number;
  restTimer: number;
  restDuration: number;
}

interface FoodEntity {
  id: string;
  position: Vec3;
  age: number;
  claimedBy: string | null;
  consumed: boolean;
  dissolved: boolean;
  opacity: number;
  velocity: Vec3;
  driftPhase: number;
  cleanupTimer: number;
}

const FIXED_STEP = 1 / 60;
const MAX_DELTA = 0.25;
const EAT_RECOVERY_SECONDS = 0.22;

function validDimension(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function layerRange(species: Pick<Species, 'layer'>): readonly [number, number] {
  switch (species.layer) {
    case 'top': return [0.16, 0.52];
    case 'upper-middle': return [0.16, 0.62];
    case 'middle': return [0.16, 0.72];
    case 'lower-middle': return [0.22, 0.78];
  }
}

function speciesSize(fish: Pick<FishEntity, 'speciesId' | 'sizeVariation'>): number {
  return SPECIES[fish.speciesId].size * fish.sizeVariation;
}

export class AquariumSimulation {
  private world: AquariumWorld;
  private unitScale = 1;
  private readonly worldUnits: boolean;
  private spawnSerial = 0;
  private readonly random: () => number;
  private readonly fish: FishEntity[] = [];
  private readonly food: FoodEntity[] = [];
  private paused = false;
  private nextFishId = 1;
  private nextFoodId = 1;

  constructor(options: AquariumSimulationOptions = {}) {
    this.world = {
      width: validDimension(options.width, DEFAULT_WORLD.width),
      height: validDimension(options.height, DEFAULT_WORLD.height),
      depth: DEFAULT_WORLD.depth,
    };
    this.worldUnits = options.units === 'world';
    this.unitScale = this.worldUnits ? 1 : this.world.width < 100 ? this.world.height / 16 : 1;
    this.world = { ...this.world, depth: 220 * this.unitScale };
    this.random = options.random ?? seededRandom(options.seed ?? Date.now());
    this.setFishCounts(options.fishCounts ?? options.counts ?? DEFAULT_FISH_COUNTS);
  }

  getWorld(): AquariumWorld {
    return { width: this.world.width, height: this.world.height, depth: this.world.depth };
  }

  /** Normalized water surface shared by pellets and the renderer. */
  getSurfaceY(): number {
    return this.world.height - Math.max(5 * this.unitScale, Math.min(1.2 * this.unitScale, this.world.height * 0.06));
  }

  /** Sand floor shared by simulation boundaries and environment placement. */
  getBottomY(): number {
    return this.world.height * 0.09;
  }

  getFishFloorY(fish: Pick<Fish, 'size'>): number {
    return this.bottomClearance(fish.size);
  }

  private bottomClearance(size: number): number {
    const bodyHeight = this.worldUnits ? 0.65 : size * 0.85;
    const safetyMargin = this.world.height * 0.035;
    return this.getBottomY() + bodyHeight + safetyMargin;
  }

  private upperClearance(size: number): number {
    const bodyHeight = this.worldUnits ? 0.16 : size * 0.5;
    return this.getSurfaceY() - bodyHeight - this.world.height * 0.008;
  }

  getFish(): Fish[] {
    return this.fish.map((fish) => ({
      id: fish.id,
      speciesId: fish.speciesId,
      position: cloneVec3(fish.position),
      velocity: cloneVec3(fish.velocity),
      state: fish.state,
      targetFoodId: fish.targetFoodId,
      size: fish.size,
      speed: fish.speed,
      fullness: fish.fullness,
      mouthOpen: fish.mouthOpen,
      reactionTimer: fish.reactionTimer,
      pace: fish.pace,
    }));
  }

  getFood(): Food[] {
    return this.food
      .filter((food) => !food.consumed && !food.dissolved)
      .map((food) => ({ ...food, position: cloneVec3(food.position) }));
  }

  snapshot(): SimulationSnapshot {
    return {
      world: this.getWorld(),
      paused: this.paused,
      fish: this.getFish(),
      food: this.getFood(),
    };
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  setFishCounts(counts: Readonly<FishCounts>): void {
    let total = 0;
    for (const id of SPECIES_IDS) {
      const current = this.fish.filter((fish) => fish.speciesId === id);
      const requested = Number.isFinite(counts[id])
        ? clamp(Math.floor(counts[id]), 0, MAX_FISH_PER_SPECIES)
        : 0;
      const target = Math.min(requested, MAX_TOTAL_FISH - total);
      total += target;

      if (current.length > target) {
        const removed = new Set(current.slice(target).map((fish) => fish.id));
        for (let index = this.fish.length - 1; index >= 0; index -= 1) {
          if (removed.has(this.fish[index]!.id)) this.fish.splice(index, 1);
        }
        for (const pellet of this.food) {
          if (pellet.claimedBy !== null && removed.has(pellet.claimedBy)) pellet.claimedBy = null;
        }
      } else {
        for (let index = current.length; index < target; index += 1) this.addFish(id);
      }
    }
  }

  resize(width: number, height: number): void {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    const scaleX = width / this.world.width;
    const scaleY = height / this.world.height;
    const oldUnitScale = this.unitScale;
    if (this.worldUnits) this.unitScale = 1;
    else if (width < 100) this.unitScale = height / 16;
    else if (this.world.width < 100) this.unitScale = 1;
    const scaleZ = this.unitScale / oldUnitScale;
    this.world = { width, height, depth: 220 * this.unitScale };
    for (const fish of this.fish) {
      fish.position.x *= scaleX;
      fish.position.y *= scaleY;
      fish.position.z *= scaleZ;
      // Resizing only remaps positions. Velocity is a physical rate, not a
      // coordinate; scaling it on every ResizeObserver callback compounds speed.
      fish.wanderTarget.x = clamp(fish.wanderTarget.x * scaleX, 0, width);
      fish.wanderTarget.y = clamp(fish.wanderTarget.y * scaleY, this.bottomClearance(fish.size), this.upperClearance(fish.size));
      fish.wanderTarget.z *= scaleZ;
      fish.size = speciesSize(fish) * this.unitScale;
      this.keepInWorld(fish.position);
      fish.position.y = Math.max(fish.position.y, this.bottomClearance(fish.size));
      fish.position.y = Math.min(fish.position.y, this.upperClearance(fish.size));
    }
    for (const pellet of this.food) {
      pellet.position.x *= scaleX;
      pellet.position.y *= scaleY;
      pellet.position.z *= scaleZ;
      this.keepInWorld(pellet.position);
    }
  }

  feed(normalizedX: number, normalizedY: number, pelletCount = 5): FeedResult {
    if (this.paused) return { ok: false, reason: 'paused' };
    if (this.fish.length === 0) return { ok: false, reason: 'empty-aquarium' };
    if (!Number.isFinite(normalizedX) || normalizedX < 0 || normalizedX > 1) {
      return { ok: false, reason: 'invalid-position' };
    }
    const active = this.activeFood();
    const count = Math.floor(pelletCount);
    if (!Number.isInteger(pelletCount) || count < 1 || count > 20) return { ok: false, reason: 'invalid-position' };
    if (active.length + count > MAX_ACTIVE_FOOD) return { ok: false, reason: 'food-limit' };

    const centerX = normalizedX * this.world.width;
    const unit = this.unitScale;
    const foodMargin = 6 * unit;
    const surface = this.getSurfaceY();
    for (let index = 0; index < count; index += 1) {
      this.food.push({
        id: `food-${this.nextFoodId++}`,
        position: {
          x: clamp(centerX + (this.random() - 0.5) * 42 * unit, foodMargin, Math.max(foodMargin, this.world.width - foodMargin)),
          y: surface,
          z: this.world.depth * (0.43 + this.random() * 0.08),
        },
        age: 0,
        claimedBy: null,
        consumed: false,
        dissolved: false,
        opacity: 1,
        velocity: { x: (this.random() - 0.5) * 2.5 * unit, y: 0, z: (this.random() - 0.5) * 0.8 * unit },
        driftPhase: this.random() * Math.PI * 2,
        cleanupTimer: 0,
      });
    }
    return { ok: true, count };
  }

  update(deltaSeconds: number): void {
    if (this.paused || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    let remaining = Math.min(deltaSeconds, MAX_DELTA);
    while (remaining > 1e-9) {
      const step = Math.min(remaining, FIXED_STEP);
      this.step(step);
      remaining -= step;
    }
  }

  private addFish(speciesId: SpeciesId): void {
    const species = SPECIES[speciesId];
    const angle = this.random() * Math.PI * 2;
    const [minimumY, maximumY] = layerRange(species);
    const position = {
      x: this.world.width * (0.2 + this.random() * 0.6),
      y: this.world.height * (minimumY + this.random() * (maximumY - minimumY)),
      z: this.world.depth * (0.43 + this.random() * 0.08),
    };
    if (this.worldUnits) {
      position.x = this.world.width * (0.18 + this.random() * 0.64);
      position.y = this.world.height * (minimumY + this.random() * (maximumY - minimumY));
    }
    position.y = Math.max(position.y, this.getBottomY() + (this.worldUnits ? 0.65 : species.size * 0.85) + this.world.height * 0.035);
    const initialCount = this.fish.length;
    const entering = initialCount > 0;
    const edgeEntry = this.random() < 0.5 ? 0 : 1;
    const spawnSide = this.worldUnits ? (this.spawnSerial++ % 2 === 0 ? 0.14 : 0.86) : edgeEntry;
    if (entering) position.x = this.world.width * spawnSide;
    const direction = entering ? (spawnSide < 0.5 ? 1 : -1) : Math.cos(angle);
    const sizeVariation = 0.9 + this.random() * 0.2;
    const speedVariation = 0.75 + this.random() * 0.55;
    const paceBySpecies: Record<SpeciesId, number> = {
      goldfish: 0.62, guppy: 1.2, neonTetra: 1.05, cardinalTetra: 0.92,
      redNoseTetra: 0.95, zebraDanio: 1.38, tigerBarb: 1.1, blackSkirtTetra: 0.76,
      molly: 0.66, platy: 0.7, swordtail: 1.12, betta: 0.5,
    };
    const pace = paceBySpecies[speciesId] * speedVariation;
    const heading = entering ? (spawnSide < 0.5 ? 0 : Math.PI) : angle;
    const unit = this.unitScale;
    this.fish.push({
      id: `fish-${this.nextFishId++}`,
      speciesId,
      position,
      velocity: {
        x: direction * species.cruiseSpeed * speedVariation * 0.3 * unit,
        y: entering ? 0 : Math.sin(angle) * species.cruiseSpeed * 0.18 * unit,
        z: (this.random() - 0.5) * species.cruiseSpeed * 0.15 * unit,
      },
      state: 'WANDER',
      targetFoodId: null,
      size: species.size * sizeVariation * unit,
      speed: species.cruiseSpeed * speedVariation,
      fullness: 0,
      mouthOpen: 0,
      reactionTimer: 0.15 + this.random() * 0.45,
      wanderTarget: { ...position },
      wanderTimer: 0,
      eatTimer: 0,
      avoidTimer: 0,
      sizeVariation,
      pace,
      heading,
      cruiseTimer: 6 + this.random() * 10,
      restTimer: 4 + this.random() * 8,
      restDuration: 0,
    });
    const fish = this.fish[this.fish.length - 1]!;
    this.chooseWanderTarget(fish);
  }

  private chooseWanderTarget(fish: FishEntity): void {
    const [minimumY, maximumY] = layerRange(SPECIES[fish.speciesId]);
    const marginX = this.world.width * 0.09;
    const travel = this.world.width * (0.38 + this.random() * 0.42);
    const direction = fish.heading >= -Math.PI / 2 && fish.heading <= Math.PI / 2 ? 1 : -1;
    const targetX = direction > 0
      ? Math.min(this.world.width - marginX, fish.position.x + travel)
      : Math.max(marginX, fish.position.x - travel);
    fish.wanderTarget = {
      x: targetX,
      y: Math.max(this.bottomClearance(fish.size), this.world.height * (minimumY + this.random() * (maximumY - minimumY))),
      z: this.world.depth * (0.43 + this.random() * 0.08),
    };
    fish.wanderTimer = 5 + this.random() * 8;
  }

  private activeFood(): FoodEntity[] {
    return this.food.filter((pellet) => !pellet.consumed && !pellet.dissolved);
  }

  private step(dt: number): void {
    this.updateFood(dt);
    // Consuming marks the pellet synchronously, so later fish cannot eat it again.
    for (const fish of this.fish) this.updateFish(fish, dt);
    for (let index = this.food.length - 1; index >= 0; index -= 1) {
      const pellet = this.food[index]!;
      if (pellet.consumed || pellet.dissolved) {
        pellet.cleanupTimer += dt;
        if (pellet.cleanupTimer >= 0.6) this.food.splice(index, 1);
      }
    }
  }

  private updateFood(dt: number): void {
    for (const pellet of this.food) {
      if (pellet.consumed || pellet.dissolved) continue;
      pellet.age += dt;
      pellet.driftPhase += dt * 0.8;
      pellet.position.x += (pellet.velocity.x + Math.sin(pellet.driftPhase) * 0.5 * this.unitScale) * dt;
      pellet.position.z += pellet.velocity.z * dt;
      // Floating pellets remain at the surface; only water current moves them sideways.
      pellet.position.y = this.getSurfaceY() + Math.sin(pellet.driftPhase * 1.7) * 0.06 * this.unitScale;
      if (pellet.position.x < 5 * this.unitScale || pellet.position.x > this.world.width - 5 * this.unitScale) pellet.velocity.x *= -0.7;
      if (pellet.position.z < 4 * this.unitScale || pellet.position.z > this.world.depth - 4 * this.unitScale) pellet.velocity.z *= -0.7;
      this.keepInWorld(pellet.position);
      pellet.opacity = 1 - clamp((pellet.age - (FOOD_LIFETIME_SECONDS - 5)) / 5, 0, 1);
      if (pellet.age >= FOOD_LIFETIME_SECONDS) {
        pellet.dissolved = true;
        pellet.opacity = 0;
      }
    }
  }

  private updateFish(fish: FishEntity, dt: number): void {
    const species = SPECIES[fish.speciesId];
    fish.fullness = Math.max(0, fish.fullness - dt * 0.006);
    fish.mouthOpen = Math.max(0, fish.mouthOpen - dt * 4);
    fish.wanderTimer -= dt;
    fish.restTimer -= dt;
    if (fish.restDuration > 0) fish.restDuration = Math.max(0, fish.restDuration - dt);
    else if (fish.restTimer <= 0 && fish.state === 'WANDER') {
      fish.restDuration = 0.8 + this.random() * 2.2;
      fish.restTimer = 7 + this.random() * 12;
    }

    if (fish.state === 'EAT') {
      fish.eatTimer -= dt;
      if (fish.eatTimer <= 0) {
        fish.state = 'WANDER';
        fish.targetFoodId = null;
      }
    } else {
      this.updateTarget(fish, dt);
    }

    if (fish.state !== 'SEEK' && fish.state !== 'NOTICE' && fish.state !== 'EAT') {
      const threatened = this.isAvoidanceNeeded(fish);
      if (threatened || this.hasCloseNeighbor(fish)) {
        fish.state = 'AVOID';
        fish.avoidTimer = 0.3;
      } else if (fish.state === 'AVOID') {
        fish.avoidTimer -= dt;
        if (fish.avoidTimer <= 0) fish.state = 'WANDER';
      }
    }

    let desired = { x: 0, y: 0, z: 0 };
    const unit = this.unitScale;
    let desiredSpeed = species.cruiseSpeed * fish.pace * 0.5 * unit * (1 - fish.fullness * 0.15);
    if (fish.state === 'WANDER' || fish.state === 'AVOID') {
      const edge = Math.max(1.4, this.world.width * 0.1);
      const nearRight = fish.position.x > this.world.width - edge;
      const nearLeft = fish.position.x < edge;
      if (nearRight && fish.heading > -Math.PI / 2 && fish.heading < Math.PI / 2) {
        fish.heading = Math.PI;
        fish.wanderTarget = { x: this.world.width * 0.12, y: fish.position.y, z: fish.position.z };
        fish.wanderTimer = 8;
      } else if (nearLeft && (fish.heading < -Math.PI / 2 || fish.heading > Math.PI / 2)) {
        fish.heading = 0;
        fish.wanderTarget = { x: this.world.width * 0.88, y: fish.position.y, z: fish.position.z };
        fish.wanderTimer = 8;
      } else if (fish.wanderTimer <= 0 || distance(fish.position, fish.wanderTarget) < Math.max(0.45, this.world.width * 0.025)) {
        this.chooseWanderTarget(fish);
      }
      desired = this.direction(fish.position, fish.wanderTarget);
      // Continue along the current heading between destinations instead of
      // choosing a random point across the whole tank every few seconds.
      if (fish.restDuration > 0) desiredSpeed *= 0.12;
    } else if (fish.state === 'NOTICE' || fish.state === 'SEEK') {
      const target = this.food.find((pellet) => pellet.id === fish.targetFoodId && !pellet.consumed && !pellet.dissolved);
      if (target) {
        desired = this.direction(fish.position, target.position);
        if (fish.state === 'NOTICE') desiredSpeed *= 0.55;
        else desiredSpeed = species.maxSpeed * 0.72 * unit * (0.78 + (1 - fish.fullness) * 0.22);
      }
    } else {
      desiredSpeed *= 0.15;
    }

    const boundary = this.boundaryForce(fish, fish.state === 'SEEK' || fish.state === 'NOTICE' ? 0.15 : 1.6);
    desired.x += boundary.x;
    desired.y += boundary.y;
    desired.z += boundary.z;
    const separation = this.separationAndSchooling(fish);
    desired.x += separation.x;
    desired.y += separation.y;
    desired.z += separation.z;

    const desiredLength = Math.hypot(desired.x, desired.y, desired.z);
    const targetDirection = desiredLength > 1e-6
      ? { x: desired.x / desiredLength, y: desired.y / desiredLength, z: desired.z / desiredLength }
      : { x: 0, y: 0, z: 0 };
    const targetVelocity = { x: targetDirection.x * desiredSpeed, y: targetDirection.y * desiredSpeed, z: targetDirection.z * desiredSpeed };
    const change = {
      x: targetVelocity.x - fish.velocity.x,
      y: targetVelocity.y - fish.velocity.y,
      z: targetVelocity.z - fish.velocity.z,
    };
    fish.heading = Math.atan2(targetDirection.z, targetDirection.x);
    const changeLength = Math.hypot(change.x, change.y, change.z);
    const maxChange = species.acceleration * this.unitScale * dt;
    const factor = changeLength > maxChange && changeLength > 0 ? maxChange / changeLength : 1;
    fish.velocity.x += change.x * factor;
    fish.velocity.y += change.y * factor;
    fish.velocity.z += change.z * factor;

    const velocityLength = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
    if (velocityLength > species.maxSpeed * 0.75 * this.unitScale) {
      const ratio = species.maxSpeed * 0.75 * this.unitScale / velocityLength;
      fish.velocity.x *= ratio;
      fish.velocity.y *= ratio;
      fish.velocity.z *= ratio;
    }
    fish.position.x += fish.velocity.x * dt;
    fish.position.y += fish.velocity.y * dt;
    fish.position.z += fish.velocity.z * dt;
    this.containFish(fish);
    fish.speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
  }

  private updateTarget(fish: FishEntity, dt: number): void {
    const current = this.food.find((pellet) => pellet.id === fish.targetFoodId && !pellet.consumed && !pellet.dissolved);
    if (fish.state === 'NOTICE') {
      if (!current) {
        fish.targetFoodId = null;
        fish.state = 'WANDER';
        return;
      }
      fish.reactionTimer -= dt;
      if (fish.reactionTimer <= 0) fish.state = 'SEEK';
      return;
    }
    if (fish.state === 'SEEK') {
      if (!current) {
        fish.targetFoodId = null;
        fish.state = 'WANDER';
      } else {
        const mouthReach = this.worldUnits ? 1.0 : fish.size * 0.65;
        const toFood = this.direction(fish.position, current.position);
        const mouthPosition = {
          x: fish.position.x + toFood.x * mouthReach,
          y: fish.position.y + toFood.y * mouthReach,
          z: fish.position.z + toFood.z * mouthReach,
        };
        const mouthDistance = fish.size * 0.32 + 4 * this.unitScale;
        if (distance(mouthPosition, current.position) <= mouthDistance) {
          current.consumed = true;
          current.claimedBy = fish.id;
          current.opacity = 0;
          fish.state = 'EAT';
          fish.targetFoodId = current.id;
          fish.fullness = clamp(fish.fullness + 0.13, 0, 1);
          fish.mouthOpen = 1;
          fish.eatTimer = EAT_RECOVERY_SECONDS;
          return;
        }
        const replacement = this.findFood(fish);
        if (replacement && replacement.id !== current.id
          && distance(fish.position, current.position) > fish.size * 1.8
          && distance(fish.position, replacement.position) < distance(fish.position, current.position) * 0.65) {
          fish.targetFoodId = replacement.id;
          fish.state = 'NOTICE';
          fish.reactionTimer = 0.15 + this.random() * 0.45;
          return;
        }
      }
    }
    if ((fish.state === 'WANDER' || fish.state === 'AVOID') && fish.fullness < 0.9) {
      const target = this.findFood(fish);
      if (target) {
        fish.state = 'NOTICE';
        fish.targetFoodId = target.id;
        fish.reactionTimer = 0.15 + this.random() * 0.45;
        if (target.claimedBy === null) target.claimedBy = fish.id;
      }
    }
  }

  private findFood(fish: FishEntity): FoodEntity | undefined {
    const species = SPECIES[fish.speciesId];
    const perception = species.perceptionRange * this.unitScale * (1 - fish.fullness * 0.35)
      + this.world.height * 1.8;
    // Surface scent/wave cues extend vertically; the horizontal cone below
    // still prevents all fish from snapping toward a pellet simultaneously.
    const velocityLength = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
    let best: FoodEntity | undefined;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const pellet of this.food) {
      if (pellet.consumed || pellet.dissolved) continue;
      const toFood = this.direction(fish.position, pellet.position);
      const pelletDistance = distance(fish.position, pellet.position);
      if (pelletDistance > perception) continue;
      // Nearby food is sensed in all directions; distant food must be in front.
      if (pelletDistance > perception * 0.6 && velocityLength > 0.01) {
        const facing = (fish.velocity.x * toFood.x + fish.velocity.y * toFood.y + fish.velocity.z * toFood.z) / velocityLength;
        if (facing < 0.05) continue;
      }
      const contested = pellet.claimedBy !== null && pellet.claimedBy !== fish.id;
      const score = pelletDistance + (contested ? 22 * this.unitScale : 0);
      if (score < bestScore) {
        best = pellet;
        bestScore = score;
      }
    }
    return best;
  }

  private direction(from: Readonly<Vec3>, to: Readonly<Vec3>): Vec3 {
    const x = to.x - from.x;
    const y = to.y - from.y;
    const z = to.z - from.z;
    const length = Math.hypot(x, y, z);
    return length > 1e-8 ? { x: x / length, y: y / length, z: z / length } : { x: 0, y: 0, z: 0 };
  }

  private isAvoidanceNeeded(fish: FishEntity): boolean {
    const marginX = Math.min(70 * this.unitScale * 0.65, this.world.width * 0.18);
    const marginY = Math.min(65 * this.unitScale * 0.65, this.world.height * 0.18);
    const marginZ = Math.min(40 * this.unitScale * 0.65, this.world.depth * 0.18);
    return fish.position.x < marginX || fish.position.x > this.world.width - marginX
      || fish.position.y < marginY || fish.position.y > this.world.height - marginY
      || fish.position.z < marginZ || fish.position.z > this.world.depth - marginZ;
  }

  private boundaryForce(fish: FishEntity, strength: number): Vec3 {
    const species = SPECIES[fish.speciesId];
    const marginX = Math.min(70 * this.unitScale, this.world.width * 0.18);
    const marginY = Math.min(65 * this.unitScale, this.world.height * 0.18);
    const marginZ = Math.min(40 * this.unitScale, this.world.depth * 0.18);
    const force = { x: 0, y: 0, z: 0 };
    if (fish.position.x < marginX) force.x += (marginX - fish.position.x) / marginX * strength;
    if (fish.position.x > this.world.width - marginX) force.x -= (fish.position.x - (this.world.width - marginX)) / marginX * strength;
    if (fish.position.y < marginY) force.y += (marginY - fish.position.y) / marginY * strength;
    if (fish.position.y > this.world.height - marginY) force.y -= (fish.position.y - (this.world.height - marginY)) / marginY * strength;
    if (fish.position.z < marginZ) force.z += (marginZ - fish.position.z) / marginZ * strength;
    if (fish.position.z > this.world.depth - marginZ) force.z -= (fish.position.z - (this.world.depth - marginZ)) / marginZ * strength;
    const length = Math.hypot(force.x, force.y, force.z);
    if (length > 0 && species.turnRate < 3) {
      force.x *= 0.85;
      force.y *= 0.85;
      force.z *= 0.85;
    }
    return force;
  }

  private hasCloseNeighbor(fish: FishEntity): boolean {
    return this.fish.some((other) => other.id !== fish.id && distance(fish.position, other.position) < (fish.size + other.size) * 0.55);
  }

  private separationAndSchooling(fish: FishEntity): Vec3 {
    const force = { x: 0, y: 0, z: 0 };
    let schoolX = 0;
    let schoolY = 0;
    let schoolZ = 0;
    let schoolCount = 0;
    for (const other of this.fish) {
      if (other.id === fish.id) continue;
      const separationDistance = distance(fish.position, other.position);
      if (separationDistance < (fish.size + other.size) * 1.75 && separationDistance > 1e-6) {
        const weight = 1 - separationDistance / ((fish.size + other.size) * 1.75);
        force.x += (fish.position.x - other.position.x) / separationDistance * weight * 1.8;
        force.y += (fish.position.y - other.position.y) / separationDistance * weight * 1.8;
        force.z += (fish.position.z - other.position.z) / separationDistance * weight * 1.8;
      }
      if (other.speciesId === fish.speciesId && separationDistance < 130 * this.unitScale) {
        schoolX += other.position.x;
        schoolY += other.position.y;
        schoolZ += other.position.z;
        schoolCount += 1;
      }
    }
    if (schoolCount > 0) {
      const schooling = SPECIES[fish.speciesId].schooling * 0.12;
      force.x += (schoolX / schoolCount - fish.position.x) / (130 * this.unitScale) * schooling;
      force.y += (schoolY / schoolCount - fish.position.y) / (130 * this.unitScale) * schooling;
      force.z += (schoolZ / schoolCount - fish.position.z) / (130 * this.unitScale) * schooling;
    }
    return force;
  }

  private containFish(fish: FishEntity): void {
    const before = { ...fish.position };
    this.keepInWorld(fish.position);
    if (before.x !== fish.position.x) fish.velocity.x *= -0.35;
    if (before.y !== fish.position.y) fish.velocity.y *= -0.35;
    if (before.z !== fish.position.z) fish.velocity.z *= -0.35;
    const floor = this.bottomClearance(fish.size);
    const ceiling = this.upperClearance(fish.size);
    if (fish.position.y < floor) {
      fish.position.y = floor;
      if (fish.velocity.y < 0) fish.velocity.y = Math.abs(fish.velocity.y) * 0.2;
    }
    if (fish.position.y > ceiling) {
      fish.position.y = ceiling;
      if (fish.velocity.y > 0) fish.velocity.y = -Math.abs(fish.velocity.y) * 0.15;
    }
  }

  private keepInWorld(position: Vec3): void {
    position.x = clamp(position.x, 0, this.world.width);
    position.y = clamp(position.y, 0, this.world.height);
    position.z = clamp(position.z, 0, this.world.depth);
  }
}
