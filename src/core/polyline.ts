// Polyline helpers (points as [x, z]) used by Draw-the-break scoring.
import { clamp, FT, type P2, type Pt } from './units';
import type { Terrain } from './terrain';

export function arcLen(P: P2[]) { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return s; }
export function resample(P: P2[], step: number): P2[] {
  if (P.length < 2) return P.map(p => p.slice());
  const out = [P[0].slice()]; let prev = P[0].slice(), acc = 0;
  for (let i = 1; i < P.length; i++) {
    const cur = P[i]; let seg = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    while (acc + seg >= step && seg > 0) {
      const t = (step - acc) / seg; const n = [prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t];
      out.push(n); prev = n; seg = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]); acc = 0;
    }
    acc += seg; prev = cur.slice();
  }
  const last = P[P.length - 1], o = out[out.length - 1];
  if (Math.hypot(last[0] - o[0], last[1] - o[1]) > step * 0.25) out.push(last.slice());
  return out;
}
export function smoothPts(P: P2[], passes: number): P2[] {
  let A = P.map(p => p.slice());
  for (let k = 0; k < passes; k++) { const B = A.map(p => p.slice()); for (let i = 1; i < A.length - 1; i++) { B[i][0] = (A[i - 1][0] + 2 * A[i][0] + A[i + 1][0]) / 4; B[i][1] = (A[i - 1][1] + 2 * A[i][1] + A[i + 1][1]) / 4; } A = B; }
  return A;
}
export function pointAtArc(P: P2[], s: number): P2 {
  let acc = 0;
  for (let i = 1; i < P.length; i++) { const seg = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc + seg >= s) { const t = (s - acc) / (seg || 1); return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; } acc += seg; }
  return P[P.length - 1];
}
export function distToPoly(p: P2, P: P2[]) {
  let best = 1e9;
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][1], bx = P[i][0] - ax, bz = P[i][1] - az, l2 = bx * bx + bz * bz;
    const t = l2 > 0 ? clamp(((p[0] - ax) * bx + (p[1] - az) * bz) / l2, 0, 1) : 0;
    const d = Math.hypot(p[0] - ax - bx * t, p[1] - az - bz * t); if (d < best) best = d;
  }
  return best;
}
export function meanPolyDist(A: P2[], B: P2[]) { // symmetric mean distance between polylines
  const a = resample(A, 0.05), b = resample(B, 0.05);
  let s1 = 0; for (const p of a) s1 += distToPoly(p, b);
  let s2 = 0; for (const p of b) s2 += distToPoly(p, a);
  return (s1 / a.length + s2 / b.length) / 2;
}
export function pastHole(P: P2[], hole: Pt) { // signed distance travelled past the hole's closest approach (neg. = short)
  let minD = 1e9, mi = 0; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - hole.x, P[i][1] - hole.z); if (d < minD) { minD = d; mi = i; } }
  if (mi === P.length - 1) return -minD;
  return arcLen(P.slice(mi));
}
export function ballFromSpec(_T: Terrain, hole: Pt, spec: number[]): Pt { const d = spec[0] * FT, b = spec[1] * Math.PI / 180; return { x: hole.x + d * Math.sin(b), z: hole.z + d * Math.cos(b) }; }
