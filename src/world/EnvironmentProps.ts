import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { CylinderCollider, TerrainQuery } from '../core/Types';
import { createGrassShader, type GrassShaderHandle } from '../shaders/GrassShader';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import {
  createAnimeToonMaterial,
  createStylizedPBRMaterial,
} from '../shaders/ToonMaterials';

export class EnvironmentProps {
  public readonly group = new THREE.Group();
  public readonly colliders: CylinderCollider[] = [];
  public readonly grassMesh: THREE.InstancedMesh;

  private readonly grassShader: GrassShaderHandle;
  private readonly trunkMesh: THREE.InstancedMesh;
  private readonly canopyMesh: THREE.InstancedMesh;
  private readonly rockMesh: THREE.InstancedMesh;
  private readonly flowerMesh: THREE.InstancedMesh;
  private readonly windMotes: THREE.Points;
  private readonly petalMotes: THREE.Points;
  private readonly moteBasePositions: Float32Array;
  private readonly petalBasePositions: Float32Array;
  private readonly moteCount = 380;
  private readonly petalCount = 220;

  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    terrain: TerrainQuery,
    assets: AssetLoader,
    textures: ProceduralTextureSet,
  ) {
    this.group.name = 'EnvironmentProps';

    // 1. Stylized PBR Branching Trees with Leaf-Card Crossed Foliage Clusters!
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.4, 3.6, 9);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = createStylizedPBRMaterial({
      color: 0xd9b89c,
      map: textures.barkAlbedo,
      normalMap: textures.barkNormal,
      normalScale: 1.15,
      roughness: 0.9,
      metalness: 0.02,
    });

    // Crossed double leaf-card cluster geometry for organic foliage silhouettes
    const cardA = new THREE.PlaneGeometry(2.8, 2.4);
    const cardB = new THREE.PlaneGeometry(2.8, 2.4);
    cardB.rotateY(Math.PI * 0.5);
    const cardC = new THREE.PlaneGeometry(2.5, 2.5);
    cardC.rotateX(Math.PI * 0.35);

    const canopyGeo = this.mergeSimplePlanes([cardA, cardB, cardC]);
    cardA.dispose();
    cardB.dispose();
    cardC.dispose();

    const canopyMat = createStylizedPBRMaterial({
      color: 0xffffff,
      map: textures.leafClusterMap,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.9,
    });

    const maxTrees = 175;
    this.trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
    this.trunkMesh.castShadow = true;
    this.trunkMesh.receiveShadow = true;

    this.canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, maxTrees * 5);
    this.canopyMesh.castShadow = true;
    this.canopyMesh.receiveShadow = true;

    const canopyPalette = [
      new THREE.Color(0x52c762),
      new THREE.Color(0x74de5f),
      new THREE.Color(0x3cb574),
      new THREE.Color(0xff9ec2), // sakura blossom canopy
    ];

    let treeCount = 0;
    let canopyIdx = 0;
    const dummy = new THREE.Object3D();
    const normal = new THREE.Vector3();
    let seed = 918273;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let attempt = 0; attempt < 1050 && treeCount < maxTrees; attempt++) {
      const x = (rand() - 0.5) * 238;
      const z = (rand() - 0.5) * 238;

      if (Math.hypot(x, z - 16) < 13) continue;
      if (Math.hypot(x, z + 78) < 15) continue;
      if (Math.hypot(x - 16, z - 4) < 7) continue;
      if (Math.hypot(x - 32, z + 26) < 14) continue;
      if (Math.hypot(x + 20, z + 24) < 9) continue;

      const y = terrain.getHeightAt(x, z);
      if (y < terrain.waterLevel + 0.65 || y > 26) continue;

      terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.85) continue;

      const scale = 0.88 + rand() * 0.72;
      const yaw = rand() * Math.PI * 2;

      dummy.position.set(x, y - 0.12, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scale, scale * (0.95 + rand() * 0.25), scale);
      dummy.updateMatrix();
      this.trunkMesh.setMatrixAt(treeCount, dummy.matrix);

      const isBlossom = rand() < 0.16;
      const baseColor = isBlossom
        ? canopyPalette[3]
        : canopyPalette[Math.floor(rand() * 3)];

      const puffOffsets = [
        [0, 3.85, 0, 1.15],
        [-0.95, 3.15, 0.45, 0.88],
        [0.95, 3.2, -0.42, 0.86],
        [0.18, 3.3, 0.88, 0.82],
        [-0.18, 4.45, -0.18, 0.78],
      ];

      for (const [ox, oy, oz, pScale] of puffOffsets) {
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const wx = x + (ox * cos - oz * sin) * scale;
        const wz = z + (ox * sin + oz * cos) * scale;
        dummy.position.set(wx, y + oy * scale, wz);
        dummy.rotation.set((rand() - 0.5) * 0.35, yaw + rand() * Math.PI, (rand() - 0.5) * 0.35);
        dummy.scale.setScalar(scale * pScale);
        dummy.updateMatrix();
        this.canopyMesh.setMatrixAt(canopyIdx, dummy.matrix);
        this.canopyMesh.setColorAt(canopyIdx, baseColor);
        canopyIdx++;
      }

      this.colliders.push({
        id: `tree_${treeCount}`,
        x,
        z,
        minY: y - 0.5,
        maxY: y + 3.4 * scale,
        radius: 0.42 * scale,
        climbable: false,
      });

      treeCount++;
    }

    this.trunkMesh.count = treeCount;
    this.canopyMesh.count = canopyIdx;
    this.trunkMesh.instanceMatrix.needsUpdate = true;
    this.canopyMesh.instanceMatrix.needsUpdate = true;
    if (this.canopyMesh.instanceColor) {
      this.canopyMesh.instanceColor.needsUpdate = true;
    }

    // 2. Stylized PBR Rocks & Climbable Cliff Monoliths with Normal/Roughness Maps
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const rockMat = createStylizedPBRMaterial({
      color: 0xffffff,
      map: textures.rockAlbedo,
      normalMap: textures.rockNormal,
      normalScale: 1.25,
      roughnessMap: textures.rockRoughness,
      roughness: 0.85,
      metalness: 0.05,
    });
    const maxRocks = 120;
    this.rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, maxRocks);
    this.rockMesh.castShadow = true;
    this.rockMesh.receiveShadow = true;

    const rockColors = [
      new THREE.Color(0x95a1b8),
      new THREE.Color(0x828ea6),
      new THREE.Color(0xa6b0c4),
    ];

    let rockCount = 0;
    for (let attempt = 0; attempt < 640 && rockCount < maxRocks; attempt++) {
      const x = (rand() - 0.5) * 244;
      const z = (rand() - 0.5) * 244;
      if (Math.hypot(x, z - 16) < 9) continue;
      if (Math.hypot(x - 32, z + 26) < 13) continue;
      if (Math.hypot(x + 20, z + 24) < 8) continue;

      const y = terrain.getHeightAt(x, z);
      if (y < terrain.waterLevel - 0.5 || y > 38) continue;

      const isMonolith = rand() < 0.28;
      const sx = isMonolith ? 1.7 + rand() * 1.4 : 0.7 + rand() * 1.1;
      const sy = isMonolith ? 2.4 + rand() * 2.2 : 0.6 + rand() * 0.9;
      const sz = isMonolith ? 1.6 + rand() * 1.4 : 0.7 + rand() * 1.1;

      dummy.position.set(x, y + sy * 0.35, z);
      dummy.rotation.set(rand() * 0.35, rand() * Math.PI * 2, rand() * 0.35);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      this.rockMesh.setMatrixAt(rockCount, dummy.matrix);
      this.rockMesh.setColorAt(
        rockCount,
        rockColors[Math.floor(rand() * rockColors.length)],
      );

      this.colliders.push({
        id: `rock_${rockCount}`,
        x,
        z,
        minY: y - 0.5,
        maxY: y + sy * 1.15,
        radius: Math.max(sx, sz) * 0.78,
        climbable: isMonolith || sy > 1.45,
      });

      rockCount++;
    }
    this.rockMesh.count = rockCount;
    this.rockMesh.instanceMatrix.needsUpdate = true;
    if (this.rockMesh.instanceColor) {
      this.rockMesh.instanceColor.needsUpdate = true;
    }

    // 3. Instanced 5-Blade Wind-Swaying Grass Tufts (19,000 clumps)
    this.grassShader = createGrassShader(assets);
    const maxGrass = 19000;
    this.grassMesh = new THREE.InstancedMesh(
      this.grassShader.geometry,
      this.grassShader.material,
      maxGrass,
    );
    this.grassMesh.receiveShadow = true;
    this.grassMesh.castShadow = false;

    let grassCount = 0;
    for (let attempt = 0; attempt < 48000 && grassCount < maxGrass; attempt++) {
      const x = (rand() - 0.5) * 235;
      const z = (rand() - 0.5) * 235;
      const y = terrain.getHeightAt(x, z);
      if (y < terrain.waterLevel + 0.45 || y > 24) continue;

      terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.84) continue;

      const s = 0.74 + rand() * 0.82;
      dummy.position.set(x, y - 0.04, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.85 + rand() * 0.4), s);
      dummy.updateMatrix();
      this.grassMesh.setMatrixAt(grassCount, dummy.matrix);
      grassCount++;
    }
    this.grassMesh.count = grassCount;
    this.grassMesh.instanceMatrix.needsUpdate = true;

    // 4. Instanced Wildflower Patches (1,600 blossoms)
    const flowerGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const flowerMat = createAnimeToonMaterial(assets, {
      color: 0xffffff,
      emissive: 0x2a2a2a,
      emissiveIntensity: 0.25,
      gradientSteps: [120, 210, 255],
    });
    const maxFlowers = 1600;
    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, maxFlowers);
    const flowerPalette = [
      new THREE.Color(0xffe169),
      new THREE.Color(0x8be2ff),
      new THREE.Color(0xff9ec7),
      new THREE.Color(0xfff8e6),
    ];

    let flowerCount = 0;
    for (let attempt = 0; attempt < 6800 && flowerCount < maxFlowers; attempt++) {
      const x = (rand() - 0.5) * 210;
      const z = (rand() - 0.5) * 210;
      const y = terrain.getHeightAt(x, z);
      if (y < terrain.waterLevel + 0.55 || y > 20) continue;

      terrain.getNormalAt(x, z, normal);
      if (normal.y < 0.88) continue;

      const s = 0.7 + rand() * 0.8;
      dummy.position.set(x, y + 0.24 * s, z);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(s, s * 0.6, s);
      dummy.updateMatrix();
      this.flowerMesh.setMatrixAt(flowerCount, dummy.matrix);
      this.flowerMesh.setColorAt(
        flowerCount,
        flowerPalette[Math.floor(rand() * flowerPalette.length)],
      );
      flowerCount++;
    }
    this.flowerMesh.count = flowerCount;
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) {
      this.flowerMesh.instanceColor.needsUpdate = true;
    }

    // 5. Floating Ambient Wind Motes & Drifting Blossom Petals
    const moteGeo = new THREE.BufferGeometry();
    const motePos = new Float32Array(this.moteCount * 3);
    this.moteBasePositions = new Float32Array(this.moteCount * 3);

    for (let i = 0; i < this.moteCount; i++) {
      const x = (rand() - 0.5) * 190;
      const z = (rand() - 0.5) * 190;
      const ground = Math.max(terrain.waterLevel, terrain.getHeightAt(x, z));
      const y = ground + 0.9 + rand() * 14;
      motePos[i * 3 + 0] = x;
      motePos[i * 3 + 1] = y;
      motePos[i * 3 + 2] = z;
      this.moteBasePositions[i * 3 + 0] = x;
      this.moteBasePositions[i * 3 + 1] = y;
      this.moteBasePositions[i * 3 + 2] = z;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));

    const moteMat = new THREE.PointsMaterial({
      size: 0.55,
      map: assets.getSoftParticleTexture(),
      color: 0xe6fff5,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.windMotes = new THREE.Points(moteGeo, moteMat);
    this.windMotes.frustumCulled = false;

    const petalGeo = new THREE.BufferGeometry();
    const petalPos = new Float32Array(this.petalCount * 3);
    this.petalBasePositions = new Float32Array(this.petalCount * 3);
    for (let i = 0; i < this.petalCount; i++) {
      const x = (rand() - 0.5) * 165;
      const z = (rand() - 0.5) * 165;
      const ground = Math.max(terrain.waterLevel, terrain.getHeightAt(x, z));
      const y = ground + 1.5 + rand() * 12;
      petalPos[i * 3 + 0] = x;
      petalPos[i * 3 + 1] = y;
      petalPos[i * 3 + 2] = z;
      this.petalBasePositions[i * 3 + 0] = x;
      this.petalBasePositions[i * 3 + 1] = y;
      this.petalBasePositions[i * 3 + 2] = z;
    }
    petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));

    const petalMat = new THREE.PointsMaterial({
      size: 0.44,
      map: textures.petalAlpha,
      color: 0xffb8d2,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.petalMotes = new THREE.Points(petalGeo, petalMat);
    this.petalMotes.frustumCulled = false;

    this.group.add(
      this.trunkMesh,
      this.canopyMesh,
      this.rockMesh,
      this.grassMesh,
      this.flowerMesh,
      this.windMotes,
      this.petalMotes,
    );

    this.disposables.push(
      trunkGeo,
      trunkMat,
      canopyGeo,
      canopyMat,
      rockGeo,
      rockMat,
      flowerGeo,
      flowerMat,
      moteGeo,
      moteMat,
      petalGeo,
      petalMat,
      this.grassShader,
    );
  }

  private mergeSimplePlanes(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertexOffset = 0;

    for (const g of geos) {
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const n = g.getAttribute('normal') as THREE.BufferAttribute;
      const u = g.getAttribute('uv') as THREE.BufferAttribute;
      const idx = g.getIndex();

      for (let i = 0; i < p.count; i++) {
        positions.push(p.getX(i), p.getY(i), p.getZ(i));
        normals.push(n.getX(i), n.getY(i), n.getZ(i));
        uvs.push(u.getX(i), u.getY(i));
      }
      if (idx) {
        for (let i = 0; i < idx.count; i++) {
          indices.push(idx.getX(i) + vertexOffset);
        }
      }
      vertexOffset += p.count;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    merged.setIndex(indices);
    return merged;
  }

  getNearbyColliders(x: number, z: number, radius: number): CylinderCollider[] {
    const result: CylinderCollider[] = [];
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const maxR = radius + c.radius;
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= maxR * maxR) {
        result.push(c);
      }
    }
    return result;
  }

  raycastColliders(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null {
    let closest: number | null = null;
    const dx = direction.x;
    const dz = direction.z;
    const a = dx * dx + dz * dz;
    if (a < 1e-6) return null;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const ox = origin.x - c.x;
      const oz = origin.z - c.z;
      const b = 2 * (ox * dx + oz * dz);
      const cc = ox * ox + oz * oz - c.radius * c.radius;
      const disc = b * b - 4 * a * cc;
      if (disc < 0) continue;

      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t > 0.05 && t < maxDistance) {
        const hitY = origin.y + direction.y * t;
        if (hitY >= c.minY && hitY <= c.maxY) {
          if (closest === null || t < closest) {
            closest = t;
          }
        }
      }
    }

    return closest;
  }

  update(elapsed: number, playerPos: THREE.Vector3): void {
    this.grassShader.update(elapsed, playerPos);

    const posAttr = this.windMotes.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    for (let i = 0; i < this.moteCount; i++) {
      const bx = this.moteBasePositions[i * 3 + 0];
      const by = this.moteBasePositions[i * 3 + 1];
      const bz = this.moteBasePositions[i * 3 + 2];
      const phase = i * 0.71;
      posAttr.setXYZ(
        i,
        bx + Math.sin(elapsed * 0.45 + phase) * 3.2,
        by + Math.sin(elapsed * 0.8 + phase * 1.3) * 1.15,
        bz + Math.cos(elapsed * 0.38 + phase) * 2.6,
      );
    }
    posAttr.needsUpdate = true;

    const petalAttr = this.petalMotes.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    for (let i = 0; i < this.petalCount; i++) {
      const bx = this.petalBasePositions[i * 3 + 0];
      const by = this.petalBasePositions[i * 3 + 1];
      const bz = this.petalBasePositions[i * 3 + 2];
      const phase = i * 0.93;
      const fallCycle = ((elapsed * 0.8 + i * 0.37) % 8) / 8;
      petalAttr.setXYZ(
        i,
        bx + Math.sin(elapsed * 0.9 + phase) * 3.8,
        by + 3.5 - fallCycle * 6.5,
        bz + Math.cos(elapsed * 0.75 + phase) * 2.8,
      );
    }
    petalAttr.needsUpdate = true;
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
