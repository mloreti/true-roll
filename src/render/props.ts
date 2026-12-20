// Ball, cup, flagstick, putter and aim marker.
import * as THREE from 'three';
import { CUP_DEPTH, R_BALL, R_HOLE } from '../core';
import { S } from '../game/state';
import { VH, maxAniso, scene } from './engine';
import { U } from './terrainMesh';

// ---------- ball ----------
export function dimpleNormalMap() {
  const W = 512, Hh = 256, c = document.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d'); const img = g.createImageData(W, Hh);
  const rows = 22, rad = 0.42;
  for (let y = 0; y < Hh; y++) {
    const lat = (y + 0.5) / Hh * rows, ri = Math.floor(lat), fy = lat - ri - 0.5;
    const latAng = ((ri + 0.5) / rows - 0.5) * Math.PI, cols = Math.max(6, Math.round(2 * rows * Math.cos(latAng)));
    for (let x = 0; x < W; x++) {
      const lon = (x + 0.5) / W * cols + (ri % 2) * 0.5, fx = lon - Math.floor(lon) - 0.5;
      const sx = fx * (cols / (2 * rows)) / Math.max(Math.cos(latAng), 0.25) * Math.cos(latAng) * 2, d = Math.hypot(sx, fy);
      let nx = 0, ny = 0; if (d < rad) { const k = 1.6 * (1 - d / rad); nx = -sx / (d + 1e-6) * k * (d / rad); ny = -fy / (d + 1e-6) * k * (d / rad); }
      const l = Math.hypot(nx, ny, 1), i = (y * W + x) * 4;
      img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = maxAniso; return t;
}
export const ball = new THREE.Mesh(new THREE.SphereGeometry(R_BALL, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18, normalMap: dimpleNormalMap(), normalScale: new THREE.Vector2(0.9, 0.9) }));
ball.castShadow = true; scene.add(ball);
export const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
export const blob = new THREE.Mesh(new THREE.PlaneGeometry(R_BALL * 3.2, R_BALL * 3.2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
blob.rotation.x = -Math.PI / 2; scene.add(blob);

// ---------- cup + flagstick ----------
export const cupGroup = new THREE.Group(); scene.add(cupGroup);
export const cupTex = (() => {
  const c = document.createElement('canvas'); c.width = 8; c.height = 128; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#4b3a28'); gr.addColorStop(0.24, '#3a2c1d'); gr.addColorStop(0.25, '#d9d9d4'); gr.addColorStop(1, '#5f5f5a');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
export const cupMat = new THREE.MeshStandardMaterial({ map: cupTex, side: THREE.BackSide, roughness: 0.9 });
export const cupBottom = new THREE.Mesh(new THREE.CircleGeometry(R_HOLE, 40), new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 1 }));
cupBottom.rotation.x = -Math.PI / 2;
export let cupWall = null;
export const flag = new THREE.Group();
{
  const stc = document.createElement('canvas'); stc.width = 4; stc.height = 64; const g = stc.getContext('2d');
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f5f5f0' : '#e8c22e'; g.fillRect(0, i * 8, 4, 8); }
  const st = new THREE.CanvasTexture(stc); st.colorSpace = THREE.SRGBColorSpace;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 2.18, 12), new THREE.MeshStandardMaterial({ map: st, roughness: 0.4 }));
  pole.position.y = 2.18 / 2 - 0.06; pole.castShadow = true; flag.add(pole);
  const fc = document.createElement('canvas'); fc.width = 256; fc.height = 170; const fg = fc.getContext('2d');
  fg.fillStyle = '#f2c230'; fg.fillRect(0, 0, 256, 170); fg.fillStyle = '#1e2a1e'; fg.font = 'bold 110px system-ui,sans-serif'; fg.textAlign = 'center'; fg.textBaseline = 'middle'; fg.fillText('18', 128, 92);
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace;
  const fgeo = new THREE.PlaneGeometry(0.51, 0.34, 12, 4); fgeo.translate(0.255, 0, 0);
  const cloth = new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({ map: ft, side: THREE.DoubleSide, roughness: 0.8 }));
  cloth.position.y = 2.18 - 0.06 - 0.17; cloth.castShadow = true; flag.add(cloth); flag.userData.cloth = cloth;
  flag.userData.base = Float32Array.from(fgeo.attributes.position.array);
}
scene.add(flag);
export function placeCup(T, hole) {
  if (cupWall) { cupGroup.remove(cupWall); cupWall.geometry.dispose(); }
  const hy = VH(T, hole.x, hole.z);
  const g = new THREE.CylinderGeometry(R_HOLE, R_HOLE, CUP_DEPTH, 40, 4, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { if (p.getY(i) > CUP_DEPTH / 2 - 1e-5) p.setY(i, VH(T, hole.x + p.getX(i), hole.z + p.getZ(i)) - hy + CUP_DEPTH / 2 + 0.0015); }
  cupWall = new THREE.Mesh(g, cupMat); cupWall.position.set(hole.x, hy - CUP_DEPTH / 2, hole.z); cupGroup.add(cupWall);
  cupBottom.position.set(hole.x, hy - CUP_DEPTH + 0.0005, hole.z); cupGroup.add(cupBottom);
  flag.position.set(hole.x, hy, hole.z);
  U.uHole.value.set(hole.x, hole.z, 1);
}

// ---------- putter ----------
export const putter = new THREE.Group();
{
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b2f33, metalness: 0.9, roughness: 0.32 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 1, roughness: 0.15 });
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.105), metal); head.position.set(0, 0.011, 0); head.castShadow = true;
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.0008, 0.0016), new THREE.MeshBasicMaterial({ color: 0xffffff })); sight.position.set(0, 0.0225, 0);
  const lie = THREE.MathUtils.degToRad(70), L = 0.86;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, L, 10), chrome);
  shaft.position.set(0, 0.02 + Math.sin(lie) * L / 2, -0.045 - Math.cos(lie) * L / 2); shaft.rotation.x = -(Math.PI / 2 - lie); shaft.castShadow = true;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.27, 12), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 }));
  grip.position.set(0, 0.02 + Math.sin(lie) * (L - 0.12), -0.045 - Math.cos(lie) * (L - 0.12)); grip.rotation.x = shaft.rotation.x;
  const club = new THREE.Group(); club.add(head, sight, shaft, grip); putter.add(club); putter.userData.club = club;
}
scene.add(putter);
export const aimMarker = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
aimMarker.rotation.x = -Math.PI / 2; aimMarker.renderOrder = 3; scene.add(aimMarker);
export function updateBlob() {
  if (!S.T) return; const gy = VH(S.T, ball.position.x, ball.position.z), air = ball.position.y - R_BALL - gy;
  blob.visible = ball.visible && air > -0.005 && air < 0.05; blob.position.set(ball.position.x, gy + 0.0015, ball.position.z);
}
export function updateFlag(now) {
  if (!flag.visible) return; const cl = flag.userData.cloth, p = cl.geometry.attributes.position, b = flag.userData.base, t = now / 1000;
  for (let i = 0; i < p.count; i++) { const x = b[i * 3], y = b[i * 3 + 1]; const w = x / 0.51; p.setZ(i, Math.sin(x * 9 - t * 5.5) * 0.035 * w + Math.sin(y * 7 + t * 3) * 0.01 * w); p.setY(i, y - w * w * 0.02); }
  p.needsUpdate = true; cl.geometry.computeVertexNormals();
}
