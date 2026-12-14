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

export const DEFAULT_WORLD: AquariumWorld = { width: 1100, height: 720, depth: 8 };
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
  avoidTarget: Vec3 | null;
  avoidDestination: Vec3 | null;
  wanderTimer: number;
  eatTimer: number;
  avoidTimer: number;
  sizeVariation: number;
  pace: number;
  heading: number;
  cruiseTimer: number;
  swimPhase: number;
  verticalPhase: number;
  stuckTimer: number;
  stuckAnchor: Vec3;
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
const ROCKS = [
  { x: -9, y: 1.55, z: -6.8, radius: 1.9 },
  { x: -7.7, y: 0.8, z: -6.4, radius: 1.1 },
  { x: 7, y: 1.4, z: -7.1, radius: 1.7 },
  { x: 8.5, y: 0.7, z: -6.6, radius: 1.1 },
] as const;

function validDimension(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function layerRange(species: Pick<Species, 'layer'>): readonly [number, number] {
  switch (species.layer) {
    case 'top': return [0.48, 0.91];
    case 'upper-middle': return [0.32, 0.84];
    case 'middle': return [0.21, 0.78];
    case 'lower-middle': return [0.12, 0.67];
  }
}

function depthRange(random: () => number): number {
  return 0.16 + random() * 0.68;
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
    this.world = { ...this.world, depth: 8 * this.unitScale };
    this.random = options.random ?? seededRandom(options.seed ?? Date.now());
    this.setFishCounts(options.fishCounts ?? options.counts ?? DEFAULT_FISH_COUNTS);
  }

  getWorld(): AquariumWorld {
    return { width: this.world.width, height: this.world.height, depth: this.world.depth };
  }

  /** Normalized water surface shared by pellets and the renderer. */
  getSurfaceY(): number {
    const surfaceMargin = this.worldUnits
      ? 0.55 * this.unitScale
      : Math.max(5 * this.unitScale, Math.min(1.2 * this.unitScale, this.world.height * 0.06));
    return this.world.height - surfaceMargin;
  }

  /** Sand floor shared by simulation boundaries and environment placement. */
  getBottomY(): number {
    return this.world.height * 0.045;
  }

  getFishFloorY(fish: Pick<Fish, 'size'>): number {
    return this.bottomClearance(fish.size);
  }

  private bottomClearance(size: number): number {
    const bodyHeight = this.worldUnits ? 0.65 : size * 0.85;
    const safetyMargin = this.world.height * 0.035;
    const visibleSubstrateClearance = this.world.height * 0.19 + 0.55 * this.unitScale;
    return Math.max(this.getBottomY() + bodyHeight + safetyMargin, visibleSubstrateClearance);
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
    this.world = { width, height, depth: 8 * this.unitScale };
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
    const isWorldScale = this.worldUnits || this.world.width < 100;
    const foodMargin = isWorldScale ? Math.min(1.5 * unit, this.world.width * 0.08) : 6 * unit;
    const spreadX = isWorldScale ? Math.min(2.6 * unit, this.world.width * 0.12) : 42 * unit;
    const pelletSpeedScale = isWorldScale ? 0.16 : 1;
    const surface = this.getSurfaceY();
    for (let index = 0; index < count; index += 1) {
      this.food.push({
        id: `food-${this.nextFoodId++}`,
        position: {
          x: clamp(centerX + (this.random() - 0.5) * spreadX, foodMargin, Math.max(foodMargin, this.world.width - foodMargin)),
          y: surface,
          z: this.world.depth * depthRange(this.random),
        },
        age: 0,
        claimedBy: null,
        consumed: false,
        dissolved: false,
        opacity: 1,
        velocity: {
          x: (this.random() - 0.5) * 2.5 * unit * pelletSpeedScale,
          y: 0,
          z: (this.random() - 0.5) * 0.8 * unit * pelletSpeedScale,
        },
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
      z: this.world.depth * depthRange(this.random),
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
    const initialSpeed = species.cruiseSpeed * pace * this.cruiseScale() * unit;
    this.fish.push({
      id: `fish-${this.nextFishId++}`,
      speciesId,
      position,
      velocity: {
        x: Math.cos(heading) * initialSpeed,
        y: entering ? 0 : (this.random() - 0.5) * initialSpeed * 0.35,
        z: Math.sin(heading) * initialSpeed * (entering ? 0.15 : 1),
      },
      state: 'WANDER',
      targetFoodId: null,
      size: species.size * sizeVariation * unit,
      speed: initialSpeed,
      fullness: 0,
      mouthOpen: 0,
      reactionTimer: 0.15 + this.random() * 0.45,
      wanderTarget: { ...position },
      avoidTarget: null,
      avoidDestination: null,
      wanderTimer: 0,
      eatTimer: 0,
      avoidTimer: 0,
      sizeVariation,
      pace,
      heading,
      cruiseTimer: 6 + this.random() * 10,
      swimPhase: this.random() * Math.PI * 2,
      verticalPhase: this.random() * Math.PI * 2,
      stuckTimer: 0,
      stuckAnchor: { ...position },
    });
    const fish = this.fish[this.fish.length - 1]!;
    this.chooseWanderTarget(fish);
  }

  private cruiseScale(): number {
    return this.worldUnits || this.world.width < 100 ? 0.16 : 0.45;
  }

  private chooseWanderTarget(fish: FishEntity): void {
    const [minimumY, maximumY] = layerRange(SPECIES[fish.speciesId]);
    const floor = this.bottomClearance(fish.size);
    const ceiling = this.upperClearance(fish.size);
    const bodyMargin = this.fishCollisionRadius(fish);
    const marginX = Math.min(this.world.width * 0.12, Math.max(0.45, (this.world.width - bodyMargin * 2) * 0.42));
    const travel = this.world.width * (0.22 + this.random() * 0.32);
    const forwardX = Math.cos(fish.heading);
    const direction = forwardX >= 0 ? 1 : -1;
    let targetX = direction > 0
      ? Math.min(this.world.width - marginX, fish.position.x + travel)
      : Math.max(marginX, fish.position.x - travel);
    if (Math.abs(targetX - fish.position.x) < this.world.width * 0.1) {
      targetX = fish.position.x > this.world.width * 0.5
        ? Math.max(marginX, fish.position.x - travel)
        : Math.min(this.world.width - marginX, fish.position.x + travel);
    }

    // Encourage vertical exploration across the water column rather than staying flat.
    const exploreFullColumn = this.random() < 0.65;
    const bandMin = exploreFullColumn ? floor : Math.max(floor, this.world.height * minimumY);
    const bandMax = exploreFullColumn ? ceiling : Math.min(ceiling, this.world.height * maximumY);
    const usableSpan = Math.max(0.1, bandMax - bandMin);
    let targetY = bandMin + this.random() * usableSpan;
    const minVerticalDelta = Math.min(usableSpan * 0.45, this.world.height * 0.16);
    if (Math.abs(targetY - fish.position.y) < minVerticalDelta) {
      const goUp = fish.position.y < (bandMin + bandMax) * 0.5;
      targetY = goUp
        ? clamp(fish.position.y + minVerticalDelta + this.random() * usableSpan * 0.3, bandMin, bandMax)
        : clamp(fish.position.y - minVerticalDelta - this.random() * usableSpan * 0.3, bandMin, bandMax);
    }

    fish.wanderTarget = {
      x: clamp(targetX, Math.max(bodyMargin, this.world.width * 0.12), Math.min(this.world.width - bodyMargin, this.world.width * 0.88)),
      y: clamp(targetY, floor + Math.min(0.6 * this.unitScale, (ceiling - floor) * 0.1), ceiling - Math.min(0.6 * this.unitScale, (ceiling - floor) * 0.1)),
      z: clamp(this.world.depth * depthRange(this.random), this.world.depth * 0.22, this.world.depth * 0.78),
    };
    fish.wanderTimer = 4.5 + this.random() * 4.5;
  }

  private activeFood(): FoodEntity[] {
    return this.food.filter((pellet) => !pellet.consumed && !pellet.dissolved);
  }

  private step(dt: number): void {
    this.updateFood(dt);
    // Consuming marks the pellet synchronously, so later fish cannot eat it again.
    for (const fish of this.fish) this.updateFish(fish, dt);
    this.resolveFishOverlaps();
    for (const fish of this.fish) this.resolveRockOverlap(fish);
    this.resolveFishOverlaps();
    for (const fish of this.fish) this.resolveRockOverlap(fish);
    for (const fish of this.fish) {
      const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
      const progress = distance(fish.stuckAnchor, fish.position);
      const minProgress = 0.28 * this.unitScale;
      if (speed > 0.12 && progress < minProgress) fish.stuckTimer += dt;
      else {
        fish.stuckTimer = 0;
        fish.stuckAnchor = { ...fish.position };
      }
      if (fish.stuckTimer > 1.6) {
        const inward = this.direction(fish.position, {
          x: this.world.width * 0.5,
          y: (this.bottomClearance(fish.size) + this.upperClearance(fish.size)) * 0.5,
          z: this.world.depth * 0.5,
        });
        const escapeStep = Math.min(0.05, Math.max(0.015, speed * dt));
        fish.position.x += inward.x * escapeStep;
        fish.position.y += inward.y * escapeStep;
        fish.position.z += inward.z * escapeStep;
        fish.avoidTarget = null;
        fish.avoidDestination = null;
        fish.state = 'WANDER';
        this.containFish(fish);
      }
    }
    for (let index = this.food.length - 1; index >= 0; index -= 1) {
      const pellet = this.food[index]!;
      if (pellet.consumed || pellet.dissolved) {
        pellet.cleanupTimer += dt;
        if (pellet.cleanupTimer >= 0.6) this.food.splice(index, 1);
      }
    }
  }

  private updateFood(dt: number): void {
    const isWorldScale = this.worldUnits || this.world.width < 100;
    const marginX = isWorldScale ? Math.min(1.5 * this.unitScale, this.world.width * 0.08) : 5 * this.unitScale;
    const marginZ = isWorldScale ? Math.min(0.8 * this.unitScale, this.world.depth * 0.12) : 4 * this.unitScale;
    const driftAmp = isWorldScale ? 0.08 * this.unitScale : 0.5 * this.unitScale;
    for (const pellet of this.food) {
      if (pellet.consumed || pellet.dissolved) continue;
      pellet.age += dt;
      pellet.driftPhase += dt * 0.8;
      pellet.position.x += (pellet.velocity.x + Math.sin(pellet.driftPhase) * driftAmp) * dt;
      pellet.position.z += pellet.velocity.z * dt;
      // Floating pellets remain at the surface; only water current moves them sideways.
      pellet.position.y = this.getSurfaceY() + Math.sin(pellet.driftPhase * 1.7) * 0.06 * this.unitScale;
      if (pellet.position.x < marginX || pellet.position.x > this.world.width - marginX) pellet.velocity.x *= -0.7;
      if (pellet.position.z < marginZ || pellet.position.z > this.world.depth - marginZ) pellet.velocity.z *= -0.7;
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
    fish.swimPhase += dt * (0.9 + fish.pace * 0.45);
    fish.verticalPhase += dt * (0.42 + fish.pace * 0.15);

    if (fish.state === 'EAT') {
      fish.eatTimer -= dt;
      if (fish.eatTimer <= 0) {
        fish.state = 'WANDER';
        fish.targetFoodId = null;
        this.chooseWanderTarget(fish);
      }
    } else {
      this.updateTarget(fish, dt);
    }

    if (fish.state !== 'SEEK' && fish.state !== 'NOTICE' && fish.state !== 'EAT') {
      const threatened = this.isAvoidanceNeeded(fish);
      if (threatened && fish.state !== 'AVOID') {
        fish.state = 'AVOID';
        fish.avoidTimer = 0.9;
        this.chooseWanderTarget(fish);
      } else if (fish.state === 'AVOID') {
        fish.avoidTimer -= dt;
        if (fish.avoidTimer <= 0 && !threatened) fish.state = 'WANDER';
      }
    }

    let desired = { x: 0, y: 0, z: 0 };
    const unit = this.unitScale;
    const scale = this.cruiseScale();
    // Smooth rhythmic glide modulation instead of abrupt rest/burst transitions.
    const glideRhythm = 0.86 + 0.14 * Math.sin(fish.swimPhase);
    let desiredSpeed = species.cruiseSpeed * fish.pace * scale * unit * glideRhythm * (1 - fish.fullness * 0.15);
    let turnScale = 0.55;

    if (fish.state === 'WANDER' || fish.state === 'AVOID') {
      const edge = Math.max(1.8, this.world.width * 0.12);
      const nearRight = fish.position.x > this.world.width - edge && Math.cos(fish.heading) > 0.25 && fish.wanderTarget.x > this.world.width - edge * 1.1;
      const nearLeft = fish.position.x < edge && Math.cos(fish.heading) < -0.25 && fish.wanderTarget.x < edge * 1.1;
      if (nearRight || nearLeft || fish.wanderTimer <= 0 || distance(fish.position, fish.wanderTarget) < Math.max(0.75, this.world.width * 0.04)) {
        this.chooseWanderTarget(fish);
      }
      desired = this.direction(fish.position, this.routeAroundRocks(fish, fish.wanderTarget));
      // Gentle vertical undulation so fish naturally explore up and down while cruising.
      desired.y += Math.sin(fish.verticalPhase) * 0.22;
      if (fish.stuckTimer > 0.75) {
        fish.state = 'WANDER';
        fish.avoidTarget = null;
        fish.avoidDestination = null;
        fish.wanderTarget = {
          x: this.world.width * 0.5,
          y: (this.bottomClearance(fish.size) + this.upperClearance(fish.size)) * 0.5,
          z: this.world.depth * 0.5,
        };
        desired = this.direction(fish.position, fish.wanderTarget);
        desiredSpeed = Math.max(desiredSpeed, species.cruiseSpeed * fish.pace * scale * 1.1 * unit);
        turnScale = 0.9;
      }
    } else if (fish.state === 'NOTICE' || fish.state === 'SEEK') {
      const target = this.food.find((pellet) => pellet.id === fish.targetFoodId && !pellet.consumed && !pellet.dissolved);
      if (target) {
        desired = this.direction(fish.position, this.routeAroundRocks(fish, target.position));
        if (fish.state === 'NOTICE') {
          desiredSpeed *= 0.85;
          turnScale = 0.75;
        } else {
          const distToFood = distance(fish.position, target.position);
          const closeApproach = this.worldUnits || this.world.width < 100 ? 3.2 : fish.size * 4;
          const approachSlowdown = distToFood < closeApproach ? 0.65 + 0.35 * (distToFood / closeApproach) : 1;
          desiredSpeed = species.maxSpeed * scale * 1.15 * unit * approachSlowdown * (0.82 + (1 - fish.fullness) * 0.18);
          turnScale = distToFood < closeApproach ? 1.8 : 1.15;
        }
      }
    } else {
      desiredSpeed *= 0.45;
      turnScale = 0.4;
    }

    const boundary = this.boundaryForce(fish, fish.state === 'SEEK' || fish.state === 'NOTICE' ? 0.12 : 2.2);
    const boundaryUrgency = Math.hypot(boundary.x, boundary.y, boundary.z);
    if (boundaryUrgency > 0.1) {
      turnScale = Math.max(turnScale, clamp(0.65 + boundaryUrgency * 0.45, 0.65, 1.5));
    }
    desired.x += boundary.x;
    if (fish.state !== 'SEEK') desired.y += boundary.y;
    desired.z += boundary.z;
    if (fish.stuckTimer <= 0.75) {
      const separation = this.separationAndSchooling(fish);
      desired.x += separation.x;
      desired.y += separation.y;
      desired.z += separation.z;
    }

    const desiredLength = Math.hypot(desired.x, desired.y, desired.z);
    const targetDirection = desiredLength > 1e-6
      ? { x: desired.x / desiredLength, y: desired.y / desiredLength, z: desired.z / desiredLength }
      : { x: Math.cos(fish.heading), y: 0, z: Math.sin(fish.heading) };

    const currentSpeed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
    const currentDirection = currentSpeed > 1e-4
      ? { x: fish.velocity.x / currentSpeed, y: fish.velocity.y / currentSpeed, z: fish.velocity.z / currentSpeed }
      : { x: Math.cos(fish.heading), y: 0, z: Math.sin(fish.heading) };

    // Turn along a smooth arc with bounded angular rate instead of braking to zero and snapping in place.
    const preferLeft = Number(fish.id.replace(/\D/g, '')) % 2 === 0;
    const maxTurnAngle = species.turnRate * turnScale * dt;
    const { dir: nextDirection, angle } = this.steerDirection(currentDirection, targetDirection, maxTurnAngle, preferLeft);
    const turnSlowdown = 1 - 0.22 * clamp(angle / Math.PI, 0, 1);
    const targetSpeed = clamp(desiredSpeed * turnSlowdown, 0, species.maxSpeed * scale * 1.2 * unit);
    const speedBlend = 1 - Math.exp(-dt * 2.4);
    const nextSpeed = currentSpeed + (targetSpeed - currentSpeed) * speedBlend;

    fish.velocity.x = nextDirection.x * nextSpeed;
    fish.velocity.y = nextDirection.y * nextSpeed;
    fish.velocity.z = nextDirection.z * nextSpeed;

    const horizontalSpeed = Math.hypot(fish.velocity.x, fish.velocity.z);
    if (horizontalSpeed > 1e-4) {
      fish.heading = Math.atan2(fish.velocity.z, fish.velocity.x);
    }

    fish.position.x += fish.velocity.x * dt;
    fish.position.y += fish.velocity.y * dt;
    fish.position.z += fish.velocity.z * dt;
    this.containFish(fish);
    fish.speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
  }

  private steerDirection(
    current: Readonly<Vec3>,
    target: Readonly<Vec3>,
    maxTurnAngle: number,
    preferLeft: boolean,
  ): { dir: Vec3; angle: number } {
    const dot = clamp(current.x * target.x + current.y * target.y + current.z * target.z, -1, 1);
    const angle = Math.acos(dot);
    if (angle <= 1e-4 || angle <= maxTurnAngle) {
      return { dir: { x: target.x, y: target.y, z: target.z }, angle };
    }

    let axisX = current.y * target.z - current.z * target.y;
    let axisY = current.z * target.x - current.x * target.z;
    let axisZ = current.x * target.y - current.y * target.x;
    let axisLen = Math.hypot(axisX, axisY, axisZ);

    if (axisLen < 1e-5) {
      // Opposite direction: pick a consistent horizontal turn axis so the fish arcs smoothly.
      const sign = preferLeft ? 1 : -1;
      axisX = 0;
      axisY = sign;
      axisZ = 0;
      axisLen = 1;
    } else {
      axisX /= axisLen;
      axisY /= axisLen;
      axisZ /= axisLen;
    }

    const cosA = Math.cos(maxTurnAngle);
    const sinA = Math.sin(maxTurnAngle);
    const kDotV = axisX * current.x + axisY * current.y + axisZ * current.z;
    const crossX = axisY * current.z - axisZ * current.y;
    const crossY = axisZ * current.x - axisX * current.z;
    const crossZ = axisX * current.y - axisY * current.x;

    const rx = current.x * cosA + crossX * sinA + axisX * kDotV * (1 - cosA);
    const ry = current.y * cosA + crossY * sinA + axisY * kDotV * (1 - cosA);
    const rz = current.z * cosA + crossZ * sinA + axisZ * kDotV * (1 - cosA);
    const rLen = Math.hypot(rx, ry, rz) || 1;
    return {
      dir: { x: rx / rLen, y: ry / rLen, z: rz / rLen },
      angle,
    };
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
        const isWorldScale = this.worldUnits || this.world.width < 100;
        const visualScale = clamp(fish.size / 15, 0.85, 1.25);
        const mouthReach = isWorldScale ? 1.05 * visualScale : fish.size * 0.65;
        const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
        const toFood = this.direction(fish.position, current.position);
        const forward = speed > 1e-4
          ? { x: fish.velocity.x / speed, y: fish.velocity.y / speed, z: fish.velocity.z / speed }
          : toFood;
        // Blend horizontal/3D travel direction with upward/target head tilt when biting at surface food.
        const aimX = forward.x * 0.7 + toFood.x * 0.3;
        const aimY = toFood.y;
        const aimZ = forward.z * 0.7 + toFood.z * 0.3;
        const aimLen = Math.hypot(aimX, aimY, aimZ) || 1;
        const mouthPosition = {
          x: fish.position.x + (aimX / aimLen) * mouthReach,
          y: fish.position.y + (aimY / aimLen) * mouthReach,
          z: fish.position.z + (aimZ / aimLen) * mouthReach,
        };
        const mouthDistance = isWorldScale ? 0.52 * visualScale : fish.size * 0.32 + 4 * this.unitScale;
        const currentMouthGap = distance(mouthPosition, current.position);
        const prepareRange = isWorldScale ? 2.4 * visualScale : fish.size * 2.2;
        if (currentMouthGap < prepareRange) {
          const prepareOpen = clamp(1 - currentMouthGap / prepareRange, 0, 1) * 0.45;
          fish.mouthOpen = Math.max(fish.mouthOpen, prepareOpen);
        }
        if (currentMouthGap <= mouthDistance) {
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

  private routeAroundRocks(fish: FishEntity, destination: Readonly<Vec3>): Vec3 {
    if (fish.avoidTarget && fish.avoidDestination
      && distance(destination, fish.avoidDestination) < 0.8) {
      if (distance(fish.position, fish.avoidTarget) > 0.45) return fish.avoidTarget;
    }
    fish.avoidTarget = null;
    fish.avoidDestination = null;

    const radius = this.fishCollisionRadius(fish) + 0.28;
    const blockerIndex = ROCKS.findIndex((rock) => this.segmentIntersectsRock(fish.position, destination, rock, radius));
    if (blockerIndex < 0) return destination as Vec3;

    const rock = ROCKS[blockerIndex]!;
    const center = this.rockCenter(rock);
    const rx = rock.radius * 1.25 + radius;
    const ry = rock.radius * 0.68 + radius;
    const rz = rock.radius * 0.9 + radius;
    const diagonal = Math.SQRT1_2;
    const directions: readonly Vec3[] = [
      { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 },
      { x: diagonal, y: diagonal, z: 0 }, { x: -diagonal, y: diagonal, z: 0 },
      { x: diagonal, y: -diagonal, z: 0 }, { x: -diagonal, y: -diagonal, z: 0 },
      { x: diagonal, y: 0, z: diagonal }, { x: -diagonal, y: 0, z: diagonal },
      { x: diagonal, y: 0, z: -diagonal }, { x: -diagonal, y: 0, z: -diagonal },
    ];
    let best: Vec3 | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const direction of directions) {
      const candidate = {
        x: clamp(center.x + direction.x * rx * 1.12, this.world.width * 0.04, this.world.width * 0.96),
        y: clamp(center.y + direction.y * ry * 1.12, this.bottomClearance(fish.size), this.upperClearance(fish.size)),
        z: clamp(center.z + direction.z * rz * 1.12, this.world.depth * 0.08, this.world.depth * 0.92),
      };
      if (ROCKS.some((obstacle) => this.segmentIntersectsRock(fish.position, candidate, obstacle, radius * 0.92)
        || this.segmentIntersectsRock(candidate, destination, obstacle, radius * 0.92))) continue;
      const cost = distance(fish.position, candidate) + distance(candidate, destination);
      if (cost < bestCost) { best = candidate; bestCost = cost; }
    }
    if (!best) return destination as Vec3;
    fish.avoidTarget = best;
    fish.avoidDestination = { ...destination };
    return best;
  }

  private rockCenter(rock: (typeof ROCKS)[number]): Vec3 {
    return {
      x: this.world.width / 2 + rock.x,
      y: this.getBottomY() + rock.y,
      z: this.world.depth * (0.5 + (rock.z - 1.2) / 8),
    };
  }

  private segmentIntersectsRock(start: Readonly<Vec3>, end: Readonly<Vec3>, rock: (typeof ROCKS)[number], padding: number): boolean {
    const center = this.rockCenter(rock);
    const rx = rock.radius * 1.25 + padding;
    const ry = rock.radius * 0.68 + padding * 0.62;
    const rz = rock.radius * 0.9 + padding * 0.72;
    const sx = (start.x - center.x) / rx;
    const sy = (start.y - center.y) / ry;
    const sz = (start.z - center.z) / rz;
    const dx = (end.x - start.x) / rx;
    const dy = (end.y - start.y) / ry;
    const dz = (end.z - start.z) / rz;
    const lengthSq = dx * dx + dy * dy + dz * dz;
    const t = lengthSq > 1e-9 ? clamp(-(sx * dx + sy * dy + sz * dz) / lengthSq, 0, 1) : 0;
    return (sx + dx * t) ** 2 + (sy + dy * t) ** 2 + (sz + dz * t) ** 2 < 0.94;
  }

  private isAvoidanceNeeded(fish: FishEntity): boolean {
    const floor = this.bottomClearance(fish.size);
    const ceiling = this.upperClearance(fish.size);
    const marginX = Math.min(70 * this.unitScale * 0.65, this.world.width * 0.14);
    const marginY = Math.max(0.25 * this.unitScale, (ceiling - floor) * 0.06);
    const marginZ = Math.min(40 * this.unitScale * 0.65, this.world.depth * 0.16);
    return fish.position.x < marginX || fish.position.x > this.world.width - marginX
      || fish.position.y < floor + marginY || fish.position.y > ceiling - marginY
      || fish.position.z < marginZ || fish.position.z > this.world.depth - marginZ;
  }

  private boundaryForce(fish: FishEntity, strength: number): Vec3 {
    const species = SPECIES[fish.speciesId];
    const floor = this.bottomClearance(fish.size);
    const ceiling = this.upperClearance(fish.size);
    const marginX = Math.min(70 * this.unitScale, this.world.width * 0.22);
    const marginY = Math.max(0.45 * this.unitScale, (ceiling - floor) * 0.12);
    const marginZ = Math.min(40 * this.unitScale, this.world.depth * 0.28);
    const force = { x: 0, y: 0, z: 0 };
    if (fish.position.x < marginX) force.x += ((marginX - fish.position.x) / marginX) * strength;
    if (fish.position.x > this.world.width - marginX) force.x -= ((fish.position.x - (this.world.width - marginX)) / marginX) * strength;
    if (fish.position.y < floor + marginY) force.y += ((floor + marginY - fish.position.y) / marginY) * strength;
    if (fish.position.y > ceiling - marginY) force.y -= ((fish.position.y - (ceiling - marginY)) / marginY) * strength;
    if (fish.position.z < marginZ) force.z += ((marginZ - fish.position.z) / marginZ) * strength;
    if (fish.position.z > this.world.depth - marginZ) force.z -= ((fish.position.z - (this.world.depth - marginZ)) / marginZ) * strength;
    const length = Math.hypot(force.x, force.y, force.z);
    if (length > 0 && species.turnRate < 3) {
      force.x *= 0.85;
      force.y *= 0.85;
      force.z *= 0.85;
    }
    return force;
  }

  private fishCollisionRadius(fish: FishEntity): number {
    return 1.15 * clamp(fish.size / 15, 0.85, 1.25);
  }

  private resolveFishOverlaps(): void {
    for (let pass = 0; pass < 5; pass += 1) {
      for (let first = 0; first < this.fish.length; first += 1) {
        const fish = this.fish[first]!;
        for (let second = first + 1; second < this.fish.length; second += 1) {
          const other = this.fish[second]!;
          let dx = fish.position.x - other.position.x;
          let dy = fish.position.y - other.position.y;
          let dz = fish.position.z - other.position.z;
          let separation = Math.hypot(dx, dy, dz);
          const minimum = this.fishCollisionRadius(fish) + this.fishCollisionRadius(other);
          if (separation >= minimum) continue;
          if (separation < 1e-6) {
            const sign = (Number(fish.id.replace(/\D/g, '')) + Number(other.id.replace(/\D/g, ''))) % 2 === 0 ? 1 : -1;
            dx = sign * 0.7;
            dy = 0.5;
            dz = -sign * 0.5;
            separation = Math.hypot(dx, dy, dz);
          }
          const nx = dx / separation;
          const ny = dy / separation;
          const nz = dz / separation;
          const correction = (minimum - separation + 0.015) * 0.52;
          fish.position.x += nx * correction;
          fish.position.y += ny * correction;
          fish.position.z += nz * correction;
          other.position.x -= nx * correction;
          other.position.y -= ny * correction;
          other.position.z -= nz * correction;
          const closingSpeed = (fish.velocity.x - other.velocity.x) * nx
            + (fish.velocity.y - other.velocity.y) * ny
            + (fish.velocity.z - other.velocity.z) * nz;
          if (closingSpeed < 0) {
            const impulse = closingSpeed * 0.52;
            fish.velocity.x -= impulse * nx;
            fish.velocity.y -= impulse * ny;
            fish.velocity.z -= impulse * nz;
            other.velocity.x += impulse * nx;
            other.velocity.y += impulse * ny;
            other.velocity.z += impulse * nz;
          }
          this.containFish(fish);
          this.containFish(other);
        }
      }
    }
  }

  private resolveRockOverlap(fish: FishEntity): void {
    const radius = this.fishCollisionRadius(fish);
    for (const rock of ROCKS) {
      const center = this.rockCenter(rock);
      const radiusX = rock.radius * 1.25 + radius;
      const radiusY = rock.radius * 0.68 + radius * 0.62;
      const radiusZ = rock.radius * 0.9 + radius * 0.72;
      const dx = fish.position.x - center.x;
      const dy = fish.position.y - center.y;
      const dz = fish.position.z - center.z;
      const normalizedDistance = Math.sqrt((dx / radiusX) ** 2 + (dy / radiusY) ** 2 + (dz / radiusZ) ** 2);
      if (normalizedDistance >= 1) continue;
      if (normalizedDistance < 1e-6) {
        fish.position.x += radiusX * 1.02;
        continue;
      }
      const push = 1.02 / normalizedDistance;
      fish.position.x = center.x + dx * push;
      fish.position.y = center.y + dy * push;
      fish.position.z = center.z + dz * push;
      const nx = dx / (radiusX * radiusX);
      const ny = dy / (radiusY * radiusY);
      const nz = dz / (radiusZ * radiusZ);
      const normalLength = Math.hypot(nx, ny, nz) || 1;
      const inwardSpeed = (fish.velocity.x * nx + fish.velocity.y * ny + fish.velocity.z * nz) / normalLength;
      if (inwardSpeed < 0) {
        fish.velocity.x -= (inwardSpeed * nx) / normalLength;
        fish.velocity.y -= (inwardSpeed * ny) / normalLength;
        fish.velocity.z -= (inwardSpeed * nz) / normalLength;
      }
      if (fish.state === 'WANDER' || fish.state === 'AVOID') {
        const normalX = dx / (radiusX * radiusX);
        const normalY = dy / (radiusY * radiusY);
        const normalZ = dz / (radiusZ * radiusZ);
        const targetDot = (fish.wanderTarget.x - fish.position.x) * normalX
          + (fish.wanderTarget.y - fish.position.y) * normalY
          + (fish.wanderTarget.z - fish.position.z) * normalZ;
        if (fish.state !== 'AVOID' || targetDot <= 0.02) {
          fish.state = 'AVOID';
          fish.avoidTimer = 0.8;
          fish.avoidTarget = null;
          fish.avoidDestination = null;
          fish.wanderTarget = {
            x: clamp(fish.position.x + normalX / normalLength * 4, this.world.width * 0.08, this.world.width * 0.92),
            y: clamp(fish.position.y + normalY / normalLength * 3, this.bottomClearance(fish.size), this.upperClearance(fish.size)),
            z: clamp(fish.position.z + normalZ / normalLength * 2, this.world.depth * 0.12, this.world.depth * 0.88),
          };
        }
      }
      this.containFish(fish);
    }
  }

  private separationAndSchooling(fish: FishEntity): Vec3 {
    const force = { x: 0, y: 0, z: 0 };
    const isWorldScale = this.worldUnits || this.world.width < 100;
    const schoolRange = isWorldScale ? Math.min(12 * this.unitScale, this.world.width * 0.45) : 130 * this.unitScale;
    let schoolX = 0;
    let schoolY = 0;
    let schoolZ = 0;
    let schoolCount = 0;
    for (const other of this.fish) {
      if (other.id === fish.id) continue;
      const separationDistance = distance(fish.position, other.position);
      const avoidRange = isWorldScale
        ? (this.fishCollisionRadius(fish) + this.fishCollisionRadius(other)) * 1.9
        : (fish.size + other.size) * 1.75;
      if (separationDistance < avoidRange && separationDistance > 1e-6) {
        const weight = 1 - separationDistance / avoidRange;
        const strength = isWorldScale ? 0.75 : 1.8;
        force.x += (fish.position.x - other.position.x) / separationDistance * weight * strength;
        force.y += (fish.position.y - other.position.y) / separationDistance * weight * strength;
        force.z += (fish.position.z - other.position.z) / separationDistance * weight * strength;
      }
      if (other.speciesId === fish.speciesId && separationDistance < schoolRange) {
        schoolX += other.position.x;
        schoolY += other.position.y;
        schoolZ += other.position.z;
        schoolCount += 1;
      }
    }
    if (schoolCount > 0) {
      const schooling = SPECIES[fish.speciesId].schooling * 0.12;
      force.x += (schoolX / schoolCount - fish.position.x) / schoolRange * schooling;
      force.y += (schoolY / schoolCount - fish.position.y) / schoolRange * schooling;
      force.z += (schoolZ / schoolCount - fish.position.z) / schoolRange * schooling;
    }
    return force;
  }

  private containFish(fish: FishEntity): void {
    const before = { ...fish.position };
    this.keepInWorld(fish.position);
    if (before.x < 0 && fish.velocity.x < 0) fish.velocity.x = 0;
    else if (before.x > this.world.width && fish.velocity.x > 0) fish.velocity.x = 0;
    if (before.z < 0 && fish.velocity.z < 0) fish.velocity.z = 0;
    else if (before.z > this.world.depth && fish.velocity.z > 0) fish.velocity.z = 0;
    const horizontalClearance = Math.min(this.fishCollisionRadius(fish) * 0.7, this.world.width * 0.12);
    const depthClearance = Math.min(this.fishCollisionRadius(fish) * 0.7, this.world.depth * 0.12);
    if (fish.position.x < horizontalClearance) {
      fish.position.x = horizontalClearance;
      if (fish.velocity.x < 0) fish.velocity.x = 0;
    } else if (fish.position.x > this.world.width - horizontalClearance) {
      fish.position.x = this.world.width - horizontalClearance;
      if (fish.velocity.x > 0) fish.velocity.x = 0;
    }
    if (fish.position.z < depthClearance) {
      fish.position.z = depthClearance;
      if (fish.velocity.z < 0) fish.velocity.z = 0;
    } else if (fish.position.z > this.world.depth - depthClearance) {
      fish.position.z = this.world.depth - depthClearance;
      if (fish.velocity.z > 0) fish.velocity.z = 0;
    }
    const floor = this.bottomClearance(fish.size);
    const ceiling = this.upperClearance(fish.size);
    if (fish.position.y < floor) {
      fish.position.y = floor;
      if (fish.velocity.y < 0) fish.velocity.y = 0;
    }
    if (fish.position.y > ceiling) {
      fish.position.y = ceiling;
      if (fish.velocity.y > 0) fish.velocity.y = 0;
    }
  }

  private keepInWorld(position: Vec3): void {
    position.x = clamp(position.x, 0, this.world.width);
    position.y = clamp(position.y, 0, this.world.height);
    position.z = clamp(position.z, 0, this.world.depth);
  }
}
