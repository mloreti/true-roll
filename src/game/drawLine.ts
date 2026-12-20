// Draw-the-break line editor: a smooth curve through control points. It starts with two points (ball and hole);
// drag the line to add a bend point and drag points to shape it. The ball and end points have no handles: the end point
// (where the putt stops) moves with the arrow keys.
import * as THREE from 'three';
import { cam } from './camera';
import { updateBottom } from './hud';
import { pickGround } from './input';
import { S } from './state';
import { $ } from './ui';
import { VH, camera, canvas, controls } from '../render/engine';
import { clearLines, ribSurf, setLine } from '../render/lines';
import { TOUCH } from '../device';

const SPACING = 0.03;         // m between curve samples (what scoring and the solver use)
const GRAB_PX = TOUCH ? 26 : 16; // how close (screen px) a press must be to the line to add a point
const HOLD_MS = 550;          // touch: press and hold a point to remove it
const _v = new THREE.Vector3();
let drag: { i: number; id: number; x: number; y: number; hold: number } | null = null;
let saved: { key: string; ctrl: number[][] } | null = null; // last line, kept when you retry the same putt
const puttKey = () => [S.ball.x, S.ball.z, S.hole.x, S.hole.z].map(v => v.toFixed(3)).join();

/** New putt: a straight line from the ball to the hole (or your last line, if it's the same putt again). */
export function initDrawLine(fresh = false) {
  S.draw.ctrl = !fresh && saved?.key === puttKey() ? saved.ctrl.map(p => [...p]) : [[S.ball.x, S.ball.z], [S.hole.x, S.hole.z]];
  rebuild(); renderHandles();
}
/** Arrow keys: move the end point along the line's final direction (pace) and sideways (m). */
export function nudgeEnd(along: number, side: number) {
  if (!active()) return;
  const C = S.draw.ctrl, P = S.draw.pts, n = P.length, a = P[Math.max(0, n - 4)], b = P[n - 1];
  let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  const e = C[C.length - 1];
  C[C.length - 1] = [e[0] + tx * along - tz * side, e[1] + tz * along + tx * side]; // side: + = right of the line
  clearLines('ideal', 'covered'); rebuild(); updateBottom();
}
export function resetDrawLine() { if (S.mode === 'draw' && S.phase === 'aim') { clearLines('ideal', 'covered'); initDrawLine(true); updateBottom(); } }

/** Resample the centripetal Catmull-Rom curve through the control points at even spacing. */
function rebuild() {
  const C = S.draw.ctrl;
  const curve = new THREE.CatmullRomCurve3(C.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
  const n = Math.max(2, Math.ceil(curve.getLength() / SPACING));
  S.draw.pts = curve.getSpacedPoints(n).map(v => [v.x, v.z]);
  S.draw.pts[0] = [S.ball.x, S.ball.z];
  saved = { key: puttKey(), ctrl: C.map(p => [...p]) };
  setLine('drawn', ribSurf(S.draw.pts, 0.014, 0xffd34d, 0.9));
}

const toScreen = (x: number, z: number) => {
  _v.set(x, VH(S.T, x, z), z).project(camera);
  const r = canvas.getBoundingClientRect();
  return { x: (_v.x + 1) / 2 * r.width + r.left, y: (1 - _v.y) / 2 * r.height + r.top, behind: _v.z > 1 };
};
const active = () => !cam.intro && S.screen === 'game' && S.mode === 'draw' && S.phase === 'aim' && !S.placing && !!S.draw.ctrl;

/** Handles are DOM dots over the canvas, repositioned every frame. */
function renderHandles() {
  const box = $('drawHandles'), C = S.draw.ctrl || [];
  box.innerHTML = C.map((_, i) => `<div class="dh${i === 0 ? ' start' : i === C.length - 1 ? ' end' : ''}" data-i="${i}" title="${
    i === 0 ? 'Ball' : i === C.length - 1 ? 'End point: where the ball stops if the hole were covered. Drag it past the hole for a firmer putt.' : TOUCH ? 'Drag to bend · press and hold to remove' : 'Drag to bend · double-click to remove'}"></div>`).join('');
}
export function updateDrawHandles() {
  const box = $('drawHandles'), show = active() || !!drag;
  box.classList.toggle('hidden', !show); if (!show) return;
  const C = S.draw.ctrl, els = box.children as HTMLCollectionOf<HTMLElement>;
  if (els.length !== C.length) renderHandles();
  for (let i = 0; i < C.length; i++) {
    const s = toScreen(C[i][0], C[i][1]), el = els[i];
    el.style.display = s.behind ? 'none' : ''; el.style.transform = `translate(${s.x}px,${s.y}px)`;
  }
}

function removePoint(i: number) {
  const C = S.draw.ctrl; if (i <= 0 || i >= C.length - 1) return;
  C.splice(i, 1); renderHandles(); rebuild(); updateBottom();
}
function startDrag(i: number, e: PointerEvent, canHold = false) {
  drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, hold: 0 }; controls.enabled = false;
  if (canHold && e.pointerType === 'touch') drag.hold = window.setTimeout(() => {
    if (!drag || drag.i !== i) return;
    drag = null; controls.enabled = true; removePoint(i); navigator.vibrate?.(15);
  }, HOLD_MS);
  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  clearLines('ideal', 'covered');
  e.preventDefault(); e.stopPropagation();
}
function moveDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.hold) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; clearTimeout(drag.hold); drag.hold = 0; }
  const g = pickGround(e.clientX, e.clientY); if (!g) return;
  S.draw.ctrl[drag.i] = [g.x, g.z]; rebuild(); updateBottom();
}
function endDrag(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  clearTimeout(drag.hold); drag = null; controls.enabled = true; updateBottom();
}

/** Press on the line (between two points): insert a point there and drag it. */
function tryInsert(e: PointerEvent) {
  if (!active() || e.button !== 0) return false;
  const P = S.draw.pts, C = S.draw.ctrl; if (P.length < 2) return false;
  let best = -1, bestD = GRAB_PX;
  for (let k = 1; k < P.length - 1; k++) {
    const s = toScreen(P[k][0], P[k][1]); if (s.behind) continue;
    const d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < bestD) { bestD = d; best = k; }
  }
  if (best < 0) return false;
  // which control segment is this sample in? control points sit on the curve, so compare sample indices
  const nearestIdx = (p: number[]) => { let bi = 0, bd = Infinity; P.forEach((q, k) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = k; } }); return bi; };
  let seg = 0; for (let j = 1; j < C.length; j++) if (nearestIdx(C[j]) <= best) seg = j; else break;
  const at = Math.min(seg + 1, C.length - 1);
  C.splice(at, 0, [P[best][0], P[best][1]]); renderHandles();
  startDrag(at, e); return true;
}

export function initDrawInput() {
  const box = $('drawHandles');
  box.addEventListener('pointerdown', (e: PointerEvent) => {
    const el = (e.target as HTMLElement).closest('.dh') as HTMLElement; if (!el || !active()) return;
    const i = +el.dataset.i; if (i === 0) return; // the ball end is fixed
    startDrag(i, e, i < S.draw.ctrl.length - 1);
  });
  box.addEventListener('contextmenu', e => e.preventDefault()); // long-press is ours on touch screens
  box.addEventListener('dblclick', (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest('.dh') as HTMLElement; if (!el || !active()) return;
    removePoint(+el.dataset.i);
  });
  canvas.addEventListener('pointerdown', (e: PointerEvent) => { if (tryInsert(e)) canvas.setPointerCapture(e.pointerId); }, { capture: true });
  window.addEventListener('pointermove', moveDrag);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
}
