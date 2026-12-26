import type * as THREE from 'three';
import type { ElementType, PlayerMoveState, ReactionType, TimeOfDayPreset, WeaponStyle } from './Types';

export interface GameEvents {
  'player:stateChange': { from: PlayerMoveState; to: PlayerMoveState };
  'player:step': { onWater: boolean; sprinting: boolean };
  'player:jump': { climbing: boolean };
  'player:dodge': { element: ElementType };
  'player:glide': { active: boolean };
  'player:damaged': { amount: number; element: ElementType | null };
  'party:switch': { previousIndex: number; currentIndex: number; element: ElementType };
  'combat:attack': {
    element: ElementType;
    weaponStyle: WeaponStyle;
    comboStep: number;
    isCharged?: boolean;
    origin: THREE.Vector3;
    forward: THREE.Vector3;
  };
  'combat:skill': {
    element: ElementType;
    origin: THREE.Vector3;
    forward: THREE.Vector3;
  };
  'combat:burst': {
    element: ElementType;
    origin: THREE.Vector3;
    forward: THREE.Vector3;
  };
  'combat:damage': {
    enemyId: string;
    worldPosition: THREE.Vector3;
    amount: number;
    element: ElementType | null;
    isCrit: boolean;
    isReaction: boolean;
  };
  'combat:reaction': {
    reaction: ReactionType;
    worldPosition: THREE.Vector3;
    primaryElement: ElementType;
    secondaryElement: ElementType;
    bonusDamage: number;
  };
  'combat:enemyDefeated': {
    enemyId: string;
    worldPosition: THREE.Vector3;
    element: ElementType | null;
  };
  'world:chestOpened': {
    id: string;
    tier: 'Common' | 'Exquisite' | 'Precious' | 'Luxurious';
    worldPosition: THREE.Vector3;
    openedCount: number;
    totalCount: number;
  };
  'world:shrineActivated': {
    id: string;
    name: string;
    worldPosition: THREE.Vector3;
  };
  'world:shardCollected': {
    id: string;
    worldPosition: THREE.Vector3;
    collected: number;
    total: number;
  };
  'world:monolithLit': {
    id: string;
    element: ElementType;
    worldPosition: THREE.Vector3;
    litCount: number;
    totalCount: number;
  };
  'world:timeChanged': { preset: TimeOfDayPreset };
  'ui:toast': { message: string; duration?: number };
}

type EventHandler<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<EventHandler<never>>>();

  on<K extends keyof GameEvents>(
    event: K,
    handler: EventHandler<GameEvents[K]>,
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<never>);
    return () => {
      set?.delete(handler as EventHandler<never>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      (handler as EventHandler<GameEvents[K]>)(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
