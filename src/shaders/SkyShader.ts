import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { TimeOfDayPreset } from '../core/Types';
import { createAnimeToonMaterial } from './ToonMaterials';

export interface AnimeSkySystem {
  readonly group: THREE.Group;
  setTimeOfDay(preset: TimeOfDayPreset, sunDirection: THREE.Vector3): void;
  update(dt: number, elapsed: number, centerPos: THREE.Vector3): void;
  dispose(): void;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  speed: number;
  phase: number;
}

export function createAnimeSky(
  sunDirection: THREE.Vector3,
  assets: AssetLoader,
): AnimeSkySystem {
  const group = new THREE.Group();
  group.name = 'AnimeSkySystem';

  const skyGeo = new THREE.SphereGeometry(430, 36, 26);
  const skyUniforms = {
    uSunDir: { value: sunDirection.clone().normalize() },
    uTime: { value: 0 },
    uStarIntensity: { value: 0 },
    uZenithColor: { value: new THREE.Color(0x1f6fe2) },
    uMidColor: { value: new THREE.Color(0x63bffc) },
    uHorizonColor: { value: new THREE.Color(0xdcf6ff) },
    uSunColor: { value: new THREE.Color(0xfff5cb) },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uStarIntensity;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);

        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenithColor, smoothstep(0.30, 0.92, h));

        // Subtle twinkling starfield in twilight mode
        if (uStarIntensity > 0.01 && dir.y > 0.08) {
          vec2 starUv = dir.xz / (dir.y + 0.35) * 42.0;
          vec2 cell = floor(starUv);
          vec2 local = fract(starUv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.94) {
            float twinkle = 0.55 + 0.45 * sin(uTime * 3.5 + rnd * 50.0);
            float dist = length(local);
            float star = smoothstep(0.18, 0.02, dist) * twinkle * smoothstep(0.08, 0.32, dir.y);
            col += vec3(0.88, 0.95, 1.0) * star * uStarIntensity * 1.4;
          }
        }

        // Stylized high-altitude anime cirrus wisps
        if (dir.y > 0.04) {
          vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.45 + vec2(uTime * 0.012, uTime * 0.005);
          float n = noise2D(cloudUv) * 0.65 + noise2D(cloudUv * 2.2) * 0.35;
          float band = smoothstep(0.56, 0.66, n) * smoothstep(0.04, 0.22, dir.y);
          vec3 wispColor = mix(vec3(0.98, 0.99, 1.0), uHorizonColor * 1.15, 0.45);
          col = mix(col, wispColor, band * (0.55 - uStarIntensity * 0.3));
        }

        // Crisp anime sun/moon disc + warm bloom halo
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 12.0) * 0.45 + pow(sunDot, 90.0) * 0.65;
        float sunDisc = smoothstep(0.9965, 0.9982, sunDot);
        col += uSunColor * sunHalo;
        col = mix(col, uSunColor * 1.35, sunDisc);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // Drifting cel-shaded 3D anime cumulus clouds
  const cloudPuffGeo = new THREE.IcosahedronGeometry(1, 2);
  const cloudMat = createAnimeToonMaterial(assets, {
    color: 0xffffff,
    emissive: 0xd9ecff,
    emissiveIntensity: 0.45,
    gradientSteps: [155, 225, 255],
  });
  cloudMat.fog = false;

  const cloudClusterCount = 36;
  const puffsPerCluster = 4;
  const totalPuffs = cloudClusterCount * puffsPerCluster;
  const cloudMesh = new THREE.InstancedMesh(cloudPuffGeo, cloudMat, totalPuffs);
  cloudMesh.castShadow = false;
  cloudMesh.receiveShadow = false;
  cloudMesh.frustumCulled = false;
  group.add(cloudMesh);

  const clusters: CloudCluster[] = [];
  const puffOffsets = [
    new THREE.Vector3(0, 0.45, 0),
    new THREE.Vector3(-1.35, -0.1, 0.25),
    new THREE.Vector3(1.3, -0.05, -0.2),
    new THREE.Vector3(0.1, -0.2, 0.95),
  ];
  const puffScales = [1.25, 0.95, 0.9, 0.8];

  for (let i = 0; i < cloudClusterCount; i++) {
    const angle = (i / cloudClusterCount) * Math.PI * 2 + (i % 3) * 0.25;
    const dist = 115 + ((i * 37) % 190);
    clusters.push({
      x: Math.cos(angle) * dist,
      y: 78 + ((i * 19) % 36),
      z: Math.sin(angle) * dist,
      scaleX: 9 + ((i * 7) % 8),
      scaleY: 3.4 + ((i * 3) % 2.4),
      scaleZ: 6.5 + ((i * 5) % 5),
      speed: 2.2 + ((i * 11) % 20) * 0.14,
      phase: i * 1.13,
    });
  }

  const dummy = new THREE.Object3D();
  const wrapHalfRange = 330;

  const syncClouds = (dt: number, elapsed: number): void => {
    let instanceIdx = 0;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      c.x += c.speed * dt;
      if (c.x > wrapHalfRange) {
        c.x = -wrapHalfRange;
      }

      const bob = Math.sin(elapsed * 0.35 + c.phase) * 0.65;
      for (let p = 0; p < puffsPerCluster; p++) {
        const off = puffOffsets[p];
        const s = puffScales[p];
        dummy.position.set(
          c.x + off.x * c.scaleX * 0.52,
          c.y + bob + off.y * c.scaleY * 0.55,
          c.z + off.z * c.scaleZ * 0.52,
        );
        dummy.rotation.set(0, c.phase * 0.4, 0);
        dummy.scale.set(c.scaleX * s, c.scaleY * s, c.scaleZ * s);
        dummy.updateMatrix();
        cloudMesh.setMatrixAt(instanceIdx++, dummy.matrix);
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
  };

  syncClouds(0, 0);

  return {
    group,
    setTimeOfDay(preset: TimeOfDayPreset, newSunDir: THREE.Vector3): void {
      skyUniforms.uSunDir.value.copy(newSunDir).normalize();
      if (preset === 'day') {
        skyUniforms.uZenithColor.value.setHex(0x1f6fe2);
        skyUniforms.uMidColor.value.setHex(0x63bffc);
        skyUniforms.uHorizonColor.value.setHex(0xdcf6ff);
        skyUniforms.uSunColor.value.setHex(0xfff5cb);
        skyUniforms.uStarIntensity.value = 0;
        cloudMat.color.setHex(0xffffff);
        cloudMat.emissive.setHex(0xd9ecff);
      } else if (preset === 'sunset') {
        skyUniforms.uZenithColor.value.setHex(0x3a357d);
        skyUniforms.uMidColor.value.setHex(0xe87368);
        skyUniforms.uHorizonColor.value.setHex(0xffd28b);
        skyUniforms.uSunColor.value.setHex(0xffb563);
        skyUniforms.uStarIntensity.value = 0.25;
        cloudMat.color.setHex(0xffd6bc);
        cloudMat.emissive.setHex(0xff9466);
      } else {
        skyUniforms.uZenithColor.value.setHex(0x0b1334);
        skyUniforms.uMidColor.value.setHex(0x1d3b75);
        skyUniforms.uHorizonColor.value.setHex(0x5280b5);
        skyUniforms.uSunColor.value.setHex(0xd6ebff);
        skyUniforms.uStarIntensity.value = 1.0;
        cloudMat.color.setHex(0x7c97c7);
        cloudMat.emissive.setHex(0x284375);
      }
    },
    update(dt: number, elapsed: number, centerPos: THREE.Vector3): void {
      skyUniforms.uTime.value = elapsed;
      skyDome.position.set(centerPos.x, centerPos.y * 0.35, centerPos.z);
      syncClouds(dt, elapsed);
    },
    dispose(): void {
      skyGeo.dispose();
      skyMat.dispose();
      cloudPuffGeo.dispose();
      cloudMat.dispose();
    },
  };
}
