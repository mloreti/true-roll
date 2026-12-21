// Corner minimap: the whole green from above, with the hole, ball, your line, the roll and where the camera is looking.
// Click it (or press M) to switch between small and large.
import * as THREE from 'three';
import { fullGreenFrame, greenImage } from './briefMap';
import { S } from './state';
import { $ } from './ui';
import { camera, controls } from '../render/engine';
import { ball } from '../render/props';

const SIZES = [212, 320];
let big = 0, bgKey = '', bg: HTMLCanvasElement | null = null, frameN = 0;
let F = { cx: 0, cz: 0, R: 10 };
const fwd = new THREE.Vector3();

export function toggleMinimap() { big = 1 - big; bgKey = ''; place(); }
export function initMinimap() { $('minimap').addEventListener('click', toggleMinimap); addEventListener('resize', place); }

/** Sit under the View / Green reading panel in the right-hand column. */
function place() {
  const w = $('mmWrap'), t = $('tools'), r = t.getBoundingClientRect();
  w.style.top = (r.height ? r.bottom + 8 : 72) + 'px';
  const cv = $('minimap') as HTMLCanvasElement, css = SIZES[big];
  cv.style.width = cv.style.height = css + 'px';
}

export function updateMinimap() {
  const wrap = $('mmWrap');
  if (S.screen !== 'game' || !S.T || S.ctx === 'lesson') { wrap.classList.add('hidden'); return; }
  wrap.classList.remove('hidden');
  if (frameN++ % 30 === 0) place();
  const cv = $('minimap') as HTMLCanvasElement, css = SIZES[big], dpr = Math.min(2, devicePixelRatio || 1), N = Math.round(css * dpr);
  if (cv.width !== N) { cv.width = cv.height = N; }
  const slope = !!S.allowed.contours, key = `${S.T.def.name}|${slope}|${N}`;
  if (key !== bgKey) { bgKey = key; F = fullGreenFrame(S.T); bg = greenImage(S.T, F.cx, F.cz, F.R, Math.min(N, 360), slope); }
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const m = (2 * F.R) / N, u = dpr;
  const X = (x: number) => (x - F.cx + F.R) / m, Y = (z: number) => (z - F.cz + F.R) / m;
  ctx.imageSmoothingEnabled = true; ctx.drawImage(bg, 0, 0, N, N);
  ctx.lineCap = ctx.lineJoin = 'round';
  const poly = (pts: number[][], color: string, w: number, dash: number[] = []) => {
    if (pts.length < 2) return;
    ctx.setLineDash(dash.map(d => d * u)); ctx.beginPath(); ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i][0]), Y(pts[i][1]));
    ctx.strokeStyle = color; ctx.lineWidth = w * u; ctx.stroke(); ctx.setLineDash([]);
  };

  // your line: aim line in Stroke mode, the drawn read in Draw mode
  const aiming = S.phase === 'aim' || S.phase === 'back' || S.phase === 'down';
  if (aiming && S.mode === 'strike') {
    const L = Math.hypot(S.hole.x - S.ball.x, S.hole.z - S.ball.z);
    poly([[S.ball.x, S.ball.z], [S.ball.x + Math.cos(S.aimAngle) * L, S.ball.z + Math.sin(S.aimAngle) * L]], 'rgba(255,255,255,.8)', 1.3, [3, 3]);
  }
  if (S.mode === 'draw' && S.draw.pts.length > 1 && S.phase !== 'rolling') poly(S.draw.pts, '#ffd34d', 2);
  // the roll so far (or the last roll on the result screen)
  const A = S.anim, sim = A ? A.sim : S.phase === 'result' ? S.last?.sim : null;
  if (sim) {
    const P = sim.path, upto = A ? A.i + 1 : P.length, pts = [];
    for (let i = 0; i < upto; i += 2) pts.push([P[i][1], P[i][3]]);
    if (A) pts.push([ball.position.x, ball.position.z]);
    poly(pts, '#fff', 1.6);
  }

  // hole + flag
  const hx = X(S.hole.x), hy = Y(S.hole.z);
  ctx.beginPath(); ctx.arc(hx, hy, 3.2 * u, 0, 7); ctx.fillStyle = '#0b0f0b'; ctx.fill(); ctx.lineWidth = 1.3 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy - 13 * u); ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 1.2 * u; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hx, hy - 13 * u); ctx.lineTo(hx + 7 * u, hy - 10.5 * u); ctx.lineTo(hx, hy - 8 * u); ctx.closePath(); ctx.fillStyle = '#e9c64a'; ctx.fill();

  // ball
  const bx = X(ball.visible ? ball.position.x : S.ball.x), by = Y(ball.visible ? ball.position.z : S.ball.z);
  ctx.beginPath(); ctx.arc(bx, by, 3.6 * u, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.2 * u; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.stroke();

  // camera: position dot + view wedge
  const cx = X(camera.position.x), cy = Y(camera.position.z);
  fwd.subVectors(controls.target, camera.position); const a = Math.atan2(fwd.z, fwd.x);
  const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect), len = 26 * u;
  const inside = cx > -4 * u && cy > -4 * u && cx < N + 4 * u && cy < N + 4 * u;
  const ox = inside ? cx : Math.min(N - 6 * u, Math.max(6 * u, cx)), oy = inside ? cy : Math.min(N - 6 * u, Math.max(6 * u, cy));
  const grad = ctx.createRadialGradient(ox, oy, 0, ox, oy, len);
  grad.addColorStop(0, 'rgba(91,192,235,.55)'); grad.addColorStop(1, 'rgba(91,192,235,0)');
  ctx.beginPath(); ctx.moveTo(ox, oy); ctx.arc(ox, oy, len, a - half, a + half); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); ctx.arc(ox, oy, 2.6 * u, 0, 7); ctx.fillStyle = '#5bc0eb'; ctx.fill();
}
