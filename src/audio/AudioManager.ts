import type { EventBus } from '../core/EventBus';
import type { ElementType, ReactionType, WeaponStyle } from '../core/Types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private glideSource: AudioBufferSourceNode | null = null;
  private glideFilter: BiquadFilterNode | null = null;
  private glideGain: GainNode | null = null;

  public muted = false;

  constructor(events: EventBus) {
    events.on('player:step', (ev) => this.playFootstep(ev.onWater, ev.sprinting));
    events.on('player:jump', (ev) => this.playJump(ev.climbing));
    events.on('player:dodge', () => this.playNoiseSweep(1650, 380, 0.16, 0.18));
    events.on('player:glide', (ev) => {
      if (ev.active) {
        this.playChime(659.25, 0.12, 0.08);
      }
    });
    events.on('party:switch', () => this.playPartySwitch());
    events.on('combat:attack', (ev) =>
      this.playWeaponAttack(ev.weaponStyle, ev.comboStep, ev.element, ev.isCharged),
    );
    events.on('combat:skill', (ev) => this.playElementalAbility(ev.element, false));
    events.on('combat:burst', (ev) => this.playElementalAbility(ev.element, true));
    events.on('combat:reaction', (ev) => this.playReaction(ev.reaction));
    events.on('world:chestOpened', () => this.playChestOpen());
    events.on('world:shrineActivated', () => this.playShrineResonance());
    events.on('world:shardCollected', () => this.playShardPickup());
    events.on('world:monolithLit', () => this.playMonolithLit());
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupGlideLoop();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.42,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  updateGlideSound(dt: number, gliding: boolean, speed: number): void {
    if (!this.ctx || !this.glideGain || !this.glideFilter) return;
    const targetGain = gliding ? Math.min(0.22, 0.08 + speed * 0.012) : 0;
    const targetFreq = 380 + Math.min(700, speed * 42);

    this.glideGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, Math.max(0.05, dt));
    this.glideFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupGlideLoop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 460;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.glideSource = src;
    this.glideFilter = filter;
    this.glideGain = gain;
  }

  private playFootstep(onWater: boolean, sprinting: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = onWater ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(
      onWater ? 1150 + Math.random() * 350 : sprinting ? 340 : 240,
      now,
    );
    filter.Q.value = onWater ? 2.2 : 0.9;

    const gain = this.ctx.createGain();
    const vol = onWater ? 0.14 : sprinting ? 0.11 : 0.075;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (onWater ? 0.16 : 0.08));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  private playJump(climbing: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(climbing ? 290 : 230, now);
    osc.frequency.exponentialRampToValueAtTime(climbing ? 480 : 410, now + 0.12);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  private playWeaponAttack(
    style: WeaponStyle,
    comboStep: number,
    element: ElementType,
    isCharged = false,
  ): void {
    if (isCharged) {
      this.playElementalAbility(element, false);
      return;
    }

    if (style === 'claymore') {
      this.playNoiseSweep(620 + comboStep * 90, 140, 0.22, 0.28);
      if (comboStep >= 3) {
        this.playChime(130.81, 0.16, 0.26, 'triangle');
      }
      return;
    }

    if (style === 'catalyst') {
      const pitch = 523.25 + comboStep * 90;
      this.playChime(pitch, 0.1, 0.18, 'sine');
      this.playChime(pitch * 1.5, 0.07, 0.22, 'sine');
      return;
    }

    if (style === 'dual_katana') {
      this.playNoiseSweep(1650 + comboStep * 220, 420, 0.11, 0.22);
      this.playChime(880 + comboStep * 120, 0.07, 0.12, 'triangle');
      return;
    }

    this.playNoiseSweep(1350 + comboStep * 160, 380, 0.14, 0.22);
    if (comboStep >= 3) {
      const freqMap: Record<ElementType, number> = {
        pyro: 440,
        hydro: 587.33,
        electro: 740,
        anemo: 659.25,
      };
      this.playChime(freqMap[element], 0.08, 0.18);
    }
  }

  private playElementalAbility(element: ElementType, isBurst: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;

    if (element === 'pyro') {
      this.playNoiseSweep(isBurst ? 650 : 900, 100, isBurst ? 0.65 : 0.32, isBurst ? 0.36 : 0.24);
      this.playChime(isBurst ? 146.83 : 261.63, isBurst ? 0.24 : 0.14, isBurst ? 0.5 : 0.24, 'triangle');
    } else if (element === 'hydro') {
      this.playNoiseSweep(1600, 480, isBurst ? 0.55 : 0.28, 0.18);
      this.playChime(523.25, 0.12, 0.28);
      this.playChime(783.99, 0.11, isBurst ? 0.5 : 0.3);
    } else if (element === 'electro') {
      this.playChime(isBurst ? 987.77 : 880, 0.14, 0.2, 'sawtooth');
      this.playNoiseSweep(2400, 320, isBurst ? 0.48 : 0.22, 0.22);
    } else {
      this.playNoiseSweep(1200, 620, isBurst ? 0.7 : 0.35, 0.24);
      this.playChime(659.25, 0.12, 0.38);
      this.playChime(987.77, 0.1, isBurst ? 0.55 : 0.32);
    }
  }

  private playReaction(reaction: ReactionType): void {
    if (!this.ctx || this.muted) return;
    if (reaction === 'Vaporize') {
      this.playChime(587.33, 0.14, 0.24);
      this.playChime(880, 0.12, 0.32);
    } else if (reaction === 'Overloaded') {
      this.playNoiseSweep(720, 90, 0.38, 0.32);
      this.playChime(220, 0.2, 0.28, 'sawtooth');
    } else if (reaction === 'Electro-Charged') {
      this.playChime(1046.5, 0.1, 0.2, 'square');
      this.playChime(1318.5, 0.09, 0.22);
    } else {
      this.playNoiseSweep(1450, 720, 0.34, 0.18);
      this.playChime(783.99, 0.12, 0.32);
    }
  }

  private playPartySwitch(): void {
    this.playChime(587.33, 0.08, 0.1);
    setTimeout(() => this.playChime(880, 0.08, 0.14), 45);
  }

  private playChestOpen(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      setTimeout(() => this.playChime(freq, 0.14, 0.32), idx * 75);
    });
  }

  private playShrineResonance(): void {
    const notes = [392.0, 587.33, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      setTimeout(() => this.playChime(freq, 0.13, 0.55), idx * 90);
    });
  }

  private playShardPickup(): void {
    const notes = [659.25, 880, 1174.66];
    notes.forEach((freq, idx) => {
      setTimeout(() => this.playChime(freq, 0.12, 0.34), idx * 65);
    });
  }

  private playMonolithLit(): void {
    this.playChime(440, 0.12, 0.3);
    setTimeout(() => this.playChime(659.25, 0.12, 0.35), 70);
  }

  private playChime(
    freq: number,
    volume: number,
    duration: number,
    type: OscillatorType = 'sine',
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseSweep(
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + duration);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  dispose(): void {
    this.glideSource?.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
