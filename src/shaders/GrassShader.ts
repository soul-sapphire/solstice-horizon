import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import { createAnimeToonMaterial } from './ToonMaterials';

export interface GrassShaderHandle {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshToonMaterial;
  update(elapsed: number, playerPos: THREE.Vector3): void;
  dispose(): void;
}

function buildGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rootColor = new THREE.Color(0x266e3b);
  const midColor = new THREE.Color(0x4eb848);
  const tipColor = new THREE.Color(0xc2f56b);
  const tempColor = new THREE.Color();

  // Rich 5-blade fanned clump per instance
  const bladeConfigs = [
    { offsetX: -0.14, offsetZ: 0.05, yaw: 0.25, height: 0.78, width: 0.088, curve: 0.17 },
    { offsetX: 0.11, offsetZ: -0.07, yaw: 2.25, height: 0.92, width: 0.095, curve: 0.22 },
    { offsetX: 0.02, offsetZ: 0.12, yaw: 4.15, height: 0.72, width: 0.084, curve: 0.15 },
    { offsetX: -0.05, offsetZ: -0.11, yaw: 1.35, height: 0.84, width: 0.085, curve: 0.19 },
    { offsetX: 0.13, offsetZ: 0.08, yaw: 5.3, height: 0.65, width: 0.08, curve: 0.14 },
  ];

  const segments = 3;
  let vertexOffset = 0;

  for (const b of bladeConfigs) {
    const cosY = Math.cos(b.yaw);
    const sinY = Math.sin(b.yaw);

    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const halfW = b.width * 0.5 * (1 - t * 0.88);
      const y = b.height * t;
      const bend = t * t * b.curve;

      const lxLeft = -halfW;
      const lxRight = halfW;
      const lz = bend;

      const rxLeft = b.offsetX + lxLeft * cosY - lz * sinY;
      const rzLeft = b.offsetZ + lxLeft * sinY + lz * cosY;

      const rxRight = b.offsetX + lxRight * cosY - lz * sinY;
      const rzRight = b.offsetZ + lxRight * sinY + lz * cosY;

      positions.push(rxLeft, y, rzLeft);
      positions.push(rxRight, y, rzRight);

      normals.push(-sinY * 0.25, 0.94, cosY * 0.25);
      normals.push(-sinY * 0.25, 0.94, cosY * 0.25);

      if (t < 0.5) {
        tempColor.lerpColors(rootColor, midColor, t * 2);
      } else {
        tempColor.lerpColors(midColor, tipColor, (t - 0.5) * 2);
      }
      colors.push(tempColor.r, tempColor.g, tempColor.b);
      colors.push(tempColor.r, tempColor.g, tempColor.b);

      uvs.push(0, t);
      uvs.push(1, t);
    }

    for (let s = 0; s < segments; s++) {
      const row0 = vertexOffset + s * 2;
      const row1 = row0 + 2;
      indices.push(row0, row0 + 1, row1);
      indices.push(row0 + 1, row1 + 1, row1);
    }

    vertexOffset += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function createGrassShader(assets: AssetLoader): GrassShaderHandle {
  const geometry = buildGrassTuftGeometry();
  const uniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3() },
  };

  const material = createAnimeToonMaterial(assets, {
    color: 0xffffff,
    vertexColors: true,
    side: THREE.DoubleSide,
    gradientSteps: [108, 195, 255],
  });

  material.customProgramCacheKey = () => 'anime-wind-grass-v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uPlayerPos;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float bladeHeightMask = uv.y * uv.y;
        #ifdef USE_INSTANCING
          vec4 grassWorldOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 grassWorldOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif

        float gust = sin(grassWorldOrigin.x * 0.16 + uTime * 2.25 + grassWorldOrigin.z * 0.09)
                   + 0.48 * cos(grassWorldOrigin.z * 0.24 - uTime * 1.7);
        vec3 worldPush = vec3(gust * 0.2 + 0.09, -abs(gust) * 0.035, gust * 0.12);

        vec2 toGrass = grassWorldOrigin.xz - uPlayerPos.xz;
        float distSq = dot(toGrass, toGrass);
        float playerDistMask = smoothstep(2.6, 0.05, distSq);
        float heightNearPlayer = 1.0 - smoothstep(1.2, 3.0, abs(grassWorldOrigin.y - uPlayerPos.y));
        vec2 pushDir = distSq > 0.0001 ? normalize(toGrass) : vec2(1.0, 0.0);
        worldPush.xz += pushDir * (playerDistMask * heightNearPlayer * 0.62);
        worldPush.y -= playerDistMask * heightNearPlayer * 0.24;

        #ifdef USE_INSTANCING
          vec3 localPush = inverse(mat3(instanceMatrix)) * (worldPush * bladeHeightMask);
        #else
          vec3 localPush = worldPush * bladeHeightMask;
        #endif
        transformed += localPush;
        `,
      );
  };

  return {
    geometry,
    material,
    update(elapsed: number, playerPos: THREE.Vector3): void {
      uniforms.uTime.value = elapsed;
      uniforms.uPlayerPos.value.copy(playerPos);
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
