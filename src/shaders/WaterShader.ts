import * as THREE from 'three';
import type { TerrainQuery, TimeOfDayPreset } from '../core/Types';

export interface StylizedWaterSystem {
  readonly mesh: THREE.Mesh;
  setTimeOfDay(preset: TimeOfDayPreset, sunDir: THREE.Vector3, fogColor: THREE.Color): void;
  update(elapsed: number): void;
  dispose(): void;
}

export function createStylizedWater(
  terrain: TerrainQuery,
  sunDirection: THREE.Vector3,
  waterNoiseTex: THREE.Texture,
  waterNormalTex: THREE.Texture,
): StylizedWaterSystem {
  const size = terrain.worldSize;
  const segments = 128;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const depthArray = new Float32Array(posAttr.count);
  const waterY = terrain.waterLevel;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const groundY = terrain.getHeightAt(x, z);
    depthArray[i] = waterY - groundY;
  }

  geometry.setAttribute('aWaterDepth', new THREE.BufferAttribute(depthArray, 1));

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection.clone().normalize() },
    uNoiseTex: { value: waterNoiseTex },
    uNormalTex: { value: waterNormalTex },
    uShallowColor: { value: new THREE.Color(0x52efe6) },
    uDeepColor: { value: new THREE.Color(0x1368ba) },
    uSkyReflectZenith: { value: new THREE.Color(0x2878e6) },
    uSkyReflectHorizon: { value: new THREE.Color(0xd2f4ff) },
    uFoamColor: { value: new THREE.Color(0xf6fdff) },
    uFogColor: { value: new THREE.Color(0xc7ebff) },
    uFogDensity: { value: 0.0028 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aWaterDepth;
      uniform float uTime;
      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vViewDist;

      void main() {
        vDepth = aWaterDepth;
        vec3 pos = position;
        float wave = sin(pos.x * 0.35 + uTime * 1.8) * 0.045
                   + cos(pos.z * 0.42 - uTime * 1.45) * 0.04;
        pos.y += wave * clamp(aWaterDepth * 0.8, 0.0, 1.0);

        vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
        vWorldPos = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        vViewDist = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform sampler2D uNoiseTex;
      uniform sampler2D uNormalTex;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uSkyReflectZenith;
      uniform vec3 uSkyReflectHorizon;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      varying float vDepth;
      varying vec3 vWorldPos;
      varying float vViewDist;

      void main() {
        if (vDepth <= -0.05) {
          discard;
        }

        float depthFactor = clamp(vDepth / 1.4, 0.0, 1.0);
        vec3 waterCol = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depthFactor));

        vec2 uv1 = vWorldPos.xz * 0.048 + vec2(uTime * 0.032, uTime * 0.018);
        vec2 uv2 = vWorldPos.xz * 0.072 - vec2(uTime * 0.024, uTime * 0.029);
        vec3 nA = texture2D(uNoiseTex, uv1).rgb;
        vec3 nB = texture2D(uNoiseTex, uv2).rgb;

        vec3 tNormA = texture2D(uNormalTex, uv1 * 1.4).xyz * 2.0 - 1.0;
        vec3 tNormB = texture2D(uNormalTex, uv2 * 1.6).xyz * 2.0 - 1.0;
        vec3 rippleNormal = normalize(vec3(
          (tNormA.x + tNormB.x) * 0.24,
          1.0,
          (tNormA.y + tNormB.y) * 0.24
        ));

        // Dual caustics + subsurface turquoise scatter
        float caustic = smoothstep(0.55, 0.72, nA.r * nB.g * 1.68);
        waterCol = mix(waterCol, vec3(0.84, 0.98, 1.0), caustic * 0.4);

        // Fresnel sky & horizon reflection across water surface
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 reflectDir = reflect(-viewDir, rippleNormal);
        float skyMix = clamp(reflectDir.y, 0.0, 1.0);
        vec3 skyRefl = mix(uSkyReflectHorizon, uSkyReflectZenith, smoothstep(0.0, 0.65, skyMix));
        float fresnel = pow(1.0 - max(dot(rippleNormal, viewDir), 0.0), 3.4);
        waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.75, 0.0, 0.78));

        // Textured animated shoreline foam
        float shoreWave = sin(vDepth * 14.0 - uTime * 3.4 + nA.r * 3.2) * 0.5 + 0.5;
        float edgeFoam = smoothstep(0.36, 0.01, vDepth);
        float ringFoam = step(0.58, shoreWave) * smoothstep(0.75, 0.05, vDepth);
        float foamMask = clamp(max(edgeFoam, ringFoam * 0.75), 0.0, 1.0);
        waterCol = mix(waterCol, uFoamColor, foamMask);

        // Crisp sun/moon specular glint path
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(rippleNormal, halfVec), 0.0), 96.0);
        waterCol += vec3(1.25, 1.18, 0.98) * spec * 1.15;

        float alpha = mix(0.46, 0.88, clamp(vDepth * 1.6, 0.0, 1.0));
        alpha = max(alpha, foamMask * 0.94);
        alpha *= smoothstep(-0.04, 0.08, vDepth);

        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vViewDist * vViewDist);
        waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = waterY;
  mesh.renderOrder = 2;
  mesh.name = 'StylizedWater';

  return {
    mesh,
    setTimeOfDay(preset: TimeOfDayPreset, sunDir: THREE.Vector3, fogColor: THREE.Color): void {
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uFogColor.value.copy(fogColor);
      if (preset === 'day') {
        uniforms.uShallowColor.value.setHex(0x52efe6);
        uniforms.uDeepColor.value.setHex(0x1368ba);
        uniforms.uSkyReflectZenith.value.setHex(0x2878e6);
        uniforms.uSkyReflectHorizon.value.setHex(0xd2f4ff);
        uniforms.uFoamColor.value.setHex(0xf6fdff);
      } else if (preset === 'sunset') {
        uniforms.uShallowColor.value.setHex(0xffb48f);
        uniforms.uDeepColor.value.setHex(0x3a4f99);
        uniforms.uSkyReflectZenith.value.setHex(0x453b8a);
        uniforms.uSkyReflectHorizon.value.setHex(0xffbe7d);
        uniforms.uFoamColor.value.setHex(0xffe6cc);
      } else {
        uniforms.uShallowColor.value.setHex(0x389bb8);
        uniforms.uDeepColor.value.setHex(0x0c2754);
        uniforms.uSkyReflectZenith.value.setHex(0x0c153a);
        uniforms.uSkyReflectHorizon.value.setHex(0x3a629e);
        uniforms.uFoamColor.value.setHex(0xb8dcff);
      }
    },
    update(elapsed: number): void {
      uniforms.uTime.value = elapsed;
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
