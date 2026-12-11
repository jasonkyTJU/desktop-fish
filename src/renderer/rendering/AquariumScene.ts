import * as THREE from 'three';
import { createPhotoFish, preparePhotoFish, type PhotoFish } from './photo-fish';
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
  private fish = new Map<string, PhotoFish>();
  private loadingFish = new Set<string>();
  private failedFish = new Set<string>();
  private lastLoadError = '';
  private food = new Map<string, THREE.Mesh>();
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
  private readonly foodGeometry = new THREE.SphereGeometry(0.055, 7, 5);
  private readonly foodMaterial = new THREE.MeshStandardMaterial({ color: '#a67839', roughness: 0.9 });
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
    this.camera.position.set(0, 0.25, 27);
    this.camera.lookAt(0, 0, 0);
    this.scene.fog = new THREE.FogExp2('#afd9ca', 0.007);
    const hemisphere = new THREE.HemisphereLight('#f4ffe9', '#6c8c75', 2.1);
    const sun = new THREE.DirectionalLight('#fff1ce', 1.8);
    sun.position.set(-10, 15, 14);
    const fill = new THREE.DirectionalLight('#d9efeb', 1.7);
    fill.position.set(10, 2, 7);
    this.scene.add(hemisphere, sun, fill);
    this.environment = createEnvironment(this.scene);
    this.setQuality(quality);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.documentVisibilityHandler = () => this.scheduleFrame();
    document.addEventListener('visibilitychange', this.documentVisibilityHandler);
    this.scheduleFrame();
    void preparePhotoFish().then(() => {
      if (!this.disposed) this.callbacks.onReady();
    }).catch((error) => {
      if (this.lastLoadError) return;
      this.lastLoadError = String(error);
      this.callbacks.onError(`真实鱼模型加载失败：${error instanceof Error ? error.message : String(error)}`);
    });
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
    this.environment.setSurfaceY(this.simulation.getSurfaceY() - this.height / 2);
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
    this.syncFood();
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
      if (!model && !this.loadingFish.has(fish.id) && !this.failedFish.has(fish.id)) {
        this.loadingFish.add(fish.id);
        void preparePhotoFish().then(() => {
          if (this.disposed || !this.simulation.getFish().some((item) => item.id === fish.id)) return;
          const photo = createPhotoFish(fish.speciesId);
          photo.root.rotation.y = fish.velocity.x >= 0 ? 0 : -Math.PI;
          this.fish.set(fish.id, photo);
          this.scene.add(photo.root);
          photo.setDetail(this.renderer.getPixelRatio() <= 1 ? 'low' : 'high');
        }).catch((error) => {
          this.failedFish.add(fish.id);
          if (!this.lastLoadError) {
            this.lastLoadError = String(error);
            this.callbacks.onError(`鱼类资源加载失败：${error instanceof Error ? error.message : String(error)}`);
          }
        }).finally(() => this.loadingFish.delete(fish.id));
        continue;
      }
      if (!model) continue;
      model.root.position.set(
        fish.position.x - this.width / 2,
        fish.position.y - this.height / 2,
        1.2 + (fish.position.z / this.simulation.getWorld().depth - 0.5) * 0.5,
      );
      const facing = fish.velocity.x >= 0 ? 0 : -Math.PI;
      let difference = facing - model.root.rotation.y;
      difference = Math.atan2(Math.sin(difference), Math.cos(difference));
      model.root.rotation.y += difference * Math.min(1, delta * 5.5);
      if (!this.paused) model.root.rotation.z = THREE.MathUtils.lerp(model.root.rotation.z, THREE.MathUtils.clamp(fish.velocity.y * 0.08, -0.16, 0.16), Math.min(1, delta * 4));
      model.update(this.paused ? 0 : delta, fish);
      const sizeFactor = Number.isFinite(fish.size) && fish.size > 0 ? THREE.MathUtils.clamp(fish.size / 15, 0.8, 1.35) : 1;
      model.root.scale.setScalar(7.5 * sizeFactor);
    }
    for (const [id, model] of this.fish) {
      if (!activeIds.has(id)) { this.scene.remove(model.root); model.dispose(); this.fish.delete(id); }
    }
  }

  private syncFood(): void {
    const activeIds = new Set<string>();
    for (const food of this.simulation.getFood()) {
      activeIds.add(food.id);
      let mesh = this.food.get(food.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.foodGeometry, this.foodMaterial);
        this.food.set(food.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(food.position.x - this.width / 2, food.position.y - this.height / 2 + Math.max(0, 0.8 - food.age * 2.5), 1.2 + (food.position.z / this.simulation.getWorld().depth - 0.5) * 0.5);
      mesh.scale.setScalar(Math.max(0.05, food.opacity));
    }
    for (const [id, mesh] of this.food) {
      if (!activeIds.has(id)) { this.scene.remove(mesh); this.food.delete(id); }
    }
  }

  setPaused(paused: boolean): void { this.paused = paused; this.lastTime = 0; }
  setHidden(hidden: boolean): void { this.hidden = hidden; this.lastTime = 0; this.scheduleFrame(); }
  setFpsLimit(fps: number): void { this.fpsLimit = fps; }
  setQuality(quality: Quality): void {
    const pixelRatio = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatio));
    this.environment.setQuality(quality);
    this.fish.forEach((model) => model.setDetail(quality === 'low' ? 'low' : 'high'));
    this.resize();
  }

  getDebugState(): { world: { width: number; height: number }; fish: { id: string; position: number[]; projected: number[]; scale: number }[] } {
    return {
      world: { width: this.width, height: this.height },
      fish: [...this.fish].map(([id, model]) => {
        const projected = model.root.position.clone().project(this.camera);
        return { id, position: model.root.position.toArray(), projected: projected.toArray(), scale: model.root.scale.x };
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
