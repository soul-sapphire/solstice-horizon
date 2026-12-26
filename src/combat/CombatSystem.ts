import * as THREE from 'three';
import type { CameraController } from '../core/CameraController';
import type { Engine } from '../core/Engine';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type { ElementType, GameSystem } from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';
import type { PartyManager } from '../player/PartyManager';
import type { PlayerController } from '../player/PlayerController';
import type { OpenWorld } from '../world/OpenWorld';
import type { EnemyManager } from './EnemyManager';
import type { VFXManager } from './VFXManager';

interface ActiveZone {
  kind: 'hydro_ring' | 'anemo_cyclone' | 'abyssal_domain' | 'anemo_tornado' | 'pyro_cyclone';
  center: THREE.Vector3;
  followPlayer: boolean;
  element: ElementType;
  radius: number;
  damagePerTick: number;
  tickInterval: number;
  tickTimer: number;
  remaining: number;
  pullStrength: number;
  healPerTick: number;
}

export class CombatSystem implements GameSystem {
  public readonly name = 'CombatSystem';

  private comboStep = 0;
  private comboResetTimer = 0;
  private attackCooldown = 0;

  private readonly activeZones: ActiveZone[] = [];
  private readonly forward = new THREE.Vector3();
  private readonly strikeCenter = new THREE.Vector3();

  constructor(
    private readonly player: PlayerController,
    private readonly party: PartyManager,
    private readonly enemies: EnemyManager,
    private readonly vfx: VFXManager,
    private readonly world: OpenWorld,
    private readonly input: InputManager,
    private readonly cameraController: CameraController,
    private readonly events: EventBus,
    private readonly engine: Engine,
  ) {
    this.enemies.setPlayerDamageHandler((amount, element) => {
      this.party.damageActive(amount);
      this.cameraController.triggerShake(0.12, 0.18);
      this.events.emit('player:damaged', { amount, element });
    });

    this.events.on('player:dodge', (ev) => {
      this.vfx.spawnAfterimageGhost(this.player.position, this.player.facingYaw, ev.element);
      this.vfx.spawnParticleBurst(this.player.position, ELEMENT_COLORS[ev.element].num, 6, 3.2, 0.3);
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS[ev.element].num, 6, 0.25, 10);
    });

    this.events.on('party:switch', (ev) => {
      this.engine.setPlayerAuraColor(ELEMENT_COLORS[ev.element].num);
    });

    this.events.on('combat:enemyDefeated', () => {
      this.party.grantEnergy(18, 9);
    });

    this.events.on('combat:reaction', (ev) => {
      this.party.grantEnergy(6, 3);
      this.cameraController.triggerShake(0.08, 0.12);
      this.engine.flashPointLight(
        ev.worldPosition,
        ELEMENT_COLORS[ev.secondaryElement].num,
        12,
        0.45,
        14,
      );
    });

    this.engine.setPlayerAuraColor(
      ELEMENT_COLORS[this.party.getActiveMember().definition.element].num,
    );
  }

  update(dt: number): void {
    this.enemies.setPlayerPosition(this.player.position);

    const gainedShards = this.world.landmarks.collectShardsNear(this.player.position);
    if (gainedShards > 0) {
      this.player.addBonusMaxStamina(10 * gainedShards);
      this.vfx.spawnParticleBurst(this.player.position, 0x6bffd2, 18, 5.8, 0.68);
      this.vfx.spawnShockwaveRing(this.player.position, 'anemo', 3.8, 0.45);
      this.engine.flashPointLight(this.player.position, 0x6bffd2, 14, 0.5, 15);
    }

    this.updateActiveZones(dt);

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer === 0) {
        this.comboStep = 0;
      }
    }

    if (this.input.consumeAction('interact')) {
      const prompt = this.world.getNearestPrompt(this.player.position);
      if (prompt) {
        const res = this.world.landmarks.interact(prompt.id);
        if (res === 'chest') {
          this.vfx.spawnParticleBurst(prompt.worldPosition, 0xffe26a, 22, 6.4, 0.85);
          this.vfx.spawnShockwaveRing(prompt.worldPosition, null, 3.8, 0.55);
          this.engine.flashPointLight(prompt.worldPosition, 0xffe26a, 16, 0.65, 18);
          this.party.grantEnergy(22, 12);
        } else if (res === 'shrine') {
          this.vfx.spawnElementalPillar(prompt.worldPosition, 'anemo', 1.8, 0.9);
          this.vfx.spawnShockwaveRing(prompt.worldPosition, 'anemo', 4.5, 0.65);
          this.engine.flashPointLight(prompt.worldPosition, 0x6bffd2, 16, 0.7, 18);
        }
      }
    }

    if (this.player.isClimbing()) return;

    if (this.input.consumeAction('burst')) {
      this.executeBurst();
    } else if (this.input.consumeAction('skill')) {
      this.executeSkill();
    } else if (this.input.consumeAction('chargedAttack') && this.attackCooldown <= 0) {
      this.executeChargedAttack();
    } else if (this.input.consumeAction('attackTap') && this.attackCooldown <= 0) {
      this.executeNormalAttack();
    }
  }

  private updateActiveZones(dt: number): void {
    for (let i = this.activeZones.length - 1; i >= 0; i--) {
      const z = this.activeZones[i];
      z.remaining -= dt;
      if (z.followPlayer) {
        z.center.copy(this.player.position);
      }

      if (z.pullStrength > 0) {
        this.enemies.pullEnemiesToward(z.center, z.radius * 1.4, z.pullStrength * dt);
      }

      z.tickTimer -= dt;
      if (z.tickTimer <= 0) {
        z.tickTimer = z.tickInterval;
        this.vfx.spawnShockwaveRing(z.center, z.element, z.radius, 0.35);
        if (z.kind === 'anemo_tornado') {
          this.vfx.spawnAnemoTornado(z.center);
        } else if (z.kind === 'pyro_cyclone') {
          this.vfx.spawnSlashArc(z.center, Math.random() * Math.PI * 2, 'pyro', 0.05, 2.5);
        }
        if (z.healPerTick > 0) {
          this.party.healAll(z.healPerTick);
        }
        this.damageEnemiesInSphere(
          z.center,
          z.radius,
          z.damagePerTick,
          z.element,
          z.pullStrength > 0 ? 0.5 : 1.5,
          false,
        );
      }

      if (z.remaining <= 0) {
        this.activeZones.splice(i, 1);
      }
    }
  }

  private executeNormalAttack(): void {
    const member = this.party.getActiveMember();
    const def = member.definition;
    const el = def.element;
    const style = def.weaponStyle;

    this.comboStep = (this.comboStep % 4) + 1;
    this.comboResetTimer = 1.2;
    this.player.getForwardDirection(this.forward);

    if (style === 'claymore') {
      // Vaelen: 4-hit Sunfire Greatsword combo
      this.attackCooldown = this.comboStep === 4 ? 0.48 : 0.34;
      this.player.triggerCombatAnim('attack', this.attackCooldown, this.comboStep);
      this.strikeCenter.copy(this.player.position).addScaledVector(this.forward, 2.2);

      const isFinisher = this.comboStep >= 3;
      const tilt = this.comboStep === 1 ? 0.25 : this.comboStep === 2 ? -0.4 : 0.05;
      this.vfx.spawnSlashArc(
        this.player.position,
        this.player.facingYaw,
        isFinisher ? 'pyro' : null,
        tilt,
        this.comboStep === 4 ? 2.4 : isFinisher ? 2.1 : 1.55,
      );
      if (this.comboStep === 4) {
        this.vfx.spawnElementalPillar(this.strikeCenter, 'pyro', 1.2, 0.5);
        this.vfx.spawnShockwaveRing(this.strikeCenter, 'pyro', 4.6, 0.45);
        this.player.triggerHitstop(0.05);
        this.cameraController.triggerShake(0.1, 0.16);
        this.engine.flashPointLight(this.strikeCenter, ELEMENT_COLORS.pyro.num, 12, 0.35, 14);
      }
      this.damageEnemiesInSphere(
        this.strikeCenter,
        this.comboStep === 4 ? 4.0 : 3.0,
        def.baseAttack * (this.comboStep === 4 ? 1.95 : this.comboStep === 3 ? 1.45 : 1.15),
        isFinisher ? 'pyro' : null,
        this.comboStep === 4 ? 7.5 : 3.8,
        this.comboStep === 4,
      );
    } else if (style === 'catalyst') {
      // Lyra: 4-hit Ranged Homing Hydro Orbs & Geyser Finale
      this.attackCooldown = this.comboStep === 4 ? 0.42 : 0.26;
      this.player.triggerCombatAnim('attack', this.attackCooldown, this.comboStep);
      const nearest = this.enemies.findNearestAlive(this.player.position, 17);
      const targetPos = nearest
        ? nearest.position.clone().add(new THREE.Vector3(0, 0.7, 0))
        : this.player.position.clone().addScaledVector(this.forward, 12).add(new THREE.Vector3(0, 0.8, 0));

      if (this.comboStep === 4) {
        const geyserPos = nearest
          ? nearest.position.clone()
          : this.player.position.clone().addScaledVector(this.forward, 8);
        this.vfx.spawnElementalPillar(geyserPos, 'hydro', 1.6, 0.6);
        this.vfx.spawnShockwaveRing(geyserPos, 'hydro', 4.0, 0.48);
        this.engine.flashPointLight(geyserPos, ELEMENT_COLORS.hydro.num, 12, 0.4, 14);
        this.damageEnemiesInSphere(geyserPos, 4.0, def.baseAttack * 1.65, 'hydro', 4.8, true);
      } else {
        const launchOrigin = this.player.position.clone().add(new THREE.Vector3(0, 1.25, 0));
        const count = this.comboStep === 2 ? 2 : this.comboStep === 3 ? 3 : 1;
        for (let b = 0; b < count; b++) {
          const lateral = (b - (count - 1) * 0.5) * 3.0;
          const initVel = this.forward
            .clone()
            .multiplyScalar(14)
            .add(new THREE.Vector3(-this.forward.z * lateral, 1.6, this.forward.x * lateral));
          this.vfx.spawnProjectileOrb(
            launchOrigin,
            initVel,
            ELEMENT_COLORS.hydro.num,
            targetPos,
            0.85,
            (hitPos) => {
              this.vfx.spawnParticleBurst(hitPos, ELEMENT_COLORS.hydro.num, 8, 4.2, 0.35);
              this.vfx.spawnShockwaveRing(hitPos, 'hydro', 2.4, 0.3);
              this.damageEnemiesInSphere(
                hitPos,
                2.6,
                def.baseAttack * (count > 1 ? 0.62 : 0.95),
                'hydro',
                2.0,
                false,
              );
            },
          );
        }
      }
    } else if (style === 'dual_katana') {
      // Kaelith: 4-hit Blinding Twin Blades & Shadow Phantom Dash
      this.attackCooldown = 0.18;
      this.player.triggerCombatAnim('attack', 0.18, this.comboStep);

      if (this.comboStep === 3 || this.comboStep === 4) {
        this.vfx.spawnAfterimageGhost(this.player.position, this.player.facingYaw, 'electro');
        this.player.position.addScaledVector(this.forward, 2.0);
        this.player.position.y = Math.max(
          this.player.position.y,
          this.world.terrain.getHeightAt(this.player.position.x, this.player.position.z),
        );
        if (this.comboStep === 4) {
          this.vfx.spawnLightningStrike(this.player.position, 0xd48cff);
          this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.electro.num, 12, 0.35, 14);
        }
      }

      this.strikeCenter.copy(this.player.position).addScaledVector(this.forward, 1.8);
      this.vfx.spawnSlashArc(
        this.player.position,
        this.player.facingYaw,
        this.comboStep >= 3 ? 'electro' : null,
        0.35,
        1.3,
      );
      if (this.comboStep >= 2) {
        this.vfx.spawnSlashArc(
          this.player.position,
          this.player.facingYaw,
          'electro',
          -0.42,
          1.4,
        );
      }
      this.damageEnemiesInSphere(
        this.strikeCenter,
        2.8,
        def.baseAttack * (this.comboStep === 4 ? 1.55 : 0.92),
        this.comboStep >= 2 ? 'electro' : null,
        3.4,
        this.comboStep === 4,
      );
    } else {
      // Sylvara: 4-hit Agile Halberd Thrust, Sweep & Plunging Cyclone
      this.attackCooldown = 0.24;
      this.player.triggerCombatAnim('attack', 0.24, this.comboStep);
      this.strikeCenter.copy(this.player.position).addScaledVector(this.forward, 2.3);

      if (this.comboStep === 1 || this.comboStep === 3) {
        this.vfx.spawnThrustCone(this.player.position, this.player.facingYaw, 'anemo', 1.35);
        this.damageEnemiesInSphere(
          this.strikeCenter,
          3.0,
          def.baseAttack * (this.comboStep === 3 ? 1.25 : 1.0),
          this.comboStep === 3 ? 'anemo' : null,
          2.8,
          false,
        );
      } else if (this.comboStep === 2) {
        this.vfx.spawnSlashArc(this.player.position, this.player.facingYaw, 'anemo', 0.05, 1.9);
        this.enemies.pullEnemiesToward(this.strikeCenter, 4.8, 6.0);
        this.damageEnemiesInSphere(this.strikeCenter, 3.4, def.baseAttack * 1.15, 'anemo', 1.2, false);
      } else {
        this.vfx.spawnShockwaveRing(this.strikeCenter, 'anemo', 4.4, 0.42);
        this.vfx.spawnParticleBurst(this.strikeCenter, ELEMENT_COLORS.anemo.num, 14, 4.8, 0.48);
        this.engine.flashPointLight(this.strikeCenter, ELEMENT_COLORS.anemo.num, 12, 0.35, 14);
        this.damageEnemiesInSphere(this.strikeCenter, 3.8, def.baseAttack * 1.6, 'anemo', 5.4, true);
      }
    }

    this.party.grantEnergy(4, 1.5);
    this.events.emit('combat:attack', {
      element: el,
      weaponStyle: style,
      comboStep: this.comboStep,
      origin: this.player.position.clone(),
      forward: this.forward.clone(),
    });
  }

  private executeChargedAttack(): void {
    if (!this.player.tryConsumeStamina(18)) {
      this.executeNormalAttack();
      return;
    }

    const member = this.party.getActiveMember();
    const def = member.definition;
    const el = def.element;
    const style = def.weaponStyle;

    this.player.getForwardDirection(this.forward);
    this.attackCooldown = 0.55;
    this.player.triggerCombatAnim('charged_attack', 0.62, 1);

    if (style === 'claymore') {
      // Vaelen: Inferno Cyclone spinning flame whirlwind!
      this.activeZones.push({
        kind: 'pyro_cyclone',
        center: this.player.position.clone(),
        followPlayer: true,
        element: 'pyro',
        radius: 4.4,
        damagePerTick: def.baseAttack * 1.25,
        tickInterval: 0.32,
        tickTimer: 0.02,
        remaining: 1.0,
        pullStrength: 0,
        healPerTick: 0,
      });
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.pyro.num, 15, 0.8, 16);
    } else if (style === 'catalyst') {
      // Lyra: Tidal Singularity massive piercing super-orb explosion
      const nearest = this.enemies.findNearestAlive(this.player.position, 18);
      const targetPos = nearest
        ? nearest.position.clone()
        : this.player.position.clone().addScaledVector(this.forward, 10);
      this.vfx.spawnProjectileOrb(
        this.player.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
        this.forward.clone().multiplyScalar(18),
        0x61ebff,
        targetPos,
        0.7,
        (hitPos) => {
          this.vfx.spawnElementalPillar(hitPos, 'hydro', 2.2, 0.75);
          this.vfx.spawnShockwaveRing(hitPos, 'hydro', 5.2, 0.55);
          this.vfx.spawnParticleBurst(hitPos, ELEMENT_COLORS.hydro.num, 20, 6.8, 0.65);
          this.engine.flashPointLight(hitPos, ELEMENT_COLORS.hydro.num, 16, 0.55, 16);
          this.damageEnemiesInSphere(hitPos, 5.2, def.baseAttack * 2.4, 'hydro', 6.5, true);
        },
      );
    } else if (style === 'dual_katana') {
      // Kaelith: Mirage Cross iaijutsu X-dash leaving dual phantom clones
      this.vfx.spawnAfterimageGhost(this.player.position, this.player.facingYaw, 'electro');
      this.player.position.addScaledVector(this.forward, 4.8);
      this.player.position.y = Math.max(
        this.player.position.y,
        this.world.terrain.getHeightAt(this.player.position.x, this.player.position.z),
      );
      this.vfx.spawnSlashArc(this.player.position, this.player.facingYaw, 'electro', 0.45, 2.3);
      this.vfx.spawnSlashArc(this.player.position, this.player.facingYaw, 'electro', -0.45, 2.3);
      this.vfx.spawnLightningStrike(this.player.position, 0xe0a6ff);
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.electro.num, 16, 0.5, 16);
      this.damageEnemiesInSphere(this.player.position, 4.8, def.baseAttack * 2.35, 'electro', 5.8, true);
    } else {
      // Sylvara: Valkyrie Gale Drill forward spiral charge!
      this.player.position.addScaledVector(this.forward, 4.6);
      this.player.position.y = Math.max(
        this.player.position.y,
        this.world.terrain.getHeightAt(this.player.position.x, this.player.position.z),
      );
      this.vfx.spawnThrustCone(this.player.position, this.player.facingYaw, 'anemo', 2.1);
      this.vfx.spawnShockwaveRing(this.player.position, 'anemo', 5.0, 0.5);
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.anemo.num, 15, 0.5, 16);
      this.enemies.pullEnemiesToward(this.player.position, 6.2, 12);
      this.damageEnemiesInSphere(this.player.position, 4.6, def.baseAttack * 2.2, 'anemo', 6.0, true);
    }

    this.party.grantEnergy(10, 4);
    this.cameraController.triggerShake(0.11, 0.16);
    this.events.emit('combat:attack', {
      element: el,
      weaponStyle: style,
      comboStep: 4,
      isCharged: true,
      origin: this.player.position.clone(),
      forward: this.forward.clone(),
    });
  }

  private executeSkill(): void {
    const member = this.party.getActiveMember();
    if (member.skillCooldownRemaining > 0) return;

    const def = member.definition;
    const el = def.element;
    member.skillCooldownRemaining = def.skillCooldown;
    this.player.triggerCombatAnim('skill', 0.48, 1);
    this.player.getForwardDirection(this.forward);

    if (el === 'pyro') {
      this.player.position.addScaledVector(this.forward, 2.8);
      this.player.position.y = Math.max(
        this.player.position.y,
        this.world.terrain.getHeightAt(this.player.position.x, this.player.position.z),
      );
      for (let i = 1; i <= 3; i++) {
        const wavePos = this.player.position.clone().addScaledVector(this.forward, i * 2.1);
        this.vfx.spawnElementalPillar(wavePos, 'pyro', 1.15, 0.65);
        this.vfx.spawnShockwaveRing(wavePos, 'pyro', 3.6, 0.48);
        this.damageEnemiesInSphere(wavePos, 3.2, def.baseAttack * 1.3, 'pyro', 6.5, true);
      }
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.pyro.num, 16, 0.6, 18);
    } else if (el === 'hydro') {
      this.activeZones.push({
        kind: 'hydro_ring',
        center: this.player.position.clone(),
        followPlayer: true,
        element: 'hydro',
        radius: 4.6,
        damagePerTick: def.baseAttack * 0.95,
        tickInterval: 0.9,
        tickTimer: 0.05,
        remaining: 4.5,
        pullStrength: 0,
        healPerTick: 70,
      });
      this.party.healAll(140);
      this.vfx.spawnParticleBurst(this.player.position, ELEMENT_COLORS.hydro.num, 18, 5.4, 0.58);
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.hydro.num, 14, 0.6, 16);
    } else if (el === 'electro') {
      this.vfx.spawnAfterimageGhost(this.player.position, this.player.facingYaw, 'electro');
      const start = this.player.position.clone();
      this.player.position.addScaledVector(this.forward, 6.4);
      this.player.position.y = Math.max(
        this.player.position.y,
        this.world.terrain.getHeightAt(this.player.position.x, this.player.position.z),
      );
      const mid = start.clone().lerp(this.player.position, 0.5);
      this.vfx.spawnLightningStrike(mid, 0xd48cff);
      this.vfx.spawnLightningStrike(this.player.position, 0xd48cff);
      this.vfx.spawnShockwaveRing(this.player.position, 'electro', 5.0, 0.45);
      this.engine.flashPointLight(this.player.position, ELEMENT_COLORS.electro.num, 18, 0.55, 18);
      this.damageEnemiesInSphere(mid, 3.8, def.baseAttack * 1.45, 'electro', 3.5, true);
      this.damageEnemiesInSphere(this.player.position, 4.6, def.baseAttack * 1.9, 'electro', 5.2, true);
    } else {
      this.strikeCenter.copy(this.player.position).addScaledVector(this.forward, 3.8);
      this.activeZones.push({
        kind: 'anemo_cyclone',
        center: this.strikeCenter.clone(),
        followPlayer: false,
        element: 'anemo',
        radius: 5.4,
        damagePerTick: def.baseAttack * 0.9,
        tickInterval: 0.65,
        tickTimer: 0.05,
        remaining: 2.8,
        pullStrength: 16,
        healPerTick: 0,
      });
      this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + 20);
      this.engine.flashPointLight(this.strikeCenter, ELEMENT_COLORS.anemo.num, 14, 0.6, 16);
    }

    this.party.grantEnergy(15, 7);
    this.cameraController.triggerShake(0.08, 0.15);
    this.events.emit('combat:skill', {
      element: el,
      origin: this.player.position.clone(),
      forward: this.forward.clone(),
    });
  }

  private executeBurst(): void {
    const member = this.party.getActiveMember();
    if (member.burstCooldownRemaining > 0 || member.energy < member.maxEnergy) return;

    const def = member.definition;
    const el = def.element;
    member.energy = 0;
    member.burstCooldownRemaining = def.burstCooldown;

    this.player.triggerCombatAnim('burst', 0.85, 1);
    this.cameraController.triggerCinematicBurst(0.68, 3.05);
    this.player.getForwardDirection(this.forward);
    this.strikeCenter.copy(this.player.position).addScaledVector(this.forward, 3.2);

    this.engine.flashPointLight(this.strikeCenter, ELEMENT_COLORS[el].num, 24, 0.95, 24);

    if (el === 'pyro') {
      this.vfx.spawnSkyMeteor(this.strikeCenter, (impactPos) => {
        this.cameraController.triggerShake(0.28, 0.38);
        this.player.triggerHitstop(0.065);
        this.engine.flashPointLight(impactPos, 0xff7733, 28, 0.8, 26);
        this.damageEnemiesInSphere(impactPos, 8.8, def.baseAttack * 4.4, 'pyro', 10.5, true);
      });
    } else if (el === 'hydro') {
      this.vfx.spawnAbyssalFountain(this.strikeCenter);
      this.party.healAll(340);
      this.activeZones.push({
        kind: 'abyssal_domain',
        center: this.strikeCenter.clone(),
        followPlayer: false,
        element: 'hydro',
        radius: 8.5,
        damagePerTick: def.baseAttack * 1.45,
        tickInterval: 0.72,
        tickTimer: 0.05,
        remaining: 2.6,
        pullStrength: 0,
        healPerTick: 100,
      });
    } else if (el === 'electro') {
      this.vfx.spawnDimensionSlashStorm(this.strikeCenter);
      for (const e of this.enemies.enemies) {
        if (e.aiState !== 'dead' && e.position.distanceTo(this.strikeCenter) <= 9.2) {
          this.vfx.spawnLightningStrike(e.position, 0xe0a6ff);
        }
      }
      this.player.triggerHitstop(0.055);
      this.damageEnemiesInSphere(this.strikeCenter, 8.8, def.baseAttack * 4.0, 'electro', 6.8, true);
    } else {
      this.vfx.spawnAnemoTornado(this.strikeCenter);
      this.activeZones.push({
        kind: 'anemo_tornado',
        center: this.strikeCenter.clone(),
        followPlayer: false,
        element: 'anemo',
        radius: 7.8,
        damagePerTick: def.baseAttack * 1.2,
        tickInterval: 0.65,
        tickTimer: 0.05,
        remaining: 3.4,
        pullStrength: 22,
        healPerTick: 0,
      });
      this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + 35);
      this.player.applyAnemoLift(10.5);
    }

    this.cameraController.triggerShake(0.2, 0.3);
    this.events.emit('combat:burst', {
      element: el,
      origin: this.player.position.clone(),
      forward: this.forward.clone(),
    });
  }

  private damageEnemiesInSphere(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    element: ElementType | null,
    knockSpeed: number,
    isCrit: boolean,
  ): void {
    this.world.landmarks.triggerElementalHit(center, radius, element);

    const impulse = new THREE.Vector3();
    for (const enemy of this.enemies.enemies) {
      if (enemy.aiState === 'dead') continue;
      const dist = enemy.position.distanceTo(center);
      if (dist <= radius + enemy.radius) {
        impulse.copy(enemy.position).sub(center).setY(0);
        if (impulse.lengthSq() < 0.001) {
          impulse.copy(this.forward);
        }
        impulse.normalize().multiplyScalar(knockSpeed);
        this.enemies.applyHit(enemy, damage, element, impulse, isCrit);
      }
    }
  }
}
