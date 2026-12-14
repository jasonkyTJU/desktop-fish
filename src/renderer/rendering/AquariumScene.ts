import * as THREE from 'three';
import { createLivingFish, type LivingFish } from './living-fish';
import { createEnvironment, type Environment } from './environment';
import type { Quality, SimulationView } from './types';

export interface SceneCallbacks {
  onError(message: string): void;
  onReady(): void;
  onFps?(fps: number): void;
}

export class AquariumScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private environment: Environment;
  private fish = new Map<string, LivingFish>();
  private quality: Quality = 'high';
  private food = new Map<string, THREE.Mesh>();
  private swallowingFood: { mesh: THREE.Mesh; fishId: string | null; progress: number }[] = [];
  private observer: ResizeObserver;
  private frame = 0;
  private documentVisibilityHandler?: () => void;
  private lastTime = 0;
  private lastRender = 0;
  private elapsed = 0;
  private hidden = false;
  private paused = false;
  private fpsLimit = 60;
  private width = 28;
  private height = 16;
  private disposed = false;
  private frameSamples = 0;
  private fpsTimestamp = 0;
  private readonly foodGeometry = new THREE.SphereGeometry(0.09, 12, 8);
  private readonly foodMaterial = new THREE.MeshStandardMaterial({ color: '#ad7834', roughness: 0.88 });
  constructor(
    private readonly container: HTMLElement,
    private readonly simulation: SimulationView,
    private readonly callbacks: SceneCallbacks,
    quality: Quality = 'high',
  ) {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (error) {
      throw new Error(`当前环境无法启动 3D 鱼缸：${error instanceof Error ? error.message : String(error)}`);
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setClearColor('#a7d9d2');
    this.renderer.domElement.className = 'aquarium-canvas';
    this.renderer.domElement.setAttribute('aria-label', '可交互的三维鱼缸');
    container.prepend(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.callbacks.onError('图形上下文暂时中断，正在等待恢复……');
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => this.callbacks.onReady());

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 180);
    this.camera.position.set(0, 0.55, 27);
    this.camera.lookAt(0, 0.3, 0);
    this.scene.fog = new THREE.FogExp2('#afd9ca', 0.007);
    const hemisphere = new THREE.HemisphereLight('#f4ffe9', '#526d62', 1.25);
    const sun = new THREE.DirectionalLight('#fff0d4', 2.25);
    sun.position.set(-10, 15, 14);
    const fill = new THREE.DirectionalLight('#d9efeb', 0.72);
    fill.position.set(10, 2, 7);
    const rim = new THREE.DirectionalLight('#9fc7df', 1.05);
    rim.position.set(4, 5, -12);
    this.scene.add(hemisphere, sun, fill, rim);
    this.environment = createEnvironment(this.scene);
    this.setQuality(quality);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.documentVisibilityHandler = () => this.scheduleFrame();
    document.addEventListener('visibilitychange', this.documentVisibilityHandler);
    this.scheduleFrame();
    queueMicrotask(() => { if (!this.disposed) this.callbacks.onReady(); });
  }

  private resize = (): void => {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.renderer.setSize(rect.width, rect.height, false);
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();
    const visibleHeight = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z;
    const visibleWidth = visibleHeight * this.camera.aspect;
    this.width = visibleWidth;
    this.height = visibleHeight;
    this.simulation.resize(this.width, this.height);
    this.environment.setBottomY(this.simulation.getBottomY() - this.height / 2);
  };

  private scheduleFrame(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.disposed && !this.hidden && !document.hidden) this.frame = requestAnimationFrame(this.animate);
  }

  private animate = (timestamp: number): void => {
    if (this.disposed || this.hidden || document.hidden) { this.frame = 0; return; }
    this.scheduleFrame();
    if (timestamp - this.lastRender < 1000 / this.fpsLimit - 1) return;
    const delta = this.lastTime ? Math.min((timestamp - this.lastTime) / 1000, 0.05) : 0;
    this.lastTime = timestamp;
    this.lastRender = timestamp;
    if (!this.paused) {
      this.simulation.update(delta);
      this.elapsed += delta;
    }
    this.syncFish(delta);
    this.syncFood(delta);
    this.environment.update(this.elapsed, this.width, this.height);
    this.renderer.render(this.scene, this.camera);
    this.frameSamples += 1;
    if (timestamp - this.fpsTimestamp >= 2000) {
      this.callbacks.onFps?.(Math.round(this.frameSamples * 1000 / (timestamp - this.fpsTimestamp)));
      this.frameSamples = 0;
      this.fpsTimestamp = timestamp;
    }
  };

  private syncFish(delta: number): void {
    const activeIds = new Set<string>();
    for (const fish of this.simulation.getFish()) {
      activeIds.add(fish.id);
      let model = this.fish.get(fish.id);
      if (!model) {
        model = createLivingFish(fish.speciesId);
        model.root.rotation.y = fish.velocity.x >= 0 ? 0 : -Math.PI;
        this.fish.set(fish.id, model);
        this.scene.add(model.root);
      }
      model.root.position.set(
        fish.position.x - this.width / 2,
        fish.position.y - this.height / 2,
        1.2 + (fish.position.z / this.simulation.getWorld().depth - 0.5) * 8,
      );
      const horizontalSpeed = Math.hypot(fish.velocity.x, fish.velocity.z);
      const facing = horizontalSpeed < 0.025
        ? model.root.rotation.y
        : Math.atan2(-fish.velocity.z, fish.velocity.x);
      let difference = facing - model.root.rotation.y;
      difference = Math.atan2(Math.sin(difference), Math.cos(difference));
      const maxTurn = model.turnRate * delta * 1.15;
      const smoothTurn = difference * (1 - Math.exp(-model.turnRate * 1.65 * delta));
      model.root.rotation.y += THREE.MathUtils.clamp(smoothTurn, -maxTurn, maxTurn);
      if (!this.paused) {
        const pitchBase = horizontalSpeed > 0.05 || Math.abs(fish.velocity.y) > 0.05
          ? THREE.MathUtils.clamp(Math.atan2(fish.velocity.y, Math.max(horizontalSpeed, 0.35)), -0.4, 0.4)
          : 0;
        const eatTilt = fish.state === 'EAT' ? fish.mouthOpen * 0.12 : 0;
        model.root.rotation.z = THREE.MathUtils.damp(model.root.rotation.z, pitchBase + eatTilt, 3.4, delta);
      }
      model.update(this.paused ? 0 : delta, fish);
      const sizeFactor = Number.isFinite(fish.size) && fish.size > 0 ? THREE.MathUtils.clamp(fish.size / 15, 0.85, 1.25) : 1;
      model.setScale(sizeFactor);
    }
    for (const [id, model] of this.fish) {
      if (!activeIds.has(id)) { this.scene.remove(model.root); model.dispose(); this.fish.delete(id); }
    }
  }

  private syncFood(delta: number): void {
    const activeIds = new Set<string>();
    const depth = this.simulation.getWorld().depth;
    for (const food of this.simulation.getFood()) {
      activeIds.add(food.id);
      let mesh = this.food.get(food.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.foodGeometry, this.foodMaterial);
        this.food.set(food.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(
        food.position.x - this.width / 2,
        food.position.y - this.height / 2 + Math.max(0, 0.8 - food.age * 2.5),
        1.2 + (food.position.z / depth - 0.5) * 8,
      );
      mesh.scale.setScalar(Math.max(0.05, food.opacity));
    }

    const eatingFish = this.simulation.getFish().filter((item) => item.state === 'EAT');
    for (const [id, mesh] of this.food) {
      if (activeIds.has(id)) continue;
      this.food.delete(id);
      let closestFishId: string | null = null;
      let closestDist = 3.0;
      for (const eater of eatingFish) {
        const eaterModel = this.fish.get(eater.id);
        if (!eaterModel) continue;
        const dist = eaterModel.root.position.distanceTo(mesh.position);
        if (dist < closestDist) {
          closestDist = dist;
          closestFishId = eater.id;
        }
      }
      if (closestFishId) {
        this.swallowingFood.push({ mesh, fishId: closestFishId, progress: 0 });
      } else {
        this.scene.remove(mesh);
      }
    }

    if (delta > 0 && !this.paused) {
      const swallowDuration = 0.2;
      for (let index = this.swallowingFood.length - 1; index >= 0; index -= 1) {
        const item = this.swallowingFood[index]!;
        item.progress += delta / swallowDuration;
        const eaterModel = item.fishId ? this.fish.get(item.fishId) : undefined;
        if (eaterModel) {
          const mouthOffset = new THREE.Vector3(1.05 * eaterModel.root.scale.x, -0.02, 0)
            .applyEuler(eaterModel.root.rotation)
            .add(eaterModel.root.position);
          item.mesh.position.lerp(mouthOffset, Math.min(1, delta * 18));
        }
        const scale = Math.max(0.01, 1 - item.progress);
        item.mesh.scale.setScalar(scale);
        if (item.progress >= 1) {
          this.scene.remove(item.mesh);
          this.swallowingFood.splice(index, 1);
        }
      }
    }
  }

  setPaused(paused: boolean): void { this.paused = paused; this.lastTime = 0; }
  setHidden(hidden: boolean): void { this.hidden = hidden; this.lastTime = 0; this.scheduleFrame(); }
  setFpsLimit(fps: number): void { this.fpsLimit = fps; }
  setQuality(quality: Quality): void {
    const pixelRatio = quality === 'high' ? 1.5 : quality === 'medium' ? 1.25 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatio));
    this.environment.setQuality(quality);
    this.quality = quality;
    this.resize();
  }

  getDebugState(): { world: { width: number; height: number }; fish: { id: string; position: number[]; projected: number[]; scale: number; tailZ: number }[] } {
    return {
      world: { width: this.width, height: this.height },
      fish: [...this.fish].map(([id, model]) => {
        const projected = model.root.position.clone().project(this.camera);
        return { id, position: model.root.position.toArray(), projected: projected.toArray(), scale: model.root.scale.x, tailZ: model.sampleTailZ() };
      }),
    };
  }

  screenToNormalized(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width, y: 1 - (clientY - rect.top) / rect.height };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    if (this.documentVisibilityHandler) document.removeEventListener('visibilitychange', this.documentVisibilityHandler);
    this.fish.forEach((model) => { this.scene.remove(model.root); model.dispose(); });
    this.environment.dispose();
    this.foodGeometry.dispose();
    this.foodMaterial.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
