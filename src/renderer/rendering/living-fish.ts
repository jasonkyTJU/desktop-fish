import * as THREE from 'three';
import { SPECIES_ART, type SpeciesArt } from './species-art';
import type { FishView } from './types';

export interface LivingFish {
  root: THREE.Group;
  turnRate: number;
  update(delta: number, fish: FishView): void;
  sampleTailZ(): number;
  setScale(scale: number): void;
  dispose(): void;
}

interface FishShape {
  positions: THREE.BufferAttribute;
  base: Float32Array;
  bodyRear: Float32Array;
  bodyEnvelope: Float32Array;
  tail: THREE.Group;
  tailFin: THREE.Mesh;
  tailPositions: THREE.BufferAttribute;
  tailBase: Float32Array;
  tailReach: Float32Array;
  tailRayPositions: THREE.BufferAttribute;
  tailRayBase: Float32Array;
  tailRayReach: Float32Array;
  lateralLines: THREE.BufferAttribute[];
  lateralBases: Float32Array[];
  pectoralFins: THREE.Group[];
  pectoralBaseZ: number[];
  pelvicFins: THREE.Group[];
  pelvicBaseZ: number[];
  dorsal: THREE.Mesh;
  dorsalAnchorX: number;
  dorsalPositions: THREE.BufferAttribute;
  dorsalBase: Float32Array;
  dorsalWeights: Float32Array;
  dorsalRayPositions: THREE.BufferAttribute;
  dorsalRayBase: Float32Array;
  dorsalRayWeights: Float32Array;
  anal: THREE.Mesh;
  analAnchorX: number;
  analPositions: THREE.BufferAttribute;
  analBase: Float32Array;
  analWeights: Float32Array;
  analRayPositions: THREE.BufferAttribute;
  analRayBase: Float32Array;
  analRayWeights: Float32Array;
  mouth: THREE.Group;
  mouthBaseScaleY: number;
  mouthBaseScaleZ: number;
  mouthOpenGain: number;
  gills: THREE.Object3D[];
  phase: number;
  glidePhase: number;
  swimFrequency: number;
  speed: number;
  turning: number;
  previousVx: number;
  previousVz: number;
}

interface SwimGait {
  frequency: number;
  speedGain: number;
  bodyWave: number;
  waveGain: number;
  tailSwing: number;
  tailGain: number;
  pectoralRate: number;
}

const eyeGeometry = new THREE.SphereGeometry(1, 24, 18);
const bodyCache = new Map<string, THREE.BufferGeometry>();
const textureCache = new Map<string, THREE.CanvasTexture>();
const materialCache = new Map<string, THREE.Material>();
const speciesTurnRate: Record<string, number> = {
  goldfish: 1.8, guppy: 3.2, neonTetra: 3.6, cardinalTetra: 3.2,
  redNoseTetra: 3.2, zebraDanio: 4.1, tigerBarb: 3.5, blackSkirtTetra: 2.4,
  molly: 2, platy: 2.3, swordtail: 3, betta: 1.7, default: 2.8,
};
const swimGaits: Record<string, SwimGait> = {
  goldfish: { frequency: 0.72, speedGain: 0.82, bodyWave: 0.044, waveGain: 0.046, tailSwing: 0.17, tailGain: 0.16, pectoralRate: 0.52 },
  guppy: { frequency: 0.94, speedGain: 1.02, bodyWave: 0.036, waveGain: 0.04, tailSwing: 0.18, tailGain: 0.17, pectoralRate: 0.6 },
  neonTetra: { frequency: 1.16, speedGain: 1.08, bodyWave: 0.029, waveGain: 0.035, tailSwing: 0.15, tailGain: 0.15, pectoralRate: 0.66 },
  cardinalTetra: { frequency: 1.1, speedGain: 1.04, bodyWave: 0.03, waveGain: 0.036, tailSwing: 0.15, tailGain: 0.15, pectoralRate: 0.64 },
  redNoseTetra: { frequency: 1.1, speedGain: 1.02, bodyWave: 0.03, waveGain: 0.036, tailSwing: 0.15, tailGain: 0.15, pectoralRate: 0.64 },
  zebraDanio: { frequency: 1.28, speedGain: 1.16, bodyWave: 0.028, waveGain: 0.034, tailSwing: 0.15, tailGain: 0.16, pectoralRate: 0.72 },
  tigerBarb: { frequency: 0.96, speedGain: 0.96, bodyWave: 0.036, waveGain: 0.04, tailSwing: 0.16, tailGain: 0.16, pectoralRate: 0.58 },
  blackSkirtTetra: { frequency: 0.78, speedGain: 0.78, bodyWave: 0.036, waveGain: 0.038, tailSwing: 0.13, tailGain: 0.12, pectoralRate: 0.48 },
  molly: { frequency: 0.72, speedGain: 0.72, bodyWave: 0.034, waveGain: 0.036, tailSwing: 0.13, tailGain: 0.12, pectoralRate: 0.48 },
  platy: { frequency: 0.8, speedGain: 0.78, bodyWave: 0.035, waveGain: 0.038, tailSwing: 0.14, tailGain: 0.13, pectoralRate: 0.52 },
  swordtail: { frequency: 1.02, speedGain: 1.0, bodyWave: 0.032, waveGain: 0.038, tailSwing: 0.18, tailGain: 0.16, pectoralRate: 0.6 },
  betta: { frequency: 0.52, speedGain: 0.52, bodyWave: 0.027, waveGain: 0.031, tailSwing: 0.12, tailGain: 0.1, pectoralRate: 0.38 },
  default: { frequency: 0.94, speedGain: 0.88, bodyWave: 0.034, waveGain: 0.038, tailSwing: 0.15, tailGain: 0.14, pectoralRate: 0.56 },
};

interface MouthProfile {
  radius: number;
  tube: number;
  xFactor: number;
  yOffset: number;
  tiltZ: number;
  aspectY: number;
  aspectZ: number;
  lipColor: string;
  openGain: number;
}

const mouthProfiles: Record<string, MouthProfile> = {
  goldfish: { radius: 0.056, tube: 0.013, xFactor: 0.87, yOffset: -0.042, tiltZ: 0.14, aspectY: 1.0, aspectZ: 1.06, lipColor: '#d9845b', openGain: 2.2 },
  betta: { radius: 0.046, tube: 0.009, xFactor: 0.86, yOffset: 0.018, tiltZ: -0.45, aspectY: 0.82, aspectZ: 1.28, lipColor: '#2c5c7a', openGain: 2.1 },
  guppy: { radius: 0.036, tube: 0.007, xFactor: 0.87, yOffset: 0.012, tiltZ: -0.36, aspectY: 0.8, aspectZ: 1.2, lipColor: '#8d9b98', openGain: 1.85 },
  molly: { radius: 0.042, tube: 0.009, xFactor: 0.87, yOffset: 0.01, tiltZ: -0.34, aspectY: 0.82, aspectZ: 1.24, lipColor: '#4c575c', openGain: 1.9 },
  platy: { radius: 0.039, tube: 0.008, xFactor: 0.87, yOffset: 0.008, tiltZ: -0.3, aspectY: 0.84, aspectZ: 1.18, lipColor: '#c86a48', openGain: 1.85 },
  swordtail: { radius: 0.039, tube: 0.008, xFactor: 0.87, yOffset: 0.01, tiltZ: -0.32, aspectY: 0.84, aspectZ: 1.2, lipColor: '#c45b42', openGain: 1.9 },
  neonTetra: { radius: 0.032, tube: 0.0065, xFactor: 0.875, yOffset: -0.018, tiltZ: -0.08, aspectY: 0.84, aspectZ: 1.12, lipColor: '#7a8e98', openGain: 1.75 },
  cardinalTetra: { radius: 0.033, tube: 0.0065, xFactor: 0.875, yOffset: -0.018, tiltZ: -0.08, aspectY: 0.84, aspectZ: 1.12, lipColor: '#788c94', openGain: 1.75 },
  redNoseTetra: { radius: 0.033, tube: 0.0065, xFactor: 0.875, yOffset: -0.02, tiltZ: -0.04, aspectY: 0.86, aspectZ: 1.1, lipColor: '#b94138', openGain: 1.75 },
  zebraDanio: { radius: 0.033, tube: 0.0065, xFactor: 0.875, yOffset: -0.006, tiltZ: -0.22, aspectY: 0.82, aspectZ: 1.15, lipColor: '#9d957d', openGain: 1.8 },
  tigerBarb: { radius: 0.04, tube: 0.0085, xFactor: 0.87, yOffset: -0.032, tiltZ: 0.12, aspectY: 0.9, aspectZ: 1.12, lipColor: '#b87643', openGain: 1.95 },
  blackSkirtTetra: { radius: 0.038, tube: 0.008, xFactor: 0.87, yOffset: -0.022, tiltZ: -0.1, aspectY: 0.88, aspectZ: 1.14, lipColor: '#6b7573', openGain: 1.85 },
  default: { radius: 0.04, tube: 0.008, xFactor: 0.87, yOffset: -0.02, tiltZ: 0, aspectY: 0.9, aspectZ: 1.1, lipColor: '#9c6a51', openGain: 1.9 },
};

function shared<T extends THREE.Material>(key: string, factory: () => T): T {
  if (!materialCache.has(key)) materialCache.set(key, factory());
  return materialCache.get(key) as T;
}

function textureFor(id: string, art: SpeciesArt): THREE.CanvasTexture {
  const cached = textureCache.get(id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // v=0 (y=0) and v=1 (y=1024) map to dorsal spine; y=256 & 768 are flanks; y=512 is belly.
  const gradient = ctx.createLinearGradient(0, 0, 0, 1024);
  gradient.addColorStop(0, art.accent);
  gradient.addColorStop(0.14, art.body);
  gradient.addColorStop(0.32, art.body);
  gradient.addColorStop(0.5, art.belly);
  gradient.addColorStop(0.68, art.body);
  gradient.addColorStop(0.86, art.body);
  gradient.addColorStop(1, art.accent);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2048, 1024);

  // Soft dorsal shadow & pearlescent belly highlight for 3D volume.
  const dorsalShade = ctx.createLinearGradient(0, 0, 0, 1024);
  dorsalShade.addColorStop(0, 'rgba(12, 26, 30, 0.24)');
  dorsalShade.addColorStop(0.18, 'rgba(12, 26, 30, 0)');
  dorsalShade.addColorStop(0.42, 'rgba(255, 255, 255, 0.14)');
  dorsalShade.addColorStop(0.5, 'rgba(255, 255, 255, 0.24)');
  dorsalShade.addColorStop(0.58, 'rgba(255, 255, 255, 0.14)');
  dorsalShade.addColorStop(0.82, 'rgba(12, 26, 30, 0)');
  dorsalShade.addColorStop(1, 'rgba(12, 26, 30, 0.24)');
  ctx.fillStyle = dorsalShade;
  ctx.fillRect(0, 0, 2048, 1024);

  for (const centerY of [256, 768]) {
    const flankSheen = ctx.createRadialGradient(1120, centerY, 30, 1024, centerY, 680);
    flankSheen.addColorStop(0, 'rgba(255,255,255,0.26)');
    flankSheen.addColorStop(0.45, 'rgba(255,255,255,0.08)');
    flankSheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = flankSheen;
    ctx.fillRect(0, 0, 2048, 1024);
  }

  if (art.pattern === 'horizontal') {
    const lines = id === 'zebraDanio' ? 4 : 1;
    for (const sideY of [240, 784]) {
      for (let i = 0; i < lines; i += 1) {
        const y = sideY + (lines === 1 ? 0 : (i - 1.5) * 34);
        const h = lines === 1 ? 46 : 16;
        const stripe = ctx.createLinearGradient(0, y - h, 0, y + h);
        stripe.addColorStop(0, 'transparent');
        stripe.addColorStop(0.3, art.accent);
        stripe.addColorStop(0.7, art.accent);
        stripe.addColorStop(1, 'transparent');
        ctx.globalAlpha = lines === 1 ? 0.85 : 0.72;
        ctx.fillStyle = stripe;
        ctx.fillRect(0, y - h, 2048, h * 2);
      }
    }
    if (id === 'neonTetra' || id === 'cardinalTetra') {
      const startX = id === 'cardinalTetra' ? 0 : 120;
      const redStart = id === 'cardinalTetra' ? 180 : 50;
      const redEnd = id === 'cardinalTetra' ? 1680 : 1080;
      const redGrad = ctx.createLinearGradient(redStart, 0, redEnd, 0);
      redGrad.addColorStop(0, '#ea3f44');
      redGrad.addColorStop(0.75, '#f05248');
      redGrad.addColorStop(1, 'transparent');
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = redGrad;
      ctx.fillRect(startX, 340, redEnd - startX, 344);
    }
  } else if (art.pattern === 'vertical') {
    ctx.globalAlpha = 0.78;
    [420, 760, 1100, 1460].forEach((x, index) => {
      const barWidth = index === 0 ? 78 : 54;
      for (const sideY of [256, 768]) {
        const grad = ctx.createRadialGradient(x, sideY, 10, x, sideY, 210);
        grad.addColorStop(0, art.accent);
        grad.addColorStop(0.65, art.accent);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(x, sideY, barWidth * 0.62, 185, index % 2 === 0 ? 0.08 : -0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  } else if (art.pattern === 'nose') {
    // Rummy-nose: soft crimson blush on the snout (high u) & crisp tail stripes (low u).
    const noseGrad = ctx.createLinearGradient(1520, 0, 2048, 0);
    noseGrad.addColorStop(0, 'transparent');
    noseGrad.addColorStop(0.35, art.accent);
    noseGrad.addColorStop(1, '#cf2e26');
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = noseGrad;
    ctx.fillRect(1520, 90, 528, 844);
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = '#202b2d';
    ctx.fillRect(0, 140, 160, 744);
  } else if (art.pattern === 'gradient' || art.pattern === 'tail') {
    const wash = ctx.createLinearGradient(0, 0, 2048, 0);
    wash.addColorStop(0, art.accent);
    wash.addColorStop(0.55, 'transparent');
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 2048, 1024);
    if (id === 'guppy') {
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < 18; i += 1) {
        const sx = 120 + (i * 47) % 620;
        const sy = 190 + (i * 173) % 640;
        ctx.fillStyle = i % 2 === 0 ? art.fin : '#4ce6e0';
        ctx.beginPath();
        ctx.arc(sx, sy, 10 + (i % 3) * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Gill operculum subtle shadow near head (u ~ 0.72 -> x ~ 1480)
  for (const sideY of [256, 768]) {
    const gillShade = ctx.createRadialGradient(1480, sideY, 10, 1480, sideY, 160);
    gillShade.addColorStop(0, 'rgba(20, 35, 40, 0.18)');
    gillShade.addColorStop(1, 'transparent');
    ctx.globalAlpha = 1;
    ctx.fillStyle = gillShade;
    ctx.fillRect(1300, sideY - 160, 320, 320);
  }

  let seed = 417;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 24; y < 1000; y += 30) {
    for (let x = (Math.floor(y / 30) % 2) * 20; x < 1620; x += 40) {
      const variation = rand();
      const scaleWidth = 17 + rand() * 4;
      const scaleHeight = 10 + rand() * 3;
      ctx.globalAlpha = 0.07 + variation * 0.09;
      ctx.strokeStyle = variation > 0.45 ? '#ffffff' : '#1e423e';
      ctx.lineWidth = 1 + rand() * 0.55;
      ctx.beginPath();
      ctx.ellipse(x, y, scaleWidth, scaleHeight, 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
      if (variation > 0.78) {
        ctx.globalAlpha = 0.14;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(x - 4, y - 2, 2.6, 1.3, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 12;
  textureCache.set(id, texture);
  return texture;
}

function bodyDimensions(id: string, art: SpeciesArt): { length: number; height: number; thickness: number } {
  return {
    length: id === 'goldfish' ? 1.04 : art.shape === 'slender' ? 1.44 : art.shape === 'round' ? 1.1 : 1.24,
    height: id === 'goldfish' ? 0.66 : art.shape === 'deep' ? 0.65 : art.shape === 'flowing' ? 0.49 : 0.41,
    thickness: id === 'goldfish' ? 0.29 : art.shape === 'deep' ? 0.25 : art.shape === 'slender' ? 0.19 : 0.23,
  };
}

function bodyProfileAt(id: string, art: SpeciesArt, x: number): number {
  const { length } = bodyDimensions(id, art);
  const t = THREE.MathUtils.clamp((x + length) / (length * 1.9), 0, 1);
  const tailGrowth = 0.38 + 0.62 * THREE.MathUtils.smoothstep(t, 0.02, 0.28);
  const headTaper = 1 - THREE.MathUtils.smoothstep(t, 0.74, 0.99) * 0.42;
  const roundedBody = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.5);
  const noseTip = 0.12 * THREE.MathUtils.smoothstep(t, 0.93, 1);
  return Math.max(roundedBody * tailGrowth * headTaper, noseTip);
}

function bodySurfaceAt(id: string, art: SpeciesArt, x: number): { top: number; bottom: number; sideZ: number } {
  const { length, height, thickness } = bodyDimensions(id, art);
  const t = THREE.MathUtils.clamp((x + length) / (length * 1.9), 0, 1);
  const profile = bodyProfileAt(id, art, x);
  const head = THREE.MathUtils.smoothstep(t, 0.72, 1);
  const bellyFullness = Math.sin(Math.PI * t) * 0.035;
  const sectionHeight = height * profile * (1 - head * 0.12);
  return {
    top: sectionHeight - bellyFullness,
    bottom: -sectionHeight - bellyFullness,
    sideZ: thickness * profile,
  };
}

function bodyGeometry(id: string, art: SpeciesArt): THREE.BufferGeometry {
  const cached = bodyCache.get(id);
  if (cached) return cached;
  const rings = 36;
  const sides = 28;
  const { length, height, thickness } = bodyDimensions(id, art);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const x = THREE.MathUtils.lerp(-length, length * 0.9, t);
    const profile = bodyProfileAt(id, art, x);
    const head = THREE.MathUtils.smoothstep(t, 0.72, 1);
    for (let side = 0; side <= sides; side += 1) {
      const angle = side / sides * Math.PI * 2;
      const bellyFullness = Math.sin(Math.PI * t) * 0.035;
      positions.push(x, Math.cos(angle) * height * profile * (1 - head * 0.12) - bellyFullness, Math.sin(angle) * thickness * profile);
      uvs.push(t, side / sides);
      if (ring < rings && side < sides) {
        const a = ring * (sides + 1) + side;
        const b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  // Close head and tail with smooth triangle fans, avoiding open ends.
  const rearCenter = positions.length / 3;
  positions.push(-length, 0, 0);
  uvs.push(0, 0.5);
  const frontCenter = positions.length / 3;
  positions.push(length * 0.9, 0, 0);
  uvs.push(1, 0.5);
  for (let side = 0; side < sides; side += 1) {
    indices.push(rearCenter, side + 1, side);
    const a = rings * (sides + 1) + side;
    indices.push(frontCenter, a, a + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  bodyCache.set(id, geometry);
  return geometry;
}

function finGeometry(points: [number, number][], bodyColor: string, finColor: string): THREE.BufferGeometry {
  const controls = points.map(([x, y]) => new THREE.Vector2(x, y));
  const curve = new THREE.SplineCurve(controls);
  const shape = new THREE.Shape();
  shape.setFromPoints(curve.getPoints(Math.max(24, points.length * 4)));
  const geometry = new THREE.ShapeGeometry(shape, 12);
  const nonIndexed = geometry.toNonIndexed();
  let triangles = Array.from(nonIndexed.getAttribute('position').array);
  nonIndexed.dispose();
  const first = points[0] ?? [0, 0];
  const last = points[points.length - 1] ?? [0, 0];
  const baseColor = new THREE.Color(bodyColor);
  const outerColor = new THREE.Color(finColor);
  const color = new THREE.Color();
  const baseDx = last[0] - first[0];
  const baseDy = last[1] - first[1];
  const baseLengthSq = baseDx * baseDx + baseDy * baseDy;
  for (let level = 0; level < 1; level += 1) {
    const refined: number[] = [];
    const midpoint = (a: number[], b: number[]): number[] => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, 0];
    for (let i = 0; i < triangles.length; i += 9) {
      const a = triangles.slice(i, i + 3);
      const b = triangles.slice(i + 3, i + 6);
      const c = triangles.slice(i + 6, i + 9);
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      refined.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca);
    }
    triangles = refined;
  }
  const positions = new Float32Array(triangles.length);
  const colors: number[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const x = triangles[i]!;
    const y = triangles[i + 1]!;
    const radius = Math.hypot(x, y);
    const centerDome = Math.exp(-radius * 1.7) * 0.035;
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = centerDome + Math.sin(x * 3.2 + y * 2.4) * 0.014 + Math.sin(y * 7 - x * 2) * 0.006;
    const baseT = baseLengthSq > 1e-8
      ? THREE.MathUtils.clamp(((x - first[0]) * baseDx + (y - first[1]) * baseDy) / baseLengthSq, 0, 1)
      : 0;
    const baseDistance = Math.hypot(x - (first[0] + baseDx * baseT), y - (first[1] + baseDy * baseT));
    const finMix = THREE.MathUtils.smoothstep(baseDistance, 0.025, 0.18);
    color.lerpColors(baseColor, outerColor, finMix);
    const edgeLight = THREE.MathUtils.smoothstep(radius, 0.08, 0.95);
    const tint = 0.94 + edgeLight * 0.12;
    colors.push(color.r * tint, color.g * tint, color.b * tint);
  }
  geometry.dispose();
  const refinedGeometry = new THREE.BufferGeometry();
  refinedGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  refinedGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  refinedGeometry.computeVertexNormals();
  return refinedGeometry;
}

function finRays(points: [number, number][], color: string): THREE.LineSegments {
  const positions: number[] = [];
  const [rootX = 0, rootY = 0] = points[0] ?? [0, 0];
  const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
  for (let i = 1; i <= 18; i += 1) {
    const point = curve.getPoint(i / 20);
    const dome = Math.exp(-Math.hypot(point.x, point.y) * 1.7) * 0.035;
    positions.push(rootX, rootY, 0.045, point.x, point.y, dome + 0.018);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, shared(`fin-rays-${color}`, () => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3 })));
}

function finRaysAcross(points: [number, number][], color: string): THREE.LineSegments {
  const first = points[0] ?? [0, 0];
  const last = points[points.length - 1] ?? [0, 0];
  const upperCurve = new THREE.SplineCurve(points.slice(1, -1).map(([x, y]) => new THREE.Vector2(x, y)));
  const positions: number[] = [];
  for (let index = 0; index <= 16; index += 1) {
    const t = index / 16;
    const rootX = THREE.MathUtils.lerp(first[0], last[0], t);
    const rootY = THREE.MathUtils.lerp(first[1], last[1], t);
    const edge = upperCurve.getPoint(t);
    positions.push(rootX, rootY, 0.038, edge.x, edge.y, 0.026);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, shared(`fin-rays-across-${color}`, () => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.24 })));
}

function tailOutline(id: string, length: number, height: number): [number, number][] {
  if (id === 'betta') {
    return [[0, 0], [-length * 0.12, height * 0.18], [-length * 0.48, height * 0.74], [-length * 0.86, height], [-length, height * 0.86], [-length * 0.94, height * 0.45], [-length * 0.88, 0], [-length * 0.94, -height * 0.45], [-length, -height * 0.86], [-length * 0.86, -height], [-length * 0.48, -height * 0.74], [-length * 0.12, -height * 0.18]];
  }
  if (id === 'goldfish') {
    return [[0, 0], [-length * 0.12, height * 0.12], [-length * 0.5, height * 0.72], [-length * 0.84, height], [-length, height * 0.78], [-length * 0.78, height * 0.2], [-length * 0.56, 0], [-length * 0.78, -height * 0.2], [-length, -height * 0.78], [-length * 0.84, -height], [-length * 0.5, -height * 0.72], [-length * 0.12, -height * 0.12]];
  }
  if (id === 'guppy') {
    return [[0, 0], [-length * 0.16, height * 0.1], [-length * 0.52, height * 0.6], [-length * 0.92, height], [-length, height * 0.72], [-length * 0.9, 0], [-length, -height * 0.72], [-length * 0.92, -height], [-length * 0.52, -height * 0.6], [-length * 0.16, -height * 0.1]];
  }
  if (id === 'swordtail') {
    return [[0, 0], [-length * 0.18, height * 0.12], [-length * 0.56, height * 0.7], [-length * 0.94, height * 0.9], [-length * 0.76, height * 0.12], [-length * 1.48, -height * 0.1], [-length * 0.72, -height * 0.24], [-length * 0.94, -height * 0.9], [-length * 0.56, -height * 0.7], [-length * 0.18, -height * 0.12]];
  }
  return [[0, 0], [-length * 0.2, height * 0.12], [-length * 0.95, height * 0.82], [-length * 0.78, height * 0.16], [-length * 0.48, 0], [-length * 0.78, -height * 0.16], [-length * 0.95, -height * 0.82], [-length * 0.2, -height * 0.12]];
}

function eye(side: number, x: number, y: number, z: number): THREE.Group {
  const group = new THREE.Group();
  const iris = new THREE.Mesh(eyeGeometry, shared('iris-ring', () => new THREE.MeshPhysicalMaterial({
    color: '#d8c593', metalness: 0.35, roughness: 0.22, clearcoat: 0.85,
  })));
  iris.scale.set(0.082, 0.084, 0.048);
  const pupil = new THREE.Mesh(eyeGeometry, shared('pupil', () => new THREE.MeshPhysicalMaterial({
    color: '#061214', roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.05,
  })));
  pupil.scale.set(0.054, 0.058, 0.024);
  pupil.position.z = side * 0.036;
  const glint = new THREE.Mesh(eyeGeometry, shared('glint', () => new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  glint.scale.setScalar(0.015);
  glint.position.set(0.018, 0.022, side * 0.055);
  const glintSmall = new THREE.Mesh(eyeGeometry, shared('glint', () => new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  glintSmall.scale.setScalar(0.007);
  glintSmall.position.set(-0.014, -0.014, side * 0.054);
  group.add(iris, pupil, glint, glintSmall);
  group.position.set(x, y, z);
  return group;
}

export function createLivingFish(id: string): LivingFish {
  const art = SPECIES_ART[id] ?? SPECIES_ART.guppy!;
  const gait = swimGaits[id] ?? swimGaits.default!;
  const root = new THREE.Group();
  // The cached geometry is only a template: every fish needs private vertices
  // because its swimming wave is deformed independently each frame.
  const iridescence = id === 'neonTetra' || id === 'cardinalTetra' || id === 'guppy' || id === 'betta' ? 0.42 : 0.22;
  const body = new THREE.Mesh(bodyGeometry(id, art).clone(), new THREE.MeshPhysicalMaterial({
    map: textureFor(id, art), roughness: 0.28, metalness: 0.06,
    clearcoat: 0.72, clearcoatRoughness: 0.22,
    iridescence, iridescenceIOR: 1.32,
  }));
  root.add(body);
  // Fine lateral line gives the flank a recognizable biological landmark.
  const { length: bodyLength, height: bodyHeight, thickness: bodyThickness } = bodyDimensions(id, art);
  const lateralLines: THREE.BufferAttribute[] = [];
  const lateralBases: Float32Array[] = [];
  for (const side of [-1, 1]) {
    const lateralPositions: number[] = [];
    for (let index = 0; index < 24; index += 1) {
      const t = index / 23;
      const x = THREE.MathUtils.lerp(-bodyLength * 0.86, bodyLength * 0.82, t);
      const longitudinal = THREE.MathUtils.clamp((x + bodyLength) / (bodyLength * 1.9), 0, 1);
      const profile = Math.pow(Math.sin(Math.PI * Math.pow(longitudinal, 0.82)), 0.52);
      lateralPositions.push(x, 0.015, side * bodyThickness * profile * 1.015);
    }
    const lateralGeometry = new THREE.BufferGeometry();
    lateralGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lateralPositions, 3));
    const line = new THREE.Line(lateralGeometry, shared('lateral-line', () => new THREE.LineBasicMaterial({ color: '#b5c5a5', transparent: true, opacity: 0.36 })));
    root.add(line);
    lateralLines.push(lateralGeometry.getAttribute('position') as THREE.BufferAttribute);
    lateralBases.push(new Float32Array(lateralPositions));
  }
  // Keep fins opaque with sheen & iridescence so overlapping membranes stay crisp and silky.
  const finMaterial = shared(`fin-${art.fin}-${art.accent}`, () => new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: 0.3, side: THREE.DoubleSide,
    transparent: false, depthWrite: true, metalness: 0.02,
    clearcoat: 0.68, clearcoatRoughness: 0.2,
    sheen: 0.42, sheenColor: art.accent, sheenRoughness: 0.45,
    iridescence: 0.24, iridescenceIOR: 1.3,
  }));
  const tail = new THREE.Group();
  tail.position.x = -bodyLength + 0.08;
  const tailLength = id === 'betta' ? 1.08 : id === 'goldfish' ? 1.02 : id === 'guppy' ? 0.92 : 0.68;
  const tailHeight = id === 'betta' ? 0.52 : id === 'goldfish' ? 0.48 : id === 'guppy' ? 0.44 : 0.33;
  const tailPoints = tailOutline(id, tailLength, tailHeight);
  const tailFin = new THREE.Mesh(finGeometry(tailPoints, art.body, art.fin), finMaterial);
  tailFin.material.side = THREE.DoubleSide;
  const tailRays = finRays(tailPoints, art.body);
  tail.add(tailFin, tailRays);
  root.add(tail);

  const dorsalHeight = id === 'betta' ? 0.62 : id === 'blackSkirtTetra' ? 0.52 : id === 'goldfish' ? 0.4 : id === 'guppy' ? 0.38 : 0.3;
  const dorsalStart = id === 'betta' ? -0.82 : id === 'guppy' ? -0.62 : id === 'goldfish' ? -0.52 : -0.42;
  const dorsalEnd = id === 'goldfish' ? 0.38 : 0.32;
  const dorsalAnchorX = (dorsalStart + dorsalEnd) * 0.5;
  const dorsalAnchorY = bodySurfaceAt(id, art, dorsalAnchorX).top;
  const dorsalPeakX = id === 'betta' ? -0.28 : id === 'guppy' ? -0.22 : id === 'goldfish' ? -0.04 : 0.04;
  const dorsalTrailX = id === 'betta' ? -0.58 : id === 'guppy' ? -0.44 : -0.2;
  const dorsalPoints: [number, number][] = [
    [dorsalStart - dorsalAnchorX, bodySurfaceAt(id, art, dorsalStart).top - dorsalAnchorY],
    [dorsalTrailX - dorsalAnchorX, bodySurfaceAt(id, art, dorsalTrailX).top + dorsalHeight * (id === 'betta' || id === 'guppy' ? 0.92 : 0.62) - dorsalAnchorY],
    [dorsalPeakX - dorsalAnchorX, bodySurfaceAt(id, art, dorsalPeakX).top + dorsalHeight - dorsalAnchorY],
    [dorsalEnd - dorsalAnchorX, bodySurfaceAt(id, art, dorsalEnd).top - dorsalAnchorY],
  ];
  const dorsal = new THREE.Mesh(finGeometry(dorsalPoints, art.body, art.fin), finMaterial);
  dorsal.position.set(dorsalAnchorX, dorsalAnchorY - 0.075, 0);
  const dorsalRays = finRaysAcross(dorsalPoints, art.body);
  dorsalRays.position.copy(dorsal.position);
  root.add(dorsal, dorsalRays);

  // Anal fin sits further back toward the caudal peduncle and is smaller/shorter than the dorsal fin
  // (except species like betta and black skirt tetra that naturally have broad curtain-like anal fins).
  const analHeight = id === 'betta' ? 0.52 : id === 'blackSkirtTetra' ? 0.44 : id === 'goldfish' ? 0.22 : id === 'guppy' ? 0.17 : 0.19;
  const analStart = Math.max(-bodyLength * 0.84, id === 'betta' ? -0.88 : id === 'blackSkirtTetra' ? -0.78 : -0.74);
  const analEnd = id === 'betta' ? 0.18 : id === 'blackSkirtTetra' ? 0.16 : -0.14;
  const analAnchorX = (analStart + analEnd) * 0.5;
  const analAnchorY = bodySurfaceAt(id, art, analAnchorX).bottom;
  const analFrontX = THREE.MathUtils.lerp(analStart, analEnd, 0.66);
  const analBackX = THREE.MathUtils.lerp(analStart, analEnd, 0.28);
  const analPoints: [number, number][] = [
    [analStart - analAnchorX, bodySurfaceAt(id, art, analStart).bottom - analAnchorY],
    [analBackX - analAnchorX, bodySurfaceAt(id, art, analBackX).bottom - analHeight * (id === 'betta' || id === 'blackSkirtTetra' ? 0.95 : 0.62) - analAnchorY],
    [analFrontX - analAnchorX, bodySurfaceAt(id, art, analFrontX).bottom - analHeight - analAnchorY],
    [analEnd - analAnchorX, bodySurfaceAt(id, art, analEnd).bottom - analAnchorY],
  ];
  const anal = new THREE.Mesh(finGeometry(analPoints, art.body, art.fin), finMaterial);
  anal.position.set(analAnchorX, analAnchorY + 0.075, 0);
  const analRays = finRaysAcross(analPoints, art.body);
  analRays.position.copy(anal.position);
  root.add(anal, analRays);

  const pelvicFins: THREE.Group[] = [];
  const pelvicBaseZ: number[] = [];
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    const rootX = 0.2;
    const surface = bodySurfaceAt(id, art, rootX);
    const baseZ = side * (surface.sideZ - 0.115);
    const points: [number, number][] = [[0, 0], [-0.1, -0.2], [-0.3, -0.14], [-0.17, 0.025]];
    fin.add(new THREE.Mesh(finGeometry(points, art.body, art.fin), finMaterial), finRays(points, art.body));
    fin.position.set(rootX, surface.bottom + 0.07, baseZ);
    fin.scale.z = side;
    fin.rotation.x = side * -0.35;
    root.add(fin);
    pelvicFins.push(fin);
    pelvicBaseZ.push(baseZ);
  }

  const pectoralFins: THREE.Group[] = [];
  const pectoralBaseZ: number[] = [];
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    const rootX = 0.54;
    const surface = bodySurfaceAt(id, art, rootX);
    const baseZ = side * (surface.sideZ - 0.115);
    const points: [number, number][] = [[0, 0], [-0.28, -0.24], [-0.42, -0.1], [-0.13, 0.055]];
    fin.add(new THREE.Mesh(finGeometry(points, art.body, art.fin), finMaterial), finRays(points, art.body));
    fin.position.set(rootX, 0.015, baseZ);
    fin.scale.z = side;
    fin.rotation.x = side * -0.38;
    root.add(fin);
    pectoralFins.push(fin);
    pectoralBaseZ.push(baseZ);
  }
  const headX = bodyLength * 0.62;
  const headT = THREE.MathUtils.clamp((headX + bodyLength) / (bodyLength * 1.9), 0, 1);
  const headProfile = Math.pow(Math.sin(Math.PI * Math.pow(headT, 0.82)), 0.52)
    * (0.5 + 0.5 * THREE.MathUtils.smoothstep(headT, 0.02, 0.24))
    * (1 - THREE.MathUtils.smoothstep(headT, 0.76, 0.99) * 0.38);
  for (const side of [-1, 1]) {
    root.add(eye(side, headX, bodyHeight * headProfile * 0.25, side * bodyThickness * headProfile * 0.88));
  }
  const gills: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    for (const layer of [0, 1]) {
      const points: number[] = [];
      for (let index = 0; index <= 24; index += 1) {
        const t = index / 24;
        const y = bodyHeight * (0.4 - t * 0.82) + layer * 0.035;
        const x = bodyLength * (0.47 - Math.sin(t * Math.PI) * 0.1) - layer * 0.045;
        const surface = bodySurfaceAt(id, art, x);
        const z = side * (surface.sideZ * (1.005 + layer * 0.012));
        points.push(x, y, z);
      }
      const gillGeometry = new THREE.BufferGeometry();
      gillGeometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      const gill = new THREE.Line(gillGeometry, shared(`gill-line-${layer}`, () => new THREE.LineBasicMaterial({
        color: layer === 0 ? '#334945' : '#d1d9bd', transparent: true, opacity: layer === 0 ? 0.34 : 0.2,
      })));
      root.add(gill);
      gills.push(gill);
    }
  }
  const mouthProfile = mouthProfiles[id] ?? mouthProfiles.default!;
  const mouth = new THREE.Group();
  const lips = new THREE.Mesh(
    new THREE.TorusGeometry(mouthProfile.radius, mouthProfile.tube, 8, 24),
    shared(`lips-${mouthProfile.lipColor}`, () => new THREE.MeshStandardMaterial({ color: mouthProfile.lipColor, roughness: 0.68 })),
  );
  lips.rotation.y = Math.PI / 2;
  const cavity = new THREE.Mesh(
    new THREE.CircleGeometry(mouthProfile.radius * 0.86, 20),
    shared('mouth-cavity', () => new THREE.MeshBasicMaterial({ color: '#3b211c', side: THREE.DoubleSide })),
  );
  cavity.rotation.y = Math.PI / 2;
  cavity.position.x = -mouthProfile.tube;
  mouth.add(lips, cavity);
  mouth.position.set(bodyLength * mouthProfile.xFactor, mouthProfile.yOffset, 0);
  mouth.rotation.z = mouthProfile.tiltZ;
  mouth.scale.set(1, mouthProfile.aspectY, mouthProfile.aspectZ);
  root.add(mouth);

  const bodyAttr = body.geometry.getAttribute('position') as THREE.BufferAttribute;
  const bodyBase = new Float32Array(bodyAttr.array);
  const bodyRear = new Float32Array(bodyAttr.count);
  const bodyEnvelope = new Float32Array(bodyAttr.count);
  for (let i = 0; i < bodyAttr.count; i += 1) {
    const rear = THREE.MathUtils.clamp((1.25 - bodyBase[i * 3]!) / 2.5, 0, 1);
    bodyRear[i] = rear;
    bodyEnvelope[i] = 0.04 + Math.pow(rear, 1.55) * 1.55;
  }

  const tailAttr = tailFin.geometry.getAttribute('position') as THREE.BufferAttribute;
  const tailBase = new Float32Array(tailAttr.array);
  const tailReach = new Float32Array(tailAttr.count);
  for (let i = 0; i < tailAttr.count; i += 1) {
    tailReach[i] = THREE.MathUtils.clamp(-tailBase[i * 3]! / 0.95, 0, 1);
  }
  const tailRayAttr = tailRays.geometry.getAttribute('position') as THREE.BufferAttribute;
  const tailRayBase = new Float32Array(tailRayAttr.array);
  const tailRayReach = new Float32Array(tailRayAttr.count);
  for (let i = 0; i < tailRayAttr.count; i += 1) {
    tailRayReach[i] = THREE.MathUtils.clamp(-tailRayBase[i * 3]! / 0.95, 0, 1);
  }

  const dorsalAttr = dorsal.geometry.getAttribute('position') as THREE.BufferAttribute;
  const dorsalBase = new Float32Array(dorsalAttr.array);
  const dorsalWeights = new Float32Array(dorsalAttr.count);
  const dorsalScale = Math.max(dorsalHeight, 0.25);
  for (let i = 0; i < dorsalAttr.count; i += 1) {
    dorsalWeights[i] = THREE.MathUtils.clamp(dorsalBase[i * 3 + 1]! / dorsalScale, 0, 1);
  }
  const dorsalRayAttr = dorsalRays.geometry.getAttribute('position') as THREE.BufferAttribute;
  const dorsalRayBase = new Float32Array(dorsalRayAttr.array);
  const dorsalRayWeights = new Float32Array(dorsalRayAttr.count);
  for (let i = 0; i < dorsalRayAttr.count; i += 1) {
    dorsalRayWeights[i] = THREE.MathUtils.clamp(dorsalRayBase[i * 3 + 1]! / dorsalScale, 0, 1);
  }

  const analAttr = anal.geometry.getAttribute('position') as THREE.BufferAttribute;
  const analBase = new Float32Array(analAttr.array);
  const analWeights = new Float32Array(analAttr.count);
  const analScale = Math.max(analHeight, 0.2);
  for (let i = 0; i < analAttr.count; i += 1) {
    analWeights[i] = THREE.MathUtils.clamp(-analBase[i * 3 + 1]! / analScale, 0, 1);
  }
  const analRayAttr = analRays.geometry.getAttribute('position') as THREE.BufferAttribute;
  const analRayBase = new Float32Array(analRayAttr.array);
  const analRayWeights = new Float32Array(analRayAttr.count);
  for (let i = 0; i < analRayAttr.count; i += 1) {
    analRayWeights[i] = THREE.MathUtils.clamp(-analRayBase[i * 3 + 1]! / analScale, 0, 1);
  }

  const shape: FishShape = {
    positions: bodyAttr,
    base: bodyBase,
    tailRayPositions: tailRayAttr,
    tailRayBase,
    tailRayReach,
    bodyRear,
    bodyEnvelope,
    tail,
    tailFin,
    tailPositions: tailAttr,
    tailBase,
    tailReach,
    lateralLines,
    lateralBases,
    pectoralFins,
    pectoralBaseZ,
    pelvicFins,
    pelvicBaseZ,
    dorsal,
    dorsalAnchorX,
    dorsalPositions: dorsalAttr,
    dorsalBase,
    dorsalWeights,
    dorsalRayPositions: dorsalRayAttr,
    dorsalRayBase,
    dorsalRayWeights,
    anal,
    analAnchorX,
    analPositions: analAttr,
    analBase,
    analWeights,
    analRayPositions: analRayAttr,
    analRayBase,
    analRayWeights,
    mouth,
    mouthBaseScaleY: mouthProfile.aspectY,
    mouthBaseScaleZ: mouthProfile.aspectZ,
    mouthOpenGain: mouthProfile.openGain,
    gills,
    phase: Math.random() * Math.PI * 2,
    glidePhase: Math.random() * Math.PI * 2,
    swimFrequency: gait.frequency,
    speed: 0.5,
    turning: 0,
    previousVx: 1,
    previousVz: 0,
  };

  return {
    root,
    turnRate: speciesTurnRate[id] ?? speciesTurnRate.default!,
    update(delta, fish) {
      if (delta <= 0) return;
      const dt = Math.min(delta, 0.05);
      shape.speed = THREE.MathUtils.lerp(shape.speed, fish.speed, 1 - Math.exp(-dt * 2.4));
      const speedReference = shape.speed > 14 ? 55 : 6.2;
      const speedFactor = THREE.MathUtils.clamp(shape.speed / speedReference, 0.15, 1.25);
      const targetFrequency = gait.frequency + speedFactor * gait.speedGain + (fish.state === 'SEEK' ? 0.28 : 0);
      shape.swimFrequency = THREE.MathUtils.damp(shape.swimFrequency, targetFrequency, 2.6, dt);
      shape.phase += dt * shape.swimFrequency * Math.PI * 2;
      shape.glidePhase += dt * 0.9;
      const glideMod = fish.state === 'SEEK' ? 1 : 0.85 + 0.15 * Math.sin(shape.glidePhase);
      const currentSpeed = Math.hypot(fish.velocity.x, fish.velocity.z);
      const previousSpeed = Math.hypot(shape.previousVx, shape.previousVz);
      let turn = 0;
      if (currentSpeed > 0.05 && previousSpeed > 0.05) {
        const cross = shape.previousVx * fish.velocity.z - shape.previousVz * fish.velocity.x;
        const dot = shape.previousVx * fish.velocity.x + shape.previousVz * fish.velocity.z;
        const angularSpeed = -Math.atan2(cross, dot) / Math.max(dt, 1 / 120);
        turn = THREE.MathUtils.clamp(angularSpeed / (speciesTurnRate[id] ?? speciesTurnRate.default!), -1, 1);
      }
      shape.turning = THREE.MathUtils.damp(shape.turning, turn, 2.8, dt);
      const amplitude = (gait.bodyWave + speedFactor * gait.waveGain) * glideMod * (1 + Math.abs(shape.turning) * 0.22);
      const turnCurve = shape.turning * 0.22;
      const bodyBendAt = (x: number): number => {
        const rear = THREE.MathUtils.clamp((1.25 - x) / 2.5, 0, 1);
        const envelope = 0.04 + Math.pow(rear, 1.55) * 1.55;
        return Math.sin(shape.phase - rear * 4.35) * amplitude * envelope + turnCurve * rear * rear;
      };
      shape.previousVx = fish.velocity.x;
      shape.previousVz = fish.velocity.z;
      for (let index = 0; index < shape.positions.count; index += 1) {
        const offset = index * 3;
        const rear = shape.bodyRear[index]!;
        const envelope = shape.bodyEnvelope[index]!;
        const wave = Math.sin(shape.phase - rear * 4.35);
        shape.positions.array[offset + 2] = shape.base[offset + 2]! + wave * amplitude * envelope + turnCurve * rear * rear;
        shape.positions.array[offset + 1] = shape.base[offset + 1]! + Math.sin(shape.phase * 0.5 - rear * 2.2) * amplitude * 0.07 * rear;
      }
      shape.positions.needsUpdate = true;
      shape.lateralLines.forEach((line, lineIndex) => {
        const base = shape.lateralBases[lineIndex]!;
        for (let index = 0; index < line.count; index += 1) {
          const offset = index * 3;
          const x = base[offset]!;
          line.array[offset + 2] = base[offset + 2]! + bodyBendAt(x);
        }
        line.needsUpdate = true;
      });
      const tailBeat = Math.sin(shape.phase - 1.35);
      const turnPower = Math.abs(shape.turning);
      shape.tail.position.z = bodyBendAt(shape.tail.position.x);
      shape.tail.rotation.y = tailBeat * (gait.tailSwing + speedFactor * gait.tailGain) * glideMod * (1 + turnPower * 0.42) + shape.turning * 0.16;
      shape.tail.rotation.z = Math.sin(shape.phase * 0.43) * 0.018;
      for (let index = 0; index < shape.tailPositions.count; index += 1) {
        const offset = index * 3;
        const reach = shape.tailReach[index]!;
        shape.tailPositions.array[offset + 2] = shape.tailBase[offset + 2]! + Math.sin(shape.phase - 1.35 - reach * 1.45) * amplitude * reach * 0.85 + shape.turning * reach * 0.05;
      }
      shape.tailPositions.needsUpdate = true;
      for (let index = 0; index < shape.tailRayPositions.count; index += 1) {
        const offset = index * 3;
        const reach = shape.tailRayReach[index]!;
        shape.tailRayPositions.array[offset + 2] = shape.tailRayBase[offset + 2]! + Math.sin(shape.phase - 1.35 - reach * 1.45) * amplitude * reach * 0.85 + shape.turning * reach * 0.05;
      }
      shape.tailRayPositions.needsUpdate = true;
      for (let index = 0; index < shape.dorsalPositions.count; index += 1) {
        const offset = index * 3;
        const heightRatio = shape.dorsalWeights[index]!;
        const x = shape.dorsalBase[offset]!;
        const rootBend = bodyBendAt(shape.dorsalAnchorX + x);
        shape.dorsalPositions.array[offset + 2] = shape.dorsalBase[offset + 2]!
          + rootBend
          + Math.sin(shape.phase - 0.9 - x * 2.1) * amplitude * heightRatio * 1.15
          + turnCurve * heightRatio * 0.25;
      }
      shape.dorsalPositions.needsUpdate = true;
      for (let index = 0; index < shape.dorsalRayPositions.count; index += 1) {
        const offset = index * 3;
        const heightRatio = shape.dorsalRayWeights[index]!;
        const x = shape.dorsalRayBase[offset]!;
        const rootBend = bodyBendAt(shape.dorsalAnchorX + x);
        shape.dorsalRayPositions.array[offset + 2] = shape.dorsalRayBase[offset + 2]!
          + rootBend
          + Math.sin(shape.phase - 0.9 - x * 2.1) * amplitude * heightRatio * 1.15
          + turnCurve * heightRatio * 0.25;
      }
      shape.dorsalRayPositions.needsUpdate = true;
      for (let index = 0; index < shape.analPositions.count; index += 1) {
        const offset = index * 3;
        const depthRatio = shape.analWeights[index]!;
        const x = shape.analBase[offset]!;
        const rootBend = bodyBendAt(shape.analAnchorX + x);
        shape.analPositions.array[offset + 2] = shape.analBase[offset + 2]!
          + rootBend
          + Math.sin(shape.phase - 1.05 - x * 2.0) * amplitude * depthRatio * 1.1
          + turnCurve * depthRatio * 0.22;
      }
      shape.analPositions.needsUpdate = true;
      for (let index = 0; index < shape.analRayPositions.count; index += 1) {
        const offset = index * 3;
        const depthRatio = shape.analRayWeights[index]!;
        const x = shape.analRayBase[offset]!;
        const rootBend = bodyBendAt(shape.analAnchorX + x);
        shape.analRayPositions.array[offset + 2] = shape.analRayBase[offset + 2]!
          + rootBend
          + Math.sin(shape.phase - 1.05 - x * 2.0) * amplitude * depthRatio * 1.1
          + turnCurve * depthRatio * 0.22;
      }
      shape.analRayPositions.needsUpdate = true;
      shape.pectoralFins.forEach((fin, index) => {
        const side = index === 0 ? -1 : 1;
        fin.position.z = shape.pectoralBaseZ[index]! + bodyBendAt(fin.position.x);
        const finBeat = Math.sin(shape.phase * (gait.pectoralRate + turnPower * 0.12) + index * Math.PI * 0.7);
        fin.rotation.y = finBeat * 0.24 - side * shape.turning * 0.08;
        fin.rotation.z = finBeat * 0.13 - 0.08 - side * shape.turning * 0.035;
      });
      shape.pelvicFins.forEach((fin, index) => {
        fin.position.z = shape.pelvicBaseZ[index]! + bodyBendAt(fin.position.x);
        const finBeat = Math.sin(shape.phase * gait.pectoralRate + index * Math.PI);
        fin.rotation.y = finBeat * 0.14 - shape.turning * 0.04;
        fin.rotation.z = finBeat * 0.06;
      });
      root.rotation.x = THREE.MathUtils.damp(
        root.rotation.x,
        -shape.turning * 0.16 + Math.sin(shape.phase - 0.5) * 0.018 * (0.4 + speedFactor * 0.6),
        2.8,
        dt,
      );
      const mouthOpen = fish.mouthOpen > 0 ? 1 + fish.mouthOpen * shape.mouthOpenGain : 0.9 + Math.sin(shape.phase * 0.18) * 0.1;
      shape.mouth.scale.set(1, shape.mouthBaseScaleY * mouthOpen, shape.mouthBaseScaleZ * mouthOpen);
      shape.gills.forEach((gill) => { gill.scale.setScalar(1 + Math.sin(shape.phase * 0.35) * 0.035); });
    },
    setScale(scale) { root.scale.setScalar(scale); },
    sampleTailZ() { return shape.positions.getZ(0); },
    dispose() {
      body.material.dispose();
      root.traverse((object) => {
        if ((object instanceof THREE.Mesh || object instanceof THREE.LineSegments) && object.geometry !== eyeGeometry) object.geometry.dispose();
      });
    },
  };
}
