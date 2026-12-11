import * as THREE from 'three';

export interface Environment {
  update(time: number, width: number, height: number): void;
  setQuality(quality: 'high' | 'medium' | 'low'): void;
  setSurfaceY(y: number): void;
  setBottomY(y: number): void;
  dispose(): void;
}

export const SAND_BOTTOM_Y = -6.2;

function sandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#d5cba5';
  context.fillRect(0, 0, 512, 256);
  let seed = 417;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 12000; i += 1) {
    const light = Math.round(110 + random() * 100);
    context.fillStyle = `rgba(${light + 25},${light + 18},${light},${0.08 + random() * 0.15})`;
    context.fillRect(random() * 512, random() * 256, random() * 2 + 0.5, random() * 1.5 + 0.5);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function plant(group: THREE.Group, x: number, height: number, color: string, seed: number): THREE.Group {
  const plantGroup = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.78, side: THREE.DoubleSide });
  const count = 5 + seed % 5;
  for (let index = 0; index < count; index += 1) {
    const leafHeight = height * (0.55 + ((index * 47 + seed * 13) % 60) / 100);
    const bend = ((index % 3) - 1) * 0.75 + Math.sin(index * 8.3) * 0.35;
    const points = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(bend * 0.25, leafHeight * 0.33, 0),
      new THREE.Vector3(bend, leafHeight * 0.7, 0.08),
      new THREE.Vector3(bend * 0.65, leafHeight, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(points);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.045, 5, false), material);
    plantGroup.add(stem);
    for (let leafIndex = 1; leafIndex <= 3; leafIndex += 1) {
      const leafShape = new THREE.Shape();
      leafShape.moveTo(0, 0);
      leafShape.quadraticCurveTo(0.28, 0.24, 0.12, 0.85);
      leafShape.quadraticCurveTo(-0.16, 0.48, 0, 0);
      const leafGeometry = new THREE.ShapeGeometry(leafShape, 10);
      const positions = leafGeometry.getAttribute('position');
      for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const y = positions.getY(vertex);
        positions.setZ(vertex, Math.sin(y * Math.PI) * 0.16);
        positions.setX(vertex, positions.getX(vertex) + Math.sin(y * 2.2) * 0.09);
      }
      leafGeometry.computeVertexNormals();
      const leaf = new THREE.Mesh(leafGeometry, material);
      leaf.position.copy(curve.getPoint(leafIndex / 4));
      leaf.rotation.z = (index + leafIndex) % 2 === 0 ? -0.9 : 0.9;
      leaf.scale.setScalar(0.7 + leafHeight * 0.1);
      plantGroup.add(leaf);
    }
  }
  plantGroup.position.set(x, -5.35, -3 + (seed % 6));
  plantGroup.userData.swayPhase = seed * 0.7;
  group.add(plantGroup);
  return plantGroup;
}

export function createEnvironment(scene: THREE.Scene): Environment {
  const root = new THREE.Group();
  scene.add(root);
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 180),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vWorld; void main(){vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        varying vec3 vWorld; uniform float uTime;
        void main(){
          float vertical=clamp((vWorld.y+14.)/28.,0.,1.);
          vec3 top=vec3(.40,.72,.72); vec3 bottom=vec3(.60,.77,.65);
          vec3 col=mix(bottom,top,smoothstep(0.,1.,vertical));
          float light=exp(-pow((vWorld.x+10.)*.06,2.));
          col+=light*.055;
          gl_FragColor=vec4(col,1.);
        }`,
      depthWrite: false,
    }),
  );
  backdrop.position.set(0, 0, -8);
  root.add(backdrop);

  const sandGeometry = new THREE.PlaneGeometry(100, 25, 100, 32);
  const sandPositions = sandGeometry.getAttribute('position');
  for (let index = 0; index < sandPositions.count; index += 1) {
    const x = sandPositions.getX(index);
    const y = sandPositions.getY(index);
    sandPositions.setZ(index, Math.sin(x * 1.6 + y * 0.45) * 0.055 + Math.sin(y * 3.2) * 0.035);
  }
  sandGeometry.computeVertexNormals();
  const sand = new THREE.Mesh(
    sandGeometry,
    new THREE.MeshStandardMaterial({ map: sandTexture(), color: '#e1d6ae', roughness: 0.94, side: THREE.DoubleSide }),
  );
  sand.rotation.x = -Math.PI / 2 + 0.38;
  sand.position.set(0, SAND_BOTTOM_Y, 0);
  root.add(sand);

  const caustics = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 25),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uStrength: { value: 0.11 } },
      vertexShader: `varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        varying vec2 vUv; uniform float uTime; uniform float uStrength;
        void main(){
          vec2 p=vUv*vec2(48.,14.);
          float a=sin(p.x*1.7+sin(p.y*1.8+uTime*.24));
          float b=sin(p.y*2.3+sin(p.x*1.3-uTime*.19));
          float c=pow(max(0.,1.-abs(a+b)*1.7),5.);
          gl_FragColor=vec4(.96,1.,.82,c*uStrength);
        }`,
    }),
  );
  caustics.rotation.x = -Math.PI / 2 + 0.38;
  caustics.position.set(0, SAND_BOTTOM_Y + 0.04, 0);
  root.add(caustics);

  const plants: THREE.Group[] = [];
  const colors = ['#497d58', '#538e62', '#75a56a', '#3d7756', '#8ca566'];
  [-16, -12, -8, -3, 4, 9, 13, 17].forEach((x, index) => {
    plants.push(plant(root, x, 3.8 + (index % 4), colors[index % colors.length]!, index + 2));
  });

  const rockMaterial = new THREE.MeshStandardMaterial({ color: '#8e9c88', roughness: 0.95 });
  [[-9, -4.7, 2, 1.9], [-7.7, -5, 1.3, 1.1], [7, -4.8, 0, 1.7], [8.5, -5.1, -1, 1.1]].forEach(([x = 0, y = 0, z = 0, scale = 1], index) => {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(scale, 1), rockMaterial);
    rock.scale.set(1.25, 0.68, 0.9);
    rock.rotation.set(index * 0.5, index, index * 0.22);
    rock.position.set(x, y, z);
    root.add(rock);
  });

  const bubbleCount = 38;
  const bubbles = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshPhysicalMaterial({ color: '#e7fff4', transparent: true, opacity: 0.42, roughness: 0.1, metalness: 0.05 }),
    bubbleCount,
  );
  root.add(bubbles);
  const dummy = new THREE.Object3D();
  const surface = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 30),
    new THREE.MeshPhysicalMaterial({ color: '#b9f0e7', transparent: true, opacity: 0.12, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide }),
  );
  surface.rotation.x = Math.PI / 2;
  surface.position.y = 5.8;
  root.add(surface);

  const rays = new THREE.Group();
  for (let index = 0; index < 4; index += 1) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(1.8 + index * 0.4, 16), new THREE.MeshBasicMaterial({ color: '#e7f7cf', transparent: true, opacity: 0.035, depthWrite: false }));
    ray.position.set(-11 + index * 6, 1.5, -5.5);
    ray.rotation.z = -0.23;
    rays.add(ray);
  }
  root.add(rays);
  let quality: 'high' | 'medium' | 'low' = 'high';

  return {
    update(time, width, height) {
      backdrop.scale.set(1, 1, 1);
      (backdrop.material as THREE.ShaderMaterial).uniforms.uTime!.value = time;
      (caustics.material as THREE.ShaderMaterial).uniforms.uTime!.value = time;
      plants.forEach((item, index) => {
        item.rotation.z = Math.sin(time * 0.45 + index * 0.8) * (quality === 'low' ? 0.018 : 0.035);
      });
      const active = quality === 'high' ? bubbleCount : quality === 'medium' ? 22 : 10;
      bubbles.count = active;
      for (let index = 0; index < active; index += 1) {
        const y = ((time * (0.28 + index % 5 * 0.05) + index * 0.83) % 12) - 5.2;
        dummy.position.set(Math.sin(index * 13.5) * width * 0.44 + Math.sin(time + index) * 0.14, y, -3 + (index % 8) * 0.8);
        dummy.scale.setScalar(0.55 + (index % 4) * 0.25);
        dummy.updateMatrix();
        bubbles.setMatrixAt(index, dummy.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    },
    setSurfaceY(y) { surface.position.y = y; },
    setBottomY(y) {
      sand.position.y = y;
      caustics.position.y = y + 0.04;
      plants.forEach((plantGroup) => { plantGroup.position.y = y + 0.35; });
      let rockIndex = 0;
      root.children.forEach((child) => {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.DodecahedronGeometry) {
          child.position.y = y + [1.55, 0.8, 1.4, 0.7][rockIndex++]!;
        }
      });
    },
    dispose() {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => {
          materials.add(material);
          Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) textures.add(value); });
        });
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      scene.remove(root);
    },
    setQuality(value) {
      quality = value;
      (caustics.material as THREE.ShaderMaterial).uniforms.uStrength!.value = value === 'low' ? 0 : value === 'medium' ? 0.07 : 0.11;
      rays.visible = value !== 'low';
    },
  };
}
