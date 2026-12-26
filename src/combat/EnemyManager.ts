import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { EventBus } from '../core/EventBus';
import type {
  CollisionWorld,
  ElementType,
  EnemyAIState,
  EnemySnapshot,
  EnemyType,
  GameSystem,
  MinimapMarker,
} from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import {
  attachAnimeOutline,
  createAnimeToonMaterial,
  createStylizedPBRMaterial,
} from '../shaders/ToonMaterials';
import { resolveElementalHit, REACTION_COLORS } from './ElementalSystem';
import type { VFXManager } from './VFXManager';

export interface EnemyInstance {
  id: string;
  name: string;
  type: EnemyType;
  inherentElement: ElementType | null;
  auraElement: ElementType | null;
  auraTimer: number;
  hp: number;
  maxHp: number;
  attackDamage: number;
  radius: number;
  uiHeightOffset: number;
  homePosition: THREE.Vector3;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  orbitAccessory?: THREE.Object3D;
  telegraphRing: THREE.Mesh;
  aiState: EnemyAIState;
  stateTimer: number;
  patrolAngle: number;
  respawnTimer: number;
  hitFlashTimer: number;
  bodyMaterials: Array<THREE.MeshToonMaterial | THREE.MeshStandardMaterial>;
}

export class EnemyManager implements GameSystem {
  public readonly name = 'EnemyManager';
  public readonly group = new THREE.Group();
  public readonly enemies: EnemyInstance[] = [];

  private playerPos = new THREE.Vector3();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private onPlayerDamaged?: (amount: number, element: ElementType | null) => void;

  constructor(
    private readonly world: CollisionWorld,
    private readonly assets: AssetLoader,
    private readonly textures: ProceduralTextureSet,
    private readonly vfx: VFXManager,
    private readonly events: EventBus,
    scene: THREE.Scene,
  ) {
    this.group.name = 'EnemyManager';
    scene.add(this.group);
    this.spawnInitialCamps();
  }

  setPlayerDamageHandler(
    handler: (amount: number, element: ElementType | null) => void,
  ): void {
    this.onPlayerDamaged = handler;
  }

  setPlayerPosition(pos: THREE.Vector3): void {
    this.playerPos.copy(pos);
  }

  findNearestAlive(origin: THREE.Vector3, maxRange: number): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const dSq = e.position.distanceToSquared(origin);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }

  private spawnInitialCamps(): void {
    const spawns: Array<{
      type: EnemyType;
      element: ElementType | null;
      x: number;
      z: number;
      name: string;
    }> = [
      { type: 'wisp', element: 'hydro', x: -15, z: -4, name: 'Tide Wisp' },
      { type: 'wisp', element: 'pyro', x: -10, z: -5, name: 'Pyre Wisp' },

      { type: 'raider', element: null, x: 48, z: 16, name: 'Ashen Scout' },
      { type: 'raider', element: null, x: 55, z: 22, name: 'Ashen Reaver' },
      { type: 'wisp', element: 'electro', x: 50, z: 24, name: 'Storm Wisp' },

      { type: 'raider', element: null, x: -53, z: 19, name: 'Ashen Scout' },
      { type: 'wisp', element: 'anemo', x: -59, z: 25, name: 'Gale Wisp' },
      { type: 'wisp', element: 'pyro', x: -52, z: 27, name: 'Pyre Wisp' },

      { type: 'raider', element: null, x: 21, z: 50, name: 'Ashen Reaver' },
      { type: 'wisp', element: 'electro', x: 28, z: 55, name: 'Storm Wisp' },
      { type: 'wisp', element: 'hydro', x: 20, z: 58, name: 'Tide Wisp' },

      { type: 'colossus', element: null, x: 32, z: -36, name: 'Astral Automaton' },
      { type: 'raider', element: null, x: -10, z: -42, name: 'Ashen Warden' },
      { type: 'wisp', element: 'anemo', x: 8, z: -44, name: 'Gale Wisp' },
      { type: 'colossus', element: null, x: 5, z: -69, name: 'Apex Spire Colossus' },
    ];

    spawns.forEach((s, idx) => {
      const y = this.world.terrain.getHeightAt(s.x, s.z);
      const enemy =
        s.type === 'wisp'
          ? this.createCrystalWisp(`enemy_${idx}`, s.name, s.element ?? 'anemo', s.x, y, s.z)
          : s.type === 'colossus'
            ? this.createClockworkColossus(`enemy_${idx}`, s.name, s.x, y, s.z)
            : this.createAshenRaider(`enemy_${idx}`, s.name, s.x, y, s.z);
      this.enemies.push(enemy);
      this.group.add(enemy.root);
    });
  }

  private createCrystalWisp(
    id: string,
    name: string,
    element: ElementType,
    x: number,
    y: number,
    z: number,
  ): EnemyInstance {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const colorNum = ELEMENT_COLORS[element].num;
    const shellMat = createAnimeToonMaterial(this.assets, {
      color: colorNum,
      emissive: colorNum,
      emissiveIntensity: 0.3,
      transparent: true,
      opacity: 0.84,
      gradientSteps: [105, 195, 255],
      rimColor: 0xffffff,
      rimStrength: 0.55,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorNum).multiplyScalar(1.45),
    });
    const visorMat = new THREE.MeshBasicMaterial({ color: 0x121222 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff8b5 });

    const shellGeo = new THREE.IcosahedronGeometry(0.62, 1);
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    const shardGeo = new THREE.OctahedronGeometry(0.14, 0);
    const eyeGeo = new THREE.BoxGeometry(0.14, 0.08, 0.04);
    const teleGeo = new THREE.RingGeometry(1.1, 1.35, 24);
    teleGeo.rotateX(-Math.PI / 2);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xff4c4c,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    this.disposables.push(
      shellMat,
      coreMat,
      visorMat,
      eyeMat,
      shellGeo,
      coreGeo,
      shardGeo,
      eyeGeo,
      teleGeo,
      teleMat,
    );

    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.y = 0.72;
    shell.castShadow = true;
    attachAnimeOutline(shell, 0.02);
    bodyGroup.add(shell);

    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.72;
    bodyGroup.add(core);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.2, 0.12), visorMat);
    visor.position.set(0, 0.72, 0.52);
    this.disposables.push(visor.geometry);
    bodyGroup.add(visor);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * 0.14, 0.72, 0.58);
      eye.rotation.z = side * -0.15;
      bodyGroup.add(eye);
    }

    const orbitRing = new THREE.Group();
    orbitRing.position.y = 0.72;
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const shard = new THREE.Mesh(shardGeo, coreMat);
      shard.position.set(Math.cos(ang) * 0.92, 0, Math.sin(ang) * 0.92);
      orbitRing.add(shard);
    }
    bodyGroup.add(orbitRing);

    const telegraphRing = new THREE.Mesh(teleGeo, teleMat);
    telegraphRing.position.y = 0.08;
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return {
      id,
      name,
      type: 'wisp',
      inherentElement: element,
      auraElement: element,
      auraTimer: 99,
      hp: 500,
      maxHp: 500,
      attackDamage: 88,
      radius: 0.78,
      uiHeightOffset: 1.85,
      homePosition: new THREE.Vector3(x, y, z),
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(),
      root,
      bodyGroup,
      orbitAccessory: orbitRing,
      telegraphRing,
      aiState: 'patrol',
      stateTimer: Math.random() * 2,
      patrolAngle: Math.random() * Math.PI * 2,
      respawnTimer: 0,
      hitFlashTimer: 0,
      bodyMaterials: [shellMat],
    };
  }

  private createAshenRaider(
    id: string,
    name: string,
    x: number,
    y: number,
    z: number,
  ): EnemyInstance {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const armorMat = createAnimeToonMaterial(this.assets, {
      color: 0x2c293a,
      map: this.textures.fabricAlbedo,
      rimColor: 0x9fa8cc,
      rimStrength: 0.25,
    });
    const cloakMat = createAnimeToonMaterial(this.assets, {
      color: 0x5c2b35,
      map: this.textures.fabricAlbedo,
    });
    const maskMat = createAnimeToonMaterial(this.assets, { color: 0xeae5db });
    const bladeMat = createAnimeToonMaterial(this.assets, {
      color: 0xff6e52,
      emissive: 0xb82e1c,
      emissiveIntensity: 0.6,
    });
    const eyeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff4a38).multiplyScalar(1.4),
    });

    const torsoGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.9, 9);
    const headGeo = new THREE.SphereGeometry(0.27, 12, 10);
    const maskGeo = new THREE.BoxGeometry(0.36, 0.34, 0.14);
    const hornGeo = new THREE.ConeGeometry(0.068, 0.42, 6);
    const armGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.65, 7);
    const glaiveGeo = new THREE.BoxGeometry(0.12, 1.35, 0.04);
    const cloakGeo = new THREE.BoxGeometry(0.54, 0.82, 0.06);
    const teleGeo = new THREE.RingGeometry(1.4, 1.7, 26);
    teleGeo.rotateX(-Math.PI / 2);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xff4c4c,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    this.disposables.push(
      armorMat,
      cloakMat,
      maskMat,
      bladeMat,
      eyeMat,
      torsoGeo,
      headGeo,
      maskGeo,
      hornGeo,
      armGeo,
      glaiveGeo,
      cloakGeo,
      teleGeo,
      teleMat,
    );

    const torso = new THREE.Mesh(torsoGeo, armorMat);
    torso.position.y = 0.82;
    torso.castShadow = true;
    attachAnimeOutline(torso, 0.018);

    const cloak = new THREE.Mesh(cloakGeo, cloakMat);
    cloak.position.set(0, 0.85, -0.26);
    cloak.rotation.x = 0.16;
    attachAnimeOutline(cloak, 0.014);

    const head = new THREE.Mesh(headGeo, armorMat);
    head.position.y = 1.48;
    head.castShadow = true;
    attachAnimeOutline(head, 0.018);

    const mask = new THREE.Mesh(maskGeo, maskMat);
    mask.position.set(0, 1.48, 0.22);
    attachAnimeOutline(mask, 0.015);

    const eyeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.04), eyeMat);
    eyeGlow.position.set(0, 1.5, 0.29);
    this.disposables.push(eyeGlow.geometry);

    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(hornGeo, maskMat);
      horn.position.set(side * 0.19, 1.74, 0.08);
      horn.rotation.z = side * -0.42;
      horn.rotation.x = 0.2;
      attachAnimeOutline(horn, 0.012);
      bodyGroup.add(horn);

      const arm = new THREE.Mesh(armGeo, armorMat);
      arm.position.set(side * 0.36, 0.9, 0.12);
      arm.rotation.x = -0.35;
      attachAnimeOutline(arm, 0.014);
      bodyGroup.add(arm);
    }

    const glaive = new THREE.Mesh(glaiveGeo, bladeMat);
    glaive.position.set(0.46, 1.05, 0.52);
    glaive.rotation.x = Math.PI * 0.32;
    attachAnimeOutline(glaive, 0.014);

    bodyGroup.add(torso, cloak, head, mask, eyeGlow, glaive);

    const telegraphRing = new THREE.Mesh(teleGeo, teleMat);
    telegraphRing.position.y = 0.08;
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return {
      id,
      name,
      type: 'raider',
      inherentElement: null,
      auraElement: null,
      auraTimer: 0,
      hp: 740,
      maxHp: 740,
      attackDamage: 125,
      radius: 0.66,
      uiHeightOffset: 2.25,
      homePosition: new THREE.Vector3(x, y, z),
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(),
      root,
      bodyGroup,
      telegraphRing,
      aiState: 'patrol',
      stateTimer: Math.random() * 2,
      patrolAngle: Math.random() * Math.PI * 2,
      respawnTimer: 0,
      hitFlashTimer: 0,
      bodyMaterials: [armorMat, cloakMat],
    };
  }

  private createClockworkColossus(
    id: string,
    name: string,
    x: number,
    y: number,
    z: number,
  ): EnemyInstance {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const armorMat = createStylizedPBRMaterial({
      color: 0x7a849e,
      map: this.textures.runeStoneAlbedo,
      normalMap: this.textures.runeStoneNormal,
      normalScale: 1.2,
      roughness: 0.58,
      metalness: 0.35,
    });
    const brassMat = createStylizedPBRMaterial({
      color: 0xd9a84e,
      emissive: 0x422a08,
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.88,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffb84d).multiplyScalar(1.65),
    });

    const torsoGeo = new THREE.BoxGeometry(1.18, 1.32, 0.85);
    const pauldronGeo = new THREE.BoxGeometry(0.48, 0.58, 0.68);
    const legGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.96, 8);
    const eyeGeo = new THREE.OctahedronGeometry(0.28, 1);
    const backHaloGeo = new THREE.TorusGeometry(0.95, 0.07, 8, 24);
    const teleGeo = new THREE.RingGeometry(2.3, 2.75, 28);
    teleGeo.rotateX(-Math.PI / 2);
    const teleMat = new THREE.MeshBasicMaterial({
      color: 0xff623b,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });

    this.disposables.push(
      armorMat,
      brassMat,
      coreMat,
      torsoGeo,
      pauldronGeo,
      legGeo,
      eyeGeo,
      backHaloGeo,
      teleGeo,
      teleMat,
    );

    const torso = new THREE.Mesh(torsoGeo, armorMat);
    torso.position.y = 1.5;
    torso.castShadow = true;
    attachAnimeOutline(torso, 0.025);

    const eye = new THREE.Mesh(eyeGeo, coreMat);
    eye.position.set(0, 1.54, 0.46);

    const backHalo = new THREE.Mesh(backHaloGeo, brassMat);
    backHalo.position.set(0, 1.78, -0.52);
    attachAnimeOutline(backHalo, 0.015);

    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(pauldronGeo, brassMat);
      pauldron.position.set(side * 0.84, 1.92, 0);
      attachAnimeOutline(pauldron, 0.02);

      const arm = new THREE.Mesh(legGeo, armorMat);
      arm.position.set(side * 0.86, 1.24, 0.25);
      arm.rotation.x = -0.3;
      attachAnimeOutline(arm, 0.02);

      const leg = new THREE.Mesh(legGeo, armorMat);
      leg.position.set(side * 0.36, 0.48, 0);
      attachAnimeOutline(leg, 0.02);

      bodyGroup.add(pauldron, arm, leg);
    }

    bodyGroup.add(torso, eye, backHalo);

    const telegraphRing = new THREE.Mesh(teleGeo, teleMat);
    telegraphRing.position.y = 0.08;
    telegraphRing.visible = false;
    root.add(telegraphRing);

    return {
      id,
      name,
      type: 'colossus',
      inherentElement: null,
      auraElement: null,
      auraTimer: 0,
      hp: 1650,
      maxHp: 1650,
      attackDamage: 185,
      radius: 1.08,
      uiHeightOffset: 2.9,
      homePosition: new THREE.Vector3(x, y, z),
      position: new THREE.Vector3(x, y, z),
      velocity: new THREE.Vector3(),
      root,
      bodyGroup,
      orbitAccessory: backHalo,
      telegraphRing,
      aiState: 'patrol',
      stateTimer: Math.random() * 2,
      patrolAngle: Math.random() * Math.PI * 2,
      respawnTimer: 0,
      hitFlashTimer: 0,
      bodyMaterials: [armorMat, brassMat],
    };
  }

  applyHit(
    enemy: EnemyInstance,
    rawDamage: number,
    element: ElementType | null,
    knockbackImpulse: THREE.Vector3,
    isCrit = false,
  ): void {
    if (enemy.aiState === 'dead') return;

    const outcome = resolveElementalHit(enemy.auraElement, element, rawDamage);
    enemy.hp = Math.max(0, enemy.hp - outcome.finalDamage);
    enemy.auraElement = outcome.nextAura ?? enemy.inherentElement;
    enemy.auraTimer = enemy.auraElement ? 9.0 : 0;
    enemy.hitFlashTimer = 0.14;
    const knockScale = enemy.type === 'colossus' ? 0.35 : 1.0;
    enemy.velocity.addScaledVector(knockbackImpulse, knockScale);

    if (enemy.aiState !== 'windup' && enemy.type !== 'colossus') {
      enemy.aiState = 'stagger';
      enemy.stateTimer = 0.32;
    }

    this.events.emit('combat:damage', {
      enemyId: enemy.id,
      worldPosition: enemy.position.clone().add(new THREE.Vector3(0, enemy.uiHeightOffset, 0)),
      amount: outcome.finalDamage,
      element,
      isCrit,
      isReaction: false,
    });

    if (outcome.reaction && outcome.primaryElement && outcome.secondaryElement) {
      enemy.hp = Math.max(0, enemy.hp - outcome.bonusDamage);
      this.events.emit('combat:reaction', {
        reaction: outcome.reaction,
        worldPosition: enemy.position.clone().add(new THREE.Vector3(0, enemy.uiHeightOffset + 0.35, 0)),
        primaryElement: outcome.primaryElement,
        secondaryElement: outcome.secondaryElement,
        bonusDamage: outcome.bonusDamage,
      });

      this.events.emit('combat:damage', {
        enemyId: enemy.id,
        worldPosition: enemy.position.clone().add(new THREE.Vector3(0.35, enemy.uiHeightOffset - 0.15, 0)),
        amount: outcome.bonusDamage,
        element: outcome.secondaryElement,
        isCrit: true,
        isReaction: true,
      });

      const fxColor = new THREE.Color(REACTION_COLORS[outcome.reaction]).getHex();
      this.vfx.spawnParticleBurst(enemy.position, fxColor, 14, 6.2, 0.55);
      this.vfx.spawnShockwaveRing(enemy.position, outcome.secondaryElement, 3.8, 0.45);

      if (outcome.reaction === 'Overloaded') {
        this.applyReactionAoE(enemy.position, 4.6, outcome.bonusDamage * 0.55, null, 7.5);
      } else if (outcome.reaction === 'Electro-Charged') {
        this.vfx.spawnLightningStrike(enemy.position, 0x9b8aff);
        this.applyReactionAoE(enemy.position, 5.2, outcome.bonusDamage * 0.4, 'electro', 2.0);
      } else if (outcome.reaction === 'Swirl' && outcome.swirledElement) {
        this.applyReactionAoE(
          enemy.position,
          5.6,
          outcome.bonusDamage * 0.5,
          outcome.swirledElement,
          3.0,
        );
      }
    }

    if (enemy.hp <= 0) {
      enemy.aiState = 'dead';
      enemy.respawnTimer = 22;
      enemy.root.visible = false;
      enemy.telegraphRing.visible = false;
      this.vfx.spawnParticleBurst(
        enemy.position,
        element ? ELEMENT_COLORS[element].num : 0xffffff,
        16,
        5.5,
        0.65,
      );
      this.events.emit('combat:enemyDefeated', {
        enemyId: enemy.id,
        worldPosition: enemy.position.clone(),
        element: enemy.inherentElement,
      });
    }
  }

  private applyReactionAoE(
    origin: THREE.Vector3,
    radius: number,
    damage: number,
    spreadElement: ElementType | null,
    knockSpeed: number,
  ): void {
    for (const other of this.enemies) {
      if (other.aiState === 'dead') continue;
      const dist = other.position.distanceTo(origin);
      if (dist > 0.1 && dist <= radius) {
        other.hp = Math.max(0, other.hp - Math.round(damage));
        if (spreadElement && !other.auraElement) {
          other.auraElement = spreadElement;
          other.auraTimer = 7.0;
        }
        const pushDir = other.position.clone().sub(origin).setY(0).normalize();
        other.velocity.addScaledVector(pushDir, knockSpeed);
        this.events.emit('combat:damage', {
          enemyId: other.id,
          worldPosition: other.position.clone().add(new THREE.Vector3(0, other.uiHeightOffset, 0)),
          amount: Math.round(damage),
          element: spreadElement,
          isCrit: false,
          isReaction: true,
        });
        if (other.hp <= 0) {
          other.aiState = 'dead';
          other.respawnTimer = 22;
          other.root.visible = false;
          this.events.emit('combat:enemyDefeated', {
            enemyId: other.id,
            worldPosition: other.position.clone(),
            element: other.inherentElement,
          });
        }
      }
    }
  }

  pullEnemiesToward(center: THREE.Vector3, radius: number, strength: number): void {
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      const toCenter = center.clone().sub(e.position);
      const dist = toCenter.length();
      if (dist > 0.4 && dist <= radius) {
        toCenter.y = 0;
        toCenter.normalize();
        e.velocity.addScaledVector(toCenter, strength * (e.type === 'colossus' ? 0.3 : 1));
      }
    }
  }

  getSnapshots(): EnemySnapshot[] {
    const list: EnemySnapshot[] = [];
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      list.push({
        id: e.id,
        name: e.name,
        type: e.type,
        element: e.inherentElement,
        inherentElement: e.inherentElement,
        auraElement: e.auraElement,
        auraTimer: e.auraTimer,
        hp: e.hp,
        maxHp: e.maxHp,
        worldPosition: e.position,
        uiHeightOffset: e.uiHeightOffset,
        aiState: e.aiState,
      });
    }
    return list;
  }

  getMinimapMarkers(): MinimapMarker[] {
    const list: MinimapMarker[] = [];
    for (const e of this.enemies) {
      if (e.aiState === 'dead') continue;
      list.push({
        x: e.position.x,
        z: e.position.z,
        kind: 'enemy',
        element: e.auraElement ?? e.inherentElement,
      });
    }
    return list;
  }

  update(dt: number, elapsed: number): void {
    for (const e of this.enemies) {
      if (e.aiState === 'dead') {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          e.hp = e.maxHp;
          e.aiState = 'patrol';
          e.position.copy(e.homePosition);
          e.velocity.set(0, 0, 0);
          e.auraElement = e.inherentElement;
          e.root.visible = true;
        }
        continue;
      }

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        for (const mat of e.bodyMaterials) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = e.hitFlashTimer > 0 ? 0.65 : 0.14;
        }
      } else {
        for (const mat of e.bodyMaterials) {
          if (e.inherentElement) {
            mat.emissive.setHex(ELEMENT_COLORS[e.inherentElement].num);
            mat.emissiveIntensity = 0.28;
          } else {
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
          }
        }
      }

      if (e.auraElement && !e.inherentElement) {
        e.auraTimer -= dt;
        if (e.auraTimer <= 0) {
          e.auraElement = null;
        }
      }

      const distToPlayer = e.position.distanceTo(this.playerPos);
      const distFromHome = e.position.distanceTo(e.homePosition);
      const strikeReach = e.type === 'colossus' ? 3.2 : 2.1;

      if (e.aiState === 'stagger') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.aiState = 'chase';
        }
      } else if (e.aiState === 'windup') {
        e.stateTimer -= dt;
        e.telegraphRing.visible = true;
        const pulse = 0.8 + Math.sin(elapsed * 22) * 0.15;
        e.telegraphRing.scale.setScalar(pulse);
        if (e.stateTimer <= 0) {
          e.telegraphRing.visible = false;
          e.aiState = 'attack';
          e.stateTimer = 0.45;
          if (distToPlayer <= strikeReach + 0.9) {
            this.onPlayerDamaged?.(e.attackDamage, e.inherentElement);
            this.vfx.spawnShockwaveRing(e.position, e.inherentElement, strikeReach + 0.6, 0.32);
          }
        }
      } else if (e.aiState === 'attack') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.aiState = 'chase';
        }
      } else if (distToPlayer < 15.5 && distFromHome < 26) {
        e.aiState = 'chase';
        const dir = this.playerPos.clone().sub(e.position).setY(0);
        const len = dir.length();
        if (len > 0.01) {
          dir.divideScalar(len);
          e.root.rotation.y = Math.atan2(dir.x, dir.z);
          if (len > strikeReach) {
            const speed = e.type === 'colossus' ? 2.5 : e.type === 'wisp' ? 3.3 : 3.8;
            e.position.addScaledVector(dir, speed * dt);
          } else {
            e.aiState = 'windup';
            e.stateTimer = e.type === 'colossus' ? 0.95 : 0.72;
          }
        }
      } else {
        e.aiState = 'patrol';
        e.patrolAngle += dt * 0.55;
        const targetX = e.homePosition.x + Math.cos(e.patrolAngle) * 3.2;
        const targetZ = e.homePosition.z + Math.sin(e.patrolAngle) * 3.2;
        const dx = targetX - e.position.x;
        const dz = targetZ - e.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05) {
          e.root.rotation.y = Math.atan2(dx, dz);
          e.position.x += (dx / dist) * 1.45 * dt;
          e.position.z += (dz / dist) * 1.45 * dt;
        }
      }

      e.position.addScaledVector(e.velocity, dt);
      e.velocity.multiplyScalar(Math.exp(-8 * dt));

      const groundY = Math.max(
        this.world.terrain.waterLevel - 0.3,
        this.world.terrain.getHeightAt(e.position.x, e.position.z),
      );
      e.position.y = groundY;
      e.root.position.copy(e.position);

      if (e.type === 'wisp') {
        const hover = Math.sin(elapsed * 3.8 + e.homePosition.x) * 0.18;
        e.bodyGroup.position.y = 0.25 + hover;
        if (e.orbitAccessory) {
          e.orbitAccessory.rotation.y = elapsed * 2.4;
        }
      } else if (e.type === 'colossus') {
        e.bodyGroup.position.y = Math.sin(elapsed * 3.5 + e.homePosition.x) * 0.06;
        if (e.orbitAccessory) {
          e.orbitAccessory.rotation.z = elapsed * 1.4;
        }
      } else {
        e.bodyGroup.position.y = Math.abs(Math.sin(elapsed * 7 + e.homePosition.z)) * 0.08;
      }
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
