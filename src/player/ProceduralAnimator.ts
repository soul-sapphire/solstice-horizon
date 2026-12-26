import * as THREE from 'three';
import type { CharacterVisualAdapter } from '../core/AssetLoader';
import type { HumanoidBoneName, PlayerMoveState, WeaponStyle } from '../core/Types';

interface PoseTarget {
  hipsPosY: number;
  hipsRotX: number;
  hipsRotY: number;
  spineRotX: number;
  spineRotY: number;
  chestRotX: number;
  chestRotY: number;
  headRotX: number;
  headRotY: number;
  lArmX: number;
  lArmZ: number;
  lForearmX: number;
  rArmX: number;
  rArmZ: number;
  rForearmX: number;
  lLegX: number;
  lKneeX: number;
  rLegX: number;
  rKneeX: number;
}

const DEFAULT_POSE: PoseTarget = {
  hipsPosY: 0.88,
  hipsRotX: 0,
  hipsRotY: 0,
  spineRotX: 0,
  spineRotY: 0,
  chestRotX: 0,
  chestRotY: 0,
  headRotX: 0,
  headRotY: 0,
  lArmX: 0,
  lArmZ: 0.14,
  lForearmX: -0.15,
  rArmX: 0,
  rArmZ: -0.14,
  rForearmX: -0.15,
  lLegX: 0,
  lKneeX: 0,
  rLegX: 0,
  rKneeX: 0,
};

export interface AnimatorContext {
  state: PlayerMoveState;
  weaponStyle: WeaponStyle;
  horizontalSpeed: number;
  verticalSpeed: number;
  climbDistance: number;
  comboStep: number;
  actionProgress: number;
  onFootstep?: () => void;
}

export class ProceduralAnimator {
  private stridePhase = 0;
  private prevStepSign = 1;
  private readonly currentPose: PoseTarget = { ...DEFAULT_POSE };

  reset(): void {
    Object.assign(this.currentPose, DEFAULT_POSE);
    this.stridePhase = 0;
  }

  update(
    dt: number,
    elapsed: number,
    adapter: CharacterVisualAdapter,
    ctx: AnimatorContext,
  ): void {
    const target: PoseTarget = { ...DEFAULT_POSE };
    const {
      state,
      weaponStyle,
      horizontalSpeed,
      climbDistance,
      comboStep,
      actionProgress,
    } = ctx;

    if (state === 'idle') {
      const breath = Math.sin(elapsed * 2.3);
      target.hipsPosY = 0.88 + breath * 0.012;
      target.chestRotX = breath * 0.03;
      if (weaponStyle === 'catalyst') {
        target.lArmZ = 0.22 + breath * 0.04;
        target.rArmX = -0.35 + breath * 0.05;
        target.rArmZ = -0.28;
        target.rForearmX = -0.65;
      } else if (weaponStyle === 'dual_katana') {
        target.hipsPosY = 0.86 + breath * 0.01;
        target.spineRotX = 0.08;
        target.lArmX = -0.25;
        target.lArmZ = 0.24;
        target.rArmX = 0.15;
        target.rArmZ = -0.22;
      } else if (weaponStyle === 'claymore') {
        target.chestRotY = -0.14;
        target.rArmZ = -0.2;
        target.lArmZ = 0.16;
      } else {
        target.lArmZ = 0.16 + breath * 0.025;
        target.rArmZ = -0.16 - breath * 0.025;
        target.lForearmX = -0.22;
        target.rForearmX = -0.24;
      }
      adapter.setWeaponVisible(false);
    } else if (state === 'walk' || state === 'run' || state === 'sprint') {
      const rate = state === 'sprint' ? 14.5 : state === 'run' ? 10.5 : 7.0;
      const amp = state === 'sprint' ? 1.0 : state === 'run' ? 0.78 : 0.48;

      this.stridePhase += dt * rate * THREE.MathUtils.clamp(horizontalSpeed / 5.5, 0.55, 1.35);
      const s = Math.sin(this.stridePhase);
      const c = Math.cos(this.stridePhase);

      const stepSign = s >= 0 ? 1 : -1;
      if (stepSign !== this.prevStepSign) {
        this.prevStepSign = stepSign;
        ctx.onFootstep?.();
      }

      target.hipsPosY = 0.86 + Math.abs(c) * 0.055 * amp;
      target.spineRotX = state === 'sprint' ? 0.28 : 0.12;
      target.chestRotY = -s * 0.14 * amp;
      target.headRotX = -target.spineRotX * 0.7;

      target.lLegX = s * 0.82 * amp;
      target.lKneeX = Math.max(0, -c) * 1.05 * amp;
      target.rLegX = -s * 0.82 * amp;
      target.rKneeX = Math.max(0, c) * 1.05 * amp;

      target.lArmX = -s * 0.72 * amp;
      target.lForearmX = -0.55 - Math.max(0, s) * 0.35;
      target.rArmX = s * 0.72 * amp;
      target.rForearmX = -0.55 - Math.max(0, -s) * 0.35;
      adapter.setWeaponVisible(false);
    } else if (state === 'dodge') {
      adapter.setWeaponVisible(false);
      target.hipsPosY = 0.78;
      target.spineRotX = 0.5;
      target.headRotX = -0.35;
      target.lArmX = 0.9;
      target.lArmZ = 0.38;
      target.rArmX = 0.9;
      target.rArmZ = -0.38;
      target.lLegX = -0.68;
      target.lKneeX = 0.9;
      target.rLegX = 0.75;
      target.rKneeX = 0.28;
    } else if (state === 'land') {
      adapter.setWeaponVisible(false);
      target.hipsPosY = 0.74;
      target.spineRotX = 0.22;
      target.lArmX = 0.35;
      target.lArmZ = 0.55;
      target.rArmX = 0.35;
      target.rArmZ = -0.55;
      target.lLegX = -0.45;
      target.lKneeX = 0.82;
      target.rLegX = -0.4;
      target.rKneeX = 0.78;
    } else if (state === 'jump') {
      target.hipsPosY = 0.9;
      target.spineRotX = 0.08;
      target.lArmX = -0.68;
      target.lArmZ = 0.44;
      target.rArmX = -0.48;
      target.rArmZ = -0.38;
      target.lLegX = -0.48;
      target.lKneeX = 0.8;
      target.rLegX = 0.24;
      target.rKneeX = 0.3;
      adapter.setWeaponVisible(false);
    } else if (state === 'fall') {
      target.hipsPosY = 0.88;
      target.spineRotX = 0.12;
      target.lArmX = -0.25;
      target.lArmZ = 0.88 + Math.sin(elapsed * 8) * 0.08;
      target.rArmX = -0.25;
      target.rArmZ = -0.88 - Math.sin(elapsed * 8) * 0.08;
      target.lLegX = -0.25;
      target.lKneeX = 0.55;
      target.rLegX = 0.25;
      target.rKneeX = 0.35;
      adapter.setWeaponVisible(false);
    } else if (state === 'climb') {
      const phase = climbDistance * 3.1;
      const reach = Math.sin(phase);
      target.hipsPosY = 0.88;
      target.spineRotX = 0.12;
      target.headRotX = -0.28;
      target.lArmX = -1.75 + reach * 0.52;
      target.lArmZ = 0.24;
      target.lForearmX = -0.65 - reach * 0.25;
      target.rArmX = -1.75 - reach * 0.52;
      target.rArmZ = -0.24;
      target.rForearmX = -0.65 + reach * 0.25;
      target.lLegX = -0.35 - reach * 0.42;
      target.lKneeX = 0.7 + reach * 0.35;
      target.rLegX = -0.35 + reach * 0.42;
      target.rKneeX = 0.7 - reach * 0.35;
      adapter.setWeaponVisible(false);
    } else if (state === 'glide') {
      target.hipsPosY = 0.88;
      target.hipsRotX = 0.24;
      target.spineRotX = 0.16;
      target.headRotX = -0.26;
      target.lArmX = -2.25;
      target.lArmZ = 0.42;
      target.lForearmX = -0.3;
      target.rArmX = -2.25;
      target.rArmZ = -0.42;
      target.rForearmX = -0.3;
      target.lLegX = 0.28 + Math.sin(elapsed * 3.2) * 0.06;
      target.lKneeX = 0.42;
      target.rLegX = 0.36 - Math.sin(elapsed * 3.2) * 0.06;
      target.rKneeX = 0.52;
      adapter.setWeaponVisible(false);
    } else if (state === 'charge') {
      adapter.setWeaponVisible(true);
      const pulse = Math.sin(elapsed * 18) * 0.04;
      target.hipsPosY = 0.79;
      target.spineRotX = 0.22;
      target.lLegX = -0.42;
      target.lKneeX = 0.55;
      target.rLegX = 0.42;
      if (weaponStyle === 'claymore') {
        target.chestRotY = -0.65 + pulse;
        target.rArmX = -1.75;
        target.rArmZ = -0.5;
        target.lArmX = -1.45;
      } else if (weaponStyle === 'catalyst') {
        target.rArmX = -1.8 + pulse;
        target.rArmZ = -0.65;
        target.lArmX = -1.8 + pulse;
        target.lArmZ = 0.65;
      } else if (weaponStyle === 'dual_katana') {
        target.spineRotX = 0.42;
        target.rArmX = 0.85;
        target.rArmZ = -0.5;
        target.lArmX = 0.85;
        target.lArmZ = 0.5;
      } else {
        target.chestRotY = -0.55;
        target.rArmX = -1.9 + pulse;
        target.lArmX = -1.2;
      }
    } else if (state === 'charged_attack') {
      adapter.setWeaponVisible(true);
      this.applyChargedPose(target, weaponStyle, actionProgress);
    } else if (state === 'attack') {
      adapter.setWeaponVisible(true);
      this.applyWeaponAttackPose(target, weaponStyle, comboStep, actionProgress);
    } else if (state === 'skill') {
      adapter.setWeaponVisible(true);
      this.applyWeaponSkillPose(target, weaponStyle, actionProgress);
    } else if (state === 'burst') {
      adapter.setWeaponVisible(true);
      this.applyWeaponBurstPose(target, weaponStyle, actionProgress);
    }

    const blend = 1 - Math.exp(-19 * dt);
    const p = this.currentPose;
    (Object.keys(target) as Array<keyof PoseTarget>).forEach((k) => {
      p[k] = THREE.MathUtils.lerp(p[k], target[k], blend);
    });

    const applyRot = (name: HumanoidBoneName, x: number, y = 0, z = 0): void => {
      const node = adapter.getBone(name);
      if (node) node.rotation.set(x, y, z);
    };

    const hipsNode = adapter.getBone('hips');
    if (hipsNode) {
      hipsNode.position.y = p.hipsPosY;
      hipsNode.rotation.set(p.hipsRotX, p.hipsRotY, 0);
    }

    applyRot('spine', p.spineRotX, p.spineRotY, 0);
    applyRot('chest', p.chestRotX, p.chestRotY, 0);
    applyRot('head', p.headRotX, p.headRotY, 0);

    applyRot('leftUpperArm', p.lArmX, 0, p.lArmZ);
    applyRot('leftLowerArm', p.lForearmX, 0, 0);
    applyRot('rightUpperArm', p.rArmX, 0, p.rArmZ);
    applyRot('rightLowerArm', p.rForearmX, 0, 0);

    applyRot('leftUpperLeg', p.lLegX, 0, 0);
    applyRot('leftLowerLeg', p.lKneeX, 0, 0);
    applyRot('rightUpperLeg', p.rLegX, 0, 0);
    applyRot('rightLowerLeg', p.rKneeX, 0, 0);
  }

  private applyChargedPose(t: PoseTarget, style: WeaponStyle, progress: number): void {
    const arc = Math.sin(Math.min(1, progress) * Math.PI);
    if (style === 'claymore') {
      // High-speed continuous 720° Inferno Cyclone spin!
      t.hipsRotY = progress * Math.PI * 4;
      t.spineRotX = 0.25;
      t.rArmX = -1.3;
      t.rArmZ = -0.85;
      t.lArmX = -1.1;
      t.lArmZ = 0.45;
      t.lLegX = -0.35;
      t.rLegX = 0.35;
    } else if (style === 'catalyst') {
      // Floating dual-hand casting Tidal Singularity beam!
      t.hipsPosY = 0.88 + arc * 0.35;
      t.spineRotX = -0.15;
      t.rArmX = -1.55;
      t.rArmZ = -0.25;
      t.lArmX = -1.55;
      t.lArmZ = 0.25;
      t.lLegX = 0.25;
      t.rLegX = -0.25;
      t.rKneeX = 0.55;
    } else if (style === 'dual_katana') {
      // Blazing iaijutsu X-dash + cross-sheathe!
      t.hipsRotY = progress * Math.PI * 2;
      t.spineRotX = 0.4;
      t.rArmX = -1.5 + progress * 1.4;
      t.rArmZ = -1.05;
      t.lArmX = -1.5 + progress * 1.4;
      t.lArmZ = 1.05;
    } else {
      // Corkscrew Valkyrie Drill forward spin!
      t.hipsRotY = progress * Math.PI * 4;
      t.spineRotX = 0.45;
      t.rArmX = -1.55;
      t.rArmZ = -0.2;
      t.lArmX = -1.2;
      t.lLegX = 0.35;
      t.rLegX = -0.35;
    }
  }

  private applyWeaponAttackPose(
    t: PoseTarget,
    style: WeaponStyle,
    comboStep: number,
    progress: number,
  ): void {
    const arc = Math.sin(Math.min(1, progress) * Math.PI);

    if (style === 'claymore') {
      if (comboStep === 4) {
        // 4th hit: Jumping overhead Sunfire Cleave Slam!
        t.hipsPosY = 0.88 + arc * 0.42;
        t.spineRotX = -0.2 + progress * 0.72;
        t.rArmX = -2.65 + progress * 2.3;
        t.lArmX = -2.45 + progress * 2.1;
      } else if (comboStep === 3) {
        t.hipsRotY = progress * Math.PI * 2;
        t.spineRotX = 0.24 * arc;
        t.rArmX = -1.45;
        t.rArmZ = -0.85;
        t.lArmX = -1.2;
      } else {
        const dir = comboStep === 2 ? -1 : 1;
        t.spineRotX = 0.22;
        t.chestRotY = dir * (-0.8 + progress * 1.7);
        t.rArmX = -1.55 + progress * 1.45;
        t.rArmZ = dir * (-0.4 - arc * 0.5);
        t.lArmX = -1.2 + progress * 1.1;
      }
      t.lLegX = -0.45;
      t.lKneeX = 0.48;
      t.rLegX = 0.45;
      return;
    }

    if (style === 'catalyst') {
      if (comboStep >= 3) {
        t.hipsPosY = 0.88 + arc * 0.25;
        t.hipsRotY = progress * Math.PI * 2;
        t.lArmX = -1.85;
        t.lArmZ = 0.65;
        t.rArmX = -1.85;
        t.rArmZ = -0.65;
      } else {
        const side = comboStep === 2 ? -1 : 1;
        t.chestRotY = side * (-0.35 + progress * 0.7);
        t.rArmX = -1.35 + progress * 0.4;
        t.rArmZ = -0.35 - arc * 0.35;
        t.lArmX = -1.1 + progress * 0.3;
        t.lArmZ = 0.45;
      }
      return;
    }

    if (style === 'dual_katana') {
      if (comboStep === 2 || comboStep === 4) {
        t.hipsRotY = (comboStep === 4 ? 1 : -1) * progress * Math.PI * 2;
        t.spineRotX = 0.26;
        t.rArmX = -1.2;
        t.rArmZ = -1.1;
        t.lArmX = -1.2;
        t.lArmZ = 1.1;
      } else if (comboStep === 3) {
        t.spineRotX = 0.38;
        t.chestRotY = -0.6 + progress * 1.4;
        t.rArmX = -1.6 + progress * 1.5;
        t.rArmZ = -0.5;
        t.lArmX = -1.5 + progress * 1.4;
        t.lArmZ = 0.5;
      } else {
        t.chestRotY = -0.45 + progress * 1.1;
        t.rArmX = -1.4 + progress * 1.3;
        t.rArmZ = -0.4;
        t.lArmX = -0.9 + progress * 0.9;
        t.lArmZ = 0.4;
      }
      t.lLegX = -0.42;
      t.lKneeX = 0.45;
      t.rLegX = 0.42;
      return;
    }

    // Polearm
    if (comboStep === 1 || comboStep === 3) {
      t.spineRotX = 0.24;
      t.chestRotY = comboStep === 1 ? -0.55 : 0.45;
      t.rArmX = -1.45 + arc * 0.55;
      t.rArmZ = -0.15;
      t.lArmX = -1.1;
      t.lArmZ = 0.28;
      t.lLegX = -0.55;
      t.lKneeX = 0.55;
      t.rLegX = 0.55;
    } else if (comboStep === 2) {
      t.hipsRotY = progress * Math.PI * 2;
      t.spineRotX = 0.16;
      t.rArmX = -1.35;
      t.rArmZ = -0.95;
      t.lArmX = -1.1;
      t.lArmZ = 0.55;
    } else {
      t.hipsPosY = 0.88 + arc * 0.62;
      t.spineRotX = 0.3 * progress;
      t.rArmX = -2.4 + progress * 1.9;
      t.lArmX = -1.8 + progress * 1.4;
      t.lLegX = -0.35;
      t.lKneeX = 0.65;
    }
  }

  private applyWeaponSkillPose(
    t: PoseTarget,
    style: WeaponStyle,
    progress: number,
  ): void {
    const arc = Math.sin(progress * Math.PI);
    if (style === 'claymore') {
      // High leap + slam
      t.hipsPosY = 0.88 + arc * 0.65;
      t.spineRotX = -0.25 + progress * 0.78;
      t.rArmX = -2.75 + progress * 2.4;
      t.lArmX = -2.55 + progress * 2.2;
    } else if (style === 'catalyst') {
      // Graceful levitating spin tracing hydro circle
      t.hipsPosY = 0.88 + arc * 0.32;
      t.hipsRotY = progress * Math.PI * 2;
      t.rArmX = -1.85;
      t.rArmZ = -0.95;
      t.lArmX = -1.85;
      t.lArmZ = 0.95;
    } else if (style === 'dual_katana') {
      // Flash crouch -> cross-sheathe pose!
      if (progress < 0.45) {
        t.hipsPosY = 0.74;
        t.spineRotX = 0.52;
        t.rArmX = 0.85;
        t.lArmX = 0.85;
      } else {
        t.hipsPosY = 0.88;
        t.chestRotY = 0.45;
        t.rArmX = -0.7;
        t.rArmZ = -0.85;
        t.lArmX = -0.7;
        t.lArmZ = 0.85;
      }
    } else {
      // Propeller halberd spin + slam
      t.hipsPosY = 0.88 + arc * 0.36;
      t.hipsRotY = progress * Math.PI * 3;
      t.rArmX = -2.45;
      t.rArmZ = -0.5;
      t.lArmX = -1.5;
    }
  }

  private applyWeaponBurstPose(
    t: PoseTarget,
    style: WeaponStyle,
    progress: number,
  ): void {
    const lift = Math.sin(progress * Math.PI);
    if (style === 'claymore') {
      // 2-stage: raise greatsword to the sun (0-0.45), then crush down (0.45-1.0)
      t.hipsPosY = 0.88 + lift * 0.58;
      if (progress < 0.45) {
        t.spineRotX = -0.28;
        t.rArmX = -2.85;
        t.lArmX = -2.65;
      } else {
        const slam = (progress - 0.45) / 0.55;
        t.spineRotX = -0.28 + slam * 0.85;
        t.rArmX = -2.85 + slam * 2.5;
        t.lArmX = -2.65 + slam * 2.3;
      }
    } else if (style === 'catalyst') {
      // Levitate & open arms wide to summon Astral Deluge!
      t.hipsPosY = 0.88 + lift * 0.65;
      t.hipsRotY = progress * Math.PI * 2;
      t.spineRotX = -0.18;
      t.rArmX = -2.25;
      t.rArmZ = -0.95;
      t.lArmX = -2.25;
      t.lArmZ = 0.95;
      t.lLegX = 0.25;
      t.rLegX = -0.25;
      t.rKneeX = 0.55;
    } else if (style === 'dual_katana') {
      // Whirlwind vanish -> crisp final iaijutsu sheathe!
      t.hipsPosY = 0.88 + lift * 0.35;
      if (progress < 0.65) {
        t.hipsRotY = progress * Math.PI * 6;
        t.rArmX = -1.4;
        t.rArmZ = -1.2;
        t.lArmX = -1.4;
        t.lArmZ = 1.2;
      } else {
        t.spineRotX = 0.18;
        t.chestRotY = -0.55;
        t.rArmX = -0.45;
        t.rArmZ = 0.25;
        t.lArmX = -0.4;
      }
    } else {
      // Spin halberd overhead -> drive down launching skyward!
      t.hipsPosY = 0.88 + lift * 0.72;
      t.hipsRotY = progress * Math.PI * 3;
      t.rArmX = -2.8;
      t.rArmZ = -0.35;
      t.lArmX = -2.1;
      t.lArmZ = 0.6;
    }
  }
}
