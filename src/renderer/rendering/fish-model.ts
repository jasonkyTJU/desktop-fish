import * as THREE from 'three';
import { SPECIES_ART, type SpeciesArt } from './species-art';

const bodyGeometry = new THREE.SphereGeometry(1, 40, 24);
const eyeGeometry = new THREE.SphereGeometry(1, 16, 12);
const textureCache = new Map<string, THREE.CanvasTexture>();
const materialCache = new Map<string, THREE.MeshStandardMaterial>();

function textureFor(id: string, art: SpeciesArt): THREE.CanvasTexture {
  const cached = textureCache.get(id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 384;
  const context = canvas.getContext('2d')!;
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, art.body);
  gradient.addColorStop(0.55, art.body);
  gradient.addColorStop(1, art.belly);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (art.pattern === 'horizontal') {
    context.fillStyle = art.accent;
    const stripeCount = id === 'zebraDanio' ? 5 : 1;
    for (let index = 0; index < stripeCount; index += 1) {
      const y = stripeCount === 1 ? 130 : 80 + index * 38;
      context.globalAlpha = stripeCount === 1 ? 0.95 : 0.7;
      context.fillRect(0, y, canvas.width, stripeCount === 1 ? 28 : 12);
    }
    if (id === 'neonTetra' || id === 'cardinalTetra') {
      context.globalAlpha = 0.8;
      context.fillStyle = '#f15c55';
      context.fillRect(0, 235, canvas.width, id === 'cardinalTetra' ? 75 : 50);
    }
  } else if (art.pattern === 'vertical') {
    context.fillStyle = art.accent;
    context.globalAlpha = 0.85;
    [160, 290, 425, 555].forEach((x, index) => {
      context.save();
      context.translate(x, 0);
      context.transform(1, 0, -0.16, 1, 0, 0);
      context.fillRect(0, 0, index === 0 ? 45 : 32, 300);
      context.restore();
    });
  } else if (art.pattern === 'nose') {
    context.globalAlpha = 0.9;
    context.fillStyle = art.accent;
    context.fillRect(0, 65, 125, 200);
    context.fillStyle = '#303c3d';
    for (let x = 350; x < 768; x += 70) context.fillRect(x, 170, 28, 90);
  } else if (art.pattern === 'gradient') {
    const wash = context.createLinearGradient(0, 0, canvas.width, 0);
    wash.addColorStop(0, art.accent);
    wash.addColorStop(0.6, 'transparent');
    context.globalAlpha = 0.42;
    context.fillStyle = wash;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  context.globalAlpha = 0.13;
  context.strokeStyle = '#ffffff';
  context.lineWidth = 1;
  for (let y = 28; y < 330; y += 24) {
    for (let x = (y / 24) % 2 * 12; x < 768; x += 28) {
      context.beginPath();
      context.arc(x, y, 13, -Math.PI * 0.4, Math.PI * 0.4);
      context.stroke();
    }
  }
  context.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textureCache.set(id, texture);
  return texture;
}

function finMaterial(art: SpeciesArt): THREE.MeshStandardMaterial {
  const key = `fin-${art.fin}`;
  let material = materialCache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color: art.fin,
      roughness: 0.48,
      metalness: 0.02,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: true,
    });
    materialCache.set(key, material);
  }
  return material;
}

function polygon(points: number[][]): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  points.forEach(([x = 0, y = 0], index) => index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y));
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 8);
}

function makeEye(z: number): THREE.Group {
  const eye = new THREE.Group();
  const white = new THREE.Mesh(eyeGeometry, new THREE.MeshStandardMaterial({ color: '#f6e7c1', roughness: 0.25 }));
  white.scale.setScalar(0.145);
  const iris = new THREE.Mesh(eyeGeometry, new THREE.MeshStandardMaterial({ color: '#172c30', roughness: 0.15 }));
  iris.scale.set(0.096, 0.096, 0.05);
  iris.position.z = Math.sign(z) * 0.12;
  const glint = new THREE.Mesh(eyeGeometry, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  glint.scale.setScalar(0.024);
  glint.position.set(0.028, 0.04, Math.sign(z) * 0.172);
  eye.add(white, iris, glint);
  eye.position.set(0.91, 0.2, z);
  return eye;
}

function gill(z: number): THREE.Mesh {
  const geometry = new THREE.TorusGeometry(0.33, 0.013, 5, 24, Math.PI * 0.78);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#4c5b4d', transparent: true, opacity: 0.28 }));
  mesh.position.set(0.64, 0.01, z);
  mesh.rotation.z = Math.PI * 0.6;
  return mesh;
}

export interface FishModel {
  root: THREE.Group;
  tail: THREE.Group;
  fins: THREE.Mesh[];
  mouth: THREE.Mesh;
  baseScale: number;
}

export function createFishModel(speciesId: string): FishModel {
  const art = SPECIES_ART[speciesId] ?? SPECIES_ART.guppy!;
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    map: textureFor(speciesId, art),
    roughness: 0.52,
    metalness: 0.04,
  });
  const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
  const length = art.shape === 'slender' ? 1.36 : art.shape === 'round' ? 1.08 : 1.2;
  const height = art.shape === 'deep' ? 0.76 : art.shape === 'flowing' ? 0.66 : 0.56;
  body.scale.set(length, height, 0.44);
  bodyGroup.add(body);

  const fins = finMaterial(art);
  const tail = new THREE.Group();
  tail.position.x = -length * 0.88;
  let tailPoints = [[0.08, 0], [-0.85, 0.62], [-0.64, 0.08], [-0.72, 0], [-0.64, -0.08], [-0.85, -0.62]];
  if (speciesId === 'guppy' || speciesId === 'betta') tailPoints = [[0.08, 0], [-1.15, 0.8], [-0.95, 0.25], [-1.04, 0], [-0.95, -0.25], [-1.15, -0.8]];
  if (speciesId === 'goldfish') tailPoints = [[0.08, 0], [-1.4, 0.68], [-1.1, 0.15], [-0.8, 0], [-1.1, -0.15], [-1.4, -0.68]];
  const tailMesh = new THREE.Mesh(polygon(tailPoints), fins);
  tailMesh.position.z = 0;
  tail.add(tailMesh);
  if (speciesId === 'redNoseTetra') {
    const stripe = new THREE.Mesh(polygon([[-0.05, 0], [-0.8, 0.52], [-0.68, 0.24]]), new THREE.MeshBasicMaterial({ color: '#303b3a', side: THREE.DoubleSide }));
    stripe.position.z = 0.005;
    tail.add(stripe);
  }
  if (speciesId === 'swordtail') {
    const sword = new THREE.Mesh(polygon([[-0.45, -0.18], [-1.55, -0.37], [-0.58, -0.04]]), fins);
    sword.position.z = 0.01;
    tail.add(sword);
  }
  bodyGroup.add(tail);

  const dorsalSize = speciesId === 'betta' || speciesId === 'blackSkirtTetra' ? 1.0 : 0.65;
  const dorsal = new THREE.Mesh(polygon([[-0.75, 0], [-0.45, dorsalSize], [0.2, dorsalSize * 0.7], [0.65, 0]]), fins);
  dorsal.position.set(-0.12, height * 0.72, 0);
  bodyGroup.add(dorsal);
  const anal = new THREE.Mesh(polygon([[-0.65, 0], [-0.4, -dorsalSize * 0.65], [0.15, -dorsalSize * 0.45], [0.4, 0]]), fins);
  anal.position.set(-0.2, -height * 0.68, 0);
  bodyGroup.add(anal);

  const sideFin = new THREE.Mesh(polygon([[0.25, 0], [-0.4, -0.52], [-0.28, -0.06]]), fins);
  sideFin.position.set(0.4, -0.03, 0.44);
  sideFin.rotation.x = -0.3;
  bodyGroup.add(sideFin);
  bodyGroup.add(makeEye(0.39), makeEye(-0.39), gill(0.438));

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.018, 6, 16),
    new THREE.MeshStandardMaterial({ color: '#864c3e', roughness: 0.7 }),
  );
  mouth.position.set(length * 0.98, -0.055, 0);
  mouth.rotation.y = Math.PI / 2;
  bodyGroup.add(mouth);
  root.add(bodyGroup);

  const baseScale = speciesId === 'goldfish' ? 0.95
    : speciesId === 'betta' ? 0.85
      : art.shape === 'slender' ? 0.65 : 0.72;
  return { root, tail, fins: [dorsal, anal, sideFin], mouth, baseScale };
}
