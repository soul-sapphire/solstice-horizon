import type * as THREE from 'three';

export type ElementType = 'pyro' | 'hydro' | 'electro' | 'anemo';

export type WeaponStyle = 'claymore' | 'catalyst' | 'dual_katana' | 'polearm';

export type TimeOfDayPreset = 'day' | 'sunset' | 'twilight';

export type GraphicsQuality = 'ultra' | 'high';

export type ReactionType =
  | 'Vaporize'
  | 'Electro-Charged'
  | 'Overloaded'
  | 'Swirl';

export type PlayerMoveState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'dodge'
  | 'jump'
  | 'fall'
  | 'land'
  | 'climb'
  | 'glide'
  | 'charge'
  | 'charged_attack'
  | 'attack'
  | 'skill'
  | 'burst';

export type HumanoidBoneName =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot';

export type HairStyle = 'ponytail' | 'twintails' | 'bob' | 'swept';

export interface CharacterDefinition {
  id: ElementType;
  slotIndex: number;
  name: string;
  title: string;
  combatStyleLabel: string;
  weaponStyle: WeaponStyle;
  element: ElementType;
  colorPrimary: number;
  colorSecondary: number;
  colorAccent: number;
  colorHair: number;
  colorSkin: number;
  colorEyes: number;
  hairStyle: HairStyle;
  maxHp: number;
  baseAttack: number;
  chargedName: string;
  skillName: string;
  skillCooldown: number;
  burstName: string;
  burstCooldown: number;
  burstEnergyCost: number;
}

export interface PartyMemberState {
  definition: CharacterDefinition;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  skillCooldownRemaining: number;
  burstCooldownRemaining: number;
}

export interface CylinderCollider {
  id: string;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
  climbable: boolean;
}

export interface WindCurrentVolume {
  id: string;
  position: THREE.Vector3;
  radius: number;
  height: number;
  liftSpeed: number;
}

export interface TerrainQuery {
  readonly worldSize: number;
  readonly waterLevel: number;
  getHeightAt(x: number, z: number): number;
  getNormalAt(x: number, z: number, target?: THREE.Vector3): THREE.Vector3;
  isWaterAt(x: number, z: number): boolean;
  getRegionName(x: number, z: number): string;
  raycastTerrain(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null;
}

export interface CollisionWorld {
  readonly terrain: TerrainQuery;
  getNearbyColliders(x: number, z: number, radius: number): CylinderCollider[];
  getActiveWindCurrentAt(pos: THREE.Vector3): WindCurrentVolume | null;
  getObstacleRayDistance(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null;
}

export type EnemyType = 'wisp' | 'raider' | 'colossus';
export type EnemyAIState = 'patrol' | 'chase' | 'windup' | 'attack' | 'stagger' | 'dead';

export interface EnemySnapshot {
  id: string;
  name: string;
  type: EnemyType;
  element: ElementType | null;
  inherentElement: ElementType | null;
  auraElement: ElementType | null;
  auraTimer: number;
  hp: number;
  maxHp: number;
  worldPosition: THREE.Vector3;
  uiHeightOffset: number;
  aiState: EnemyAIState;
}

export interface InteractivePrompt {
  id: string;
  kind: 'chest' | 'shrine';
  label: string;
  worldPosition: THREE.Vector3;
}

export interface MinimapMarker {
  x: number;
  z: number;
  kind: 'enemy' | 'chest' | 'chest_opened' | 'shrine' | 'shard' | 'monolith';
  element?: ElementType | null;
}

export interface GameSystem {
  readonly name: string;
  update(dt: number, elapsed: number): void;
  dispose?(): void;
}
