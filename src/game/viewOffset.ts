// Compact layout (phones): the HUD covers a big share of a small screen, so shift the 3-D view's centre into the
// clear area: above the bottom controls, or left of the result card when it runs down the right side (landscape).
// Picking, handles and the minimap all use the same projection, so nothing else needs to know.
import { S } from './state';
import { $ } from './ui';
import { COMPACT } from '../device';
import { camera } from '../render/engine';

const TOP_BAR = 50; // px covered by the top bar
let ox = 0, oy = 0, n = 0, want = { x: 0, y: 0 };

/** The clear rectangle: [left, top, right, bottom] in CSS px. */
function clearRect() {
  let left = 0, right = innerWidth, bottom = innerHeight;
  for (const id of ['bottom', 'result', 'lessonPanel']) {
    const el = $(id); if (el.classList.contains('hidden')) continue;
    const r = el.getBoundingClientRect(); if (!r.height) continue;
    if (r.width < innerWidth * 0.5 && r.left < innerWidth * 0.1) { left = Math.max(left, r.right); continue; } // panel down the left side
    if (r.width < innerWidth * 0.5 && r.left > innerWidth * 0.3) right = Math.min(right, r.left); // card down the right side
    else bottom = Math.min(bottom, r.top);
  }
  return [left, TOP_BAR, right, bottom];
}

/** Share of the screen width and height left clear for the 3-D view (1 on large screens); overhead shots pull up to fit. */
export function freeFrac() {
  if ((!COMPACT.matches && S.ctx !== 'lesson') || S.screen !== 'game') return { x: 1, y: 1 };
  const [l, t, r, b] = clearRect();
  return { x: Math.min(1, Math.max(0.35, (r - l) / innerWidth)), y: Math.min(1, Math.max(0.35, (b - t) / innerHeight)) };
}

const apply = () => { if (!ox && !oy) camera.clearViewOffset(); else camera.setViewOffset(innerWidth, innerHeight, ox, oy, innerWidth, innerHeight); };
addEventListener('resize', apply);

/** True while the view offset is still easing toward its target. */
export const viewOffsetMoving = () => ox !== want.x || oy !== want.y;
export function updateViewOffset() {
  if (n++ % 10 === 0) {
    if ((COMPACT.matches || S.ctx === 'lesson') && S.screen === 'game') { const [l, t, r, b] = clearRect(); want = { x: innerWidth / 2 - (l + r) / 2, y: Math.max(0, innerHeight / 2 - (t + b) / 2) }; }
    else want = { x: 0, y: 0 };
  }
  if (ox === want.x && oy === want.y) return;
  const step = (a: number, b: number) => Math.abs(b - a) < 0.5 ? b : a + (b - a) * 0.12;
  ox = step(ox, want.x); oy = step(oy, want.y); apply();
}
