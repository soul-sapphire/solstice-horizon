import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * GTAOPass wrapper that excludes sky dome, translucent water, VFX, and dense
 * grass blades from the AO normal/depth pass so contact shadows stay razor
 * sharp on terrain, architecture, trees, rocks, and characters at 60 FPS.
 */
export class SkySafeGTAOPass extends GTAOPass {
  private excludedObjects: THREE.Object3D[] = [];

  setExcludedObjects(objects: THREE.Object3D[]): void {
    this.excludedObjects = objects;
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
    deltaTime?: number,
    maskActive?: boolean,
  ): void {
    const prevVisibility: boolean[] = [];
    for (let i = 0; i < this.excludedObjects.length; i++) {
      prevVisibility.push(this.excludedObjects[i].visible);
      this.excludedObjects[i].visible = false;
    }

    try {
      (
        GTAOPass.prototype.render as (
          r: THREE.WebGLRenderer,
          w: THREE.WebGLRenderTarget,
          rd: THREE.WebGLRenderTarget,
          dt?: number,
          ma?: boolean,
        ) => void
      ).call(this, renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    } finally {
      for (let i = 0; i < this.excludedObjects.length; i++) {
        this.excludedObjects[i].visible = prevVisibility[i];
      }
    }
  }
}

export const SunShaftsGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.75) },
    uSunVisible: { value: 1.0 },
    uSunColor: { value: new THREE.Color(0xffe4ad) },
    uShaftStrength: { value: 0.24 },
    uVignette: { value: 0.22 },
    uSaturation: { value: 1.14 },
    uContrast: { value: 1.06 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisible;
    uniform vec3 uSunColor;
    uniform float uShaftStrength;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      // Radial atmospheric sun shafts & golden horizon glow when facing sun
      if (uSunVisible > 0.01 && uShaftStrength > 0.001) {
        vec2 delta = (vUv - uSunScreenPos) * 0.065;
        vec2 sampleUv = vUv;
        float accum = 0.0;
        float weight = 1.0;

        for (int i = 0; i < 10; i++) {
          sampleUv -= delta;
          vec3 s = texture2D(tDiffuse, clamp(sampleUv, 0.002, 0.998)).rgb;
          float bright = smoothstep(0.76, 1.25, dot(s, vec3(0.333)));
          accum += bright * weight;
          weight *= 0.86;
        }

        float sunDist = length(vUv - uSunScreenPos);
        float radialMask = smoothstep(0.95, 0.05, sunDist);
        col += uSunColor * (accum / 10.0) * radialMask * uSunVisible * uShaftStrength;
      }

      // Filmic saturation & gentle S-curve contrast
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));

      vec2 centered = vUv - 0.5;
      float vig = smoothstep(0.48, 0.94, length(centered));
      col *= 1.0 - vig * uVignette;

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

export function createSunShaftsGradePass(): ShaderPass {
  return new ShaderPass(SunShaftsGradeShader);
}
