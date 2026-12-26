import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { EnemySnapshot, InteractivePrompt, ReactionType } from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';
import { REACTION_COLORS } from '../combat/ElementalSystem';

interface FloatingLabel {
  el: HTMLDivElement;
  worldPos: THREE.Vector3;
  age: number;
  maxAge: number;
  driftY: number;
  driftX: number;
}

export class WorldOverlay {
  private readonly root: HTMLElement;
  private readonly enemyPlates = new Map<string, HTMLDivElement>();
  private readonly floatingLabels: FloatingLabel[] = [];
  private readonly promptEl: HTMLDivElement;
  private readonly promptTextEl: HTMLSpanElement;

  private readonly proj = new THREE.Vector3();
  private readonly tempPos = new THREE.Vector3();

  constructor(root: HTMLElement, events: EventBus) {
    this.root = root;

    this.promptEl = document.createElement('div');
    this.promptEl.className = 'interact-prompt';
    this.promptEl.style.display = 'none';

    const keyCap = document.createElement('span');
    keyCap.className = 'key-cap';
    keyCap.textContent = 'F';

    this.promptTextEl = document.createElement('span');
    this.promptEl.append(keyCap, this.promptTextEl);
    this.root.appendChild(this.promptEl);

    events.on('combat:damage', (ev) => {
      this.spawnDamageNumber(
        ev.worldPosition,
        ev.amount,
        ev.element ? ELEMENT_COLORS[ev.element].hex : '#ffffff',
        ev.isCrit,
      );
    });

    events.on('combat:reaction', (ev) => {
      this.spawnReactionCallout(ev.worldPosition, ev.reaction);
    });
  }

  private spawnDamageNumber(
    worldPos: THREE.Vector3,
    amount: number,
    colorHex: string,
    isCrit: boolean,
  ): void {
    const el = document.createElement('div');
    el.className = 'damage-number';
    el.textContent = `${amount}${isCrit ? '!' : ''}`;
    el.style.color = colorHex;
    el.style.fontSize = isCrit ? '22px' : '16px';
    this.root.appendChild(el);

    this.floatingLabels.push({
      el,
      worldPos: worldPos.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.65, 0.1, (Math.random() - 0.5) * 0.65),
      ),
      age: 0,
      maxAge: 0.9,
      driftY: 1.25,
      driftX: (Math.random() - 0.5) * 32,
    });
  }

  private spawnReactionCallout(
    worldPos: THREE.Vector3,
    reaction: ReactionType,
  ): void {
    const el = document.createElement('div');
    el.className = 'reaction-callout';
    el.textContent = reaction;
    el.style.color = REACTION_COLORS[reaction];
    this.root.appendChild(el);

    this.floatingLabels.push({
      el,
      worldPos: worldPos.clone(),
      age: 0,
      maxAge: 1.15,
      driftY: 1.5,
      driftX: 0,
    });
  }

  update(
    dt: number,
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    snapshots: EnemySnapshot[],
    prompt: InteractivePrompt | null,
  ): void {
    const activeIds = new Set<string>();
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const snap of snapshots) {
      const dist = snap.worldPosition.distanceTo(playerPos);
      if (dist > 28) continue;

      this.tempPos.set(
        snap.worldPosition.x,
        snap.worldPosition.y + snap.uiHeightOffset,
        snap.worldPosition.z,
      );
      this.proj.copy(this.tempPos).project(camera);

      if (this.proj.z > 1) continue;

      activeIds.add(snap.id);
      let plate = this.enemyPlates.get(snap.id);
      if (!plate) {
        plate = this.createEnemyPlate(snap);
        this.enemyPlates.set(snap.id, plate);
        this.root.appendChild(plate);
      }

      const sx = (this.proj.x * 0.5 + 0.5) * w;
      const sy = (-this.proj.y * 0.5 + 0.5) * h;
      plate.style.left = `${sx}px`;
      plate.style.top = `${sy}px`;

      const fill = plate.querySelector('.enemy-hp-fill') as HTMLDivElement | null;
      if (fill) {
        const pct = Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100));
        fill.style.width = `${pct}%`;
      }

      const auraEl = plate.querySelector('.aura-badge') as HTMLSpanElement | null;
      if (auraEl) {
        if (snap.auraElement) {
          const info = ELEMENT_COLORS[snap.auraElement];
          auraEl.style.display = 'inline-flex';
          auraEl.style.color = info.hex;
          auraEl.style.backgroundColor = 'rgba(14, 18, 30, 0.9)';
          auraEl.textContent = info.badge;
        } else {
          auraEl.style.display = 'none';
        }
      }
    }

    for (const [id, plate] of this.enemyPlates.entries()) {
      if (!activeIds.has(id)) {
        plate.remove();
        this.enemyPlates.delete(id);
      }
    }

    // Update floating damage & reaction numbers
    for (let i = this.floatingLabels.length - 1; i >= 0; i--) {
      const lbl = this.floatingLabels[i];
      lbl.age += dt;
      const t = lbl.age / lbl.maxAge;
      if (t >= 1) {
        lbl.el.remove();
        this.floatingLabels.splice(i, 1);
        continue;
      }

      this.tempPos.set(
        lbl.worldPos.x,
        lbl.worldPos.y + t * lbl.driftY,
        lbl.worldPos.z,
      );
      this.proj.copy(this.tempPos).project(camera);

      if (this.proj.z > 1) {
        lbl.el.style.opacity = '0';
        continue;
      }

      const sx = (this.proj.x * 0.5 + 0.5) * w + lbl.driftX * t;
      const sy = (-this.proj.y * 0.5 + 0.5) * h - t * 20;
      const scale = t < 0.15 ? 0.7 + (t / 0.15) * 0.45 : 1.15 - t * 0.25;

      lbl.el.style.left = `${sx}px`;
      lbl.el.style.top = `${sy}px`;
      lbl.el.style.opacity = String(t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1);
      lbl.el.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(2)})`;
    }

    // Interaction prompt
    if (prompt) {
      this.promptEl.style.display = 'flex';
      this.promptTextEl.textContent = prompt.label;
    } else {
      this.promptEl.style.display = 'none';
    }
  }

  private createEnemyPlate(snap: EnemySnapshot): HTMLDivElement {
    const plate = document.createElement('div');
    plate.className = 'enemy-plate';

    const header = document.createElement('div');
    header.className = 'enemy-plate-header';

    const aura = document.createElement('span');
    aura.className = 'aura-badge';

    const name = document.createElement('span');
    name.textContent = snap.name;

    header.append(aura, name);

    const track = document.createElement('div');
    track.className = 'enemy-hp-track';
    const fill = document.createElement('div');
    fill.className = 'enemy-hp-fill';
    track.appendChild(fill);

    plate.append(header, track);
    return plate;
  }

  dispose(): void {
    for (const plate of this.enemyPlates.values()) {
      plate.remove();
    }
    this.enemyPlates.clear();
    for (const lbl of this.floatingLabels) {
      lbl.el.remove();
    }
    this.floatingLabels.length = 0;
    this.promptEl.remove();
  }
}
