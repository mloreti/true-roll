// Procedural textures (fallbacks when photo textures are not present).
import * as THREE from 'three';
import { clamp, mulberry32 } from '../core';
import { maxAniso } from './engine';
// ---------- procedural photographic-ish textures ----------
export function periodicNoise(n, cells, octaves, seed) {
  const r = mulberry32(seed), out = new Float32Array(n * n);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cells << o, grid = new Float32Array(c * c); for (let i = 0; i < grid.length; i++) grid[i] = r();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n * c, fy = y / n * c, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = grid[(iy % c) * c + ix % c], b = grid[(iy % c) * c + (ix + 1) % c], cc = grid[((iy + 1) % c) * c + ix % c], d = grid[((iy + 1) % c) * c + (ix + 1) % c];
      out[y * n + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (cc * (1 - sx) + d * sx) * sy);
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
export function texFromGray(arr, n, srgb) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); const img = g.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = clamp(arr[i] * 255, 0, 255); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function grassDetail(n, seed) { // fine blade texture (grayscale), tileable
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); const r = mulberry32(seed);
  g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, n, n);
  const N = n * n / 5;
  for (let i = 0; i < N; i++) {
    const x = r() * n, y = r() * n, l = 1.2 + r() * 3.2, a = r() * Math.PI * 2, v = Math.floor(70 + r() * 120);
    g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 0.6 + r() * 0.9;
    const ex = Math.cos(a) * l, ey = Math.sin(a) * l;
    for (const ox of [0, x > n - 5 ? -n : x < 5 ? n : null]) for (const oy of [0, y > n - 5 ? -n : y < 5 ? n : null]) {
      if (ox === null || oy === null) continue; g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + ex, y + oy + ey); g.stroke();
    }
  }
  const data = g.getImageData(0, 0, n, n).data, gray = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) gray[i] = data[i * 4] / 255;
  return gray;
}
export function normalFromGray(gray, n, strength) {
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); const img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const hL = gray[y * n + (x - 1 + n) % n], hR = gray[y * n + (x + 1) % n], hU = gray[((y - 1 + n) % n) * n + x], hD = gray[((y + 1) % n) * n + x];
    let nx = (hL - hR) * strength, ny = (hU - hD) * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * n + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso; return t;
}
export const detailGray = grassDetail(512, 7);
export const TEX = {
  detail: texFromGray(detailGray, 512, false),
  noise: texFromGray(periodicNoise(256, 4, 5, 99), 256, false),
  normal: normalFromGray(detailGray, 512, 2.2),
};
