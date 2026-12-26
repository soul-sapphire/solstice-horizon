import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AssetLoader } from './AssetLoader';
import { CameraController } from './CameraController';
import { EventBus } from './EventBus';
import { GameLoop } from './GameLoop';
import { InputManager } from './InputManager';
import {
  createSunShaftsGradePass,
  SkySafeGTAOPass,
} from '../shaders/PostProcessPasses';
import {
  createProceduralTextureSet,
  type ProceduralTextureSet,
} from '../shaders/ProceduralTextures';
import type { GameSystem, GraphicsQuality, TimeOfDayPreset } from './Types';

interface DynamicPointLight {
  light: THREE.PointLight;
  remaining: number;
  duration: number;
  peakIntensity: number;
}

export class Engine {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly composer: EffectComposer;
  public readonly gtaoPass: SkySafeGTAOPass;
  public readonly bloomPass: UnrealBloomPass;
  public readonly sunShaftsPass: ShaderPass;
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly scene: THREE.Scene;
  public readonly events: EventBus;
  public readonly assets: AssetLoader;
  public readonly textures: ProceduralTextureSet;
  public readonly input: InputManager;
  public readonly cameraController: CameraController;
  public readonly loop: GameLoop;

  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly playerAuraLight: THREE.PointLight;
  public readonly sunDirection = new THREE.Vector3(0.58, 0.72, 0.38).normalize();
  public timeOfDay: TimeOfDayPreset = 'day';
  public graphicsQuality: GraphicsQuality = 'ultra';

  private readonly pmremGenerator: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly aoExcludedObjects: THREE.Object3D[] = [];

  private readonly systems: GameSystem[] = [];
  private readonly flashLights: DynamicPointLight[] = [];
  private shadowTargetPos = new THREE.Vector3();
  private renderFollowTarget = new THREE.Vector3();
  private readonly sunProj = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private onTimeChangedCallbacks: Array<(preset: TimeOfDayPreset) => void> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8fd6ff);
    this.scene.fog = new THREE.FogExp2(0xc7ebff, 0.0028);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremGenerator.compileEquirectangularShader();
    this.rebuildSkyEnvironment('day');

    this.hemiLight = new THREE.HemisphereLight(0xd9f2ff, 0x5c7d5e, 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d8, 2.5);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(110);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 240;
    const shadowHalfExtent = 55;
    this.sunLight.shadow.camera.left = -shadowHalfExtent;
    this.sunLight.shadow.camera.right = shadowHalfExtent;
    this.sunLight.shadow.camera.top = shadowHalfExtent;
    this.sunLight.shadow.camera.bottom = -shadowHalfExtent;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x8ad0ff, 0.72);
    this.rimLight.position.set(-60, 42, -55);
    this.scene.add(this.rimLight);

    this.playerAuraLight = new THREE.PointLight(0xff7744, 1.15, 8.5, 1.6);
    this.scene.add(this.playerAuraLight);

    for (let i = 0; i < 4; i++) {
      const pl = new THREE.PointLight(0xffffff, 0, 16, 1.4);
      this.scene.add(pl);
      this.flashLights.push({
        light: pl,
        remaining: 0,
        duration: 0.5,
        peakIntensity: 0,
      });
    }

    this.events = new EventBus();
    this.assets = new AssetLoader();
    this.textures = createProceduralTextureSet();
    this.input = new InputManager(canvas);
    this.cameraController = new CameraController(
      window.innerWidth / Math.max(1, window.innerHeight),
    );

    // HDR MSAA WebGLRenderTarget + GTAO Contact AO + Selective Bloom + Sun Shafts + Output
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(window.innerWidth * dpr)),
      Math.max(1, Math.floor(window.innerHeight * dpr)),
      {
        type: THREE.HalfFloatType,
        samples: 4,
      },
    );

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    const renderPass = new RenderPass(this.scene, this.cameraController.camera);

    const aoScale = 0.75;
    this.gtaoPass = new SkySafeGTAOPass(
      this.scene,
      this.cameraController.camera,
      Math.max(256, Math.floor(window.innerWidth * aoScale)),
      Math.max(256, Math.floor(window.innerHeight * aoScale)),
    );
    this.gtaoPass.blendIntensity = 0.58;
    this.gtaoPass.updateGtaoMaterial({
      radius: 1.35,
      distanceExponent: 1.5,
      thickness: 1.0,
      distanceFallOff: 0.9,
      scale: 1.05,
      samples: 10,
      screenSpaceRadius: false,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      rings: 2,
      samples: 8,
    });

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.46,
      0.55,
      0.8,
    );
    this.sunShaftsPass = createSunShaftsGradePass();
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.gtaoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.sunShaftsPass);
    this.composer.addPass(outputPass);

    this.loop = new GameLoop(this.updateFrame);
    window.addEventListener('resize', this.handleResize);
  }

  registerAOExcluded(obj: THREE.Object3D): void {
    this.aoExcludedObjects.push(obj);
    this.gtaoPass.setExcludedObjects(this.aoExcludedObjects);
  }

  cycleGraphicsQuality(): GraphicsQuality {
    const next: GraphicsQuality = this.graphicsQuality === 'ultra' ? 'high' : 'ultra';
    this.setGraphicsQuality(next);
    return next;
  }

  setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const isUltra = quality === 'ultra';
    this.gtaoPass.enabled = isUltra;
    this.sunShaftsPass.uniforms.uShaftStrength.value = isUltra ? 0.24 : 0.08;
  }

  private rebuildSkyEnvironment(preset: TimeOfDayPreset): void {
    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(20, 16, 12);
    const zenith =
      preset === 'day'
        ? new THREE.Color(0x2878e8)
        : preset === 'sunset'
          ? new THREE.Color(0x453b8a)
          : new THREE.Color(0x0c153a);
    const horizon =
      preset === 'day'
        ? new THREE.Color(0xcff0ff)
        : preset === 'sunset'
          ? new THREE.Color(0xffbe7d)
          : new THREE.Color(0x3a629e);
    const ground =
      preset === 'day'
        ? new THREE.Color(0x52804c)
        : preset === 'sunset'
          ? new THREE.Color(0x4d3a4b)
          : new THREE.Color(0x162238);

    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: zenith },
        uHorizon: { value: horizon },
        uGround: { value: ground },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(y, 0.65))
            : mix(uHorizon * 0.6, uGround, clamp(-y * 2.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const sphere = new THREE.Mesh(envGeo, envMat);
    envScene.add(sphere);

    const oldEnv = this.envRenderTarget;
    this.envRenderTarget = this.pmremGenerator.fromScene(envScene, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    oldEnv?.dispose();
    envGeo.dispose();
    envMat.dispose();
  }

  flashPointLight(
    pos: THREE.Vector3,
    colorHex: number,
    intensity = 10,
    duration = 0.55,
    distance = 16,
  ): void {
    let slot = this.flashLights.find((f) => f.remaining <= 0);
    if (!slot) {
      slot = this.flashLights[0];
    }
    slot.light.position.copy(pos).add(new THREE.Vector3(0, 1.5, 0));
    slot.light.color.setHex(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = intensity;
    slot.peakIntensity = intensity;
    slot.duration = duration;
    slot.remaining = duration;
  }

  setPlayerAuraColor(colorHex: number): void {
    this.playerAuraLight.color.setHex(colorHex);
  }

  onTimeOfDayChange(cb: (preset: TimeOfDayPreset) => void): void {
    this.onTimeChangedCallbacks.push(cb);
  }

  cycleTimeOfDay(): TimeOfDayPreset {
    const order: TimeOfDayPreset[] = ['day', 'sunset', 'twilight'];
    const next = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.setTimeOfDay(next);
    return next;
  }

  setTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeOfDay = preset;
    const fog = this.scene.fog as THREE.FogExp2;

    if (preset === 'day') {
      this.sunDirection.set(0.58, 0.72, 0.38).normalize();
      this.sunLight.color.setHex(0xfff4d8);
      this.sunLight.intensity = 2.5;
      this.hemiLight.color.setHex(0xd9f2ff);
      this.hemiLight.groundColor.setHex(0x5c7d5e);
      this.hemiLight.intensity = 1.15;
      this.rimLight.color.setHex(0x8ad0ff);
      this.rimLight.intensity = 0.72;
      fog.color.setHex(0xc7ebff);
      fog.density = 0.0028;
      this.bloomPass.strength = 0.46;
      this.renderer.toneMappingExposure = 1.08;
      this.playerAuraLight.intensity = 1.15;
      this.sunShaftsPass.uniforms.uSunColor.value.setHex(0xffe4ad);
    } else if (preset === 'sunset') {
      this.sunDirection.set(0.76, 0.24, -0.6).normalize();
      this.sunLight.color.setHex(0xffa761);
      this.sunLight.intensity = 2.6;
      this.hemiLight.color.setHex(0xffc3a6);
      this.hemiLight.groundColor.setHex(0x4b405c);
      this.hemiLight.intensity = 0.98;
      this.rimLight.color.setHex(0x9f7dff);
      this.rimLight.intensity = 0.92;
      fog.color.setHex(0xf2b99b);
      fog.density = 0.0033;
      this.bloomPass.strength = 0.58;
      this.renderer.toneMappingExposure = 1.12;
      this.playerAuraLight.intensity = 1.65;
      this.sunShaftsPass.uniforms.uSunColor.value.setHex(0xffa863);
    } else {
      this.sunDirection.set(-0.45, 0.62, -0.64).normalize();
      this.sunLight.color.setHex(0xa8c8ff);
      this.sunLight.intensity = 1.38;
      this.hemiLight.color.setHex(0x4f76ba);
      this.hemiLight.groundColor.setHex(0x212c47);
      this.hemiLight.intensity = 0.92;
      this.rimLight.color.setHex(0x5ce1e6);
      this.rimLight.intensity = 0.98;
      fog.color.setHex(0x1f345d);
      fog.density = 0.0035;
      this.bloomPass.strength = 0.7;
      this.renderer.toneMappingExposure = 1.16;
      this.playerAuraLight.intensity = 2.5;
      this.sunShaftsPass.uniforms.uSunColor.value.setHex(0x92beff);
    }

    this.rebuildSkyEnvironment(preset);
    for (const cb of this.onTimeChangedCallbacks) {
      cb(preset);
    }
    this.events.emit('world:timeChanged', { preset });
  }

  registerSystem(system: GameSystem): void {
    this.systems.push(system);
  }

  setFollowTarget(position: THREE.Vector3): void {
    this.renderFollowTarget.copy(position);
    this.playerAuraLight.position.set(position.x, position.y + 1.2, position.z);
  }

  start(): void {
    this.loop.start();
  }

  private updateFrame = (dt: number, elapsed: number): void => {
    this.input.update(dt);

    for (const f of this.flashLights) {
      if (f.remaining > 0) {
        f.remaining = Math.max(0, f.remaining - dt);
        f.light.intensity = f.peakIntensity * (f.remaining / f.duration);
      }
    }

    for (const system of this.systems) {
      system.update(dt, elapsed);
    }

    this.cameraController.update(dt, this.input, this.renderFollowTarget);
    this.updateShadowFrustum(this.renderFollowTarget);
    this.updateSunShaftUniforms();

    this.composer.render();
    this.input.endFrame();
  };

  private updateSunShaftUniforms(): void {
    const cam = this.cameraController.camera;
    cam.getWorldDirection(this.camForward);
    const dot = this.camForward.dot(this.sunDirection);
    const visible = THREE.MathUtils.smoothstep(dot, 0.15, 0.85);
    this.sunShaftsPass.uniforms.uSunVisible.value = visible;

    if (visible > 0.01) {
      this.sunProj
        .copy(cam.position)
        .addScaledVector(this.sunDirection, 300)
        .project(cam);
      this.sunShaftsPass.uniforms.uSunScreenPos.value.set(
        this.sunProj.x * 0.5 + 0.5,
        this.sunProj.y * 0.5 + 0.5,
      );
    }
  }

  private updateShadowFrustum(center: THREE.Vector3): void {
    const texelWorldSize = (55 * 2) / 2048;
    const snappedX = Math.round(center.x / texelWorldSize) * texelWorldSize;
    const snappedZ = Math.round(center.z / texelWorldSize) * texelWorldSize;

    this.shadowTargetPos.set(snappedX, center.y, snappedZ);
    this.sunLight.target.position.copy(this.shadowTargetPos);
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.position
      .copy(this.shadowTargetPos)
      .addScaledVector(this.sunDirection, 110);
    this.rimLight.position
      .copy(this.shadowTargetPos)
      .addScaledVector(this.sunDirection, -75)
      .add(new THREE.Vector3(0, 48, 0));
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.gtaoPass.setSize(Math.max(256, Math.floor(w * 0.75)), Math.max(256, Math.floor(h * 0.75)));
    this.bloomPass.setSize(w, h);
    this.cameraController.setAspect(w / h);
  };

  dispose(): void {
    this.loop.stop();
    window.removeEventListener('resize', this.handleResize);
    for (const system of this.systems) {
      system.dispose?.();
    }
    this.systems.length = 0;
    this.input.dispose();
    this.assets.dispose();
    this.textures.dispose();
    this.events.clear();
    this.envRenderTarget?.dispose();
    this.pmremGenerator.dispose();
    this.renderTarget.dispose();
    this.gtaoPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
