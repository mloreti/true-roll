// Camera presets and tweening.
import * as THREE from 'three';
import { type Pt } from '../core';
import { S, dirTo } from './state';
import { VH, camera, controls } from '../render/engine';
import { putter } from '../render/props';
import { fullGreenFrame } from './briefMap';
import { $ } from './ui';
import { freeFrac } from './viewOffset';

export const cam = { tween: null as any, follow: false, head: new THREE.Vector3(), speed: 0, intro: null as any };

/** Cinematic 360° orbit of the green that ends behind the ball, then glides down into the crouch read. Any key or click skips. */
export function startFlyover(title: string, sub = '') {
  if (!S.T) return;
  const R = fullGreenFrame(S.T).R, c = new THREE.Vector3(0, VH(S.T, 0, 0), 0);
  let dx = S.ball.x - S.hole.x, dz = S.ball.z - S.hole.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  cam.intro = { t: 0, dur: 8, aEnd: Math.atan2(dx, dz), R: R * 1.45 + 3, H: R * 0.75 + 2.5, c };
  cam.tween = null; cam.follow = false; controls.enabled = false;
  $('cineTag').textContent = sub; $('cineName').textContent = title;
  $('cine').classList.remove('hidden'); document.body.classList.add('cine');
}
export function endFlyover(skip: boolean) {
  if (!cam.intro) return;
  cam.intro = null; controls.enabled = true;
  $('cine').classList.add('hidden'); document.body.classList.remove('cine');
  viewPreset('crouch', skip);
  if (!skip && cam.tween) { cam.tween.dur = 2.6; cam.tween.smooth = true; }
}
function updateFlyover(dt: number) {
  const I = cam.intro; I.t += dt;
  const k = Math.min(1, I.t / I.dur), e = 0.5 - 0.5 * Math.cos(Math.PI * k), a = I.aEnd - Math.PI * 2 * (1 - e);
  const h = I.H * (1 - 0.35 * e), r = I.R * (1 - 0.15 * e);
  camera.position.set(I.c.x + Math.sin(a) * r, I.c.y + h, I.c.z + Math.cos(a) * r);
  controls.target.copy(I.c);
  if (k >= 1) endFlyover(false);
}
const _d = new THREE.Vector3(), _l = new THREE.Vector3();
// grabbing the camera mid-roll or mid-zoom hands control back to the player
controls.addEventListener('start', () => { cam.follow = false; cam.tween = null; });

/** Chase cam: start behind the ball, looking the way the camera already faces (so the cut from crouch is seamless). */
export function startFollow() {
  cam.follow = true; cam.tween = null; cam.speed = 0;
  _d.subVectors(controls.target, camera.position).setY(0);
  if (_d.lengthSq() < 1e-6) _d.set(S.hole.x - S.ball.x, 0, S.hole.z - S.ball.z);
  cam.head.copy(_d.normalize());
}
/** Called every animation frame with the ball's position, ground-plane step and real (sim) speed in m/s. */
export function followBall(p: THREE.Vector3, dx: number, dz: number, speed: number, dt: number) {
  if (!cam.follow) return;
  const dl = Math.hypot(dx, dz);
  if (dl > 1e-6 && speed > 0.05) { _d.set(dx / dl, 0, dz / dl); cam.head.lerp(_d, 1 - Math.exp(-dt * 2.5)).normalize(); }
  cam.speed += (speed - cam.speed) * (1 - Math.exp(-dt * 2));
  const s = Math.min(cam.speed, 2.5), back = 0.9 + 0.45 * s, up = 0.32 + 0.16 * s, ahead = 0.5 + 0.5 * s;
  _d.copy(p).addScaledVector(cam.head, -back);
  _d.y = Math.max(p.y, VH(S.T, _d.x, _d.z)) + up;
  _l.copy(p).addScaledVector(cam.head, ahead);
  camera.position.lerp(_d, 1 - Math.exp(-dt * 3.5));
  controls.target.lerp(_l, 1 - Math.exp(-dt * 6));
}
/** Pull up to an overhead shot framing every point given (start, hole, finish), after a short pause. */
export function overheadFrame(pts: Pt[], from: Pt, wait = 0.45) {
  if (!S.T) return;
  const d = dirTo(from, S.hole), D = new THREE.Vector3(d.x, 0, d.z), X = new THREE.Vector3(-d.z, 0, d.x);
  let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
  for (const q of pts) { const a = q.x * D.x + q.z * D.z, c = q.x * X.x + q.z * X.z; a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
  const am = (a0 + a1) / 2, cm = (c0 + c1) / 2, cx = D.x * am + X.x * cm, cz = D.z * am + X.z * cm;
  const vt = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), ht = vt * camera.aspect;
  const ff = freeFrac(), h = Math.max(2.5, Math.max((a1 - a0) / 2 / (vt * ff.y), (c1 - c0) / 2 / (ht * ff.x)) * 1.7 + 0.8);
  const tgt = new THREE.Vector3(cx, VH(S.T, cx, cz), cz), pos = tgt.clone().add(new THREE.Vector3(0, h, 0)).addScaledVector(D, -h * 0.1);
  cam.follow = false;
  cam.tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, k: 0, dur: 1.6, wait, smooth: true };
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === 'top'));
}
/** Camera views and their keyboard shortcuts (number keys 1–6 also work, in this order). */
export const VIEW_KEYS = { address: 'a', crouch: 'k', hole: 'v', side: 'l', top: 'o', ball: 'b' };
export function viewPreset(name: string, instant = false, from: Pt | null = null) {
  if (!S.T) return;
  if (cam.intro) endFlyover(true);
  const B0 = from || S.ball, T = S.T, b = new THREE.Vector3(B0.x, VH(T, B0.x, B0.z), B0.z), hv = new THREE.Vector3(S.hole.x, VH(T, S.hole.x, S.hole.z), S.hole.z);
  const d = dirTo(B0, S.hole), dist = Math.max(Math.hypot(S.hole.x - B0.x, S.hole.z - B0.z), 0.5), D = new THREE.Vector3(d.x, 0, d.z), mid = b.clone().lerp(hv, 0.5);
  let pos, tgt;
  if (name === 'address') { pos = b.clone().addScaledVector(D, -2.2).add(new THREE.Vector3(0, 1.45, 0)); tgt = b.clone().addScaledVector(D, Math.min(dist * 0.5, 1.5)); }
  else if (name === 'crouch') { pos = b.clone().addScaledVector(D, -1.2).add(new THREE.Vector3(0, 0.36, 0)); tgt = hv.clone().add(new THREE.Vector3(0, 0.05, 0)); }
  else if (name === 'hole') { pos = hv.clone().addScaledVector(D, 1.6).add(new THREE.Vector3(0, 0.42, 0)); tgt = b.clone(); }
  else if (name === 'side') {
    const g = T.grad(mid.x, mid.z), right = new THREE.Vector3(-d.z, 0, d.x), low = (g[0] * right.x + g[1] * right.z) > 0 ? right.clone().negate() : right;
    pos = mid.clone().addScaledVector(low, Math.max(dist * 0.55, 2.5)).add(new THREE.Vector3(0, 0.55, 0)); tgt = mid.clone();
  }
  else if (name === 'top') { pos = mid.clone().add(new THREE.Vector3(0, Math.max(dist * 1.7 / freeFrac().y + 1.5, 4), 0)).addScaledVector(D, -Math.max(dist * 0.12, 0.3)); tgt = mid.clone(); }
  else if (name === 'reveal') { const k = 1 / freeFrac().y; pos = b.clone().addScaledVector(D, -Math.max(1.4, dist * 0.18) * k).add(new THREE.Vector3(0, Math.max(0.8, dist * 0.16) * k, 0)); tgt = b.clone().lerp(hv, 0.72 - 0.2 * (1 - 1 / k)); } // pulled back when a panel covers part of the screen // raised, behind the ball: lines that part by inches stay apart
  else if (name === 'ball') { pos = b.clone().addScaledVector(D, -0.45).add(new THREE.Vector3(0, 0.12, 0)); tgt = b.clone().addScaledVector(D, 2); }
  else if (name === 'overview') { pos = new THREE.Vector3(0, T.bound * 0.9, T.bound * 1.5); tgt = new THREE.Vector3(0, 0, 0); }
  cam.follow = false;
  if (S.phase === 'aim' || S.phase === 'back' || S.phase === 'down') putter.visible = S.mode === 'strike' && !['crouch', 'ball'].includes(name);
  if (instant) { camera.position.copy(pos); controls.target.copy(tgt); cam.tween = null; controls.update(); }
  else cam.tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, k: 0 };
  document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === name));
}
export function updateCam(dt) {
  if (cam.intro) { updateFlyover(dt); return; }
  if (cam.tween) {
    const T = cam.tween;
    if (T.wait > 0) { T.wait -= dt; if (T.wait <= 0) { T.p0.copy(camera.position); T.t0.copy(controls.target); } return; }
    T.k = Math.min(1, T.k + dt / (T.dur || 0.9));
    const e = T.smooth ? (T.k < 0.5 ? 4 * T.k ** 3 : 1 - (-2 * T.k + 2) ** 3 / 2) : 1 - Math.pow(1 - T.k, 3);
    camera.position.lerpVectors(cam.tween.p0, cam.tween.p1, e); controls.target.lerpVectors(cam.tween.t0, cam.tween.t1, e);
    if (cam.tween.k >= 1) cam.tween = null;
  }
}
