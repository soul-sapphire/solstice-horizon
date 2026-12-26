import * as THREE from 'three';

export interface ProceduralTextureSet {
  readonly grassAlbedo: THREE.CanvasTexture;
  readonly grassNormal: THREE.CanvasTexture;
  readonly rockAlbedo: THREE.CanvasTexture;
  readonly rockNormal: THREE.CanvasTexture;
  readonly rockRoughness: THREE.CanvasTexture;
  readonly pathAlbedo: THREE.CanvasTexture;
  readonly pathNormal: THREE.CanvasTexture;
  readonly barkAlbedo: THREE.CanvasTexture;
  readonly barkNormal: THREE.CanvasTexture;
  readonly leafClusterMap: THREE.CanvasTexture;
  readonly fabricAlbedo: THREE.CanvasTexture;
  readonly fabricNormal: THREE.CanvasTexture;
  readonly runeStoneAlbedo: THREE.CanvasTexture;
  readonly runeStoneNormal: THREE.CanvasTexture;
  readonly waterNoise: THREE.CanvasTexture;
  readonly waterNormal: THREE.CanvasTexture;
  readonly petalAlpha: THREE.CanvasTexture;
  dispose(): void;
}

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function makeTileableTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX: number,
  repeatY: number,
  srgb = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale heightfield canvas into a tileable tangent-space normal map.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const dstCtx = outCanvas.getContext('2d');

  if (srcCtx && dstCtx) {
    const src = srcCtx.getImageData(0, 0, w, h).data;
    const dst = dstCtx.createImageData(w, h);

    const sampleH = (x: number, y: number): number => {
      const wx = ((x % w) + w) % w;
      const wy = ((y % h) + h) % h;
      return src[(wy * w + wx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const hL = sampleH(x - 1, y);
        const hR = sampleH(x + 1, y);
        const hD = sampleH(x, y - 1);
        const hU = sampleH(x, y + 1);

        const nx = (hL - hR) * strength;
        const ny = (hD - hU) * strength;
        const nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);

        const idx = (y * w + x) * 4;
        dst.data[idx + 0] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
        dst.data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
        dst.data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
        dst.data[idx + 3] = 255;
      }
    }
    dstCtx.putImageData(dst, 0, 0);
  }

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeHeightCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, size);
  return c;
}

export function createProceduralTextureSet(): ProceduralTextureSet {
  // 1. 512px Lush Meadow Grass (Albedo + Tangent Normal)
  const grassAlbedo = makeTileableTexture(512, (ctx, size) => {
    ctx.fillStyle = '#7fc258';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1600; i++) {
      const x = hash2(i, 1, 11) * size;
      const y = hash2(i, 2, 17) * size;
      const w = 5 + hash2(i, 3, 23) * 18;
      const h = 12 + hash2(i, 4, 31) * 24;
      const tone = hash2(i, 5, 41);
      ctx.fillStyle =
        tone < 0.25
          ? 'rgba(78, 108, 52, 0.28)' // rich soil undertone
          : tone < 0.55
            ? 'rgba(64, 148, 60, 0.34)'
            : tone < 0.85
              ? 'rgba(164, 224, 96, 0.3)'
              : 'rgba(116, 192, 78, 0.34)';

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.ellipse(x + ox, y + oy, w * 0.5, h * 0.5, tone * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.lineWidth = 2;
    for (let i = 0; i < 1100; i++) {
      const x = hash2(i, 7, 53) * size;
      const y = hash2(i, 8, 59) * size;
      const len = 8 + hash2(i, 9, 61) * 14;
      const lean = (hash2(i, 10, 67) - 0.5) * 9;
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(208, 248, 134, 0.36)' : 'rgba(46, 112, 48, 0.32)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + lean * 0.5, y - len * 0.5, x + lean, y - len);
      ctx.stroke();
    }
  }, 1, 1, true);

  const grassHeightCanvas = makeHeightCanvas(512, (ctx, size) => {
    ctx.fillStyle = '#787878';
    ctx.fillRect(0, 0, size, size);
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 1400; i++) {
      const x = hash2(i, 7, 53) * size;
      const y = hash2(i, 8, 59) * size;
      const len = 8 + hash2(i, 9, 61) * 14;
      const lean = (hash2(i, 10, 67) - 0.5) * 8;
      const v = Math.floor(140 + hash2(i, 11, 71) * 110);
      ctx.strokeStyle = `rgb(${v},${v},${v})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + lean, y - len);
      ctx.stroke();
    }
  });
  const grassNormal = heightCanvasToNormalTexture(grassHeightCanvas, 2.2, 1, 1);

  // 2. 512px Geological Cliff Rock Strata (Albedo + Normal + Roughness)
  const rockAlbedo = makeTileableTexture(512, (ctx, size) => {
    ctx.fillStyle = '#6f7990';
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 24) {
      const shade = 92 + Math.floor(hash2(y, 3, 71) * 46);
      ctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 24})`;
      ctx.fillRect(0, y, size, 21);
      ctx.fillStyle = 'rgba(34, 40, 56, 0.52)';
      ctx.fillRect(0, y + 20, size, 4);
    }

    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 1, 83) * size;
      const y = hash2(i, 2, 89) * size;
      const rx = 10 + hash2(i, 3, 97) * 34;
      const ry = 5 + hash2(i, 4, 101) * 14;
      ctx.fillStyle =
        i % 3 === 0
          ? 'rgba(218, 228, 245, 0.18)'
          : i % 3 === 1
            ? 'rgba(38, 44, 60, 0.28)'
            : 'rgba(92, 130, 82, 0.14)';
      ctx.fillRect(x, y, rx, ry);
    }
  }, 2, 2, true);

  const rockHeightCanvas = makeHeightCanvas(512, (ctx, size) => {
    ctx.fillStyle = '#828282';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 24) {
      ctx.fillStyle = '#b6b6b6';
      ctx.fillRect(0, y, size, 18);
      ctx.fillStyle = '#2c2c2c';
      ctx.fillRect(0, y + 19, size, 5);
    }
    for (let i = 0; i < 900; i++) {
      const x = hash2(i, 1, 103) * size;
      const y = hash2(i, 2, 107) * size;
      const v = Math.floor(70 + hash2(i, 3, 109) * 140);
      ctx.fillStyle = `rgba(${v},${v},${v},0.48)`;
      ctx.fillRect(x, y, 14, 7);
    }
  });
  const rockNormal = heightCanvasToNormalTexture(rockHeightCanvas, 3.6, 2, 2);

  const rockRoughness = makeTileableTexture(256, (ctx, size) => {
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 400; i++) {
      const x = hash2(i, 1, 113) * size;
      const y = hash2(i, 2, 127) * size;
      const v = Math.floor(145 + hash2(i, 3, 131) * 95);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 16, 10);
    }
  }, 2, 2, false);

  // 3. 512px Weathered Cobblestone & Soil Trail (Albedo + Normal)
  const pathAlbedo = makeTileableTexture(512, (ctx, size) => {
    ctx.fillStyle = '#b89e72';
    ctx.fillRect(0, 0, size, size);

    for (let row = 0; row < 12; row++) {
      const rowY = row * (size / 12);
      const offset = (row % 2) * (size / 24);
      for (let col = -1; col < 13; col++) {
        const cx = col * (size / 12) + offset + (hash2(col, row, 131) - 0.5) * 8;
        const cy = rowY + size / 24 + (hash2(row, col, 137) - 0.5) * 7;
        const rw = 16 + hash2(col, row, 139) * 6;
        const rh = 13 + hash2(col, row, 149) * 5;
        const tone = 175 + Math.floor(hash2(col, row, 151) * 48);
        ctx.fillStyle = `rgb(${tone}, ${tone - 14}, ${tone - 36})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rh, hash2(col, row, 157) * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(92, 74, 48, 0.52)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }, 1, 1, true);

  const pathHeightCanvas = makeHeightCanvas(512, (ctx, size) => {
    ctx.fillStyle = '#404040';
    ctx.fillRect(0, 0, size, size);
    for (let row = 0; row < 12; row++) {
      const rowY = row * (size / 12);
      const offset = (row % 2) * (size / 24);
      for (let col = -1; col < 13; col++) {
        const cx = col * (size / 12) + offset + (hash2(col, row, 131) - 0.5) * 8;
        const cy = rowY + size / 24 + (hash2(row, col, 137) - 0.5) * 7;
        const rw = 15 + hash2(col, row, 139) * 6;
        const rh = 12 + hash2(col, row, 149) * 5;
        const v = Math.floor(175 + hash2(col, row, 151) * 65);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rh, hash2(col, row, 157) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  const pathNormal = heightCanvasToNormalTexture(pathHeightCanvas, 3.0, 1, 1);

  // 4. Tree Bark (Albedo + Normal)
  const barkAlbedo = makeTileableTexture(256, (ctx, size) => {
    ctx.fillStyle = '#6b4730';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 5) {
      const tone = hash2(x, 1, 163);
      ctx.fillStyle =
        tone < 0.35
          ? 'rgba(42, 26, 16, 0.58)'
          : tone > 0.72
            ? 'rgba(148, 102, 72, 0.46)'
            : 'rgba(92, 60, 40, 0.38)';
      ctx.fillRect(x, 0, 4, size);
    }
    for (let i = 0; i < 120; i++) {
      const x = hash2(i, 2, 167) * size;
      const y = hash2(i, 3, 173) * size;
      ctx.fillStyle = 'rgba(62, 128, 58, 0.24)';
      ctx.fillRect(x, y, 12, 20);
    }
  }, 2, 3, true);

  const barkHeightCanvas = makeHeightCanvas(256, (ctx, size) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 6) {
      const v = Math.floor(45 + hash2(x, 7, 179) * 170);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 4, size);
    }
  });
  const barkNormal = heightCanvasToNormalTexture(barkHeightCanvas, 3.2, 2, 3);

  // 5. Painted Leaf Cluster Alpha Card for Organic Branching Trees
  const leafClusterMap = makeTileableTexture(256, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    for (let i = 0; i < 42; i++) {
      const angle = hash2(i, 1, 211) * Math.PI * 2;
      const dist = (0.1 + hash2(i, 2, 223) * 0.65) * (size * 0.38);
      const cx = size * 0.5 + Math.cos(angle) * dist;
      const cy = size * 0.5 + Math.sin(angle) * dist;
      const rx = 20 + hash2(i, 3, 227) * 18;
      const ry = 13 + hash2(i, 4, 229) * 12;
      const shade = 195 + Math.floor(hash2(i, 5, 233) * 60);
      ctx.fillStyle = `rgb(${shade}, ${Math.min(255, shade + 12)}, ${shade - 10})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, angle + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1, true);
  leafClusterMap.wrapS = THREE.ClampToEdgeWrapping;
  leafClusterMap.wrapT = THREE.ClampToEdgeWrapping;

  // 6. Character Woven Silk/Brocade Fabric (Albedo + Normal)
  const fabricAlbedo = makeTileableTexture(256, (ctx, size) => {
    ctx.fillStyle = '#f4f4f8';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(200,205,220,0.18)';
      ctx.fillRect(0, y, size, 2);
    }
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.25)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x + 16, y + 4);
        ctx.lineTo(x + 28, y + 16);
        ctx.lineTo(x + 16, y + 28);
        ctx.lineTo(x + 4, y + 16);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }, 2, 2, true);

  const fabricHeightCanvas = makeHeightCanvas(256, (ctx, size) => {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? '#9c9c9c' : '#646464';
      ctx.fillRect(0, y, size, 2);
    }
  });
  const fabricNormal = heightCanvasToNormalTexture(fabricHeightCanvas, 1.5, 2, 2);

  // 7. Ancient Carved Granite & Rune Stone (Albedo + Normal)
  const runeStoneAlbedo = makeTileableTexture(256, (ctx, size) => {
    ctx.fillStyle = '#c8d0e0';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 320; i++) {
      const x = hash2(i, 1, 241) * size;
      const y = hash2(i, 2, 251) * size;
      const v = Math.floor(175 + hash2(i, 3, 257) * 55);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 12},0.35)`;
      ctx.fillRect(x, y, 8, 8);
    }
    for (let y = 0; y < size; y += 64) {
      ctx.strokeStyle = 'rgba(64, 74, 98, 0.56)';
      ctx.lineWidth = 3;
      ctx.strokeRect(2, y + 2, size - 4, 60);
      for (let x = 16; x < size; x += 32) {
        ctx.strokeStyle = 'rgba(92, 185, 200, 0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y + 18, 16, 26);
      }
    }
  }, 1, 2, true);

  const runeHeightCanvas = makeHeightCanvas(256, (ctx, size) => {
    ctx.fillStyle = '#9a9a9a';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 64) {
      ctx.strokeStyle = '#303030';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, y + 2, size - 4, 60);
      for (let x = 16; x < size; x += 32) {
        ctx.strokeStyle = '#484848';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y + 18, 16, 26);
      }
    }
  });
  const runeStoneNormal = heightCanvasToNormalTexture(runeHeightCanvas, 3.0, 1, 2);

  // 8. Water Caustic Noise + Water Tangent Normal Map
  const waterNoiseCanvas = makeHeightCanvas(256, (ctx, size) => {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const w1 = Math.sin(u * 3 + Math.cos(v * 2)) * 0.5 + 0.5;
        const w2 = Math.cos(v * 4 - Math.sin(u * 3)) * 0.5 + 0.5;
        const w3 = Math.sin((u + v) * 5) * 0.5 + 0.5;
        const val = Math.floor((w1 * 0.45 + w2 * 0.35 + w3 * 0.2) * 255);
        const idx = (y * size + x) * 4;
        img.data[idx + 0] = val;
        img.data[idx + 1] = Math.floor(w2 * 255);
        img.data[idx + 2] = 255;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
  const waterNoise = new THREE.CanvasTexture(waterNoiseCanvas);
  waterNoise.wrapS = THREE.RepeatWrapping;
  waterNoise.wrapT = THREE.RepeatWrapping;
  waterNoise.needsUpdate = true;

  const waterNormal = heightCanvasToNormalTexture(waterNoiseCanvas, 2.5, 1, 1);

  // 9. Blossom Petal Sprite
  const petalAlpha = makeTileableTexture(64, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.65, 'rgba(255, 225, 240, 0.92)');
    grad.addColorStop(1, 'rgba(255, 200, 225, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(32, 32, 26, 15, 0.45, 0, Math.PI * 2);
    ctx.fill();
  }, 1, 1, true);
  petalAlpha.wrapS = THREE.ClampToEdgeWrapping;
  petalAlpha.wrapT = THREE.ClampToEdgeWrapping;

  return {
    grassAlbedo,
    grassNormal,
    rockAlbedo,
    rockNormal,
    rockRoughness,
    pathAlbedo,
    pathNormal,
    barkAlbedo,
    barkNormal,
    leafClusterMap,
    fabricAlbedo,
    fabricNormal,
    runeStoneAlbedo,
    runeStoneNormal,
    waterNoise,
    waterNormal,
    petalAlpha,
    dispose() {
      grassAlbedo.dispose();
      grassNormal.dispose();
      rockAlbedo.dispose();
      rockNormal.dispose();
      rockRoughness.dispose();
      pathAlbedo.dispose();
      pathNormal.dispose();
      barkAlbedo.dispose();
      barkNormal.dispose();
      leafClusterMap.dispose();
      fabricAlbedo.dispose();
      fabricNormal.dispose();
      runeStoneAlbedo.dispose();
      runeStoneNormal.dispose();
      waterNoise.dispose();
      waterNormal.dispose();
      petalAlpha.dispose();
    },
  };
}
