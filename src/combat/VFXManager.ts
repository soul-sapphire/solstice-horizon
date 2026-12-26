import * as THREE from 'three';
import type { ElementType, GameSystem } from '../core/Types';
import { ELEMENT_COLORS } from '../player/CharacterData';

interface TransientEffect {
  mesh: THREE.Object3D;
  age: number;
  maxAge: number;
  velocity?: THREE.Vector3;
  gravity?: number;
  scaleStart: number;
  scaleEnd: number;
  spinY?: number;
  spinZ?: number;
  fadeMaterials: THREE.Material[];
}

interface ProjectileEffect {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  maxAge: number;
  targetPos?: THREE.Vector3;
  homingSpeed: number;
  onArrive: (pos: THREE.Vector3) => void;
}

export class VFXManager implements GameSystem {
  public readonly name = 'VFXManager';
  public readonly group = new THREE.Group();

  private readonly effects: TransientEffect[] = [];
  private readonly projectiles: ProjectileEffect[] = [];

  private readonly slashGeo: THREE.RingGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly orbGeo: THREE.SphereGeometry;
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly boltGeo: THREE.BoxGeometry;
  private readonly coneGeo: THREE.ConeGeometry;
  private readonly meteorGeo: THREE.DodecahedronGeometry;
  private readonly lineBladeGeo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    this.group.name = 'VFXManager';
    scene.add(this.group);

    this.slashGeo = new THREE.RingGeometry(0.95, 1.52, 24, 1, -Math.PI * 0.48, Math.PI * 0.96);
    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 30);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.orbGeo = new THREE.SphereGeometry(0.16, 10, 8);
    this.pillarGeo = new THREE.CylinderGeometry(0.55, 0.95, 5.5, 14, 1, true);
    this.boltGeo = new THREE.BoxGeometry(0.16, 6.2, 0.16);
    this.coneGeo = new THREE.ConeGeometry(0.52, 2.4, 12, 1, true);
    this.coneGeo.rotateX(Math.PI / 2);
    this.meteorGeo = new THREE.DodecahedronGeometry(1.15, 1);
    this.lineBladeGeo = new THREE.BoxGeometry(0.08, 0.08, 6.8);
  }

  spawnSlashArc(
    origin: THREE.Vector3,
    yaw: number,
    element: ElementType | null,
    tilt = 0.25,
    scale = 1.25,
  ): void {
    const color = element ? ELEMENT_COLORS[element].num : 0xfff5d6;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.slashGeo, mat);
    mesh.position.copy(origin).add(new THREE.Vector3(0, 1.05, 0));
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = yaw - Math.PI * 0.5;
    mesh.rotation.x = Math.PI * 0.5 + tilt;

    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: 0.26,
      scaleStart: scale * 0.72,
      scaleEnd: scale * 1.5,
      fadeMaterials: [mat],
    });
  }

  spawnThrustCone(
    origin: THREE.Vector3,
    yaw: number,
    element: ElementType,
    scale = 1.2,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(ELEMENT_COLORS[element].num).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.coneGeo, mat);
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    mesh.position.copy(origin).add(new THREE.Vector3(0, 1.05, 0)).addScaledVector(forward, 1.8);
    mesh.rotation.y = yaw;

    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: 0.24,
      velocity: forward.multiplyScalar(5.5),
      scaleStart: scale * 0.75,
      scaleEnd: scale * 1.35,
      fadeMaterials: [mat],
    });
  }

  spawnShockwaveRing(
    center: THREE.Vector3,
    element: ElementType | null,
    maxScale: number,
    duration = 0.42,
  ): void {
    const color = element ? ELEMENT_COLORS[element].num : 0xffe69b;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(center);
    mesh.position.y += 0.18;

    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: duration,
      scaleStart: 0.45,
      scaleEnd: maxScale,
      spinY: 4.5,
      fadeMaterials: [mat],
    });
  }

  spawnElementalPillar(
    center: THREE.Vector3,
    element: ElementType,
    radius = 1.6,
    duration = 0.65,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(ELEMENT_COLORS[element].num).multiplyScalar(1.4),
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.position.copy(center);
    mesh.position.y += 2.4;

    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: duration,
      scaleStart: radius * 0.65,
      scaleEnd: radius * 1.45,
      spinY: 7.5,
      fadeMaterials: [mat],
    });
  }

  spawnLightningStrike(targetPos: THREE.Vector3, colorHex = 0xc585ff): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.5),
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(this.boltGeo, mat);
    mesh.position.copy(targetPos);
    mesh.position.y += 2.8;
    mesh.rotation.z = (Math.random() - 0.5) * 0.28;
    mesh.rotation.x = (Math.random() - 0.5) * 0.28;

    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: 0.3,
      scaleStart: 1.25,
      scaleEnd: 0.35,
      fadeMaterials: [mat],
    });
  }

  spawnProjectileOrb(
    startPos: THREE.Vector3,
    initialVel: THREE.Vector3,
    colorHex: number,
    targetPos: THREE.Vector3 | undefined,
    maxAge: number,
    onArrive: (pos: THREE.Vector3) => void,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.45),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.orbGeo, mat);
    mesh.scale.setScalar(1.85);
    mesh.position.copy(startPos);
    this.group.add(mesh);

    this.projectiles.push({
      mesh,
      material: mat,
      position: startPos.clone(),
      velocity: initialVel.clone(),
      age: 0,
      maxAge,
      targetPos: targetPos?.clone(),
      homingSpeed: 18,
      onArrive,
    });
  }

  spawnSkyMeteor(targetPos: THREE.Vector3, onImpact: (pos: THREE.Vector3) => void): void {
    const start = targetPos.clone().add(new THREE.Vector3(-4, 17, -3));
    const travelTime = 0.44;
    const vel = targetPos.clone().sub(start).divideScalar(travelTime);

    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xff7733).multiplyScalar(1.55),
      transparent: true,
      opacity: 0.98,
    });
    const mesh = new THREE.Mesh(this.meteorGeo, mat);
    mesh.position.copy(start);
    this.group.add(mesh);

    this.projectiles.push({
      mesh,
      material: mat,
      position: start,
      velocity: vel,
      age: 0,
      maxAge: travelTime,
      targetPos: targetPos.clone(),
      homingSpeed: 38,
      onArrive: (pos) => {
        this.spawnElementalPillar(pos, 'pyro', 2.8, 0.9);
        this.spawnShockwaveRing(pos, 'pyro', 9.2, 0.72);
        this.spawnParticleBurst(pos, 0xff7733, 28, 9.2, 0.8);
        onImpact(pos);
      },
    });
  }

  spawnAbyssalFountain(center: THREE.Vector3): void {
    this.spawnShockwaveRing(center, 'hydro', 9.2, 0.85);
    this.spawnElementalPillar(center, 'hydro', 2.5, 1.1);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const pos = center.clone().add(new THREE.Vector3(Math.cos(ang) * 4.2, 0, Math.sin(ang) * 4.2));
      this.spawnElementalPillar(pos, 'hydro', 0.95, 0.95);
    }
    this.spawnParticleBurst(center, 0x4de0ff, 26, 7.6, 0.85);
  }

  spawnDimensionSlashStorm(center: THREE.Vector3): void {
    for (let i = 0; i < 7; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xd285ff).multiplyScalar(1.6),
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.lineBladeGeo, mat);
      mesh.position
        .copy(center)
        .add(new THREE.Vector3((Math.random() - 0.5) * 4, 1.3 + Math.random() * 1.6, (Math.random() - 0.5) * 4));
      mesh.rotation.set(
        (Math.random() - 0.5) * 1.6,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 1.6,
      );
      this.group.add(mesh);
      this.effects.push({
        mesh,
        age: 0,
        maxAge: 0.45 + i * 0.04,
        scaleStart: 0.5,
        scaleEnd: 1.55,
        fadeMaterials: [mat],
      });
    }
    this.spawnShockwaveRing(center, 'electro', 8.5, 0.68);
  }

  spawnAnemoTornado(center: THREE.Vector3): void {
    for (let layer = 0; layer < 5; layer++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0x5effcc).multiplyScalar(1.35),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.position.copy(center).add(new THREE.Vector3(0, 0.5 + layer * 1.8, 0));
      this.group.add(mesh);
      this.effects.push({
        mesh,
        age: 0,
        maxAge: 1.4,
        scaleStart: 1.2 + layer * 0.65,
        scaleEnd: 2.2 + layer * 1.15,
        spinY: 9.0,
        fadeMaterials: [mat],
      });
    }
    this.spawnElementalPillar(center, 'anemo', 2.4, 1.25);
  }

  spawnAfterimageGhost(position: THREE.Vector3, yaw: number, element: ElementType): void {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(ELEMENT_COLORS[element].num).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.pillarGeo, mat);
    mesh.scale.set(0.55, 0.32, 0.55);
    mesh.position.copy(position).add(new THREE.Vector3(0, 0.9, 0));
    mesh.rotation.y = yaw;
    this.group.add(mesh);
    this.effects.push({
      mesh,
      age: 0,
      maxAge: 0.38,
      scaleStart: 0.55,
      scaleEnd: 0.25,
      fadeMaterials: [mat],
    });
  }

  spawnParticleBurst(
    center: THREE.Vector3,
    colorHex: number,
    count = 12,
    speed = 5.2,
    duration = 0.52,
  ): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex).multiplyScalar(1.35),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(this.orbGeo, mat);
      mesh.position.copy(center);
      mesh.position.y += 0.6;

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = speed * (0.55 + Math.random() * 0.65);
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        2.0 + Math.random() * 3.8,
        Math.sin(angle) * spd,
      );

      this.group.add(mesh);
      this.effects.push({
        mesh,
        age: 0,
        maxAge: duration,
        velocity: vel,
        gravity: 11.5,
        scaleStart: 1.1,
        scaleEnd: 0.15,
        fadeMaterials: [mat],
      });
    }
  }

  update(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.targetPos) {
        const toTarget = p.targetPos.clone().sub(p.position);
        const dist = toTarget.length();
        if (dist <= 0.65 || p.age >= p.maxAge) {
          p.onArrive(p.targetPos);
          this.group.remove(p.mesh);
          p.material.dispose();
          this.projectiles.splice(i, 1);
          continue;
        }
        toTarget.divideScalar(dist);
        p.velocity.lerp(toTarget.multiplyScalar(p.homingSpeed), 1 - Math.exp(-10 * dt));
      } else if (p.age >= p.maxAge) {
        p.onArrive(p.position);
        this.group.remove(p.mesh);
        p.material.dispose();
        this.projectiles.splice(i, 1);
        continue;
      }

      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);
      p.mesh.rotation.y += dt * 8;
      p.mesh.rotation.x += dt * 5;
    }

    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.maxAge);

      if (fx.velocity) {
        if (fx.gravity) {
          fx.velocity.y -= fx.gravity * dt;
        }
        fx.mesh.position.addScaledVector(fx.velocity, dt);
      }
      if (fx.spinY) {
        fx.mesh.rotation.y += fx.spinY * dt;
      }
      if (fx.spinZ) {
        fx.mesh.rotation.z += fx.spinZ * dt;
      }

      const s = THREE.MathUtils.lerp(fx.scaleStart, fx.scaleEnd, t);
      fx.mesh.scale.setScalar(s);

      for (const mat of fx.fadeMaterials) {
        if ('opacity' in mat) {
          (mat as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t);
        }
      }

      if (fx.age >= fx.maxAge) {
        this.group.remove(fx.mesh);
        for (const mat of fx.fadeMaterials) {
          mat.dispose();
        }
        this.effects.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const p of this.projectiles) {
      this.group.remove(p.mesh);
      p.material.dispose();
    }
    this.projectiles.length = 0;

    for (const fx of this.effects) {
      this.group.remove(fx.mesh);
      for (const mat of fx.fadeMaterials) {
        mat.dispose();
      }
    }
    this.effects.length = 0;

    this.slashGeo.dispose();
    this.ringGeo.dispose();
    this.orbGeo.dispose();
    this.pillarGeo.dispose();
    this.boltGeo.dispose();
    this.coneGeo.dispose();
    this.meteorGeo.dispose();
    this.lineBladeGeo.dispose();
  }
}
