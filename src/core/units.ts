// Units, physical constants and small math helpers shared by the physics core.
// Everything in the core is pure TypeScript (no DOM / three.js) so it runs in Node tests.

export const G = 9.81;                 // m/s²
export const R_BALL = 0.021335;        // 1.68 in ball
export const R_HOLE = 0.053975;        // 4.25 in cup
export const CUP_DEPTH = 0.1016;       // 4 in minimum (Rules of Golf)
export const FT = 0.3048, IN = 0.0254;
export const STIMP_V0 = 1.83;          // m/s: ball speed leaving a USGA Stimpmeter ramp
export const MU_SKID = 0.35;           // sliding friction during the skid phase
export const SPIN0 = -0.05;            // launch spin ratio rω/v (slight backspin from loft)
export const E_RIM = 0.25, E_WALL = 0.20, MU_RIM = 0.5; // restitution: cup edge / cup wall; friction at cup contacts
export const IDEAL_PAST = 0.43;        // ~17 in past the hole (Pelz optimum)

export interface Pt { x: number; z: number }
/** A 2-D point stored as [x, z]. */
export type P2 = number[];

export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function mulberry32(a: number) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function gaussRand(r: () => number) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

/** Rolling deceleration from a Stimpmeter reading (ft): v0² / (2·d) */
export function rollDecel(st: number) { return STIMP_V0 * STIMP_V0 / (2 * st * FT); }
/** Flat-green total roll distance per v0², including the skid phase. */
export function flatK(st: number) {
  const a = rollDecel(st), c = (1 - SPIN0) / (3.5 * MU_SKID * G), v1 = (2.5 + SPIN0) / 3.5;
  return c - 0.5 * MU_SKID * G * c * c + v1 * v1 / (2 * a);
}
export function v0ForFlat(D: number, st: number) { return Math.sqrt(Math.max(D, 0) / flatK(st)); }
export function flatForV0(v: number, st: number) { return v * v * flatK(st); }
