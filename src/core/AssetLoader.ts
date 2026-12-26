import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { VRMHumanBoneName } from '@pixiv/three-vrm';
import type { HumanoidBoneName } from './Types';

export interface CharacterVisualAdapter {
  readonly root: THREE.Group;
  getBone(name: HumanoidBoneName): THREE.Object3D | null;
  updateSecondary(dt: number, elapsed: number, worldVelocity: THREE.Vector3): void;
  setGliderVisible(visible: boolean, progress: number): void;
  setWeaponVisible(visible: boolean): void;
  dispose(): void;
}

export class AssetLoader {
  public readonly manager = new THREE.LoadingManager();
  private readonly gltfLoader: GLTFLoader;
  private readonly textureLoader: THREE.TextureLoader;
  private readonly gradientCache = new Map<string, THREE.DataTexture>();
  private readonly vrmCache = new Map<string, VRM>();
  private softParticleTex: THREE.CanvasTexture | null = null;

  constructor() {
    this.textureLoader = new THREE.TextureLoader(this.manager);
    this.gltfLoader = new GLTFLoader(this.manager);
    this.gltfLoader.register((parser) => new VRMLoaderPlugin(parser));
  }

  /**
   * Creates or returns a cached 3-band (or N-band) DataTexture for MeshToonMaterial.
   */
  getToonGradientTexture(steps: readonly number[] = [72, 168, 255]): THREE.DataTexture {
    const key = steps.join(',');
    const existing = this.gradientCache.get(key);
    if (existing) return existing;

    const data = new Uint8Array(steps.length * 4);
    for (let i = 0; i < steps.length; i++) {
      const v = Math.max(0, Math.min(255, Math.round(steps[i])));
      data[i * 4 + 0] = v;
      data[i * 4 + 1] = v;
      data[i * 4 + 2] = v;
      data[i * 4 + 3] = 255;
    }

    const texture = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    this.gradientCache.set(key, texture);
    return texture;
  }

  getSoftParticleTexture(): THREE.CanvasTexture {
    if (this.softParticleTex) return this.softParticleTex;

    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.5,
        2,
        size * 0.5,
        size * 0.5,
        size * 0.5,
      );
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.85)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    this.softParticleTex = tex;
    return tex;
  }

  async loadTexture(url: string): Promise<THREE.Texture> {
    return this.textureLoader.loadAsync(url);
  }

  /**
   * Loads a `.vrm` file via @pixiv/three-vrm and wraps it in CharacterVisualAdapter
   * so ProceduralAnimator can drive any dropped-in VRM model directly.
   */
  async loadVRMCharacter(url: string): Promise<CharacterVisualAdapter> {
    let vrm = this.vrmCache.get(url);
    if (!vrm) {
      const gltf = await this.gltfLoader.loadAsync(url);
      const loadedVrm = gltf.userData.vrm as VRM | undefined;
      if (!loadedVrm) {
        throw new Error(`Loaded glTF at "${url}" did not contain valid VRM metadata.`);
      }
      VRMUtils.removeUnnecessaryVertices(loadedVrm.scene);
      VRMUtils.combineSkeletons(loadedVrm.scene);
      VRMUtils.rotateVRM0(loadedVrm);
      loadedVrm.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.vrmCache.set(url, loadedVrm);
      vrm = loadedVrm;
    }

    const root = new THREE.Group();
    root.add(vrm.scene);

    return {
      root,
      getBone: (name: HumanoidBoneName) =>
        vrm.humanoid?.getNormalizedBoneNode(name as VRMHumanBoneName) ?? null,
      updateSecondary: (dt: number) => {
        vrm.update(dt);
      },
      setGliderVisible: () => {
        // Glider wings can be attached to chest bone when VRM is active
      },
      setWeaponVisible: () => {
        // Weapon socket attaches to rightHand normalized bone
      },
      dispose: () => {
        VRMUtils.deepDispose(vrm.scene);
      },
    };
  }

  dispose(): void {
    for (const tex of this.gradientCache.values()) {
      tex.dispose();
    }
    this.gradientCache.clear();
    this.softParticleTex?.dispose();
    this.softParticleTex = null;
    for (const vrm of this.vrmCache.values()) {
      VRMUtils.deepDispose(vrm.scene);
    }
    this.vrmCache.clear();
  }
}
