import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { EventBus } from '../core/EventBus';
import type {
  CylinderCollider,
  ElementType,
  InteractivePrompt,
  MinimapMarker,
  TerrainQuery,
  WindCurrentVolume,
} from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import {
  attachAnimeOutline,
  createAnimeToonMaterial,
  createStylizedPBRMaterial,
} from '../shaders/ToonMaterials';

interface ChestEntity {
  id: string;
  tier: 'Common' | 'Exquisite' | 'Precious' | 'Luxurious';
  group: THREE.Group;
  lidPivot: THREE.Group;
  glowOrb: THREE.Mesh;
  position: THREE.Vector3;
  opened: boolean;
  locked: boolean;
  openAnim: number;
}

interface ShrineEntity {
  id: string;
  name: string;
  group: THREE.Group;
  crystal: THREE.Mesh;
  ringOuter: THREE.Mesh;
  ringInner: THREE.Mesh;
  position: THREE.Vector3;
  activated: boolean;
}

interface ShardEntity {
  id: string;
  group: THREE.Group;
  crystal: THREE.Mesh;
  ring: THREE.Mesh;
  position: THREE.Vector3;
  collected: boolean;
}

interface MonolithEntity {
  id: string;
  element: ElementType;
  group: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  position: THREE.Vector3;
  lit: boolean;
}

interface WindVisual {
  volume: WindCurrentVolume;
  rings: THREE.Mesh[];
}

export class Landmarks {
  public readonly group = new THREE.Group();
  public readonly colliders: CylinderCollider[] = [];
  public readonly windCurrents: WindCurrentVolume[] = [];

  private readonly chests: ChestEntity[] = [];
  private readonly shrines: ShrineEntity[] = [];
  private readonly shards: ShardEntity[] = [];
  private readonly monoliths: MonolithEntity[] = [];
  private readonly windVisuals: WindVisual[] = [];
  private readonly waterfallUniforms = { uTime: { value: 0 } };
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    terrain: TerrainQuery,
    assets: AssetLoader,
    textures: ProceduralTextureSet,
    private readonly events: EventBus,
  ) {
    this.group.name = 'Landmarks';

    this.buildShrines(terrain, assets, textures);
    this.buildStoneBridgeAndRuins(terrain, textures);
    this.buildWaterfall(terrain, textures);
    this.buildChests(terrain, assets);
    this.buildWindCurrents(terrain);
    this.buildStarlightShards(terrain, assets);
    this.buildResonanceMonoliths(terrain, textures);
  }

  private buildShrines(
    terrain: TerrainQuery,
    assets: AssetLoader,
    textures: ProceduralTextureSet,
  ): void {
    const shrineSpecs = [
      { id: 'shrine_meadow', name: 'Dawnvale Astral Obelisk', x: 16, z: 4, scale: 0.94 },
      { id: 'shrine_peak', name: 'Horizon Beacon Spire', x: 0, z: -78, scale: 1.45 },
    ];

    const stoneMat = createStylizedPBRMaterial({
      color: 0xe3e9f4,
      map: textures.runeStoneAlbedo,
      normalMap: textures.runeStoneNormal,
      normalScale: 1.1,
      roughness: 0.72,
      metalness: 0.08,
    });
    const goldMat = createStylizedPBRMaterial({
      color: 0xf4cf76,
      emissive: 0x5c4212,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.86,
    });
    const crystalMat = createAnimeToonMaterial(assets, {
      color: 0x6bffd2,
      emissive: 0x26f5ba,
      emissiveIntensity: 1.65,
      gradientSteps: [150, 220, 255],
    });

    const baseGeo = new THREE.CylinderGeometry(1.5, 2.0, 0.7, 8);
    const pillarGeo = new THREE.CylinderGeometry(0.55, 0.85, 2.2, 6);
    const crystalGeo = new THREE.OctahedronGeometry(0.68, 0);
    const ringGeo = new THREE.TorusGeometry(1.1, 0.06, 8, 28);

    this.disposables.push(
      stoneMat,
      goldMat,
      crystalMat,
      baseGeo,
      pillarGeo,
      crystalGeo,
      ringGeo,
    );

    for (const spec of shrineSpecs) {
      const y = terrain.getHeightAt(spec.x, spec.z);
      const root = new THREE.Group();
      root.position.set(spec.x, y, spec.z);
      root.scale.setScalar(spec.scale);

      const base = new THREE.Mesh(baseGeo, stoneMat);
      base.position.y = 0.35;
      base.castShadow = true;
      base.receiveShadow = true;
      attachAnimeOutline(base, 0.025);

      const pillar = new THREE.Mesh(pillarGeo, stoneMat);
      pillar.position.y = 1.65;
      pillar.castShadow = true;
      attachAnimeOutline(pillar, 0.022);

      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      crystal.position.y = 3.75;
      attachAnimeOutline(crystal, 0.025, 0x0b3a30);

      const ringOuter = new THREE.Mesh(ringGeo, goldMat);
      ringOuter.position.y = 3.75;

      const ringInner = new THREE.Mesh(ringGeo, goldMat);
      ringInner.position.y = 3.75;
      ringInner.scale.setScalar(0.75);
      ringInner.rotation.x = Math.PI * 0.4;

      root.add(base, pillar, crystal, ringOuter, ringInner);
      this.group.add(root);

      this.shrines.push({
        id: spec.id,
        name: spec.name,
        group: root,
        crystal,
        ringOuter,
        ringInner,
        position: new THREE.Vector3(spec.x, y, spec.z),
        activated: false,
      });

      this.colliders.push({
        id: spec.id,
        x: spec.x,
        z: spec.z,
        minY: y - 0.5,
        maxY: y + 3.2 * spec.scale,
        radius: 1.55 * spec.scale,
        climbable: false,
      });
    }
  }

  private buildStoneBridgeAndRuins(
    terrain: TerrainQuery,
    textures: ProceduralTextureSet,
  ): void {
    const stoneMat = createStylizedPBRMaterial({
      color: 0xdce2ef,
      map: textures.runeStoneAlbedo,
      normalMap: textures.runeStoneNormal,
      normalScale: 1.15,
      roughness: 0.74,
      metalness: 0.08,
    });
    const lanternGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe68a).multiplyScalar(1.4),
    });
    this.disposables.push(stoneMat, lanternGlowMat);

    const bridgeGroup = new THREE.Group();
    const bridgeCenter = new THREE.Vector3(-20, terrain.waterLevel + 0.85, -24);
    bridgeGroup.position.copy(bridgeCenter);
    bridgeGroup.rotation.y = 0.65;

    const deckGeo = new THREE.BoxGeometry(16, 0.55, 3.8);
    const railGeo = new THREE.BoxGeometry(15.6, 0.65, 0.25);
    const lanternPostGeo = new THREE.CylinderGeometry(0.14, 0.18, 1.35, 6);
    const lanternBulbGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.disposables.push(deckGeo, railGeo, lanternPostGeo, lanternBulbGeo);

    const deck = new THREE.Mesh(deckGeo, stoneMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    attachAnimeOutline(deck, 0.02);
    bridgeGroup.add(deck);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, stoneMat);
      rail.position.set(0, 0.55, side * 1.75);
      rail.castShadow = true;
      attachAnimeOutline(rail, 0.015);
      bridgeGroup.add(rail);

      for (const lx of [-6.5, 0, 6.5]) {
        const post = new THREE.Mesh(lanternPostGeo, stoneMat);
        post.position.set(lx, 1.0, side * 1.75);
        attachAnimeOutline(post, 0.014);
        const bulb = new THREE.Mesh(lanternBulbGeo, lanternGlowMat);
        bulb.position.set(lx, 1.85, side * 1.75);
        bridgeGroup.add(post, bulb);
      }
    }
    this.group.add(bridgeGroup);

    const ruinLocations = [
      { x: 32, z: -26, yaw: 0.4 },
      { x: -38, z: -48, yaw: -0.5 },
      { x: 22, z: -56, yaw: 0.9 },
    ];
    const colGeo = new THREE.CylinderGeometry(0.45, 0.58, 5.2, 8);
    const lintelGeo = new THREE.BoxGeometry(5.6, 0.85, 1.15);
    this.disposables.push(colGeo, lintelGeo);

    ruinLocations.forEach((loc, idx) => {
      const y = terrain.getHeightAt(loc.x, loc.z);
      const arch = new THREE.Group();
      arch.position.set(loc.x, y, loc.z);
      arch.rotation.y = loc.yaw;

      const leftCol = new THREE.Mesh(colGeo, stoneMat);
      leftCol.position.set(-2.1, 2.6, 0);
      leftCol.castShadow = true;
      attachAnimeOutline(leftCol, 0.02);

      const rightCol = new THREE.Mesh(colGeo, stoneMat);
      rightCol.position.set(2.1, 2.6, 0);
      rightCol.castShadow = true;
      attachAnimeOutline(rightCol, 0.02);

      const lintel = new THREE.Mesh(lintelGeo, stoneMat);
      lintel.position.set(0, 5.35, 0);
      lintel.castShadow = true;
      attachAnimeOutline(lintel, 0.02);

      arch.add(leftCol, rightCol, lintel);
      this.group.add(arch);

      const cos = Math.cos(loc.yaw);
      const sin = Math.sin(loc.yaw);
      for (const lx of [-2.1, 2.1]) {
        this.colliders.push({
          id: `ruin_col_${idx}_${lx}`,
          x: loc.x + lx * cos,
          z: loc.z - lx * sin,
          minY: y - 0.5,
          maxY: y + 5.6,
          radius: 0.65,
          climbable: true,
        });
      }
    });
  }

  private buildWaterfall(terrain: TerrainQuery, textures: ProceduralTextureSet): void {
    // Cascading cliff waterfall flowing from Sovereign's Spire flank down into Mirage Lagoon
    const wfGeo = new THREE.PlaneGeometry(5.2, 22, 8, 16);
    const wfMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.waterfallUniforms.uTime,
        uNoiseTex: { value: textures.waterNoise },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uNoiseTex;
        varying vec2 vUv;
        void main() {
          vec2 flowUv = vec2(vUv.x * 2.0, vUv.y * 3.0 + uTime * 1.6);
          float n = texture2D(uNoiseTex, flowUv).r;
          float n2 = texture2D(uNoiseTex, vec2(vUv.x * 3.5, vUv.y * 5.0 + uTime * 2.4)).g;
          float foam = smoothstep(0.45, 0.78, n * 0.6 + n2 * 0.4);
          float bottomSplash = smoothstep(0.22, 0.0, vUv.y);
          vec3 col = mix(vec3(0.24, 0.72, 0.96), vec3(0.95, 0.99, 1.0), clamp(foam + bottomSplash, 0.0, 1.0));
          float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float alpha = mix(0.62, 0.95, foam + bottomSplash) * edgeFade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const wfMesh = new THREE.Mesh(wfGeo, wfMat);
    wfMesh.position.set(-16, terrain.waterLevel + 10.5, -45);
    wfMesh.rotation.x = -0.32;
    wfMesh.rotation.y = 0.28;
    this.group.add(wfMesh);

    const splashRingGeo = new THREE.RingGeometry(1.6, 3.6, 24);
    splashRingGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const splashMesh = new THREE.Mesh(splashRingGeo, splashMat);
    splashMesh.position.set(-15, terrain.waterLevel + 0.14, -40);
    this.group.add(splashMesh);

    this.disposables.push(wfGeo, wfMat, splashRingGeo, splashMat);
  }

  private buildChests(terrain: TerrainQuery, assets: AssetLoader): void {
    const chestSpecs: Array<{
      id: string;
      tier: 'Common' | 'Exquisite' | 'Precious' | 'Luxurious';
      x: number;
      z: number;
      yaw: number;
      locked?: boolean;
    }> = [
      { id: 'chest_1', tier: 'Common', x: -12, z: -2, yaw: 0.4 },
      { id: 'chest_2', tier: 'Exquisite', x: 52, z: 18, yaw: -0.7 },
      { id: 'chest_3', tier: 'Exquisite', x: -56, z: 22, yaw: 1.1 },
      { id: 'chest_4', tier: 'Common', x: 24, z: 54, yaw: 2.3 },
      { id: 'chest_5', tier: 'Precious', x: 0, z: -70, yaw: 0 },
      { id: 'chest_monolith_lux', tier: 'Luxurious', x: 32, z: -26, yaw: 0.2, locked: true },
    ];

    const bodyGeo = new THREE.BoxGeometry(1.15, 0.58, 0.8);
    const lidGeo = new THREE.BoxGeometry(1.2, 0.34, 0.84);
    lidGeo.translate(0, 0.17, 0.42);
    const glowGeo = new THREE.SphereGeometry(0.24, 12, 10);

    const woodMat = createAnimeToonMaterial(assets, { color: 0x8f4e2a });
    const exquisiteMat = createAnimeToonMaterial(assets, { color: 0x2c6eb5 });
    const preciousMat = createAnimeToonMaterial(assets, {
      color: 0xd9a13b,
      emissive: 0x452800,
      emissiveIntensity: 0.35,
    });
    const luxuriousMat = createAnimeToonMaterial(assets, {
      color: 0xffd263,
      emissive: 0xff9d2e,
      emissiveIntensity: 0.55,
    });
    const trimMat = createAnimeToonMaterial(assets, { color: 0xf4cf76 });
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffea88).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.95,
    });

    this.disposables.push(
      bodyGeo,
      lidGeo,
      glowGeo,
      woodMat,
      exquisiteMat,
      preciousMat,
      luxuriousMat,
      trimMat,
      glowMat,
    );

    for (const spec of chestSpecs) {
      const y = terrain.getHeightAt(spec.x, spec.z);
      const root = new THREE.Group();
      root.position.set(spec.x, y, spec.z);
      root.rotation.y = spec.yaw;
      root.visible = !spec.locked;

      const bodyMat =
        spec.tier === 'Luxurious'
          ? luxuriousMat
          : spec.tier === 'Precious'
            ? preciousMat
            : spec.tier === 'Exquisite'
              ? exquisiteMat
              : woodMat;

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 0.29;
      body.castShadow = true;
      body.receiveShadow = true;
      attachAnimeOutline(body, 0.018);

      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, 0.58, -0.42);
      const lid = new THREE.Mesh(lidGeo, trimMat);
      lid.castShadow = true;
      attachAnimeOutline(lid, 0.018);
      lidPivot.add(lid);

      const glowOrb = new THREE.Mesh(glowGeo, glowMat);
      glowOrb.position.set(0, 0.95, 0);

      root.add(body, lidPivot, glowOrb);
      this.group.add(root);

      this.chests.push({
        id: spec.id,
        tier: spec.tier,
        group: root,
        lidPivot,
        glowOrb,
        position: new THREE.Vector3(spec.x, y, spec.z),
        opened: false,
        locked: Boolean(spec.locked),
        openAnim: 0,
      });
    }
  }

  private buildWindCurrents(terrain: TerrainQuery): void {
    const spots = [
      { id: 'wind_meadow', x: -4, z: 2, radius: 4.5, height: 22, liftSpeed: 10.5 },
      { id: 'wind_river', x: -24, z: -32, radius: 4.5, height: 26, liftSpeed: 11.5 },
      { id: 'wind_peak_base', x: 18, z: -48, radius: 5.0, height: 32, liftSpeed: 12.5 },
      { id: 'wind_peak_summit', x: 0, z: -64, radius: 5.0, height: 24, liftSpeed: 11.0 },
    ];

    const ringGeo = new THREE.TorusGeometry(1, 0.045, 6, 32);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7effd8,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(ringGeo, ringMat);

    for (const s of spots) {
      const groundY = Math.max(terrain.waterLevel, terrain.getHeightAt(s.x, s.z));
      const volume: WindCurrentVolume = {
        id: s.id,
        position: new THREE.Vector3(s.x, groundY, s.z),
        radius: s.radius,
        height: s.height,
        liftSpeed: s.liftSpeed,
      };
      this.windCurrents.push(volume);

      const rings: THREE.Mesh[] = [];
      for (let r = 0; r < 5; r++) {
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(s.x, groundY + r * (s.height / 5), s.z);
        ring.scale.setScalar(s.radius * 0.72);
        this.group.add(ring);
        rings.push(ring);
      }
      this.windVisuals.push({ volume, rings });
    }
  }

  private buildStarlightShards(terrain: TerrainQuery, assets: AssetLoader): void {
    const spots = [
      { id: 'shard_1', x: -4, z: 2, offsetY: 11.0 },
      { id: 'shard_2', x: -20, z: -24, offsetY: 3.8 },
      { id: 'shard_3', x: -22, z: -14, offsetY: 2.6 },
      { id: 'shard_4', x: 32, z: -26, offsetY: 7.4 },
      { id: 'shard_5', x: 18, z: -48, offsetY: 18.0 },
      { id: 'shard_6', x: 62, z: -18, offsetY: 3.0 },
      { id: 'shard_7', x: -66, z: 28, offsetY: 2.8 },
      { id: 'shard_8', x: 0, z: -78, offsetY: 6.2 },
    ];

    const crystalGeo = new THREE.OctahedronGeometry(0.48, 0);
    const ringGeo = new THREE.TorusGeometry(0.74, 0.04, 8, 24);
    const crystalMat = createAnimeToonMaterial(assets, {
      color: 0x76ffd9,
      emissive: 0x3bf5c0,
      emissiveIntensity: 1.7,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffe885).multiplyScalar(1.35),
    });
    this.disposables.push(crystalGeo, ringGeo, crystalMat, ringMat);

    for (const s of spots) {
      const ground = Math.max(terrain.waterLevel, terrain.getHeightAt(s.x, s.z));
      const pos = new THREE.Vector3(s.x, ground + s.offsetY, s.z);
      const group = new THREE.Group();
      group.position.copy(pos);

      const crystal = new THREE.Mesh(crystalGeo, crystalMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI * 0.35;
      group.add(crystal, ring);
      this.group.add(group);

      this.shards.push({
        id: s.id,
        group,
        crystal,
        ring,
        position: pos,
        collected: false,
      });
    }
  }

  private buildResonanceMonoliths(
    terrain: TerrainQuery,
    textures: ProceduralTextureSet,
  ): void {
    const specs: Array<{
      id: string;
      element: ElementType;
      x: number;
      z: number;
    }> = [
      { id: 'monolith_pyro', element: 'pyro', x: 26, z: -20 },
      { id: 'monolith_hydro', element: 'hydro', x: 38, z: -20 },
      { id: 'monolith_electro', element: 'electro', x: 26, z: -32 },
      { id: 'monolith_anemo', element: 'anemo', x: 38, z: -32 },
    ];

    const stoneMat = createStylizedPBRMaterial({
      color: 0xbcc6db,
      map: textures.runeStoneAlbedo,
      normalMap: textures.runeStoneNormal,
      normalScale: 1.15,
      roughness: 0.7,
      metalness: 0.1,
    });
    const pillarGeo = new THREE.CylinderGeometry(0.45, 0.62, 2.2, 6);
    const coreGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.disposables.push(stoneMat, pillarGeo, coreGeo);

    for (const spec of specs) {
      const y = terrain.getHeightAt(spec.x, spec.z);
      const group = new THREE.Group();
      group.position.set(spec.x, y, spec.z);

      const pillar = new THREE.Mesh(pillarGeo, stoneMat);
      pillar.position.y = 1.1;
      pillar.castShadow = true;
      attachAnimeOutline(pillar, 0.018);

      const elColor = ELEMENT_COLORS[spec.element].num;
      const coreMat = new THREE.MeshBasicMaterial({
        color: elColor,
        transparent: true,
        opacity: 0.35,
      });
      this.disposables.push(coreMat);

      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 2.65;
      attachAnimeOutline(core, 0.014);

      group.add(pillar, core);
      this.group.add(group);

      this.monoliths.push({
        id: spec.id,
        element: spec.element,
        group,
        core,
        coreMat,
        position: new THREE.Vector3(spec.x, y, spec.z),
        lit: false,
      });

      this.colliders.push({
        id: spec.id,
        x: spec.x,
        z: spec.z,
        minY: y - 0.5,
        maxY: y + 2.8,
        radius: 0.68,
        climbable: false,
      });
    }
  }

  triggerElementalHit(center: THREE.Vector3, radius: number, element: ElementType | null): void {
    if (!element) return;
    for (const m of this.monoliths) {
      if (m.lit) continue;
      if (m.element === element && m.position.distanceTo(center) <= radius + 1.2) {
        m.lit = true;
        m.coreMat.opacity = 1.0;
        m.coreMat.color.setHex(ELEMENT_COLORS[element].num).multiplyScalar(1.7);
        const litCount = this.monoliths.filter((item) => item.lit).length;

        this.events.emit('world:monolithLit', {
          id: m.id,
          element,
          worldPosition: m.position.clone().add(new THREE.Vector3(0, 2.7, 0)),
          litCount,
          totalCount: this.monoliths.length,
        });

        if (litCount === this.monoliths.length) {
          const lux = this.chests.find((c) => c.id === 'chest_monolith_lux');
          if (lux && lux.locked) {
            lux.locked = false;
            lux.group.visible = true;
            this.events.emit('ui:toast', {
              message: 'All Resonance Monoliths Lit! A Luxurious Chest appeared in the Court!',
              duration: 4.0,
            });
          }
        }
      }
    }
  }

  collectShardsNear(playerPos: THREE.Vector3): number {
    let gained = 0;
    for (const s of this.shards) {
      if (s.collected) continue;
      const dist = s.position.distanceTo(
        new THREE.Vector3(playerPos.x, playerPos.y + 1.0, playerPos.z),
      );
      if (dist <= 2.4) {
        s.collected = true;
        s.group.visible = false;
        gained++;
        const collected = this.shards.filter((item) => item.collected).length;
        this.events.emit('world:shardCollected', {
          id: s.id,
          worldPosition: s.position.clone(),
          collected,
          total: this.shards.length,
        });
      }
    }
    return gained;
  }

  getActiveWindCurrentAt(pos: THREE.Vector3): WindCurrentVolume | null {
    for (const wc of this.windCurrents) {
      const dx = pos.x - wc.position.x;
      const dz = pos.z - wc.position.z;
      if (
        dx * dx + dz * dz <= wc.radius * wc.radius &&
        pos.y >= wc.position.y - 0.5 &&
        pos.y <= wc.position.y + wc.height
      ) {
        return wc;
      }
    }
    return null;
  }

  getNearestPrompt(playerPos: THREE.Vector3): InteractivePrompt | null {
    let best: InteractivePrompt | null = null;
    let bestDistSq = 3.6 * 3.6;

    for (const chest of this.chests) {
      if (chest.opened || chest.locked) continue;
      const dSq = chest.position.distanceToSquared(playerPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = {
          id: chest.id,
          kind: 'chest',
          label: `Open ${chest.tier} Chest`,
          worldPosition: chest.position,
        };
      }
    }

    for (const shrine of this.shrines) {
      const dSq = shrine.position.distanceToSquared(playerPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = {
          id: shrine.id,
          kind: 'shrine',
          label: shrine.activated
            ? `Rest at ${shrine.name}`
            : `Attune to ${shrine.name}`,
          worldPosition: shrine.position,
        };
      }
    }

    return best;
  }

  interact(id: string): 'chest' | 'shrine' | null {
    const chest = this.chests.find((c) => c.id === id);
    if (chest && !chest.opened && !chest.locked) {
      chest.opened = true;
      chest.glowOrb.visible = false;
      const openedCount = this.chests.filter((c) => c.opened).length;
      this.events.emit('world:chestOpened', {
        id: chest.id,
        tier: chest.tier,
        worldPosition: chest.position.clone().add(new THREE.Vector3(0, 1, 0)),
        openedCount,
        totalCount: this.chests.length,
      });
      return 'chest';
    }

    const shrine = this.shrines.find((s) => s.id === id);
    if (shrine) {
      shrine.activated = true;
      this.events.emit('world:shrineActivated', {
        id: shrine.id,
        name: shrine.name,
        worldPosition: shrine.position.clone().add(new THREE.Vector3(0, 2.5, 0)),
      });
      return 'shrine';
    }

    return null;
  }

  getChestProgress(): { opened: number; total: number } {
    return {
      opened: this.chests.filter((c) => c.opened).length,
      total: this.chests.length,
    };
  }

  getShardProgress(): { collected: number; total: number } {
    return {
      collected: this.shards.filter((s) => s.collected).length,
      total: this.shards.length,
    };
  }

  getMinimapMarkers(): MinimapMarker[] {
    const markers: MinimapMarker[] = [];
    for (const c of this.chests) {
      if (c.locked) continue;
      markers.push({
        x: c.position.x,
        z: c.position.z,
        kind: c.opened ? 'chest_opened' : 'chest',
      });
    }
    for (const s of this.shrines) {
      markers.push({
        x: s.position.x,
        z: s.position.z,
        kind: 'shrine',
      });
    }
    for (const sh of this.shards) {
      if (!sh.collected) {
        markers.push({
          x: sh.position.x,
          z: sh.position.z,
          kind: 'shard',
        });
      }
    }
    for (const m of this.monoliths) {
      if (!m.lit) {
        markers.push({
          x: m.position.x,
          z: m.position.z,
          kind: 'monolith',
          element: m.element,
        });
      }
    }
    return markers;
  }

  update(dt: number, elapsed: number): void {
    this.waterfallUniforms.uTime.value = elapsed;

    for (const shrine of this.shrines) {
      shrine.crystal.rotation.y = elapsed * (shrine.activated ? 2.1 : 1.0);
      shrine.crystal.position.y = 3.75 + Math.sin(elapsed * 2.2) * 0.16;
      shrine.ringOuter.rotation.y = elapsed * 1.4;
      shrine.ringOuter.rotation.x = Math.sin(elapsed * 0.9) * 0.35;
      shrine.ringInner.rotation.z = -elapsed * 1.9;
    }

    for (const sh of this.shards) {
      if (sh.collected) continue;
      sh.crystal.rotation.y = elapsed * 2.3;
      sh.crystal.position.y = Math.sin(elapsed * 3.1 + sh.position.x) * 0.22;
      sh.ring.rotation.z = elapsed * 1.8;
    }

    for (const m of this.monoliths) {
      m.core.rotation.y = elapsed * (m.lit ? 2.8 : 0.7);
      m.core.position.y = 2.65 + Math.sin(elapsed * 2.5) * 0.12;
    }

    for (const chest of this.chests) {
      if (chest.locked) continue;
      if (!chest.opened) {
        chest.glowOrb.position.y = 0.95 + Math.sin(elapsed * 3.1) * 0.12;
        chest.glowOrb.scale.setScalar(0.9 + Math.sin(elapsed * 4.5) * 0.12);
      } else if (chest.openAnim < 1) {
        chest.openAnim = Math.min(1, chest.openAnim + dt * 3.2);
        chest.lidPivot.rotation.x = -chest.openAnim * 1.65;
      }
    }

    for (const wv of this.windVisuals) {
      const { position, height, radius } = wv.volume;
      const count = wv.rings.length;
      for (let i = 0; i < count; i++) {
        const phase = ((elapsed * 0.48 + i / count) % 1 + 1) % 1;
        const ring = wv.rings[i];
        ring.position.y = position.y + phase * height;
        const scalePulse = 0.65 + Math.sin(phase * Math.PI) * 0.32;
        ring.scale.setScalar(radius * scalePulse);
        ring.rotation.y = elapsed * 2.2 + i;
      }
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
