import * as THREE from 'three';
import { SPECIES_ART, type SpeciesArt } from './species-art';
import type { FishView } from './types';

export interface LivingFish {
  root: THREE.Group;
  update(delta: number, fish: FishView): void;
  sampleTailZ(): number;
  setScale(scale: number): void;
  dispose(): void;
}

interface FishShape {
  positions: THREE.BufferAttribute;
  base: Float32Array;
  tail: THREE.Group;
  tailPositions: THREE.BufferAttribute;
  tailBase: Float32Array;
  pectoralFins: THREE.Group[];
  dorsal: THREE.Mesh;
  mouth: THREE.Group;
  gills: THREE.Mesh[];
  phase: number;
  speed: number;
  turning: number;
  previousVx: number;
}

const eyeGeometry = new THREE.SphereGeometry(1, 24, 18);
const bodyCache = new Map<string, THREE.BufferGeometry>();
const textureCache = new Map<string, THREE.CanvasTexture>();
const materialCache = new Map<string, THREE.Material>();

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
  const gradient = ctx.createLinearGradient(0, 0, 0, 1024);
  gradient.addColorStop(0, art.body);
  gradient.addColorStop(0.35, art.accent);
  gradient.addColorStop(0.56, art.body);
  gradient.addColorStop(0.86, art.belly);
  gradient.addColorStop(1, '#ddd8c0');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 2048, 1024);

  if (art.pattern === 'horizontal') {
    ctx.fillStyle = art.accent;
    const lines = id === 'zebraDanio' ? 5 : 1;
    for (let i = 0; i < lines; i += 1) {
      ctx.globalAlpha = lines === 1 ? 0.9 : 0.68;
      ctx.fillRect(0, lines === 1 ? 324 : 170 + i * 102, 2048, lines === 1 ? 58 : 27);
    }
    if (id === 'neonTetra' || id === 'cardinalTetra') {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#e6534f';
      ctx.fillRect(0, 596, 2048, id === 'cardinalTetra' ? 165 : 110);
    }
  } else if (art.pattern === 'vertical') {
    ctx.fillStyle = art.accent;
    ctx.globalAlpha = 0.83;
    [360, 690, 1030, 1380].forEach((x, index) => {
      ctx.save();
      ctx.translate(x, 0);
      ctx.transform(1, 0, -0.1, 1, 0, 0);
      ctx.fillRect(0, 0, index === 0 ? 94 : 62, 720);
      ctx.restore();
    });
  } else if (art.pattern === 'nose') {
    ctx.fillStyle = art.accent;
    ctx.globalAlpha = 0.88;
    ctx.fillRect(0, 180, 320, 530);
    ctx.fillStyle = '#26363a';
    for (let x = 900; x < 2048; x += 180) ctx.fillRect(x, 410, 62, 240);
  } else if (art.pattern === 'gradient' || art.pattern === 'tail') {
    const wash = ctx.createLinearGradient(0, 0, 2048, 0);
    wash.addColorStop(0, art.accent);
    wash.addColorStop(0.7, 'transparent');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 2048, 1024);
  }

  let seed = 417;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 32; y < 920; y += 38) {
    for (let x = (Math.floor(y / 38) % 2) * 22; x < 2048; x += 48) {
      ctx.globalAlpha = 0.075 + rand() * 0.1;
      ctx.strokeStyle = rand() > 0.45 ? '#f7fff2' : '#24504a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 21, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 12;
  textureCache.set(id, texture);
  return texture;
}

function bodyGeometry(id: string, art: SpeciesArt): THREE.BufferGeometry {
  const cached = bodyCache.get(id);
  if (cached) return cached;
  const rings = 72;
  const sides = 64;
  const length = id === 'goldfish' ? 1.05 : art.shape === 'slender' ? 1.45 : art.shape === 'round' ? 1.12 : 1.25;
  const height = id === 'goldfish' ? 0.66 : art.shape === 'deep' ? 0.66 : art.shape === 'flowing' ? 0.5 : 0.43;
  const thickness = id === 'goldfish' ? 0.3 : art.shape === 'deep' ? 0.26 : art.shape === 'slender' ? 0.2 : 0.24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const x = THREE.MathUtils.lerp(-length, length * 0.9, t);
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.68);
    const head = THREE.MathUtils.smoothstep(t, 0.65, 1);
    for (let side = 0; side <= sides; side += 1) {
      const angle = side / sides * Math.PI * 2;
      positions.push(x, Math.cos(angle) * height * profile * (1 - head * 0.1), Math.sin(angle) * thickness * profile);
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

function finGeometry(points: [number, number][]): THREE.BufferGeometry {
  const curvePoints = points.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape();
  shape.setFromPoints(curvePoints);
  const geometry = new THREE.ShapeGeometry(shape, 24);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 4 + y * 3) * 0.045 + Math.sin(y * 9) * 0.008);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function finRays(points: [number, number][], color: string): THREE.LineSegments {
  const positions: number[] = [];
  const [rootX = 0, rootY = 0] = points[0] ?? [0, 0];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x = 0, y = 0] = points[i] ?? [0, 0];
    positions.push(rootX, rootY, 0.018, x, y, 0.018);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, shared(`fin-rays-${color}`, () => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3 })));
}

function eye(side: number): THREE.Group {
  const group = new THREE.Group();
  const eyeball = new THREE.Mesh(eyeGeometry, shared('eyeball', () => new THREE.MeshPhysicalMaterial({ color: '#bca876', metalness: 0.08, roughness: 0.22, clearcoat: 0.9 })));
  eyeball.scale.set(0.108, 0.112, 0.059);
  const pupil = new THREE.Mesh(eyeGeometry, shared('pupil', () => new THREE.MeshPhysicalMaterial({ color: '#081d1d', roughness: 0.09, clearcoat: 1 })));
  pupil.scale.set(0.065, 0.074, 0.028);
  pupil.position.z = side * 0.046;
  const glint = new THREE.Mesh(eyeGeometry, shared('glint', () => new THREE.MeshBasicMaterial({ color: '#f4ffee' })));
  glint.scale.setScalar(0.018);
  glint.position.set(0.02, 0.029, side * 0.068);
  group.add(eyeball, pupil, glint);
  group.position.set(0.82, 0.16, side * 0.215);
  return group;
}

export function createLivingFish(id: string): LivingFish {
  const art = SPECIES_ART[id] ?? SPECIES_ART.guppy!;
  const root = new THREE.Group();
  const body = new THREE.Mesh(bodyGeometry(id, art), new THREE.MeshPhysicalMaterial({
    map: textureFor(id, art), roughness: 0.46, metalness: 0.04,
    clearcoat: 0.24, clearcoatRoughness: 0.4,
  }));
  root.add(body);
  // Fine lateral line gives the flank a recognizable biological landmark.
  const lateralPositions: number[] = [];
  for (let index = 0; index < 36; index += 1) {
    const t = index / 35;
    const x = THREE.MathUtils.lerp(-1.02, 0.83, t);
    const profile = Math.pow(Math.sin(Math.PI * Math.pow((x + 1.4) / 2.66, 0.72)), 0.68);
    lateralPositions.push(x, 0.025, 0.285 * Math.max(0.15, profile));
  }
  const lateralGeometry = new THREE.BufferGeometry();
  lateralGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lateralPositions, 3));
  const lateral = new THREE.Line(lateralGeometry, shared('lateral-line', () => new THREE.LineBasicMaterial({ color: '#476f62', transparent: true, opacity: 0.28 })));
  root.add(lateral);
  // Opaque fins remain visible through every swimming phase. Thin translucent
  // fins with disabled depth writes caused disappearing tails in v0.3.0.
  const finMaterial = shared(`fin-${art.fin}`, () => new THREE.MeshPhysicalMaterial({
    color: art.fin, roughness: 0.5, side: THREE.DoubleSide,
    transparent: false, depthWrite: true, metalness: 0.02,
  }));
  const tail = new THREE.Group();
  tail.position.x = art.shape === 'slender' ? -1.34 : -1.16;
  const tailLength = id === 'goldfish' || id === 'betta' ? 0.95 : id === 'guppy' ? 0.8 : 0.66;
  const tailHeight = id === 'goldfish' || id === 'betta' ? 0.52 : 0.44;
  const tailPoints: [number, number][] = [[0, 0], [-tailLength, tailHeight], [-tailLength * 0.72, 0.14], [-tailLength * 0.84, 0], [-tailLength * 0.72, -0.14], [-tailLength, -tailHeight]];
  const tailFin = new THREE.Mesh(finGeometry(tailPoints), finMaterial);
  tailFin.material.side = THREE.DoubleSide;
  tail.add(tailFin, finRays(tailPoints, art.body));
  root.add(tail);

  const dorsalHeight = id === 'betta' || id === 'blackSkirtTetra' ? 0.64 : 0.42;
  const dorsalPoints: [number, number][] = [[-0.85, 0], [-0.55, dorsalHeight], [0.12, dorsalHeight * 0.66], [0.58, 0]];
  const dorsal = new THREE.Mesh(finGeometry(dorsalPoints), finMaterial);
  dorsal.position.set(-0.08, 0.42, 0);
  root.add(dorsal, finRays(dorsalPoints, art.body));
  const anal = new THREE.Mesh(finGeometry([[-0.75, 0], [-0.5, -0.55], [0.15, -0.35], [0.48, 0]]), finMaterial);
  anal.position.set(-0.15, -0.42, 0);
  root.add(anal);

  const pectoralFins: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    const points: [number, number][] = [[0.16, 0], [-0.35, -0.42], [-0.48, -0.18], [-0.1, 0.07]];
    fin.add(new THREE.Mesh(finGeometry(points), finMaterial));
    fin.position.set(0.48, -0.04, side * 0.23);
    fin.rotation.x = side * -0.38;
    root.add(fin);
    pectoralFins.push(fin);
  }
  [eye(-1), eye(1)].forEach((item) => root.add(item));
  const gills: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const gill = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.009, 6, 32, Math.PI * 0.95), shared('gill-line', () => new THREE.MeshBasicMaterial({ color: '#314d42', transparent: true, opacity: 0.28 })));
    gill.position.set(0.6, 0.01, side * 0.235);
    gill.rotation.z = Math.PI * 0.56;
    root.add(gill);
    gills.push(gill);
  }
  const mouth = new THREE.Group();
  const lips = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.013, 8, 24), shared('lips', () => new THREE.MeshStandardMaterial({ color: '#9c6a51', roughness: 0.7 })));
  lips.rotation.y = Math.PI / 2;
  const cavity = new THREE.Mesh(new THREE.CircleGeometry(0.058, 20), shared('mouth-cavity', () => new THREE.MeshBasicMaterial({ color: '#452a23', side: THREE.DoubleSide })));
  cavity.rotation.y = Math.PI / 2;
  cavity.position.x = -0.008;
  mouth.add(lips, cavity);
  mouth.position.set(1.24, -0.045, 0);
  root.add(mouth);

  const shape: FishShape = {
    positions: body.geometry.getAttribute('position') as THREE.BufferAttribute,
    base: new Float32Array((body.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    tail,
    tailPositions: tailFin.geometry.getAttribute('position') as THREE.BufferAttribute,
    tailBase: new Float32Array((tailFin.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    pectoralFins,
    dorsal,
    mouth,
    gills,
    phase: Math.random() * Math.PI * 2,
    speed: 0.5,
    turning: 0,
    previousVx: 1,
  };

  return {
    root,
    update(delta, fish) {
      if (delta <= 0) return;
      const dt = Math.min(delta, 0.05);
      shape.speed = THREE.MathUtils.lerp(shape.speed, fish.speed, 1 - Math.exp(-dt * 3));
      const frequency = 1.6 + Math.min(12, shape.speed) * 0.42 + (fish.state === 'SEEK' ? 1.5 : 0);
      shape.phase += dt * frequency * Math.PI * 2;
      const amplitude = 0.045 + Math.min(10, shape.speed) * 0.006;
      const turn = THREE.MathUtils.clamp((fish.velocity.x - shape.previousVx) * 0.025, -0.2, 0.2);
      shape.turning = THREE.MathUtils.lerp(shape.turning, turn, 1 - Math.exp(-dt * 4));
      shape.previousVx = fish.velocity.x;
      for (let index = 0; index < shape.positions.count; index += 1) {
        const offset = index * 3;
        const x = shape.base[offset]!;
        const rear = THREE.MathUtils.clamp((1.25 - x) / 2.5, 0, 1);
        const envelope = 0.13 + Math.pow(rear, 1.8) * 1.35;
        const wave = Math.sin(shape.phase - rear * 3.7);
        shape.positions.array[offset + 2] = shape.base[offset + 2]! + wave * amplitude * envelope + shape.turning * rear * rear;
        shape.positions.array[offset + 1] = shape.base[offset + 1]! + Math.sin(shape.phase * 0.5 - rear * 2) * amplitude * 0.08 * rear;
      }
      shape.positions.needsUpdate = true;
      body.geometry.computeVertexNormals();
      shape.tail.rotation.y = Math.sin(shape.phase - 1.2) * (0.16 + amplitude * 1.2) + shape.turning;
      shape.tail.rotation.z = Math.sin(shape.phase * 0.43) * 0.025;
      shape.dorsal.rotation.x = Math.sin(shape.phase * 0.55) * 0.07;
      shape.pectoralFins.forEach((fin, index) => {
        fin.rotation.y = Math.sin(shape.phase * 0.65 + index * Math.PI * 0.7) * 0.28;
        fin.rotation.z = Math.sin(shape.phase * 0.65 + index * Math.PI * 0.7) * 0.14 - 0.1;
      });
      const mouthOpen = fish.mouthOpen > 0 ? 1 + fish.mouthOpen * 1.4 : 0.9 + Math.sin(shape.phase * 0.18) * 0.1;
      shape.mouth.scale.set(1, mouthOpen, mouthOpen);
      shape.gills.forEach((gill) => { gill.scale.setScalar(1 + Math.sin(shape.phase * 0.35) * 0.035); });
    },
    setScale(scale) { root.scale.setScalar(scale); },
    sampleTailZ() { return shape.positions.getZ(0); },
    dispose() {
      body.material.dispose();
      root.traverse((object) => { if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments) object.geometry.dispose(); });
    },
  };
}
