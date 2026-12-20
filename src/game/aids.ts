// Green-reading aids: flow dots, heat, contours, tint, grid, hill-shading and relief.
import { R_BALL } from '../core';
import { updateAimVisual } from './hud';
import { S, distBH } from './state';
import { $, toast } from './ui';
import { dots } from '../render/dots';
import { RELIEF_DEFAULT, VH, view } from '../render/engine';
import { lines, setLine } from '../render/lines';
import { ball, flag, placeCup } from '../render/props';
import { U, buildTerrainMeshes } from '../render/terrainMesh';
import { trees } from '../render/trees';

export const RELIEFS = [2, 3, 6, 1];
export const SHADES = [{ k: 0, n: 'Natural' }, { k: 10, n: 'Enhanced' }, { k: 20, n: 'Strong' }];
export const shade = { idx: 1 };
export function setShade(i) { shade.idx = i; U.uShadeK.value = SHADES[i].k; applyAids(); }
export function setRelief(v) {
  view.vx = v; U.uVX.value = v;
  if (!S.T) return;
  buildTerrainMeshes(S.T); trees.place(S.T); placeCup(S.T, S.hole);
  for (const k of Object.keys(lines)) { const m = lines[k]; if (m && m.userData.re) { const dr = m.geometry.drawRange.count; const n = m.userData.re(); if (n && dr !== Infinity) n.geometry.setDrawRange(0, dr); setLine(k, n); } }
  if (!S.anim) {
    const L = S.last;
    if (S.phase === 'result' && L && L.sim.outcome === 'holed') ball.position.y = L.sim.end.y + (view.vx - 1) * S.T.h(S.hole.x, S.hole.z);
    else if (S.phase !== 'result' || (L && L.sim.outcome !== 'holed')) ball.position.y = VH(S.T, ball.position.x, ball.position.z) + R_BALL;
    if (S.phase === 'aim') updateAimVisual();
  }
  applyAids();
}
export function applyAids() {
  for (const k of ['dots', 'heat', 'contours', 'grid', 'tint']) if (!S.allowed[k]) S.aids[k] = false;
  if (!S.allowed.relief && view.vx !== RELIEF_DEFAULT) { setRelief(RELIEF_DEFAULT); return; }
  if (!S.allowed.relief && shade.idx !== 0) { shade.idx = 0; U.uShadeK.value = SHADES[0].k; }
  dots.visible = S.aids.dots; U.uHeat.value = S.aids.heat ? 1 : 0; U.uContour.value = S.aids.contours ? 1 : 0; U.uGrid.value = S.aids.grid ? 1 : 0; U.uTint.value = S.aids.tint ? 1 : 0;
  $('heatLegend').classList.toggle('hidden', !S.aids.heat);
  document.querySelectorAll<HTMLButtonElement>('[data-aid]').forEach(b => {
    const k = b.dataset.aid;
    if (k === 'flag') { b.classList.toggle('on', S.flagIn); return; }
    if (k === 'shade') { b.classList.toggle('on', shade.idx > 0); b.disabled = !S.allowed.relief; b.textContent = `Shading: ${SHADES[shade.idx].n}`; return; }
    if (k === 'relief') { b.classList.toggle('on', view.vx > RELIEF_DEFAULT); b.disabled = !S.allowed.relief; b.textContent = `Relief: ${view.vx}×${view.vx === 1 ? ' (true height)' : view.vx === RELIEF_DEFAULT ? ' (default)' : ' exaggerated'}`; return; }
    b.classList.toggle('on', !!S.aids[k]); b.disabled = !S.allowed[k];
  });
}
export function toggleAid(k) {
  if (k === 'shade') { if (!S.allowed.relief) { toast('Not allowed in this test'); return; } setShade((shade.idx + 1) % SHADES.length); return; }
  if (k === 'relief') { if (!S.allowed.relief) { toast('Not allowed in this test'); return; } setRelief(RELIEFS[(RELIEFS.indexOf(view.vx) + 1) % RELIEFS.length]); return; }
  if (k === 'flag') { S.flagIn = !S.flagIn; flag.visible = S.flagIn && S.phase !== 'rolling' && distBH() > 1.2; applyAids(); return; }
  if (!S.allowed[k]) { toast('Not allowed in this test'); return; }
  S.aids[k] = !S.aids[k]; applyAids();
}
