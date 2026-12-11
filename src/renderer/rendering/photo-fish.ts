import * as THREE from 'three';
import { loadFish, createFish, fishStats, type FishActor } from './kit/fish-kit.js';
import type { FishView } from './types';

export interface PhotoFish {
  root: THREE.Group;
  setDetail(detail: 'high' | 'low' | 'auto'): void;
  update(delta: number, fish: FishView): void;
  dispose(): void;
}

const MODEL_BY_SPECIES: Record<string, string> = {
  goldfish: 'madai', guppy: 'isaki_young', neonTetra: 'aji', cardinalTetra: 'isaki',
  redNoseTetra: 'kurodai', zebraDanio: 'saba', tigerBarb: 'kasago', blackSkirtTetra: 'mebaru',
  molly: 'kuchibuto', platy: 'shibudai', swordtail: 'sawara', betta: 'onagagure',
};
const MODEL_IDS = [...new Set(Object.values(MODEL_BY_SPECIES))];
let loading: Promise<void> | undefined;

export function preparePhotoFish(): Promise<void> {
  loading ??= loadFish(`${import.meta.env.BASE_URL}assets/fish/kit/models/`, MODEL_IDS).then(() => {
    const missing = MODEL_IDS.filter((id) => !fishStats(id));
    if (missing.length) throw new Error(`缺少鱼类资源：${missing.join('、')}。请重新安装完整版本。`);
  });
  return loading as Promise<void>;
}

export function createPhotoFish(speciesId: string): PhotoFish {
  const actor: FishActor = createFish(MODEL_BY_SPECIES[speciesId] ?? 'madai', 25);
  const root = new THREE.Group();
  root.add(actor.object);
  actor.object.rotation.y = Math.PI / 2;
  actor.setDetail('high');
  actor.drive = { speed: 0.08, turnRate: 0 };
  actor.setMotion('swim');
  return {
    root,
    setDetail(detail) { actor.setDetail(detail); },
    update(delta, fish) {
      actor.drive = { speed: Math.max(0.025, fish.speed / 38), turnRate: fish.state === 'SEEK' ? 0.5 : 0.16 };
      actor.setMotion(fish.state === 'EAT' ? 'bite' : 'swim');
      actor.update(delta);
    },
    dispose() { actor.dispose(); },
  };
}
