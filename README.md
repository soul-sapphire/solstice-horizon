# Solstice Horizon

A browser-based **Stylized PBR + Anime Open-World Action RPG** built with **Vite, TypeScript, and Three.js**.

## Features
- **Stylized PBR Ultra Pipeline:** HDR MSAA `EffectComposer`, selective `SkySafeGTAOPass` ambient occlusion, `UnrealBloomPass`, radial `SunShaftsGradePass`, `ACESFilmicToneMapping`, live `PMREMGenerator` sky reflection environment map, and `[G]` Ultra/High quality toggle.
- **512px Procedural Textures & World:** Multi-texture splatted terrain (`Verdant Dawnvale`, `Mirage Lagoon`, `Sovereign's Spire`, `Sunken Astral Court`, `Gilded Highlands`, `Moonveil Woods`), triplanar cliff rock strata, glistening wet shorelines, leaf-card branching trees, 19,000 swaying 5-blade grass tufts, animated waterfall, stone lantern bridge, 8 **Starlight Shards**, and 4 **Resonance Monoliths**.
- **4 Unique Playable Heroes (`1–4`):**
  1. **Vaelen** (*Pyro · Sunfire Greatsword*): 4-hit cleave combo, *Inferno Cyclone* Charged Attack, *Cinder Rend* (`E`), *Shattered Sunfall* (`Q`).
  2. **Lyra** (*Hydro · Tidal Grimoire*): 4-hit ranged homing orbs & geyser finale, *Tidal Singularity* Charged Attack, *Siren's Orbit* (`E`), *Astral Deluge* (`Q`).
  3. **Kaelith** (*Electro · Twin Arc-Blades*): 4-hit twin-blade phantom combo, *Mirage Cross* Charged Attack, *Flash Sever* (`E`), *Void Tempest Cut* (`Q`).
  4. **Sylvara** (*Anemo · Gale-Crest Halberd*): 4-hit thrust/sweep/plunge combo, *Valkyrie Drill* Charged Attack, *Cyclone Spire* (`E`), *Horizon Ascension* (`Q`).
- **Elemental Reactions:** Vaporize, Electro-Charged, Overloaded, and Swirl against **Elemental Crystal Wisps**, **Ashen Raiders**, and **Clockwork Colossi**.
- **Exploration & Audio:** Finite stamina-based gliding, cliff wall-climbing with ledge vaulting, dodge dashes (`RMB` / `C`), Web Audio API procedural sound synthesis, and interactive HUD with baked minimap and Time-of-Day presets (`T`).

## Controls
- `WASD`: Move & Climb Cliffs | `Shift`: Sprint
- `Space`: Jump / Toggle Wind Glider
- `RMB` or `C`: Dodge Dash (i-frames)
- `Tap LMB` or `J`: 4-Hit Weapon Combo
- `Hold LMB` or `J`: Charged Signature Attack
- `E`: Elemental Skill | `Q`: Cinematic Burst
- `1–4`: Switch Hero | `F`: Open Chest / Attune Obelisk
- `T`: Cycle Daylight / Sunset / Twilight | `G`: Toggle Ultra / High Quality | `H`: Help

## Local Development
```bash
npm install
npm run dev
```
