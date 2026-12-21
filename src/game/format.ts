// Formatting helpers for distances and slope readouts.
import { FT, IN } from '../core';

export function fmtFI(m) { const tin = Math.round(Math.abs(m) / IN), f = Math.floor(tin / 12), i = tin % 12; return f > 0 ? `${f}′ ${i}″` : `${i}″`; }
export const fmtIn = (m, d = 1) => (Math.abs(m) / IN).toFixed(d) + '″';
export const fmtFt = m => (m / FT).toFixed(1) + ' ft';
export function slopeRead(T, x, z, d) {
  const g = T.grad(x, z), up = g[0] * d.x + g[1] * d.z, rx = -d.z, rz = d.x, cross = g[0] * rx + g[1] * rz;
  return { pct: Math.hypot(g[0], g[1]) * 100, along: up * 100, cross: Math.abs(cross) * 100, breaks: cross > 0 ? 'R→L' : 'L→R' };
}
/** Aim offset in cups (4.25″), to the nearest half: "2½ cups". Blank inside half a cup. */
export function cupsText(m) {
  const c = Math.round(Math.abs(m) / IN / 4.25 * 2) / 2; if (c < 0.5) return '';
  const n = `${Math.floor(c) || ''}${c % 1 ? '½' : ''}`; return `${n} cup${c === 1 ? '' : 's'}`;
}
export function lr(m) { const c = cupsText(m); return Math.abs(m) < 0.5 * IN ? 'center' : `${fmtIn(m)} ${m > 0 ? 'right' : 'left'}${c ? ` (${c})` : ''}`; }
export function grainText(g, d) { const comp = g.x * d.x + g.z * d.z; const dir = Math.abs(g.x) > Math.abs(g.z) ? (g.x < 0 ? 'west' : 'east') : (g.z < 0 ? 'north' : 'south'); return `toward ${dir} · ${comp > 0.4 ? 'down-grain' : comp < -0.4 ? 'into grain' : 'cross-grain'}`; }
