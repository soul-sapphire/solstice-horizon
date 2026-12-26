import * as THREE from 'three';
import type { CharacterVisualAdapter } from '../core/AssetLoader';
import type { CameraController } from '../core/CameraController';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type {
  CollisionWorld,
  CylinderCollider,
  ElementType,
  GameSystem,
  PlayerMoveState,
  WeaponStyle,
} from '../core/Types';
import { ProceduralAnimator } from './ProceduralAnimator';

export class PlayerController implements GameSystem {
  public readonly name = 'PlayerController';
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 4, 18);
  public readonly velocity = new THREE.Vector3();

  public state: PlayerMoveState = 'idle';
  public facingYaw = Math.PI;
  public stamina = 100;
  public maxStamina = 100;
  public exhausted = false;

  private activeElement: ElementType = 'pyro';
  private activeWeaponStyle: WeaponStyle = 'claymore';
  private visualAdapter: CharacterVisualAdapter;
  private readonly animator = new ProceduralAnimator();

  private grounded = true;
  private coyoteTimer = 0;
  private staminaRegenDelay = 0;
  private gliderOpenProgress = 0;
  private glideToggleCooldown = 0;
  private landTimer = 0;
  private climbDistance = 0;
  private climbCooldown = 0;
  private readonly climbNormal = new THREE.Vector3(0, 0, 1);
  private climbingCollider: CylinderCollider | null = null;

  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private invulnerableTimer = 0;
  private hitstopTimer = 0;
  private readonly dodgeDir = new THREE.Vector3();

  private combatActionState:
    | 'attack'
    | 'charge'
    | 'charged_attack'
    | 'skill'
    | 'burst'
    | null = null;
  private combatActionTimer = 0;
  private combatActionDuration = 0.35;
  private combatComboStep = 1;

  private readonly playerRadius = 0.42;
  private readonly moveDir = new THREE.Vector3();
  private readonly forwardXZ = new THREE.Vector3();
  private readonly rightXZ = new THREE.Vector3();
  private readonly tempNormal = new THREE.Vector3();
  private readonly probeVec = new THREE.Vector3();

  constructor(
    initialAdapter: CharacterVisualAdapter,
    private readonly world: CollisionWorld,
    private readonly input: InputManager,
    private readonly cameraController: CameraController,
    private readonly events: EventBus,
  ) {
    this.visualAdapter = initialAdapter;
    this.root.name = 'PlayerRoot';
    this.root.add(initialAdapter.root);

    const startY = world.terrain.getHeightAt(this.position.x, this.position.z);
    this.position.y = startY;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;
  }

  setVisualAdapter(
    adapter: CharacterVisualAdapter,
    element: ElementType,
    weaponStyle: WeaponStyle,
  ): void {
    if (this.visualAdapter !== adapter) {
      this.root.remove(this.visualAdapter.root);
      this.visualAdapter = adapter;
      this.root.add(adapter.root);
    }
    this.activeElement = element;
    this.activeWeaponStyle = weaponStyle;
    this.visualAdapter.setGliderVisible(this.state === 'glide', this.gliderOpenProgress);
  }

  addBonusMaxStamina(amount: number): void {
    this.maxStamina += amount;
    this.stamina = Math.min(this.maxStamina, this.stamina + amount * 2);
  }

  triggerHitstop(duration: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  isInvulnerable(): boolean {
    return this.invulnerableTimer > 0;
  }

  tryConsumeStamina(amount: number): boolean {
    if (this.exhausted || this.stamina < amount) return false;
    this.consumeStamina(amount);
    return true;
  }

  triggerCombatAnim(
    kind: 'attack' | 'charged_attack' | 'skill' | 'burst',
    duration: number,
    comboStep = 1,
  ): void {
    if (this.state === 'climb' || this.state === 'glide') return;
    this.combatActionState = kind;
    this.combatActionDuration = duration;
    this.combatActionTimer = 0;
    this.combatComboStep = comboStep;
  }

  getForwardDirection(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.sin(this.facingYaw), 0, Math.cos(this.facingYaw)).normalize();
  }

  isGliding(): boolean {
    return this.state === 'glide';
  }

  isClimbing(): boolean {
    return this.state === 'climb';
  }

  isInWater(): boolean {
    return (
      this.position.y < this.world.terrain.waterLevel - 0.1 &&
      this.grounded
    );
  }

  applyAnemoLift(verticalBoost: number): void {
    this.grounded = false;
    this.velocity.y = Math.max(this.velocity.y, verticalBoost);
    if (!this.exhausted && this.stamina > 8) {
      this.glideToggleCooldown = 0.3;
      this.setState('glide');
      this.events.emit('player:glide', { active: true });
    }
  }

  update(dt: number, elapsed: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.climbCooldown > 0) this.climbCooldown = Math.max(0, this.climbCooldown - dt);
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.invulnerableTimer > 0) this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    if (this.glideToggleCooldown > 0) this.glideToggleCooldown = Math.max(0, this.glideToggleCooldown - dt);
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);

    if (this.combatActionState) {
      this.combatActionTimer += dt;
      if (this.combatActionTimer >= this.combatActionDuration) {
        this.combatActionState = null;
      }
    }

    const { forward, right } = this.input.getMoveAxes();
    this.cameraController.getForwardXZ(this.forwardXZ);
    this.cameraController.getRightXZ(this.rightXZ);

    this.moveDir
      .set(0, 0, 0)
      .addScaledVector(this.forwardXZ, forward)
      .addScaledVector(this.rightXZ, right);
    const hasMoveInput = this.moveDir.lengthSq() > 0.001;
    if (hasMoveInput) {
      this.moveDir.normalize();
    }

    const jumpPressed = this.input.consumeAction('jump');
    const dodgePressed = this.input.consumeAction('dodge');

    if (dodgePressed && this.state !== 'climb' && this.state !== 'glide') {
      this.tryStartDodge(hasMoveInput);
    }

    if (this.dodgeTimer > 0) {
      this.updateDodge(dt);
    } else if (this.state === 'climb') {
      this.updateClimbing(dt, forward, right, jumpPressed);
    } else {
      this.updateStandardAndGlide(dt, hasMoveInput, jumpPressed);
    }

    this.resolveWorldBoundsAndColliders(hasMoveInput);

    // Subtle speed FOV boost
    const fovBoost =
      this.state === 'dodge'
        ? 6.5
        : this.state === 'sprint'
          ? 4.0
          : this.state === 'glide'
            ? 5.0
            : 0;
    this.cameraController.setDynamicFovBoost(fovBoost);

    const draining =
      this.state === 'sprint' ||
      this.state === 'climb' ||
      this.state === 'glide';
    if (!draining) {
      if (this.staminaRegenDelay > 0) {
        this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - dt);
      } else if (this.grounded && this.stamina < this.maxStamina) {
        this.stamina = Math.min(this.maxStamina, this.stamina + 24 * dt);
        if (this.exhausted && this.stamina >= 24) {
          this.exhausted = false;
        }
      }
    }

    if (this.state === 'glide') {
      this.gliderOpenProgress = Math.min(1, this.gliderOpenProgress + dt * 7.5);
      this.visualAdapter.setGliderVisible(true, this.gliderOpenProgress);
    } else {
      this.gliderOpenProgress = 0;
      this.visualAdapter.setGliderVisible(false, 0);
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;

    const chargingPose =
      !this.combatActionState &&
      this.grounded &&
      this.input.isChargingAttack()
        ? ('charge' as PlayerMoveState)
        : null;

    const animState: PlayerMoveState =
      this.combatActionState ?? chargingPose ?? this.state;
    const actionProgress = this.combatActionState
      ? Math.min(1, this.combatActionTimer / Math.max(0.05, this.combatActionDuration))
      : 0;

    this.animator.update(dt, elapsed, this.visualAdapter, {
      state: animState,
      weaponStyle: this.activeWeaponStyle,
      horizontalSpeed: Math.hypot(this.velocity.x, this.velocity.z),
      verticalSpeed: this.velocity.y,
      climbDistance: this.climbDistance,
      comboStep: this.combatComboStep,
      actionProgress,
      onFootstep: () => {
        if (
          this.grounded &&
          (this.state === 'walk' || this.state === 'run' || this.state === 'sprint')
        ) {
          this.events.emit('player:step', {
            onWater: this.isInWater(),
            sprinting: this.state === 'sprint',
          });
        }
      },
    });

    this.visualAdapter.updateSecondary(dt, elapsed, this.velocity);
  }

  private tryStartDodge(hasMoveInput: boolean): void {
    if (this.dodgeCooldown > 0 || this.exhausted || this.stamina < 12) return;
    this.consumeStamina(14);
    this.dodgeTimer = 0.24;
    this.dodgeCooldown = 0.48;
    this.invulnerableTimer = 0.34;
    this.combatActionState = null;

    if (hasMoveInput) {
      this.dodgeDir.copy(this.moveDir);
      this.facingYaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else {
      this.getForwardDirection(this.dodgeDir);
    }
    this.setState('dodge');
    this.events.emit('player:dodge', { element: this.activeElement });
  }

  private updateDodge(dt: number): void {
    this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
    const dashSpeed = 16.2;
    this.velocity.x = this.dodgeDir.x * dashSpeed;
    this.velocity.z = this.dodgeDir.z * dashSpeed;
    if (!this.grounded) {
      this.velocity.y -= 20 * dt;
    } else {
      this.velocity.y = 0;
    }
    this.position.addScaledVector(this.velocity, dt);

    const groundY = this.world.terrain.getHeightAt(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    }
    if (this.dodgeTimer === 0) {
      this.setState(this.grounded ? 'run' : 'fall');
    }
  }

  private updateStandardAndGlide(
    dt: number,
    hasMoveInput: boolean,
    jumpPressed: boolean,
  ): void {
    const sprintHeld = this.input.isSprintHeld();
    const canSprint = sprintHeld && hasMoveInput && !this.exhausted && this.grounded;
    const inWater = this.position.y < this.world.terrain.waterLevel - 0.15;

    if (this.grounded) {
      this.coyoteTimer = 0.13;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const groundY = this.world.terrain.getHeightAt(this.position.x, this.position.z);
    const altitude = this.position.y - groundY;

    // Safeguard: never stay in 'glide' if actually grounded!
    if (this.grounded && this.state === 'glide') {
      this.setState('idle');
      this.events.emit('player:glide', { active: false });
    }

    if (jumpPressed) {
      if (this.coyoteTimer > 0) {
        this.grounded = false;
        this.coyoteTimer = 0;
        this.velocity.y = 9.0;
        this.glideToggleCooldown = 0.22;
        this.setState('jump');
        this.events.emit('player:jump', { climbing: false });
      } else if (this.state === 'glide' && this.glideToggleCooldown <= 0) {
        this.glideToggleCooldown = 0.25;
        this.setState('fall');
        this.events.emit('player:glide', { active: false });
      } else if (
        altitude > 1.3 &&
        !this.exhausted &&
        this.stamina > 8 &&
        this.glideToggleCooldown <= 0
      ) {
        this.glideToggleCooldown = 0.28;
        this.setState('glide');
        this.velocity.y = Math.max(this.velocity.y, -1.6);
        this.events.emit('player:glide', { active: true });
      }
    }

    let targetSpeed = 0;
    if (hasMoveInput) {
      if (this.state === 'glide') {
        targetSpeed = this.activeElement === 'anemo' ? 9.6 : 7.9;
      } else if (canSprint) {
        targetSpeed = inWater ? 7.2 : 10.8;
      } else {
        targetSpeed = inWater ? 4.8 : 7.0;
      }
    }

    if (canSprint) {
      this.consumeStamina(15 * dt);
    } else if (this.state === 'glide') {
      const glideDrain = this.activeElement === 'anemo' ? 6.5 : 8.5;
      this.consumeStamina(glideDrain * dt);
      if (this.exhausted) {
        this.setState('fall');
        this.events.emit('player:glide', { active: false });
      }
    }

    const accel = this.grounded ? 15 : this.state === 'glide' ? 5.2 : 7.5;
    const blend = 1 - Math.exp(-accel * dt);
    const targetVx = hasMoveInput ? this.moveDir.x * targetSpeed : 0;
    const targetVz = hasMoveInput ? this.moveDir.z * targetSpeed : 0;

    this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, blend);
    this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, blend);

    if (hasMoveInput && !this.combatActionState) {
      const targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
      this.facingYaw = this.lerpAngle(this.facingYaw, targetYaw, 1 - Math.exp(-14 * dt));
    }

    const windCurrent = this.world.getActiveWindCurrentAt(this.position);
    if (this.state === 'glide') {
      if (windCurrent && this.position.y < windCurrent.position.y + windCurrent.height - 1.0) {
        this.velocity.y = THREE.MathUtils.lerp(
          this.velocity.y,
          windCurrent.liftSpeed,
          1 - Math.exp(-6 * dt),
        );
      } else {
        // Steady realistic glide descent (never floats infinitely)
        this.velocity.y = THREE.MathUtils.lerp(
          this.velocity.y,
          -2.45,
          1 - Math.exp(-7 * dt),
        );
      }
    } else {
      if (
        windCurrent &&
        !this.grounded &&
        !this.exhausted &&
        this.stamina > 8 &&
        this.position.y < windCurrent.position.y + windCurrent.height - 1.5
      ) {
        this.setState('glide');
        this.velocity.y = Math.max(this.velocity.y, windCurrent.liftSpeed * 0.65);
        this.events.emit('player:glide', { active: true });
      } else {
        this.velocity.y -= 23.0 * dt;
        this.velocity.y = Math.max(this.velocity.y, -32);
      }
    }

    this.position.addScaledVector(this.velocity, dt);

    const nextGroundY = this.world.terrain.getHeightAt(this.position.x, this.position.z);
    this.world.terrain.getNormalAt(this.position.x, this.position.z, this.tempNormal);

    const slopeTooSteep = this.tempNormal.y < 0.72;
    const pushingIntoSlope =
      hasMoveInput &&
      this.moveDir.x * this.tempNormal.x + this.moveDir.z * this.tempNormal.z < -0.22;

    if (
      slopeTooSteep &&
      pushingIntoSlope &&
      this.position.y <= nextGroundY + 0.5 &&
      !this.exhausted &&
      this.climbCooldown <= 0
    ) {
      this.position.y = Math.max(this.position.y, nextGroundY + 0.15);
      this.startClimbing(this.tempNormal, null);
      return;
    }

    if (this.position.y <= nextGroundY) {
      if (slopeTooSteep && !this.exhausted && this.climbCooldown <= 0 && hasMoveInput) {
        this.position.y = nextGroundY + 0.1;
        this.startClimbing(this.tempNormal, null);
        return;
      }

      const wasAirborne = !this.grounded;
      const impactSpeed = Math.abs(this.velocity.y);
      if (this.state === 'glide') {
        this.events.emit('player:glide', { active: false });
        this.setState('land');
      } else if (wasAirborne && impactSpeed > 9.5) {
        this.landTimer = 0.14;
      }

      this.position.y = nextGroundY;
      this.velocity.y = 0;
      this.grounded = true;
    } else if (this.position.y > nextGroundY + 0.25) {
      this.grounded = false;
    }

    // Always resolve grounded locomotion state cleanly (including right after glide touchdown!)
    if (this.state !== 'glide') {
      if (!this.grounded) {
        this.setState(this.velocity.y > 0.5 ? 'jump' : 'fall');
      } else if (this.landTimer > 0) {
        this.setState('land');
      } else {
        const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (horizSpeed < 0.45) {
          this.setState('idle');
        } else if (canSprint && horizSpeed > 7.5) {
          this.setState('sprint');
        } else if (horizSpeed > 3.2) {
          this.setState('run');
        } else {
          this.setState('walk');
        }
      }
    }
  }

  private startClimbing(
    surfaceNormal: THREE.Vector3,
    collider: CylinderCollider | null,
  ): void {
    this.climbNormal.set(surfaceNormal.x, 0, surfaceNormal.z).normalize();
    if (this.climbNormal.lengthSq() < 0.01) {
      this.climbNormal.set(0, 0, 1);
    }
    this.climbingCollider = collider;
    this.grounded = false;
    this.velocity.set(0, 0, 0);
    this.combatActionState = null;
    this.facingYaw = Math.atan2(-this.climbNormal.x, -this.climbNormal.z);
    this.setState('climb');
  }

  private updateClimbing(
    dt: number,
    forward: number,
    right: number,
    jumpPressed: boolean,
  ): void {
    const tangentX = -this.climbNormal.z;
    const tangentZ = this.climbNormal.x;

    if (jumpPressed) {
      if (forward < -0.3) {
        this.velocity.set(
          this.climbNormal.x * 5.2,
          6.0,
          this.climbNormal.z * 5.2,
        );
        this.climbCooldown = 0.35;
        this.climbingCollider = null;
        this.setState('jump');
        this.events.emit('player:jump', { climbing: true });
        return;
      }

      if (this.stamina >= 16) {
        this.consumeStamina(16);
        this.position.y += 1.25;
        this.climbDistance += 1.25;
        this.events.emit('player:jump', { climbing: true });
      }
    }

    const climbSpeed = 3.6;
    const lateralSpeed = 2.6;
    const vertMove = forward * climbSpeed * dt;
    const latMove = right * lateralSpeed * dt;

    this.position.y += vertMove;
    this.position.x += tangentX * latMove;
    this.position.z += tangentZ * latMove;

    const moveAmount = Math.hypot(vertMove, latMove);
    this.climbDistance += moveAmount;
    if (moveAmount > 0.001) {
      this.consumeStamina(9.5 * dt);
    } else {
      this.consumeStamina(1.2 * dt);
    }

    if (this.exhausted) {
      this.climbCooldown = 0.45;
      this.climbingCollider = null;
      this.velocity.set(this.climbNormal.x * 2.5, -1, this.climbNormal.z * 2.5);
      this.setState('fall');
      return;
    }

    if (this.climbingCollider) {
      const c = this.climbingCollider;
      const dx = this.position.x - c.x;
      const dz = this.position.z - c.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      this.climbNormal.set(dx / dist, 0, dz / dist);
      const snapDist = c.radius + this.playerRadius * 0.92;
      this.position.x = c.x + this.climbNormal.x * snapDist;
      this.position.z = c.z + this.climbNormal.z * snapDist;
      this.facingYaw = Math.atan2(-this.climbNormal.x, -this.climbNormal.z);

      if (this.position.y >= c.maxY - 0.15 && forward > 0) {
        this.position.y = c.maxY + 0.08;
        this.position.x -= this.climbNormal.x * 0.75;
        this.position.z -= this.climbNormal.z * 0.75;
        this.climbingCollider = null;
        this.climbCooldown = 0.25;
        this.setState('idle');
        return;
      }

      const groundY = this.world.terrain.getHeightAt(this.position.x, this.position.z);
      if (this.position.y <= groundY + 0.08 && forward <= 0) {
        this.position.y = groundY;
        this.grounded = true;
        this.climbingCollider = null;
        this.setState('idle');
      }
      return;
    }

    this.probeVec.set(
      this.position.x - this.climbNormal.x * 0.65,
      this.position.y,
      this.position.z - this.climbNormal.z * 0.65,
    );
    const aheadGroundY = this.world.terrain.getHeightAt(this.probeVec.x, this.probeVec.z);
    this.world.terrain.getNormalAt(this.probeVec.x, this.probeVec.z, this.tempNormal);

    if (this.tempNormal.y < 0.78) {
      this.climbNormal.set(this.tempNormal.x, 0, this.tempNormal.z).normalize();
      this.facingYaw = Math.atan2(-this.climbNormal.x, -this.climbNormal.z);
    }

    if (
      (this.tempNormal.y >= 0.76 && this.position.y >= aheadGroundY - 0.45) ||
      this.position.y > aheadGroundY + 0.75
    ) {
      if (forward >= 0) {
        this.position.x = this.probeVec.x;
        this.position.z = this.probeVec.z;
        this.position.y = this.world.terrain.getHeightAt(this.position.x, this.position.z);
        this.grounded = true;
        this.climbCooldown = 0.25;
        this.setState('idle');
        return;
      }
    }

    const currGroundY = this.world.terrain.getHeightAt(this.position.x, this.position.z);
    if (this.position.y <= currGroundY + 0.05 && forward < 0) {
      this.position.y = currGroundY;
      this.grounded = true;
      this.setState('idle');
    }
  }

  private resolveWorldBoundsAndColliders(hasMoveInput: boolean): void {
    const limit = this.world.terrain.worldSize * 0.44;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -limit, limit);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -limit, limit);

    if (this.state === 'climb') return;

    const nearby = this.world.getNearbyColliders(
      this.position.x,
      this.position.z,
      this.playerRadius + 0.35,
    );

    for (const c of nearby) {
      if (this.position.y + 1.6 < c.minY || this.position.y > c.maxY) continue;

      const dx = this.position.x - c.x;
      const dz = this.position.z - c.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const minDist = c.radius + this.playerRadius;

      if (dist < minDist) {
        const nx = dx / dist;
        const nz = dz / dist;

        if (
          c.climbable &&
          hasMoveInput &&
          !this.exhausted &&
          this.climbCooldown <= 0 &&
          this.position.y < c.maxY - 0.55 &&
          this.moveDir.x * nx + this.moveDir.z * nz < -0.35
        ) {
          this.tempNormal.set(nx, 0, nz);
          this.startClimbing(this.tempNormal, c);
          return;
        }

        const push = minDist - dist;
        this.position.x += nx * push;
        this.position.z += nz * push;

        const vn = this.velocity.x * nx + this.velocity.z * nz;
        if (vn < 0) {
          this.velocity.x -= nx * vn;
          this.velocity.z -= nz * vn;
        }
      }
    }
  }

  private consumeStamina(amount: number): void {
    this.stamina = Math.max(0, this.stamina - amount);
    this.staminaRegenDelay = 0.72;
    if (this.stamina <= 0.01) {
      this.stamina = 0;
      this.exhausted = true;
    }
  }

  private setState(next: PlayerMoveState): void {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    this.events.emit('player:stateChange', { from: prev, to: next });
  }

  private lerpAngle(current: number, target: number, t: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * t;
  }

  dispose(): void {
    this.visualAdapter.dispose();
  }
}
