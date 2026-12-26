import './styles/main.css';
import { AudioManager } from './audio/AudioManager';
import { CombatSystem } from './combat/CombatSystem';
import { EnemyManager } from './combat/EnemyManager';
import { VFXManager } from './combat/VFXManager';
import { Engine } from './core/Engine';
import { ELEMENT_COLORS, PARTY_DEFINITIONS } from './player/CharacterData';
import { ProceduralAnimeRig } from './player/CharacterRig';
import { PartyManager } from './player/PartyManager';
import { PlayerController } from './player/PlayerController';
import { HUDManager } from './ui/HUDManager';
import { StaminaWheel } from './ui/StaminaWheel';
import { WorldOverlay } from './ui/WorldOverlay';
import { OpenWorld } from './world/OpenWorld';

function bootstrap(): void {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    });
  }

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const staminaRoot = document.getElementById('stamina-root');
  const overlayRoot = document.getElementById('world-overlay');
  const hudRoot = document.getElementById('hud-root');

  if (!canvas || !staminaRoot || !overlayRoot || !hudRoot) {
    throw new Error('Missing required DOM mount elements.');
  }

  const engine = new Engine(canvas);
  const world = new OpenWorld(engine);
  engine.cameraController.setCollisionWorld(world);

  const initialRig = new ProceduralAnimeRig(
    PARTY_DEFINITIONS[0],
    engine.assets,
    engine.textures,
  );
  const player = new PlayerController(
    initialRig,
    world,
    engine.input,
    engine.cameraController,
    engine.events,
  );
  engine.scene.add(player.root);

  const party = new PartyManager(
    engine.assets,
    engine.textures,
    player,
    engine.input,
    engine.events,
  );
  const vfx = new VFXManager(engine.scene);
  engine.registerAOExcluded(vfx.group);
  const enemies = new EnemyManager(
    world,
    engine.assets,
    engine.textures,
    vfx,
    engine.events,
    engine.scene,
  );
  const combat = new CombatSystem(
    player,
    party,
    enemies,
    vfx,
    world,
    engine.input,
    engine.cameraController,
    engine.events,
    engine,
  );

  engine.events.on('party:switch', (ev) => {
    vfx.spawnShockwaveRing(player.position, ev.element, 2.8, 0.35);
    vfx.spawnParticleBurst(player.position, ELEMENT_COLORS[ev.element].num, 12, 4.5, 0.42);
  });

  const audio = new AudioManager(engine.events);
  const staminaWheel = new StaminaWheel(staminaRoot);
  const worldOverlay = new WorldOverlay(overlayRoot, engine.events);
  const hud = new HUDManager(
    hudRoot,
    world.terrain,
    party,
    engine.input,
    engine.events,
  );

  const unlockAudioOnInput = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnInput, { once: true });
  window.addEventListener('keydown', unlockAudioOnInput, { once: true });

  hud.bindStartButton(() => {
    audio.unlock();
    engine.input.requestPointerLock();
  });

  hud.bindMuteHandler(() => {
    audio.unlock();
    audio.setMuted(!audio.muted);
    return audio.muted;
  });

  hud.bindTimeHandler(() => engine.cycleTimeOfDay());
  hud.bindQualityHandler(() => engine.cycleGraphicsQuality());

  engine.registerSystem(party);
  engine.registerSystem(player);
  engine.registerSystem(combat);
  engine.registerSystem(enemies);
  engine.registerSystem(vfx);
  engine.registerSystem({
    name: 'UIAudioAndWorldSync',
    update(dt) {
      world.setFocusPosition(player.position);
      engine.setFollowTarget(player.position);

      const horizSpeed = Math.hypot(player.velocity.x, player.velocity.z);
      audio.updateGlideSound(dt, player.isGliding(), horizSpeed);

      staminaWheel.update(
        dt,
        player.stamina,
        player.maxStamina,
        player.exhausted,
        player.position,
        engine.cameraController.camera,
      );

      worldOverlay.update(
        dt,
        engine.cameraController.camera,
        player.position,
        enemies.getSnapshots(),
        world.getNearestPrompt(player.position),
      );

      const markers = [
        ...world.getMinimapMarkers(),
        ...enemies.getMinimapMarkers(),
      ];
      hud.update(
        dt,
        engine.loop.currentFps,
        player.position,
        engine.cameraController.yaw,
        markers,
        world.landmarks.getChestProgress(),
        world.landmarks.getShardProgress(),
      );
    },
    dispose() {
      audio.dispose();
      staminaWheel.dispose();
      worldOverlay.dispose();
      hud.dispose();
    },
  });
  engine.registerSystem(world);

  engine.setFollowTarget(player.position);
  engine.cameraController.snapToTarget(player.position);
  engine.start();
}

bootstrap();
