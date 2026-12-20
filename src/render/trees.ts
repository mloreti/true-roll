// Instanced background trees.
import * as THREE from 'three';
import { mulberry32 } from '../core';
import { VH, scene } from './engine';

// ---------- trees ----------
export const trees = (() => {
  const r = mulberry32(5), N = 150, P = 70;
  const blob = new THREE.IcosahedronGeometry(1, 2); // 180 faces: trees sit 58–168 m away
  { const p = blob.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const s = 1 + 0.13 * Math.sin(5 * x + 1) * Math.sin(4 * y + 2) * Math.sin(6 * z) + 0.07 * Math.sin(11 * x + 13 * z); p.setXYZ(i, x * s, y * s, z * s); } blob.computeVertexNormals(); }
  const trunkG = new THREE.CylinderGeometry(0.16, 0.3, 1, 7); trunkG.translate(0, 0.5, 0);
  const coneG = new THREE.ConeGeometry(1, 1, 9); coneG.translate(0, 0.5, 0);
  const leafM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const barkM = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
  const canopy = new THREE.InstancedMesh(blob, leafM, N * 3), trunks = new THREE.InstancedMesh(trunkG, barkM, N + P), pines = new THREE.InstancedMesh(coneG, leafM, P);
  const specs = [];
  for (let i = 0; i < N + P; i++) {
    const a = r() * Math.PI * 2, d = 58 + r() * 110;
    specs.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, h: 4 + r() * 6, s: 2.6 + r() * 2.6, pine: i >= N, rot: r() * 6.28, c: r() });
  }
  const col = new THREE.Color();
  function place(T) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    let ci = 0, pi = 0;
    specs.forEach((s, i) => {
      const y = VH(T, s.x, s.z) - 0.2;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
      trunks.setMatrixAt(i, m.compose(p.set(s.x, y, s.z), q, sc.set(1, s.pine ? s.h * 0.5 : s.h, 1)));
      if (s.pine) {
        pines.setMatrixAt(pi, m.compose(p.set(s.x, y + s.h * 0.35, s.z), q, sc.set(s.s * 0.75, s.h * 2.3, s.s * 0.75)));
        pines.setColorAt(pi, col.setHSL(0.36 + s.c * 0.04, 0.5, 0.05 + s.c * 0.03)); pi++;
      } else {
        for (let k = 0; k < 3; k++) {
          const ox = (k - 1) * s.s * 0.55, oy = s.h + s.s * (0.55 + (k === 1 ? 0.45 : 0)), oz = (k === 1 ? 0 : (k - 1) * 0.4);
          canopy.setMatrixAt(ci, m.compose(p.set(s.x + ox * Math.cos(s.rot), y + oy, s.z + ox * Math.sin(s.rot) + oz), q, sc.set(s.s * (k === 1 ? 1.1 : 0.8), s.s * (k === 1 ? 1.0 : 0.75), s.s * (k === 1 ? 1.05 : 0.8))));
          canopy.setColorAt(ci, col.setHSL(0.25 + s.c * 0.06, 0.55, 0.06 + s.c * 0.04 + k * 0.008)); ci++;
        }
      }
    });
    for (const im of [canopy, trunks, pines]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  }
  scene.add(canopy, trunks, pines);
  return { place };
})();
