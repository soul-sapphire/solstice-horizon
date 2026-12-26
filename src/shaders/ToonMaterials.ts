import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';

export interface ToonMaterialOptions {
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  vertexColors?: boolean;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  gradientSteps?: readonly number[];
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  bumpMap?: THREE.Texture | null;
  bumpScale?: number;
  rimColor?: THREE.ColorRepresentation;
  rimStrength?: number;
  rimPower?: number;
}

export interface StylizedPBROptions {
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  vertexColors?: boolean;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
  alphaTest?: number;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  map?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  normalScale?: number;
  roughnessMap?: THREE.Texture | null;
}

export function createAnimeToonMaterial(
  assets: AssetLoader,
  options: ToonMaterialOptions = {},
): THREE.MeshToonMaterial {
  const gradientMap = assets.getToonGradientTexture(
    options.gradientSteps ?? [78, 174, 255],
  );

  const material = new THREE.MeshToonMaterial({
    color: options.color ?? 0xffffff,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
    gradientMap,
    vertexColors: options.vertexColors ?? false,
    side: options.side ?? THREE.FrontSide,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    map: options.map ?? null,
    normalMap: options.normalMap ?? null,
    normalScale: new THREE.Vector2(
      options.normalScale ?? 0.85,
      options.normalScale ?? 0.85,
    ),
    bumpMap: options.bumpMap ?? null,
    bumpScale: options.bumpScale ?? 0.04,
  });

  const rimStrength = options.rimStrength ?? 0;
  if (rimStrength > 0) {
    const rimColor = new THREE.Color(options.rimColor ?? 0xb8e6ff);
    const rimPower = options.rimPower ?? 3.2;

    material.customProgramCacheKey = () =>
      `anime-toon-rim-${rimColor.getHexString()}-${rimStrength.toFixed(2)}`;

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: rimColor };
      shader.uniforms.uRimStrength = { value: rimStrength };
      shader.uniforms.uRimPower = { value: rimPower };

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uRimColor;
          uniform float uRimStrength;
          uniform float uRimPower;
          `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          float rimDot = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          float rimBand = smoothstep(0.45, 0.85, pow(rimDot, uRimPower));
          outgoingLight += uRimColor * rimBand * uRimStrength;
          #include <opaque_fragment>
          `,
        );
    };
  }

  return material;
}

export function createStylizedPBRMaterial(
  options: StylizedPBROptions = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: options.color ?? 0xffffff,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
    vertexColors: options.vertexColors ?? false,
    side: options.side ?? THREE.FrontSide,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    alphaTest: options.alphaTest ?? 0,
    roughness: options.roughness ?? 0.78,
    metalness: options.metalness ?? 0.06,
    envMapIntensity: options.envMapIntensity ?? 1.05,
    map: options.map ?? null,
    normalMap: options.normalMap ?? null,
    normalScale: new THREE.Vector2(
      options.normalScale ?? 1.0,
      options.normalScale ?? 1.0,
    ),
    roughnessMap: options.roughnessMap ?? null,
  });
}

export function createInvertedHullOutlineMaterial(
  color: THREE.ColorRepresentation = 0x1d1a2f,
  thickness = 0.022,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uThickness: { value: thickness },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mvPosition.z);
        float scaledThickness = uThickness * clamp(dist * 0.16, 0.65, 2.2);
        vec3 safeNormal = length(normal) > 0.0001 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 extruded = position + safeNormal * scaledThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
}

export function attachAnimeOutline(
  mesh: THREE.Mesh,
  thickness = 0.02,
  color: THREE.ColorRepresentation = 0x1f1a2e,
): THREE.Mesh {
  const outlineMat = createInvertedHullOutlineMaterial(color, thickness);
  const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
  outlineMesh.name = `${mesh.name || 'mesh'}_outline`;
  outlineMesh.castShadow = false;
  outlineMesh.receiveShadow = false;
  outlineMesh.raycast = () => undefined;
  mesh.add(outlineMesh);
  return outlineMesh;
}
