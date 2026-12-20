// Flowing "water" dots that run downhill to visualise slope.
import * as THREE from 'three';
import { clamp } from '../core';
import { S } from '../game/state';
import { VH, scene } from './engine';

// ---------- flowing water dots (slope visualisation) ----------
export const DOTS = 2600;
export const dotGeo = new THREE.BufferGeometry();
export const dotPos = new Float32Array(DOTS * 3), dotCol = new Float32Array(DOTS * 3), dotAge = new Float32Array(DOTS), dotLife = new Float32Array(DOTS);
dotGeo.setAttribute('position', new THREE.BufferAttribute(dotPos, 3)); dotGeo.setAttribute('color', new THREE.BufferAttribute(dotCol, 3));
export const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
export const dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ size: 0.075, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
dots.frustumCulled = false; dots.renderOrder = 4; dots.visible = false; scene.add(dots);
export let gradCache = null;
export function buildGradCache(T) {
  const B = Math.ceil(T.bound + 1), cs = 0.25, n = Math.ceil(2 * B / cs) + 1, gx = new Float32Array(n * n), gz = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const g = T.grad(-B + i * cs, -B + j * cs); gx[j * n + i] = g[0]; gz[j * n + i] = g[1]; }
  gradCache = { B, cs, n, gx, gz, sample(x, z) { const fx = clamp((x + B) / cs, 0, n - 1.001), fz = clamp((z + B) / cs, 0, n - 1.001), i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * n + i; const l = (A) => (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz; return [l(gx), l(gz)]; } };
}
export function spawnDot(i, T) {
  for (let k = 0; k < 30; k++) { const x = (Math.random() * 2 - 1) * T.bound, z = (Math.random() * 2 - 1) * T.bound; if (T.edge(x, z) < -0.2) { dotPos[i * 3] = x; dotPos[i * 3 + 2] = z; dotPos[i * 3 + 1] = VH(T, x, z) + 0.012; break; } }
  dotAge[i] = 0; dotLife[i] = 1.5 + Math.random() * 3;
}
export const tmpCol = new THREE.Color();
export function updateDots(dt) {
  if (!dots.visible || !S.T || !gradCache) return;
  const T = S.T;
  for (let i = 0; i < DOTS; i++) {
    dotAge[i] += dt;
    let x = dotPos[i * 3], z = dotPos[i * 3 + 2];
    if (dotAge[i] > dotLife[i]) { spawnDot(i, T); continue; }
    const g = gradCache.sample(x, z), s = Math.hypot(g[0], g[1]);
    const sp = 0.06 + s * 9; if (s > 1e-5) { x -= g[0] / s * sp * dt; z -= g[1] / s * sp * dt; }
    if (T.edge(x, z) > 0) { spawnDot(i, T); continue; }
    dotPos[i * 3] = x; dotPos[i * 3 + 2] = z; dotPos[i * 3 + 1] = VH(T, x, z) + 0.012;
    const pct = s * 100, f = Math.min(1, dotAge[i] / 0.4, (dotLife[i] - dotAge[i]) / 0.6);
    tmpCol.setHSL(clamp(0.6 - pct * 0.15, 0, 0.6), 0.9, 0.6);
    dotCol[i * 3] = tmpCol.r * f; dotCol[i * 3 + 1] = tmpCol.g * f; dotCol[i * 3 + 2] = tmpCol.b * f;
  }
  dotGeo.attributes.position.needsUpdate = true; dotGeo.attributes.color.needsUpdate = true;
}
dots.material.blending = THREE.AdditiveBlending;
