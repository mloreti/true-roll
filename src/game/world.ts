// Loading greens and placing the hole and ball.
import { R_BALL } from '../core';
import { S, terrainFor } from './state';
import { DOTS, buildGradCache, dotAge, dotLife, spawnDot } from '../render/dots';
import { VH } from '../render/engine';
import { ball, placeCup } from '../render/props';
import { buildTerrainMeshes, hasTerrainMesh } from '../render/terrainMesh';
import { trees } from '../render/trees';

export function loadGreen(key) {
  if (S.greenKey === key && S.T && hasTerrainMesh()) return;
  useTerrain(key, terrainFor(key));
}
/** Show a terrain that isn't in the green list (lesson greens). */
export function useTerrain(key: string, T) {
  S.greenKey = key; S.T = T;
  buildTerrainMeshes(S.T); trees.place(S.T); buildGradCache(S.T);
  for (let i = 0; i < DOTS; i++) { spawnDot(i, S.T); dotAge[i] = Math.random() * dotLife[i]; }
}
export function setHole(h) { S.hole = { x: h.x, z: h.z }; placeCup(S.T, S.hole); }
export function setBall(b) { S.ball = { x: b.x, z: b.z }; ball.position.set(b.x, VH(S.T, b.x, b.z) + R_BALL, b.z); ball.visible = true; }
