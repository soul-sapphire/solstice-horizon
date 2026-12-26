import * as THREE from 'three';
import type { CollisionWorld } from './Types';
import type { InputManager } from './InputManager';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = 0;
  public pitch = 0.28;
  public desiredDistance = 5.4;

  private currentDistance = 5.4;
  private baseFov = 56;
  private targetFov = 56;
  private readonly minDistance = 2.6;
  private readonly maxDistance = 10.5;
  private readonly minPitch = -0.35;
  private readonly maxPitch = 1.15;

  private readonly pivot = new THREE.Vector3(0, 2, 0);
  private readonly smoothPivot = new THREE.Vector3(0, 2, 0);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly lookAtTarget = new THREE.Vector3();
  private readonly forwardFlat = new THREE.Vector3();
  private readonly rightFlat = new THREE.Vector3();

  private shakeTimer = 0;
  private shakeIntensity = 0;

  private burstCamTimer = 0;
  private burstCamDuration = 0;
  private burstCamDistance = 3.2;

  private collisionWorld: CollisionWorld | null = null;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.15, 650);
    this.camera.position.set(0, 4, 8);
  }

  setCollisionWorld(world: CollisionWorld): void {
    this.collisionWorld = world;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setDynamicFovBoost(boostDeg: number): void {
    this.targetFov = this.baseFov + boostDeg;
  }

  triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  triggerCinematicBurst(duration = 0.65, zoomDistance = 3.1): void {
    this.burstCamDuration = duration;
    this.burstCamTimer = duration;
    this.burstCamDistance = zoomDistance;
  }

  snapToTarget(targetPosition: THREE.Vector3): void {
    this.pivot.copy(targetPosition);
    this.pivot.y += 1.42;
    this.smoothPivot.copy(this.pivot);
  }

  update(dt: number, input: InputManager, targetPosition: THREE.Vector3): void {
    const { dx, dy } = input.consumeMouseDelta();
    const sensitivity = 0.0024;
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + dy * sensitivity,
      this.minPitch,
      this.maxPitch,
    );

    const wheel = input.consumeWheelDelta();
    if (wheel !== 0) {
      this.desiredDistance = THREE.MathUtils.clamp(
        this.desiredDistance + wheel * 0.55,
        this.minDistance,
        this.maxDistance,
      );
    }

    const fovLerp = 1 - Math.exp(-8 * dt);
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, fovLerp);
      this.camera.updateProjectionMatrix();
    }

    let effectiveYaw = this.yaw;
    let effectivePitch = this.pitch;
    let effectiveDesiredDist = this.desiredDistance;

    if (this.burstCamTimer > 0) {
      this.burstCamTimer = Math.max(0, this.burstCamTimer - dt);
      const t = Math.sin((this.burstCamTimer / Math.max(0.01, this.burstCamDuration)) * Math.PI);
      effectiveDesiredDist = THREE.MathUtils.lerp(this.desiredDistance, this.burstCamDistance, t);
      effectivePitch = THREE.MathUtils.lerp(this.pitch, 0.14, t * 0.7);
      effectiveYaw += t * 0.28;
    }

    this.pivot.set(targetPosition.x, targetPosition.y + 1.42, targetPosition.z);
    const pivotLerp = 1 - Math.exp(-18 * dt);
    this.smoothPivot.lerp(this.pivot, pivotLerp);

    const cosPitch = Math.cos(effectivePitch);
    const offsetX = Math.sin(effectiveYaw) * cosPitch;
    const offsetY = Math.sin(effectivePitch);
    const offsetZ = Math.cos(effectiveYaw) * cosPitch;

    this.rayDir.set(offsetX, offsetY, offsetZ).normalize();

    let allowedDistance = effectiveDesiredDist;
    if (this.collisionWorld) {
      const terrainHit = this.collisionWorld.terrain.raycastTerrain(
        this.smoothPivot,
        this.rayDir,
        effectiveDesiredDist,
      );
      if (terrainHit !== null) {
        allowedDistance = Math.min(allowedDistance, Math.max(1.2, terrainHit - 0.35));
      }

      const obstacleHit = this.collisionWorld.getObstacleRayDistance(
        this.smoothPivot,
        this.rayDir,
        allowedDistance,
      );
      if (obstacleHit !== null) {
        allowedDistance = Math.min(allowedDistance, Math.max(1.2, obstacleHit - 0.3));
      }
    }

    const distLerp = allowedDistance < this.currentDistance
      ? 1 - Math.exp(-24 * dt)
      : 1 - Math.exp(-9 * dt);
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      allowedDistance,
      distLerp,
    );

    this.desiredCamPos
      .copy(this.smoothPivot)
      .addScaledVector(this.rayDir, this.currentDistance);

    if (this.collisionWorld) {
      const minGroundY =
        this.collisionWorld.terrain.getHeightAt(
          this.desiredCamPos.x,
          this.desiredCamPos.z,
        ) + 0.45;
      if (this.desiredCamPos.y < minGroundY) {
        this.desiredCamPos.y = minGroundY;
      }
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer > 0 ? this.shakeIntensity : 0;
      this.desiredCamPos.x += (Math.random() - 0.5) * 2 * decay;
      this.desiredCamPos.y += (Math.random() - 0.5) * 2 * decay;
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
      }
    }

    this.camera.position.copy(this.desiredCamPos);
    this.lookAtTarget.copy(this.smoothPivot);
    this.lookAtTarget.y += 0.12;
    this.camera.lookAt(this.lookAtTarget);
  }

  getForwardXZ(out = this.forwardFlat): THREE.Vector3 {
    out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    return out;
  }

  getRightXZ(out = this.rightFlat): THREE.Vector3 {
    out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
    return out;
  }
}
