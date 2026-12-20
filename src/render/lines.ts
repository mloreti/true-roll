// Ribbon lines drawn on the green (aim line, trails, drawn read, ideal line).
import * as THREE from 'three';
import { R_BALL } from '../core';
import { S } from '../game/state';
import { VH, camera, scene } from './engine';
import { TOUCH } from '../device';

// ---------- path ribbons ----------
// Ribbons keep a minimum on-screen width: seen from far away (overhead, small phone screens) a 1 cm line would
// shrink below a pixel, so the vertex shader widens it to MIN_PX.
const MIN_PX = TOUCH ? 3 : 2.2;
const uPxK = { value: 1 }; // world metres per CSS pixel, per metre of distance from the camera
const sizePx = () => { uPxK.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / innerHeight; };
sizePx(); addEventListener('resize', sizePx);
function ribbonMaterial(color, opacity: number, width: number) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uPxK = uPxK; sh.uniforms.uW = { value: width };
    sh.vertexShader = 'attribute vec3 perp;\nuniform float uPxK;\nuniform float uW;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float camD = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition);
      transformed += perp * max(0.0, ${MIN_PX.toFixed(2)} * uPxK * camD - uW) * 0.5;`);
  };
  return m;
}
export function ribbon(pts3, width, color, opacity = 0.95) {
  const n = pts3.length; if (n < 2) return null;
  const pos = new Float32Array(n * 2 * 3), perp = new Float32Array(n * 2 * 3), idx = [];
  for (let i = 0; i < n; i++) {
    const a = pts3[Math.max(0, i - 1)], b = pts3[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[2] - a[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    const px = -tz * width / 2, pz = tx * width / 2, p = pts3[i];
    pos.set([p[0] + px, p[1], p[2] + pz, p[0] - px, p[1], p[2] - pz], i * 6);
    perp.set([-tz, 0, tx, tz, 0, -tx], i * 6);
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('perp', new THREE.BufferAttribute(perp, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, ribbonMaterial(color, opacity, width));
  m.renderOrder = 2; return m;
}
export const lines: Record<string, THREE.Mesh | null> = {};
export function setLine(key, mesh) { if (lines[key]) { scene.remove(lines[key]); lines[key].geometry.dispose(); (lines[key].material as THREE.Material).dispose(); } lines[key] = mesh; if (mesh) scene.add(mesh); }
export function clearLines(...keys) { for (const k of (keys.length ? keys : Object.keys(lines))) setLine(k, null); }
export const lift = 0.004;
export function surf2(T, P) { return P.map(p => [p[0], VH(T, p[0], p[1]) + lift, p[1]]); }
export function simPath3(T, path) { return path.map(p => [p[1], VH(T, p[1], p[3]) + Math.min(0, p[2] - R_BALL - T.h(p[1], p[3])) + lift, p[3]]); }
// ribbons that remember how to rebuild themselves (for relief changes)
export function ribSurf(P, w, c, o) { const m = ribbon(surf2(S.T, P), w, c, o); if (m) m.userData.re = () => ribSurf(P, w, c, o); return m; }
export function ribSim(path, w, c, o) { const m = ribbon(simPath3(S.T, path), w, c, o); if (m) m.userData.re = () => ribSim(path, w, c, o); return m; }
