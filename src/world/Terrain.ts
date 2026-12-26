import * as THREE from 'three';
import type { TerrainQuery } from '../core/Types';
import type { ProceduralTextureSet } from '../shaders/ProceduralTextures';
import { createStylizedPBRMaterial } from '../shaders/ToonMaterials';
import { SeededNoise, smoothstep } from './Noise';

export class Terrain implements TerrainQuery {
  public readonly worldSize = 320;
  public readonly segments = 200;
  public readonly waterLevel = 0;
  public readonly mesh: THREE.Mesh;

  private readonly halfSize: number;
  private readonly step: number;
  private readonly gridSize: number;
  private readonly heights: Float32Array;
  private readonly noise = new SeededNoise(4207);

  constructor(textures: ProceduralTextureSet) {
    this.halfSize = this.worldSize * 0.5;
    this.step = this.worldSize / this.segments;
    this.gridSize = this.segments + 1;
    this.heights = new Float32Array(this.gridSize * this.gridSize);

    const geometry = new THREE.PlaneGeometry(
      this.worldSize,
      this.worldSize,
      this.segments,
      this.segments,
    );
    geometry.rotateX(-Math.PI / 2);

    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let gz = 0; gz < this.gridSize; gz++) {
      for (let gx = 0; gx < this.gridSize; gx++) {
        const idx = gz * this.gridSize + gx;
        const x = posAttr.getX(idx);
        const z = posAttr.getZ(idx);
        const h = this.evaluateProceduralHeight(x, z);
        this.heights[idx] = h;
        posAttr.setY(idx, h);
      }
    }

    geometry.computeVertexNormals();
    const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;

    const colors = new Float32Array(posAttr.count * 3);
    const pathMasks = new Float32Array(posAttr.count);
    const grassLush = new THREE.Color(0x5ebc52);
    const grassSunlit = new THREE.Color(0x9ee05e);
    const meadowWarm = new THREE.Color(0xd7d678);
    const pathColor = new THREE.Color(0xe6cea2);
    const sandShore = new THREE.Color(0xe8d59b);
    const cliffRock = new THREE.Color(0x7e8aa6);
    const cliffDark = new THREE.Color(0x4b556b);
    const peakStone = new THREE.Color(0xb2c0d8);
    const temp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const ny = normAttr.getY(i);

      const n = this.noise.fbm2D(x * 0.035, z * 0.035, 3) * 0.5 + 0.5;
      temp.lerpColors(grassLush, grassSunlit, smoothstep(0.25, 0.78, n));

      const spawnDist = Math.hypot(x, z - 20);
      if (spawnDist < 26) {
        temp.lerp(meadowWarm, (1 - spawnDist / 26) * 0.25);
      }

      const pathMask = this.evaluateTrailMask(x, z, y, ny);
      pathMasks[i] = pathMask;
      if (pathMask > 0.01) {
        temp.lerp(pathColor, pathMask * 0.88);
      }

      if (y < this.waterLevel + 0.85) {
        const shoreBlend = smoothstep(this.waterLevel + 0.85, this.waterLevel - 0.8, y);
        temp.lerp(sandShore, shoreBlend * 0.92);
      }

      if (ny < 0.86) {
        const rockBlend = smoothstep(0.86, 0.66, ny);
        const rockTone = cliffRock.clone().lerp(cliffDark, smoothstep(0.68, 0.4, ny));
        temp.lerp(rockTone, rockBlend);
      }

      if (y > 22 && ny > 0.76) {
        const peakBlend = smoothstep(22, 34, y) * 0.58;
        temp.lerp(peakStone, peakBlend);
      }

      const ao = THREE.MathUtils.clamp(0.86 + (ny - 0.5) * 0.28, 0.82, 1.0);
      temp.multiplyScalar(ao);

      colors[i * 3 + 0] = temp.r;
      colors[i * 3 + 1] = temp.g;
      colors[i * 3 + 2] = temp.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aPathMask', new THREE.BufferAttribute(pathMasks, 1));

    const material = createStylizedPBRMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.95,
    });

    material.customProgramCacheKey = () => 'stylized-pbr-terrain-v4';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassTex = { value: textures.grassAlbedo };
      shader.uniforms.uGrassNorm = { value: textures.grassNormal };
      shader.uniforms.uRockTex = { value: textures.rockAlbedo };
      shader.uniforms.uRockNorm = { value: textures.rockNormal };
      shader.uniforms.uPathTex = { value: textures.pathAlbedo };
      shader.uniforms.uPathNorm = { value: textures.pathNormal };
      shader.uniforms.uWaterLevel = { value: this.waterLevel };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aPathMask;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying float vPathMask;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 terrainWPos = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = terrainWPos.xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * normal);
          vPathMask = aPathMask;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uGrassTex;
          uniform sampler2D uGrassNorm;
          uniform sampler2D uRockTex;
          uniform sampler2D uRockNorm;
          uniform sampler2D uPathTex;
          uniform sampler2D uPathNorm;
          uniform float uWaterLevel;
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying float vPathMask;
          `,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 groundUv = vTerrainWorldPos.xz * 0.14;
          vec3 grassSample = texture2D(uGrassTex, groundUv).rgb;
          vec3 pathSample = texture2D(uPathTex, vTerrainWorldPos.xz * 0.24).rgb;

          vec3 blendW = abs(normalize(vTerrainWorldNormal));
          blendW = pow(blendW, vec3(4.0));
          blendW /= max(blendW.x + blendW.y + blendW.z, 0.001);
          vec3 rockX = texture2D(uRockTex, vTerrainWorldPos.zy * 0.11).rgb;
          vec3 rockY = texture2D(uRockTex, vTerrainWorldPos.xz * 0.11).rgb;
          vec3 rockZ = texture2D(uRockTex, vTerrainWorldPos.xy * 0.11).rgb;
          vec3 rockSample = rockX * blendW.x + rockY * blendW.y + rockZ * blendW.z;

          float cliffWeight = smoothstep(0.84, 0.65, vTerrainWorldNormal.y);
          vec3 meadowTex = mix(grassSample, pathSample, clamp(vPathMask, 0.0, 1.0));
          vec3 finalTerrainTex = mix(meadowTex, rockSample, cliffWeight);
          diffuseColor.rgb *= mix(vec3(1.0), finalTerrainTex * 1.15, 0.82);

          float wetBand = 1.0 - smoothstep(uWaterLevel - 0.15, uWaterLevel + 0.62, vTerrainWorldPos.y);
          diffuseColor.rgb *= mix(1.0, 0.68, wetBand * 0.8);
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wetGloss = 1.0 - smoothstep(uWaterLevel - 0.15, uWaterLevel + 0.62, vTerrainWorldPos.y);
          float cliffRough = smoothstep(0.84, 0.65, vTerrainWorldNormal.y);
          roughnessFactor = mix(0.9, 0.66, cliffRough);
          roughnessFactor = mix(roughnessFactor, 0.16, wetGloss * 0.85);
          `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec3 gNorm = texture2D(uGrassNorm, vTerrainWorldPos.xz * 0.14).xyz * 2.0 - 1.0;
          vec3 pNorm = texture2D(uPathNorm, vTerrainWorldPos.xz * 0.24).xyz * 2.0 - 1.0;
          vec3 rNormX = texture2D(uRockNorm, vTerrainWorldPos.zy * 0.11).xyz * 2.0 - 1.0;
          vec3 rNormZ = texture2D(uRockNorm, vTerrainWorldPos.xy * 0.11).xyz * 2.0 - 1.0;
          vec3 rNorm = mix(rNormZ, rNormX, abs(vTerrainWorldNormal.x));
          vec3 groundPerturb = mix(gNorm, pNorm, clamp(vPathMask, 0.0, 1.0));
          float cW = smoothstep(0.84, 0.65, vTerrainWorldNormal.y);
          vec3 worldPerturb = mix(
            vec3(groundPerturb.x, 0.0, groundPerturb.y) * 0.42,
            vec3(rNorm.x, rNorm.y * 0.5, rNorm.x) * 0.65,
            cW
          );
          normal = normalize(normal + mat3(viewMatrix) * worldPerturb);
          `,
        );
    };

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = true;
    this.mesh.name = 'OpenWorldTerrain';
  }

  private evaluateTrailMask(x: number, z: number, y: number, ny: number): number {
    if (y < this.waterLevel + 0.35 || ny < 0.84) return 0;

    const waypoints: Array<[number, number]> = [
      [0, 18],
      [14, 4],
      [2, -8],
      [-14, -22],
      [-24, -30],
      [8, -50],
      [0, -76],
    ];

    let minDist = 999;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const [ax, az] = waypoints[i];
      const [bx, bz] = waypoints[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 0 ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1) : 0;
      const px = ax + dx * t;
      const pz = az + dz * t;
      minDist = Math.min(minDist, Math.hypot(x - px, z - pz));
    }

    return 1 - smoothstep(1.8, 3.6, minDist);
  }

  private evaluateProceduralHeight(x: number, z: number): number {
    const rolling =
      this.noise.fbm2D(x * 0.0085, z * 0.0085, 4) * 11.5 +
      this.noise.fbm2D(x * 0.025 + 12.4, z * 0.025 - 8.1, 3) * 2.4;

    let h = 3.2 + rolling;

    const centralDist = Math.hypot(x * 0.85, z - 16);
    const valleyFlatten = 1 - smoothstep(14, 56, centralDist);
    h = THREE.MathUtils.lerp(h, 3.0 + rolling * 0.16, valleyFlatten * 0.78);

    const plazaDist = Math.hypot(x - 32, z + 26);
    if (plazaDist < 16) {
      const flatten = 1 - smoothstep(9, 16, plazaDist);
      h = THREE.MathUtils.lerp(h, 4.2, flatten);
    }

    const riverCenterX = -22 + Math.sin(z * 0.032) * 26 - z * 0.28;
    const riverDist = Math.abs(x - riverCenterX);
    const riverMask = 1 - smoothstep(5.5, 16.5, riverDist);
    const pondDist = Math.hypot(x + 22, z + 14);
    const pondMask = 1 - smoothstep(10, 23, pondDist);
    const waterCarve = Math.max(riverMask * 0.88, pondMask);
    if (waterCarve > 0.001) {
      const targetBed = -1.15 + this.noise.noise2D(x * 0.06, z * 0.06) * 0.2;
      h = THREE.MathUtils.lerp(h, targetBed, waterCarve);
    }

    const peakDist = Math.hypot(x, z + 78);
    if (peakDist < 54) {
      const t = 1 - smoothstep(11, 52, peakDist);
      const cliffStep = Math.pow(t, 1.35) * 35.5;
      const summitPlateau = 35.2;
      const peakHeight = peakDist < 12 ? summitPlateau : Math.max(h, 2.5 + cliffStep);
      const blend = 1 - smoothstep(38, 54, peakDist);
      h = THREE.MathUtils.lerp(h, peakHeight, blend);

      if (peakDist > 12 && peakDist < 40) {
        const ridge = this.noise.ridged2D(x * 0.055, z * 0.055, 2) * 2.2;
        h += ridge * smoothstep(12, 22, peakDist) * (1 - smoothstep(30, 40, peakDist));
      }
    }

    const eastCliffDist = Math.hypot(x - 62, z + 18);
    if (eastCliffDist < 34) {
      const bluff = (1 - smoothstep(8, 34, eastCliffDist)) * 18.0;
      h = Math.max(h, 2.0 + bluff);
    }

    const westRidgeDist = Math.hypot(x + 66, z - 28);
    if (westRidgeDist < 38) {
      const ridge = (1 - smoothstep(10, 38, westRidgeDist)) * 16.5;
      h = Math.max(h, 2.5 + ridge);
    }

    const radialDist = Math.hypot(x, z);
    if (radialDist > 118) {
      const rim = smoothstep(118, 158, radialDist);
      const mountainRidge = 24 + this.noise.ridged2D(x * 0.028, z * 0.028, 3) * 22;
      h += rim * mountainRidge;
    }

    return h;
  }

  getHeightAt(x: number, z: number): number {
    const fx = THREE.MathUtils.clamp(
      (x + this.halfSize) / this.step,
      0,
      this.segments - 0.0001,
    );
    const fz = THREE.MathUtils.clamp(
      (z + this.halfSize) / this.step,
      0,
      this.segments - 0.0001,
    );

    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    const tx = fx - gx;
    const tz = fz - gz;

    const i00 = gz * this.gridSize + gx;
    const i10 = i00 + 1;
    const i01 = i00 + this.gridSize;
    const i11 = i01 + 1;

    const h00 = this.heights[i00];
    const h10 = this.heights[i10];
    const h01 = this.heights[i01];
    const h11 = this.heights[i11];

    if (tx + tz <= 1) {
      return h00 + tx * (h10 - h00) + tz * (h01 - h00);
    }
    return h11 + (1 - tx) * (h01 - h11) + (1 - tz) * (h10 - h11);
  }

  getNormalAt(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.45;
    const hL = this.getHeightAt(x - eps, z);
    const hR = this.getHeightAt(x + eps, z);
    const hD = this.getHeightAt(x, z - eps);
    const hU = this.getHeightAt(x, z + eps);

    target.set(hL - hR, 2 * eps, hD - hU).normalize();
    return target;
  }

  isWaterAt(x: number, z: number): boolean {
    return this.getHeightAt(x, z) < this.waterLevel - 0.05;
  }

  getRegionName(x: number, z: number): string {
    if (Math.hypot(x, z + 78) < 42) return "Sovereign's Spire";
    if (Math.hypot(x - 32, z + 26) < 20) return 'Sunken Astral Court';
    if (Math.hypot(x + 22, z + 14) < 30 || this.isWaterAt(x, z)) return 'Mirage Lagoon';
    if (x > 36) return 'Gilded Highlands';
    if (x < -38) return 'Moonveil Woods';
    return 'Verdant Dawnvale';
  }

  raycastTerrain(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    maxDistance: number,
  ): number | null {
    const stepSize = 0.65;
    let prevDist = 0;
    let prevDiff = origin.y - this.getHeightAt(origin.x, origin.z);

    for (let d = stepSize; d <= maxDistance; d += stepSize) {
      const px = origin.x + direction.x * d;
      const py = origin.y + direction.y * d;
      const pz = origin.z + direction.z * d;
      const diff = py - this.getHeightAt(px, pz);

      if (diff <= 0 && prevDiff > 0) {
        let lo = prevDist;
        let hi = d;
        for (let iter = 0; iter < 5; iter++) {
          const mid = (lo + hi) * 0.5;
          const mx = origin.x + direction.x * mid;
          const my = origin.y + direction.y * mid;
          const mz = origin.z + direction.z * mid;
          if (my - this.getHeightAt(mx, mz) <= 0) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        return hi;
      }

      prevDist = d;
      prevDiff = diff;
    }

    return null;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    if (Array.isArray(this.mesh.material)) {
      this.mesh.material.forEach((m) => m.dispose());
    } else {
      this.mesh.material.dispose();
    }
  }
}
