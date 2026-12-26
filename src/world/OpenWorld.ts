import * as THREE from 'three';
import type { Engine } from '../core/Engine';
import type {
  CollisionWorld,
  CylinderCollider,
  GameSystem,
  InteractivePrompt,
  MinimapMarker,
  WindCurrentVolume,
} from '../core/Types';
import { createAnimeSky, type AnimeSkySystem } from '../shaders/SkyShader';
import { createStylizedWater, type StylizedWaterSystem } from '../shaders/WaterShader';
import { EnvironmentProps } from './EnvironmentProps';
import { Landmarks } from './Landmarks';
import { Terrain } from './Terrain';

export class OpenWorld implements CollisionWorld, GameSystem {
  public readonly name = 'OpenWorld';
  public readonly terrain: Terrain;
  public readonly sky: AnimeSkySystem;
  public readonly water: StylizedWaterSystem;
  public readonly props: EnvironmentProps;
  public readonly landmarks: Landmarks;

  private readonly allColliders: CylinderCollider[];
  private readonly focusPos = new THREE.Vector3(0, 3, 16);

  constructor(engine: Engine) {
    this.terrain = new Terrain(engine.textures);
    this.sky = createAnimeSky(engine.sunDirection, engine.assets);
    this.water = createStylizedWater(
      this.terrain,
      engine.sunDirection,
      engine.textures.waterNoise,
      engine.textures.waterNormal,
    );
    this.props = new EnvironmentProps(
      this.terrain,
      engine.assets,
      engine.textures,
    );
    this.landmarks = new Landmarks(
      this.terrain,
      engine.assets,
      engine.textures,
      engine.events,
    );

    this.allColliders = [
      ...this.props.colliders,
      ...this.landmarks.colliders,
    ];

    engine.scene.add(
      this.sky.group,
      this.terrain.mesh,
      this.water.mesh,
      this.props.group,
      this.landmarks.group,
    );

    // Exclude sky dome, translucent water & dense grass from GTAO G-buffer pass
    engine.registerAOExcluded(this.sky.group);
    engine.registerAOExcluded(this.water.mesh);
    engine.registerAOExcluded(this.props.grassMesh);

    engine.onTimeOfDayChange((preset) => {
      this.sky.setTimeOfDay(preset, engine.sunDirection);
      const fog = engine.scene.fog as THREE.FogExp2;
      this.water.setTimeOfDay(preset, engine.sunDirection, fog.color);
    });
  }

  setFocusPosition(pos: THREE.Vector3): void {
    this.focusPos.copy(pos);
  }

  getNearbyColliders(x: number, z: number, radius: number): CylinderCollider[] {
    const hits: CylinderCollider[] = [];
    for (let i = 0; i < this.allColliders.length; i++) {
      const c = this.allColliders[i];
      const maxR = radius + c.radius;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= maxR * maxR) {
        hits.push(c);
      }
    }
    return hits;
  }

  getActiveWindCurrentAt(pos: THREE.Vector3): WindCurrentVolume | null {
    return this.landmarks.getActiveWindCurrentAt(pos);
  }

  getObstacleRayDistance(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null {
    return this.props.raycastColliders(origin, direction, maxDistance);
  }

  getNearestPrompt(playerPos: THREE.Vector3): InteractivePrompt | null {
    return this.landmarks.getNearestPrompt(playerPos);
  }

  getMinimapMarkers(): MinimapMarker[] {
    return this.landmarks.getMinimapMarkers();
  }

  update(dt: number, elapsed: number): void {
    this.sky.update(dt, elapsed, this.focusPos);
    this.water.update(elapsed);
    this.props.update(elapsed, this.focusPos);
    this.landmarks.update(dt, elapsed);
  }

  dispose(): void {
    this.sky.dispose();
    this.terrain.dispose();
    this.water.dispose();
    this.props.dispose();
    this.landmarks.dispose();
  }
}
