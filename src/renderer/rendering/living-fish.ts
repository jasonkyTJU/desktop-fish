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
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  positions: THREE.BufferAttribute;
  normals: THREE.BufferAttribute;
  base: Float32Array;
  tail: THREE.Group;
  tailFin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  tailBase: Float32Array;
  pectoralFins: THREE.Group[];
  dorsal: THREE.Mesh;
  mouth: THREE.Group;
  eyes: THREE.Group[];
  gills: THREE.Mesh[];
  phase: number;
  speed: number;
  turning: number;
  previousVx: number;
}

const eyeGeometry = new THREE.SphereGeometry(1, 20, 14);
const bodyCache = new Map<string, THREE.BufferGeometry>();
const textureCache = new Map<string, THREE.CanvasTexture>();
const sharedMaterials = new Map<string, THREE.Material>();
const tmpColor = new THREE.Color();

function shared<T extends THREE.Material>(key: string, factory: () => T): T {
  if (!sharedMaterials.has(key)) sharedMaterials.set(key, factory());
  return sharedMaterials.get(key) as T;
}

function textureFor(id: string, art: SpeciesArt): THREE.CanvasTexture {
  const cached = textureCache.get(id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, art.body);
  gradient.addColorStop(0.45, art.body);
  gradient.addColorStop(0.82, art.belly);
  gradient.addColorStop(1, '#d9d4b8');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1024, 512);

  if (art.pattern === 'horizontal') {
    ctx.fillStyle = art.accent;
    const lines = id === 'zebraDanio' ? 5 : 1;
    for (let i = 0; i < lines; i += 1) {
      ctx.globalAlpha = lines === 1 ? 0.9 : 0.7;
      ctx.fillRect(0, lines === 1 ? 162 : 85 + i * 51, 1024, lines === 1 ? 32 : 16);
    }
    if (id === 'neonTetra' || id === 'cardinalTetra') {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#e6534f';
      ctx.fillRect(0, 298, 1024, id === 'cardinalTetra' ? 85 : 58);
    }
  } else if (art.pattern === 'vertical') {
    ctx.fillStyle = art.accent;
    ctx.globalAlpha = 0.8;
    [180, 345, 515, 690].forEach((x, index) => {
      ctx.save();
      ctx.translate(x, 0);
      ctx.transform(1, 0, -0.12, 1, 0, 0);
      ctx.fillRect(0, 0, index === 0 ? 54 : 35, 365);
      ctx.restore();
    });
  } else if (art.pattern === 'nose') {
    ctx.fillStyle = art.accent;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(0, 90, 160, 265);
    ctx.fillStyle = '#26363a';
    for (let x = 450; x < 1024; x += 90) ctx.fillRect(x, 205, 35, 130);
  } else if (art.pattern === 'gradient' || art.pattern === 'tail') {
    const wash = ctx.createLinearGradient(0, 0, 1024, 0);
    wash.addColorStop(0, art.accent);
    wash.addColorStop(0.7, 'transparent');
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 1024, 512);
  }

  // Subtle scale rows and fine color variation; deliberately not a photo.
  let seed = 93;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let y = 18; y < 450; y += 25) {
    for (let x = (Math.floor(y / 25) % 2) * 15; x < 1024; x += 32) {
      ctx.globalAlpha = 0.045 + rand() * 0.07;
      ctx.strokeStyle = rand() > 0.45 ? '#f8fff2' : '#1c504a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(x, y, 15, -Math.PI * 0.38, Math.PI * 0.38);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  textureCache.set(id, texture);
  return texture;
}

function bodyGeometry(id: string, art: SpeciesArt): THREE.BufferGeometry {
  const cached = bodyCache.get(id);
  if (cached) return cached;
  const rings = 44;
  const sides = 36;
  const length = art.shape === 'slender' ? 1.4 : art.shape === 'round' ? 1.15 : 1.25;
  const height = art.shape === 'deep' ? 0.72 : art.shape === 'flowing' ? 0.59 : 0.54;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const x = THREE.MathUtils.lerp(-length, length * 0.9, t);
    const profile = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.68);
    const head = THREE.MathUtils.smoothstep(t, 0.65, 1);
    for (let side = 0; side <= sides; side += 1) {
      const a = side / sides * Math.PI * 2;
      const y = Math.cos(a) * height * profile * (1 - head * 0.1);
      const z = Math.sin(a) * 0.4 * profile;
      positions.push(x, y, z);
      uvs.push(t, side / sides);
      if (ring < rings && side < sides) {
        const a0 = ring * (sides + 1) + side;
        const b0 = a0 + sides + 1;
        indices.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  bodyCache.set(id, geometry);
  return geometry;
}

function finGeometry(points: [number, number][], segments = 12): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y));
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape, segments);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, Math.sin(x * 5 + y * 4) * 0.045);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function eye(side: number): THREE.Group {
  const group = new THREE.Group();
  const eyeball = new THREE.Mesh(eyeGeometry, shared('eyeball', () => new THREE.MeshPhysicalMaterial({ color: '#bdad79', metalness: 0.1, roughness: 0.22, clearcoat: 0.8 })));
  eyeball.scale.set(0.125, 0.13, 0.065);
  const pupil = new THREE.Mesh(eyeGeometry, shared('pupil', () => new THREE.MeshPhysicalMaterial({ color: '#071b1c', roughness: 0.1, clearcoat: 1 })));
  pupil.scale.set(0.074, 0.085, 0.034);
  pupil.position.z = side * 0.051;
  const glint = new THREE.Mesh(eyeGeometry, shared('glint', () => new THREE.MeshBasicMaterial({ color: '#f4ffee' })));
  glint.scale.setScalar(0.022);
  glint.position.set(0.022, 0.035, side * 0.078);
  group.add(eyeball, pupil, glint);
  group.position.set(0.82, 0.16, side * 0.31);
  return group;
}

export function createLivingFish(id: string): LivingFish {
  const art = SPECIES_ART[id] ?? SPECIES_ART.guppy!;
  const root = new THREE.Group();
  const body = new THREE.Mesh(bodyGeometry(id, art), new THREE.MeshPhysicalMaterial({
    map: textureFor(id, art), roughness: 0.4, metalness: 0.07, clearcoat: 0.25, clearcoatRoughness: 0.32,
  }));
  root.add(body);
  const finMaterial = shared(`living-fin-${art.fin}`, () => new THREE.MeshPhysicalMaterial({
    color: art.fin, roughness: 0.48, transparent: true, opacity: 0.76,
    side: THREE.DoubleSide, depthWrite: false, metalness: 0.03,
  }));
  const tail = new THREE.Group();
  tail.position.x = art.shape === 'slender' ? -1.34 : -1.16;
  const tailLength = id === 'goldfish' || id === 'betta' ? 0.95 : id === 'guppy' ? 0.8 : 0.66;
  const tailHeight = id === 'goldfish' || id === 'betta' ? 0.52 : 0.44;
  const tailFin = new THREE.Mesh(finGeometry([[0, 0], [-tailLength, tailHeight], [-tailLength * 0.72, 0.14], [-tailLength * 0.84, 0], [-tailLength * 0.72, -0.14], [-tailLength, -tailHeight]]), finMaterial);
  tail.add(tailFin);
  root.add(tail);

  const dorsalHeight = id === 'betta' || id === 'blackSkirtTetra' ? 0.64 : 0.42;
  const dorsal = new THREE.Mesh(finGeometry([[-0.85, 0], [-0.55, dorsalHeight], [0.12, dorsalHeight * 0.66], [0.58, 0]]), finMaterial);
  dorsal.position.set(-0.08, 0.42, 0);
  root.add(dorsal);
  const anal = new THREE.Mesh(finGeometry([[-0.75, 0], [-0.5, -0.55], [0.15, -0.35], [0.48, 0]]), finMaterial);
  anal.position.set(-0.15, -0.42, 0);
  root.add(anal);

  const pectoralFins: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    const mesh = new THREE.Mesh(finGeometry([[0.16, 0], [-0.35, -0.42], [-0.48, -0.18], [-0.1, 0.07]]), finMaterial);
    fin.add(mesh);
    fin.position.set(0.48, -0.04, side * 0.34);
    fin.rotation.x = side * -0.38;
    root.add(fin);
    pectoralFins.push(fin);
  }

  const eyes = [eye(-1), eye(1)];
  eyes.forEach((item) => root.add(item));
  const gills: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const gill = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.012, 5, 28, Math.PI * 0.95), shared('gill-line', () => new THREE.MeshBasicMaterial({ color: '#314d42', transparent: true, opacity: 0.32 })));
    gill.position.set(0.6, 0.01, side * 0.325);
    gill.rotation.z = Math.PI * 0.56;
    root.add(gill);
    gills.push(gill);
  }
  const mouth = new THREE.Group();
  const lips = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.016, 7, 18), shared('lips', () => new THREE.MeshStandardMaterial({ color: '#9c6a51', roughness: 0.7 })));
  lips.rotation.y = Math.PI / 2;
  const cavity = new THREE.Mesh(new THREE.CircleGeometry(0.058, 16), shared('mouth-cavity', () => new THREE.MeshBasicMaterial({ color: '#452a23', side: THREE.DoubleSide })));
  cavity.rotation.y = Math.PI / 2;
  cavity.position.x = -0.008;
  mouth.add(lips, cavity);
  mouth.position.set(1.24, -0.045, 0);
  root.add(mouth);

  const shape: FishShape = {
    body,
    positions: body.geometry.getAttribute('position') as THREE.BufferAttribute,
    normals: body.geometry.getAttribute('normal') as THREE.BufferAttribute,
    base: new Float32Array((body.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    tail,
    tailFin,
    tailBase: new Float32Array((tailFin.geometry.getAttribute('position') as THREE.BufferAttribute).array),
    pectoralFins,
    dorsal,
    mouth,
    eyes,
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
      shape.body.geometry.computeVertexNormals();
      shape.tail.rotation.y = Math.sin(shape.phase - 1.2) * (0.2 + amplitude * 1.4) + shape.turning;
      shape.tail.rotation.z = Math.sin(shape.phase * 0.43) * 0.04;
      shape.dorsal.rotation.x = Math.sin(shape.phase * 0.55) * 0.09;
      shape.pectoralFins.forEach((fin, index) => {
        fin.rotation.y = Math.sin(shape.phase * 0.65 + index * Math.PI * 0.7) * 0.32;
        fin.rotation.z = Math.sin(shape.phase * 0.65 + index * Math.PI * 0.7) * 0.18 - 0.1;
      });
      const mouthOpen = fish.mouthOpen > 0 ? 1 + fish.mouthOpen * 1.4 : 0.9 + Math.sin(shape.phase * 0.18) * 0.1;
      shape.mouth.scale.set(1, mouthOpen, mouthOpen);
      shape.gills.forEach((gill) => { gill.scale.setScalar(1 + Math.sin(shape.phase * 0.35) * 0.035); });
      root.scale.setScalar(1);
    },
    setScale(scale) { root.scale.setScalar(scale); },
    sampleTailZ() { return shape.positions.getZ(0); },
    dispose() {
      body.material.dispose();
      root.traverse((object) => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
    },
  };
}
