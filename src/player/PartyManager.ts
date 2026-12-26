import type { AssetLoader, CharacterVisualAdapter } from '../core/AssetLoader';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type { GameSystem, PartyMemberState } from '../core/Types';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import { PARTY_DEFINITIONS } from './CharacterData';
import { ProceduralAnimeRig } from './CharacterRig';
import type { PlayerController } from './PlayerController';

export class PartyManager implements GameSystem {
  public readonly name = 'PartyManager';
  public readonly members: PartyMemberState[];
  public activeIndex = 0;
  public switchCooldownRemaining = 0;

  private readonly adapters: CharacterVisualAdapter[];

  constructor(
    assets: AssetLoader,
    textures: ProceduralTextureSet,
    private readonly player: PlayerController,
    private readonly input: InputManager,
    private readonly events: EventBus,
  ) {
    this.members = PARTY_DEFINITIONS.map((def) => ({
      definition: def,
      hp: def.maxHp,
      maxHp: def.maxHp,
      energy: 60,
      maxEnergy: def.burstEnergyCost,
      skillCooldownRemaining: 0,
      burstCooldownRemaining: 0,
    }));

    this.adapters = PARTY_DEFINITIONS.map(
      (def) => new ProceduralAnimeRig(def, assets, textures),
    );
    this.player.setVisualAdapter(
      this.adapters[0],
      this.members[0].definition.element,
      this.members[0].definition.weaponStyle,
    );

    this.events.on('world:shrineActivated', () => {
      this.healAllFull();
      this.player.stamina = this.player.maxStamina;
      this.player.exhausted = false;
    });
  }

  getActiveMember(): PartyMemberState {
    return this.members[this.activeIndex];
  }

  getActiveAdapter(): CharacterVisualAdapter {
    return this.adapters[this.activeIndex];
  }

  setCharacterAdapter(slotIndex: number, adapter: CharacterVisualAdapter): void {
    if (slotIndex < 0 || slotIndex >= this.adapters.length) return;
    const old = this.adapters[slotIndex];
    this.adapters[slotIndex] = adapter;
    if (slotIndex === this.activeIndex) {
      const def = this.members[slotIndex].definition;
      this.player.setVisualAdapter(adapter, def.element, def.weaponStyle);
    }
    old.dispose();
  }

  switchTo(index: number): boolean {
    if (index < 0 || index >= this.members.length) return false;
    if (index === this.activeIndex) return false;
    if (this.switchCooldownRemaining > 0) return false;
    if (this.members[index].hp <= 0) return false;

    const prev = this.activeIndex;
    this.activeIndex = index;
    this.switchCooldownRemaining = 0.7;

    const nextMember = this.members[index];
    this.player.setVisualAdapter(
      this.adapters[index],
      nextMember.definition.element,
      nextMember.definition.weaponStyle,
    );

    this.events.emit('party:switch', {
      previousIndex: prev,
      currentIndex: index,
      element: nextMember.definition.element,
    });
    return true;
  }

  grantEnergy(amountActive: number, amountOffField: number): void {
    for (let i = 0; i < this.members.length; i++) {
      const m = this.members[i];
      const gain = i === this.activeIndex ? amountActive : amountOffField;
      m.energy = Math.min(m.maxEnergy, m.energy + gain);
    }
  }

  healActive(amount: number): void {
    const m = this.getActiveMember();
    m.hp = Math.min(m.maxHp, m.hp + amount);
  }

  healAll(amount: number): void {
    for (const m of this.members) {
      if (m.hp > 0) {
        m.hp = Math.min(m.maxHp, m.hp + amount);
      }
    }
  }

  healAllFull(): void {
    for (const m of this.members) {
      m.hp = m.maxHp;
      m.energy = m.maxEnergy;
    }
  }

  damageActive(amount: number): void {
    if (this.player.isInvulnerable()) return;
    const m = this.getActiveMember();
    m.hp = Math.max(0, m.hp - amount);
    if (m.hp === 0) {
      const fallback = this.members.findIndex((other) => other.hp > 0);
      if (fallback !== -1) {
        this.switchCooldownRemaining = 0;
        this.switchTo(fallback);
      } else {
        this.healAllFull();
        this.events.emit('ui:toast', {
          message: 'Party revived by the Dawnvale Winds!',
          duration: 3.0,
        });
      }
    }
  }

  update(dt: number): void {
    if (this.switchCooldownRemaining > 0) {
      this.switchCooldownRemaining = Math.max(0, this.switchCooldownRemaining - dt);
    }

    for (const m of this.members) {
      if (m.skillCooldownRemaining > 0) {
        m.skillCooldownRemaining = Math.max(0, m.skillCooldownRemaining - dt);
      }
      if (m.burstCooldownRemaining > 0) {
        m.burstCooldownRemaining = Math.max(0, m.burstCooldownRemaining - dt);
      }
    }

    if (this.input.consumeAction('party1')) this.switchTo(0);
    if (this.input.consumeAction('party2')) this.switchTo(1);
    if (this.input.consumeAction('party3')) this.switchTo(2);
    if (this.input.consumeAction('party4')) this.switchTo(3);
  }

  dispose(): void {
    for (const adapter of this.adapters) {
      adapter.dispose();
    }
  }
}
