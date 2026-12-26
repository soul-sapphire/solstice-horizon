import * as THREE from 'three';
import type { EventBus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type {
  GraphicsQuality,
  MinimapMarker,
  PartyMemberState,
  TerrainQuery,
  TimeOfDayPreset,
} from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';
import type { PartyManager } from '../player/PartyManager';

export class HUDManager {
  private readonly root: HTMLElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D;
  private readonly terrainMapCanvas: HTMLCanvasElement;

  private readonly regionNameEl: HTMLDivElement;
  private readonly chestCountEl: HTMLSpanElement;
  private readonly shardCountEl: HTMLSpanElement;
  private readonly reactionCountEl: HTMLSpanElement;
  private readonly fpsChipEl: HTMLSpanElement;
  private readonly qualityChipEl: HTMLButtonElement;
  private readonly timeChipEl: HTMLButtonElement;
  private readonly muteChipEl: HTMLButtonElement;
  private readonly controlsPanelEl: HTMLDivElement;

  private readonly partyCards: HTMLDivElement[] = [];
  private readonly activeNameEl: HTMLSpanElement;
  private readonly activeHpFillEl: HTMLDivElement;
  private readonly activeHpTextEl: HTMLSpanElement;

  private readonly chargeBarWrap: HTMLDivElement;
  private readonly chargeBarFill: HTMLDivElement;
  private readonly chargeBarLabel: HTMLSpanElement;

  private readonly skillBtnEl: HTMLDivElement;
  private readonly skillIconEl: HTMLDivElement;
  private readonly skillLabelEl: HTMLDivElement;
  private readonly skillCdEl: HTMLDivElement;

  private readonly burstBtnEl: HTMLDivElement;
  private readonly burstIconEl: HTMLDivElement;
  private readonly burstLabelEl: HTMLDivElement;
  private readonly burstFillEl: HTMLDivElement;
  private readonly burstCdEl: HTMLDivElement;

  private readonly toastEl: HTMLDivElement;
  private readonly startOverlayEl: HTMLDivElement;

  private toastTimer = 0;
  private reactionsTriggered = 0;
  private lastRegion = '';
  private helpVisible = false;

  private onToggleMute?: () => boolean;
  private onCycleTime?: () => TimeOfDayPreset;
  private onCycleQuality?: () => GraphicsQuality;

  constructor(
    root: HTMLElement,
    private readonly terrain: TerrainQuery,
    private readonly party: PartyManager,
    private readonly input: InputManager,
    events: EventBus,
  ) {
    this.root = root;

    // 1. Top-Left Minimap + Region Banner
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-top-left';

    const mapFrame = document.createElement('div');
    mapFrame.className = 'minimap-frame';

    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.width = 144;
    this.minimapCanvas.height = 144;
    this.minimapCanvas.className = 'minimap-canvas';
    const mCtx = this.minimapCanvas.getContext('2d');
    if (!mCtx) throw new Error('Unable to create 2D minimap context.');
    this.minimapCtx = mCtx;

    const compass = document.createElement('div');
    compass.className = 'minimap-compass';
    compass.textContent = 'N';
    mapFrame.append(this.minimapCanvas, compass);

    const regionPill = document.createElement('div');
    regionPill.className = 'region-pill';

    this.regionNameEl = document.createElement('div');
    this.regionNameEl.className = 'region-name';
    this.regionNameEl.textContent = 'Verdant Dawnvale';

    const statsRow = document.createElement('div');
    statsRow.className = 'region-stats';
    this.chestCountEl = document.createElement('span');
    this.chestCountEl.textContent = 'Chests: 0/6';
    this.shardCountEl = document.createElement('span');
    this.shardCountEl.textContent = 'Shards: 0/8';
    this.reactionCountEl = document.createElement('span');
    this.reactionCountEl.textContent = 'Reactions: 0';
    statsRow.append(this.chestCountEl, this.shardCountEl, this.reactionCountEl);

    regionPill.append(this.regionNameEl, statsRow);
    topLeft.append(mapFrame, regionPill);

    // 2. Top-Right FPS, Time-of-Day, Mute & Help
    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';

    const chipRow = document.createElement('div');
    chipRow.className = 'hud-chip-row';

    this.fpsChipEl = document.createElement('span');
    this.fpsChipEl.className = 'hud-chip';
    this.fpsChipEl.textContent = '60 FPS';

    this.qualityChipEl = document.createElement('button');
    this.qualityChipEl.className = 'hud-chip hud-interactive';
    this.qualityChipEl.textContent = '✨ [G] ULTRA';
    this.qualityChipEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      if (this.onCycleQuality) {
        const q = this.onCycleQuality();
        this.qualityChipEl.textContent = q === 'ultra' ? '✨ [G] ULTRA' : '⚡ [G] HIGH';
      }
    });

    this.timeChipEl = document.createElement('button');
    this.timeChipEl.className = 'hud-chip hud-interactive';
    this.timeChipEl.textContent = '☀️ [T] Daylight';
    this.timeChipEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      if (this.onCycleTime) {
        this.updateTimeChipLabel(this.onCycleTime());
      }
    });

    this.muteChipEl = document.createElement('button');
    this.muteChipEl.className = 'hud-chip hud-interactive';
    this.muteChipEl.textContent = '🔊 Sound ON';
    this.muteChipEl.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      if (this.onToggleMute) {
        const isMuted = this.onToggleMute();
        this.muteChipEl.textContent = isMuted ? '🔇 Muted' : '🔊 Sound ON';
      }
    });

    const helpBtn = document.createElement('button');
    helpBtn.className = 'hud-chip hud-interactive';
    helpBtn.textContent = '[H] Controls';
    helpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.toggleHelp();
    });

    chipRow.append(this.fpsChipEl, this.qualityChipEl, this.timeChipEl, this.muteChipEl, helpBtn);

    this.controlsPanelEl = document.createElement('div');
    this.controlsPanelEl.className = 'controls-panel';
    this.controlsPanelEl.style.display = 'none';
    this.controlsPanelEl.innerHTML = `
      <strong>Controls</strong><br>
      <b>WASD</b>: Move &amp; Climb Cliffs &nbsp;|&nbsp; <b>Shift</b>: Sprint<br>
      <b>Right Click / C</b>: Dodge Dash (i-frames)<br>
      <b>Space</b>: Jump / Toggle Wind Glider<br>
      <b>Tap LMB / J</b>: 4-Hit Weapon Combo<br>
      <b>Hold LMB / J</b>: Charged Signature Attack<br>
      <b>E</b>: Elemental Skill &nbsp;|&nbsp; <b>Q</b>: Cinematic Burst<br>
      <b>1 – 4</b>: Switch Hero &nbsp;|&nbsp; <b>F</b>: Open Chest / Obelisk<br>
      <b>T</b>: Cycle Time of Day (Day / Sunset / Twilight)
    `;

    topRight.append(chipRow, this.controlsPanelEl);

    // 3. Right-Side Party List
    const partyList = document.createElement('div');
    partyList.className = 'party-list';

    this.party.members.forEach((member, idx) => {
      const card = this.createPartyCard(member, idx);
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.party.switchTo(idx);
      });
      this.partyCards.push(card);
      partyList.appendChild(card);
    });

    // 4. Bottom-Center Charge Gauge + Active HP Bar
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'hud-bottom-center';

    this.chargeBarWrap = document.createElement('div');
    this.chargeBarWrap.style.display = 'none';
    this.chargeBarWrap.style.alignItems = 'center';
    this.chargeBarWrap.style.gap = '8px';
    this.chargeBarWrap.style.padding = '3px 12px';
    this.chargeBarWrap.style.borderRadius = '999px';
    this.chargeBarWrap.style.background = 'rgba(12, 18, 30, 0.85)';
    this.chargeBarWrap.style.border = '1px solid rgba(244, 214, 146, 0.5)';

    this.chargeBarLabel = document.createElement('span');
    this.chargeBarLabel.style.fontSize = '11px';
    this.chargeBarLabel.style.fontWeight = '800';
    this.chargeBarLabel.style.color = '#f4d692';
    this.chargeBarLabel.textContent = 'CHARGING';

    const chargeTrack = document.createElement('div');
    chargeTrack.style.width = '110px';
    chargeTrack.style.height = '5px';
    chargeTrack.style.borderRadius = '999px';
    chargeTrack.style.background = 'rgba(255,255,255,0.16)';
    chargeTrack.style.overflow = 'hidden';

    this.chargeBarFill = document.createElement('div');
    this.chargeBarFill.style.height = '100%';
    this.chargeBarFill.style.width = '0%';
    this.chargeBarFill.style.background = 'linear-gradient(90deg, #ffe270, #ffffff)';
    chargeTrack.appendChild(this.chargeBarFill);
    this.chargeBarWrap.append(this.chargeBarLabel, chargeTrack);

    const hpCard = document.createElement('div');
    hpCard.className = 'active-hp-card';

    this.activeNameEl = document.createElement('span');
    this.activeNameEl.style.fontSize = '12.5px';
    this.activeNameEl.style.fontWeight = '800';

    const hpTrack = document.createElement('div');
    hpTrack.className = 'active-hp-bar';
    this.activeHpFillEl = document.createElement('div');
    this.activeHpFillEl.className = 'active-hp-fill';
    hpTrack.appendChild(this.activeHpFillEl);

    this.activeHpTextEl = document.createElement('span');
    this.activeHpTextEl.className = 'active-hp-text';

    hpCard.append(this.activeNameEl, hpTrack, this.activeHpTextEl);
    bottomCenter.append(this.chargeBarWrap, hpCard);

    // 5. Bottom-Right Skill (E) & Burst (Q)
    const skillsGroup = document.createElement('div');
    skillsGroup.className = 'hud-skills';

    this.skillBtnEl = document.createElement('div');
    this.skillBtnEl.className = 'skill-btn';
    this.skillIconEl = document.createElement('div');
    this.skillIconEl.className = 'skill-icon';
    this.skillLabelEl = document.createElement('div');
    this.skillLabelEl.className = 'skill-label';
    this.skillCdEl = document.createElement('div');
    this.skillCdEl.className = 'skill-cd';
    this.skillCdEl.style.display = 'none';
    const skillKey = document.createElement('div');
    skillKey.className = 'skill-key';
    skillKey.textContent = 'E';
    this.skillBtnEl.append(this.skillIconEl, this.skillLabelEl, this.skillCdEl, skillKey);

    this.burstBtnEl = document.createElement('div');
    this.burstBtnEl.className = 'skill-btn burst';
    this.burstFillEl = document.createElement('div');
    this.burstFillEl.className = 'skill-energy-fill';
    this.burstIconEl = document.createElement('div');
    this.burstIconEl.className = 'skill-icon';
    this.burstLabelEl = document.createElement('div');
    this.burstLabelEl.className = 'skill-label';
    this.burstCdEl = document.createElement('div');
    this.burstCdEl.className = 'skill-cd';
    this.burstCdEl.style.display = 'none';
    const burstKey = document.createElement('div');
    burstKey.className = 'skill-key';
    burstKey.textContent = 'Q';
    this.burstBtnEl.append(
      this.burstFillEl,
      this.burstIconEl,
      this.burstLabelEl,
      this.burstCdEl,
      burstKey,
    );

    skillsGroup.append(this.skillBtnEl, this.burstBtnEl);

    // 6. Toast Notification
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast-banner';
    this.toastEl.style.opacity = '0';
    this.toastEl.style.transform = 'translate(-50%, -10px)';

    // 7. Start Overlay
    this.startOverlayEl = document.createElement('div');
    this.startOverlayEl.className = 'start-overlay';
    this.startOverlayEl.innerHTML = `
      <div class="start-card">
        <div class="start-title">Solstice Horizon</div>
        <div class="start-subtitle">Explore Verdant Dawnvale, master 4 unique heroes with 4-hit combos &amp; Charged Attacks, ignite Resonance Monoliths, and soar from Sovereign's Spire.</div>
        <div class="controls-grid">
          <div class="control-row"><span class="key-cap">WASD</span> Move &amp; Climb Cliffs</div>
          <div class="control-row"><span class="key-cap">Space</span> Jump / Wind Glider</div>
          <div class="control-row"><span class="key-cap">Tap LMB</span> 4-Hit Weapon Combo</div>
          <div class="control-row"><span class="key-cap">Hold LMB</span> Charged Signature</div>
          <div class="control-row"><span class="key-cap">E</span> Elemental Skill</div>
          <div class="control-row"><span class="key-cap">Q</span> Cinematic Burst</div>
          <div class="control-row"><span class="key-cap">1–4</span> Switch Hero Style</div>
          <div class="control-row"><span class="key-cap">T</span> Daylight / Sunset / Night</div>
        </div>
        <button class="play-btn" id="enter-world-btn">Enter Verdant Dawnvale</button>
      </div>
    `;

    this.root.append(
      topLeft,
      topRight,
      partyList,
      bottomCenter,
      skillsGroup,
      this.toastEl,
      this.startOverlayEl,
    );

    this.terrainMapCanvas = this.bakeTerrainMinimap();

    events.on('combat:reaction', () => {
      this.reactionsTriggered++;
      this.reactionCountEl.textContent = `Reactions: ${this.reactionsTriggered}`;
    });

    events.on('world:chestOpened', (ev) => {
      this.chestCountEl.textContent = `Chests: ${ev.openedCount}/${ev.totalCount}`;
      this.showToast(`${ev.tier} Chest Opened! (${ev.openedCount}/${ev.totalCount})`, 3.0);
    });

    events.on('world:shardCollected', (ev) => {
      this.shardCountEl.textContent = `Shards: ${ev.collected}/${ev.total}`;
      this.showToast(`Starlight Shard Absorbed! Max Stamina +10 (${ev.collected}/${ev.total})`, 3.2);
    });

    events.on('world:monolithLit', (ev) => {
      this.showToast(
        `${ELEMENT_COLORS[ev.element].label} Monolith Ignited (${ev.litCount}/${ev.totalCount})`,
        2.6,
      );
    });

    events.on('world:shrineActivated', (ev) => {
      this.showToast(`${ev.name} — Party Healed & Energy Restored`, 3.2);
    });

    events.on('world:timeChanged', (ev) => {
      this.updateTimeChipLabel(ev.preset);
    });

    events.on('ui:toast', (ev) => {
      this.showToast(ev.message, ev.duration ?? 2.6);
    });
  }

  private updateTimeChipLabel(preset: TimeOfDayPreset): void {
    this.timeChipEl.textContent =
      preset === 'day'
        ? '☀️ [T] Daylight'
        : preset === 'sunset'
          ? '🌅 [T] Sunset'
          : '🌙 [T] Twilight';
  }

  bindStartButton(onStart: () => void): void {
    const btn = this.startOverlayEl.querySelector('#enter-world-btn');
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      (e.currentTarget as HTMLButtonElement).blur();
      this.startOverlayEl.style.display = 'none';
      onStart();
      this.showToast('Welcome to Verdant Dawnvale — Hold LMB for Charged Attacks!', 4.0);
    });
  }

  bindMuteHandler(handler: () => boolean): void {
    this.onToggleMute = handler;
  }

  bindTimeHandler(handler: () => TimeOfDayPreset): void {
    this.onCycleTime = handler;
  }

  bindQualityHandler(handler: () => GraphicsQuality): void {
    this.onCycleQuality = handler;
  }

  showToast(message: string, duration = 2.6): void {
    this.toastEl.textContent = message;
    this.toastEl.style.opacity = '1';
    this.toastEl.style.transform = 'translate(-50%, 0)';
    this.toastTimer = duration;
  }

  private toggleHelp(): void {
    this.helpVisible = !this.helpVisible;
    this.controlsPanelEl.style.display = this.helpVisible ? 'block' : 'none';
  }

  private createPartyCard(member: PartyMemberState, slotIndex: number): HTMLDivElement {
    const def = member.definition;
    const elInfo = ELEMENT_COLORS[def.element];

    const card = document.createElement('div');
    card.className = 'party-slot hud-interactive';

    const key = document.createElement('div');
    key.className = 'party-key';
    key.textContent = String(slotIndex + 1);

    const info = document.createElement('div');
    info.className = 'party-slot-info';

    const nameRow = document.createElement('div');
    nameRow.className = 'party-slot-name';
    nameRow.innerHTML = `<span style="color:${elInfo.hex}">${elInfo.badge}</span><span>${def.name}</span>`;

    const styleSub = document.createElement('div');
    styleSub.style.fontSize = '10px';
    styleSub.style.color = '#9fb0ce';
    styleSub.textContent = def.combatStyleLabel;

    const hpTrack = document.createElement('div');
    hpTrack.className = 'party-hp-track';
    const hpFill = document.createElement('div');
    hpFill.className = 'party-hp-fill';
    hpTrack.appendChild(hpFill);

    info.append(nameRow, styleSub, hpTrack);

    const avatar = document.createElement('div');
    avatar.className = 'party-avatar';
    avatar.style.background = `radial-gradient(circle at 30% 30%, ${elInfo.hex}66, #141b2d)`;
    avatar.style.color = elInfo.hex;
    avatar.textContent = def.name.slice(0, 2).toUpperCase();

    const burstDot = document.createElement('div');
    burstDot.className = 'party-burst-ready';
    burstDot.style.backgroundColor = elInfo.hex;
    burstDot.style.color = elInfo.hex;
    burstDot.style.display = 'none';
    avatar.appendChild(burstDot);

    const cdOverlay = document.createElement('div');
    cdOverlay.className = 'party-cd-overlay';
    cdOverlay.style.display = 'none';

    card.append(key, info, avatar, cdOverlay);
    return card;
  }

  private bakeTerrainMinimap(): HTMLCanvasElement {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const worldSize = this.terrain.worldSize;
    const half = worldSize * 0.5;

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = (px / size) * worldSize - half;
        const wz = (py / size) * worldSize - half;
        const h = this.terrain.getHeightAt(wx, wz);

        let r = 82;
        let g = 148;
        let b = 88;
        if (h < this.terrain.waterLevel) {
          r = 46;
          g = 140;
          b = 212;
        } else if (h < 1.2) {
          r = 186;
          g = 178;
          b = 122;
        } else if (h > 22) {
          r = 148;
          g = 160;
          b = 180;
        } else if (h > 11) {
          r = 104;
          g = 146;
          b = 106;
        }

        const contour = Math.floor(h / 4) % 2 === 0 ? 1.0 : 0.92;
        const idx = (py * size + px) * 4;
        data[idx + 0] = Math.round(r * contour);
        data[idx + 1] = Math.round(g * contour);
        data[idx + 2] = Math.round(b * contour);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  update(
    dt: number,
    fps: number,
    playerPos: THREE.Vector3,
    cameraYaw: number,
    markers: MinimapMarker[],
    chestProgress: { opened: number; total: number },
    shardProgress: { collected: number; total: number },
  ): void {
    if (this.input.consumeAction('toggleHelp')) {
      this.toggleHelp();
    }
    if (this.input.consumeAction('toggleTime') && this.onCycleTime) {
      this.updateTimeChipLabel(this.onCycleTime());
    }
    if (this.input.consumeAction('toggleQuality') && this.onCycleQuality) {
      const q = this.onCycleQuality();
      this.qualityChipEl.textContent = q === 'ultra' ? '✨ [G] ULTRA' : '⚡ [G] HIGH';
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
      if (this.toastTimer === 0) {
        this.toastEl.style.opacity = '0';
        this.toastEl.style.transform = 'translate(-50%, -10px)';
      }
    }

    this.fpsChipEl.textContent = `${fps} FPS`;
    this.chestCountEl.textContent = `Chests: ${chestProgress.opened}/${chestProgress.total}`;
    this.shardCountEl.textContent = `Shards: ${shardProgress.collected}/${shardProgress.total}`;

    const region = this.terrain.getRegionName(playerPos.x, playerPos.z);
    if (region !== this.lastRegion) {
      this.lastRegion = region;
      this.regionNameEl.textContent = region;
    }

    const chargeProgress = this.input.getAttackChargeProgress();
    const active = this.party.getActiveMember();
    if (chargeProgress > 0.01) {
      this.chargeBarWrap.style.display = 'flex';
      this.chargeBarLabel.textContent = active.definition.chargedName.toUpperCase();
      this.chargeBarFill.style.width = `${Math.round(chargeProgress * 100)}%`;
    } else {
      this.chargeBarWrap.style.display = 'none';
    }

    this.party.members.forEach((m, idx) => {
      const card = this.partyCards[idx];
      card.classList.toggle('active', idx === this.party.activeIndex);

      const hpFill = card.querySelector('.party-hp-fill') as HTMLDivElement | null;
      if (hpFill) {
        hpFill.style.width = `${Math.max(0, (m.hp / m.maxHp) * 100)}%`;
      }

      const burstDot = card.querySelector('.party-burst-ready') as HTMLDivElement | null;
      if (burstDot) {
        burstDot.style.display =
          m.energy >= m.maxEnergy && m.burstCooldownRemaining <= 0 ? 'block' : 'none';
      }

      const cdOverlay = card.querySelector('.party-cd-overlay') as HTMLDivElement | null;
      if (cdOverlay) {
        const showCd =
          idx !== this.party.activeIndex && this.party.switchCooldownRemaining > 0.05;
        cdOverlay.style.display = showCd ? 'flex' : 'none';
        if (showCd) {
          cdOverlay.textContent = this.party.switchCooldownRemaining.toFixed(1);
        }
      }
    });

    const elInfo = ELEMENT_COLORS[active.definition.element];
    this.activeNameEl.textContent = `${elInfo.badge} ${active.definition.name} · ${active.definition.combatStyleLabel}`;
    this.activeNameEl.style.color = elInfo.hex;
    this.activeHpFillEl.style.width = `${Math.max(0, (active.hp / active.maxHp) * 100)}%`;
    this.activeHpTextEl.textContent = `${Math.round(active.hp)} / ${active.maxHp}`;

    this.skillIconEl.textContent = elInfo.badge;
    this.skillLabelEl.textContent = active.definition.skillName.split(' ')[0];
    if (active.skillCooldownRemaining > 0.05) {
      this.skillCdEl.style.display = 'flex';
      this.skillCdEl.textContent = active.skillCooldownRemaining.toFixed(1);
      this.skillBtnEl.classList.remove('ready');
    } else {
      this.skillCdEl.style.display = 'none';
      this.skillBtnEl.classList.add('ready');
    }

    const energyPct = Math.min(100, (active.energy / active.maxEnergy) * 100);
    this.burstIconEl.textContent = elInfo.badge;
    this.burstLabelEl.textContent =
      energyPct >= 100 ? active.definition.burstName.split(' ')[0] : `${Math.round(energyPct)}%`;
    this.burstFillEl.style.height = `${energyPct}%`;
    this.burstFillEl.style.backgroundColor = elInfo.hex;

    const burstReady =
      active.energy >= active.maxEnergy && active.burstCooldownRemaining <= 0.05;
    this.burstBtnEl.classList.toggle('ready', burstReady);
    if (active.burstCooldownRemaining > 0.05) {
      this.burstCdEl.style.display = 'flex';
      this.burstCdEl.textContent = active.burstCooldownRemaining.toFixed(1);
    } else {
      this.burstCdEl.style.display = 'none';
    }

    this.renderMinimap(playerPos, cameraYaw, markers);
  }

  private renderMinimap(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    markers: MinimapMarker[],
  ): void {
    const ctx = this.minimapCtx;
    const size = this.minimapCanvas.width;
    const half = size * 0.5;
    const mapTexSize = this.terrainMapCanvas.width;
    const worldSize = this.terrain.worldSize;
    const pxPerMeter = mapTexSize / worldSize;
    const viewMetersRadius = 68;
    const displayScale = half / viewMetersRadius;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half, 0, Math.PI * 2);
    ctx.clip();

    const playerTexX = (playerPos.x + worldSize * 0.5) * pxPerMeter;
    const playerTexY = (playerPos.z + worldSize * 0.5) * pxPerMeter;
    const srcSpan = viewMetersRadius * 2 * pxPerMeter;

    ctx.drawImage(
      this.terrainMapCanvas,
      playerTexX - srcSpan * 0.5,
      playerTexY - srcSpan * 0.5,
      srcSpan,
      srcSpan,
      0,
      0,
      size,
      size,
    );

    for (const m of markers) {
      const mx = half + (m.x - playerPos.x) * displayScale;
      const mz = half + (m.z - playerPos.z) * displayScale;
      if (Math.hypot(mx - half, mz - half) > half - 4) continue;

      if (m.kind === 'enemy') {
        ctx.fillStyle = m.element ? ELEMENT_COLORS[m.element].hex : '#ff5555';
        ctx.beginPath();
        ctx.arc(mx, mz, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (m.kind === 'chest') {
        ctx.fillStyle = '#ffd86b';
        ctx.save();
        ctx.translate(mx, mz);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.restore();
      } else if (m.kind === 'shard') {
        ctx.fillStyle = '#6bffd2';
        ctx.beginPath();
        ctx.arc(mx, mz, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffe885';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (m.kind === 'monolith') {
        ctx.fillStyle = m.element ? ELEMENT_COLORS[m.element].hex : '#ffffff';
        ctx.fillRect(mx - 2.6, mz - 2.6, 5.2, 5.2);
      } else if (m.kind === 'shrine') {
        ctx.fillStyle = '#5df7c8';
        ctx.beginPath();
        ctx.arc(mx, mz, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    const lookAngle = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
    ctx.fillStyle = 'rgba(255, 245, 200, 0.22)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 32, lookAngle - Math.PI * 0.5 - 0.45, lookAngle - Math.PI * 0.5 + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1a233a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  dispose(): void {
    this.root.innerHTML = '';
  }
}
