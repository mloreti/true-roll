// Game state, save data and green cache.
import { LOW_POWER } from '../device';
import type { DailyRound } from './daily';
import { GREENS, makeTerrain, type IdealResult, type License, type Pt, type ReadLevel, type Terrain, type Test } from '../core';



export type Aid = 'dots' | 'heat' | 'contours' | 'grid' | 'tint';
export interface GameState {
  screen: 'menu' | 'licenses' | 'game'; ctx: 'practice' | 'test' | 'daily' | 'read' | 'lesson' | 'survival' | null; mode: 'strike' | 'draw'; greenKey: string | null; T: Terrain | null;
  stimp: number; noise: number; meterMax?: number; power?: number; powerKey?: string;
  hole: Pt; pinName: string; ball: Pt; aimAngle: number;
  aids: Partial<Record<Aid, boolean>>; allowed: Partial<Record<Aid | 'relief', boolean>>; read: ReadLevel; flagIn: boolean;
  phase: 'idle' | 'aim' | 'back' | 'down' | 'drawing' | 'rolling' | 'result' | 'read';
  meter: any; anim: any; draw: { pts: number[][]; active: boolean; ctrl?: number[][] }; last: any; placing: 'ball' | 'hole' | null; ideal: IdealResult | null;
  test: Test | null; lic: License | null; ballIdx: number; strokes: number; results: any[]; firstProx: number | null; seedBase: number;
  daily: { R: DailyRound; idx: number } | null;
  /** Practising one hole of a finished Daily Round (in the practice context; the score doesn't change). */
  dpr: { day: number; idx: number } | null;
}
export const SAVE_KEY = 'trueroll.v1';
export const SAVE = (() => { try { return Object.assign({ medals: {}, best: {}, settings: { sound: true, unlockAll: false, gfx: LOW_POWER ? 'standard' : 'high' } }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { return { medals: {}, best: {}, settings: { sound: true, unlockAll: false, gfx: LOW_POWER ? 'standard' : 'high' } }; } })();
SAVE.settings = Object.assign({ sound: true, unlockAll: false, gfx: LOW_POWER ? 'standard' : 'high' }, SAVE.settings);
export const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) { } };

export const S: GameState = {
  screen: 'menu', ctx: null, mode: 'strike', greenKey: 'practice', T: null, stimp: 11, noise: 0,
  hole: { x: 0, z: 0 }, pinName: 'Center', ball: { x: 0, z: 4 }, aimAngle: 0,
  aids: { dots: false, heat: false, contours: false }, allowed: { dots: true, heat: true, contours: true }, read: 'full', flagIn: true,
  phase: 'idle', meter: null, anim: null, draw: { pts: [], active: false }, last: null, placing: null, ideal: null,
  test: null, lic: null, ballIdx: 0, strokes: 0, results: [], firstProx: null, seedBase: 1, daily: null, dpr: null,
};
export const terrainCache: Record<string, Terrain> = {};
export function terrainFor(key) { if (!terrainCache[key]) terrainCache[key] = makeTerrain(GREENS[key]); return terrainCache[key]; }
export const dirTo = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; };
export const distBH = () => Math.hypot(S.hole.x - S.ball.x, S.hole.z - S.ball.z);
