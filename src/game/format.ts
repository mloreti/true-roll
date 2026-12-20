// Formatting helpers for distances and slope readouts.
import { FT, IN } from '../core';

export function fmtFI(m) { const tin = Math.round(Math.abs(m) / IN), f = Math.floor(tin / 12), i = tin % 12; return f > 0 ? `${f}′ ${i}″` : `${i}″`; }
export const fmtIn = (m, d = 1) => (Math.abs(m) / IN).toFixed(d) + '″';
export const fmtFt = m => (m / FT).toFixed(1) + ' ft';
export function slopeRead(T, x, z, d) {
  const g = T.grad(x, z), up = g[0] * d.x + g[1] * d.z, rx = -d.z, rz = d.x, cross = g[0] * rx + g[1] * rz;
  return { pct: Math.hypot(g[0], g[1]) * 100, along: up * 100, cross: Math.abs(cross) * 100, breaks: cross > 0 ? 'R→L' : 'L→R' };
}
export function lr(m) { return Math.abs(m) < 0.5 * IN ? 'center' : `${fmtIn(m)} ${m > 0 ? 'right' : 'left'}`; }
export function grainText(g, d) { const comp = g.x * d.x + g.z * d.z; const dir = Math.abs(g.x) > Math.abs(g.z) ? (g.x < 0 ? 'west' : 'east') : (g.z < 0 ? 'north' : 'south'); return `toward ${dir} · ${comp > 0.4 ? 'down-grain' : comp < -0.4 ? 'into grain' : 'cross-grain'}`; }
