// Ball physics: skid → roll on a height field, 3-D cup contacts, and the ideal-line / pace solvers.
import { G, R_BALL, R_HOLE, CUP_DEPTH, MU_SKID, SPIN0, E_RIM, E_WALL, MU_RIM, IDEAL_PAST, mulberry32, gaussRand, rollDecel, v0ForFlat, flatForV0, type Pt } from './units';
import type { Terrain } from './terrain';
export interface SimOpts {
  x: number; z: number; angle: number; v0: number; stimp: number;
  hole?: Pt | null; holeActive?: boolean; dt?: number; maxT?: number; record?: boolean; noise?: number; seed?: number;
}
export type Outcome = 'holed' | 'stopped' | 'bunker' | 'timeout';
export interface SimResult {
  /** [t, x, y, z] samples at 120 Hz */
  path: number[][]; outcome: Outcome; t: number; len: number; skidLen: number; end: { x: number; y: number; z: number };
  minD: number; signedMiss: number; past: number; holedT: number;
}
export interface IdealResult { angle: number; v0: number; path: SimResult; dist: number; aimOffset: number; playsLike: number; ok: boolean }

// ---------- Ball physics ----------
// Skid → pure roll on a height field. Rolling sphere feels 5/7 of the slope component of gravity.
// Constant rolling resistance from the Stimp reading. Full 3-D contact with the cup edge (torus),
// cup wall (cylinder) and bottom so lip-outs, horseshoes and "dying in the side door" emerge naturally.
export function simulate(T: Terrain, o: SimOpts): SimResult {
  const st = o.stimp, aR = rollDecel(st), dt = o.dt || 0.001, maxT = o.maxT || 40;
  const rec = o.record !== false, recDt = 1 / 120;
  const hole = o.hole || null, holeOn = !!(hole && o.holeActive);
  const hx = hole ? hole.x : 0, hz = hole ? hole.z : 0, hy = hole ? T.h(hx, hz) : 0;
  const rng = mulberry32(o.seed || 1), noise = o.noise || 0, grain = T.grain;
  let x = o.x, z = o.z, y = T.h(x, z) + R_BALL;
  const ca = Math.cos(o.angle), sa = Math.sin(o.angle);
  let vx = ca * o.v0, vz = sa * o.v0, vy = 0, spin = SPIN0 * o.v0;
  let mode = 'skid', t = 0, len = 0, nextRec = 0, holedT = -1, outcome: Outcome = 'stopped', skidLen = -1;
  let ldx = ca, ldz = sa, minD = 1e9, minLen = 0, minSign = 1, nAcc = 0, nDist = 0, maxPast = 0;
  const path: number[][] = []; if (rec) path.push([0, x, y, z]);

  let wx = 0, wy = 0, wz = 0; // spin vector while airborne / in the cup
  // impulse at a contact with outward normal n (pointing from contact toward ball centre), with friction that
  // couples the ball's spin: a rolling ball hitting the back edge climbs it, exactly why fast putts pop out.
  function contact(nx, ny, nz, e, mu) {
    const vn = vx * nx + vy * ny + vz * nz; if (vn >= 0) return;
    const rx = -R_BALL * nx, ry = -R_BALL * ny, rz = -R_BALL * nz;
    const ux = vx + (wy * rz - wz * ry), uy = vy + (wz * rx - wx * rz), uz = vz + (wx * ry - wy * rx);
    const jn = -(1 + e) * vn;
    vx += jn * nx; vy += jn * ny; vz += jn * nz;
    const un = ux * nx + uy * ny + uz * nz; let tx = ux - un * nx, ty = uy - un * ny, tz = uz - un * nz; const ut = Math.hypot(tx, ty, tz);
    if (ut > 1e-9) {
      tx /= ut; ty /= ut; tz /= ut;
      const jt = Math.min(mu * jn, (2 / 7) * ut), Jx = -jt * tx, Jy = -jt * ty, Jz = -jt * tz;
      vx += Jx; vy += Jy; vz += Jz;
      const k = 2.5 / (R_BALL * R_BALL);
      wx += (ry * Jz - rz * Jy) * k; wy += (rz * Jx - rx * Jz) * k; wz += (rx * Jy - ry * Jx) * k;
    }
  }
  function cup() {
    const dx = x - hx, dz = z - hz, d = Math.hypot(dx, dz);
    if (d > R_HOLE + R_BALL) return;
    const nx = d > 1e-9 ? dx / d : 1, nz = d > 1e-9 ? dz / d : 0;
    if (y >= hy) { // contact with the cup's edge (a circle) — modelled as a torus of zero tube radius
      const qx = hx + nx * R_HOLE, qz = hz + nz * R_HOLE;
      let ex = x - qx, ey = y - hy, ez = z - qz; const dist = Math.hypot(ex, ey, ez);
      if (dist < R_BALL && dist > 1e-9) {
        ex /= dist; ey /= dist; ez /= dist;
        x = qx + ex * R_BALL; y = hy + ey * R_BALL; z = qz + ez * R_BALL;
        contact(ex, ey, ez, E_RIM, MU_RIM);
      }
    } else if (d < R_HOLE + 1e-9) { // inside the cup
      if (d > R_HOLE - R_BALL) {
        x = hx + nx * (R_HOLE - R_BALL); z = hz + nz * (R_HOLE - R_BALL);
        contact(-nx, 0, -nz, E_WALL, MU_RIM);
      }
      const fl = hy - CUP_DEPTH + R_BALL;
      if (y < fl) { y = fl; if (vy < 0) vy = -vy * 0.15; vx *= 0.5; vz *= 0.5; wx *= 0.5; wy *= 0.5; wz *= 0.5; }
    }
  }

  while (t < maxT) {
    const px = x, pz = z;
    const over = holeOn && Math.hypot(x - hx, z - hz) < R_HOLE;
    const gy = T.h(x, z);
    if (!over && y - R_BALL <= gy + 2e-4) {
      if (mode === 'air') { mode = 'roll'; vx *= 0.9; vz *= 0.9; }
      const g = T.grad(x, z), gx = g[0], gz = g[1];
      const zn = T.zone(x, z);
      if (zn === 3) { outcome = 'bunker'; break; }
      const inv = 1 / (1 + gx * gx + gz * gz);
      let ax = -G * gx * inv, az = -G * gz * inv;
      const sp = Math.hypot(vx, vz);
      if (mode === 'skid') {
        if (sp > 1e-6) { ax -= MU_SKID * G * vx / sp; az -= MU_SKID * G * vz / sp; }
        vx += ax * dt; vz += az * dt; spin += 2.5 * MU_SKID * G * dt;
        const ns = Math.hypot(vx, vz); if (spin >= ns) { mode = 'roll'; spin = ns; skidLen = len; }
      } else {
        ax *= 5 / 7; az *= 5 / 7;
        let res = aR * (zn === 0 ? 1 : zn === 1 ? 3.2 : 9);
        const gr = T.grainAt ? T.grainAt(x, z) : grain;
        if (gr && zn === 0) {
          ax += gr.x * gr.s * 0.03; az += gr.z * gr.s * 0.03;
          if (sp > 1e-4) res *= 1 - 0.08 * gr.s * (vx * gr.x + vz * gr.z) / sp;
        }
        if (noise > 0 && zn === 0 && sp > 1e-4) {
          nDist += sp * dt; if (nDist > 0.05) { nDist = 0; nAcc = gaussRand(rng); }
          const lat = nAcc * noise / (1 + sp / 0.4);
          ax += -vz / sp * lat; az += vx / sp * lat;
        }
        if (sp < 0.003) {
          if (Math.hypot(ax, az) <= res * 1.25) { vx = 0; vz = 0; outcome = 'stopped'; break; }
          vx += ax * dt; vz += az * dt;
        } else {
          const ux = vx / sp, uz = vz / sp;
          const nvx = vx + (ax - res * ux) * dt, nvz = vz + (az - res * uz) * dt;
          if (nvx * vx + nvz * vz <= 0) { vx = 0; vz = 0; } else { vx = nvx; vz = nvz; }
        }
      }
      x += vx * dt; z += vz * dt;
      vy = vx * gx + vz * gz;
      { const spd = Math.hypot(vx, vz), f = mode === 'skid' ? (spd > 1e-6 ? spin / spd : 0) : 1; wx = vz * f / R_BALL; wy = 0; wz = -vx * f / R_BALL; }
      if (holeOn && Math.hypot(x - hx, z - hz) < R_HOLE) y = gy + R_BALL + vy * dt; else y = T.h(x, z) + R_BALL;
    } else {
      mode = 'air';
      vy -= G * dt; x += vx * dt; y += vy * dt; z += vz * dt;
      if (holeOn) cup();
      if (holeOn && holedT < 0 && y < hy - R_BALL * 1.02 && Math.hypot(x - hx, z - hz) < R_HOLE) { holedT = t; outcome = 'holed'; }
    }
    t += dt;
    const seg = Math.hypot(x - px, z - pz); len += seg;
    if (seg > 1e-9) { ldx = (x - px) / seg; ldz = (z - pz) / seg; }
    if (hole) {
      const d = Math.hypot(x - hx, z - hz);
      if (d < minD) { minD = d; minLen = len; minSign = ldx * (hz - z) - ldz * (hx - x); }
    }
    if (rec && t >= nextRec) { path.push([t, x, y, z]); nextRec = t + recDt; }
    if (holedT >= 0 && t - holedT > 0.6) break;
    if (y < -50) break;
  }
  if (t >= maxT) outcome = outcome === 'holed' ? 'holed' : 'timeout';
  if (rec) path.push([t, x, y, z]);
  const past = (len - minLen < 1e-4) ? -minD : len - minLen;
  return { path, outcome, t, len, skidLen, end: { x, y, z }, minD, signedMiss: minSign, past, holedT };
}

// Ideal putt: start line + speed that sends the ball through the centre of the cup
// and (if the hole were covered) finishes `target` past it.
export function solveIdeal(T: Terrain, stimp: number, ball: Pt, hole: Pt, target = IDEAL_PAST): IdealResult {
  const base = Math.atan2(hole.z - ball.z, hole.x - ball.x), dist = Math.hypot(hole.x - ball.x, hole.z - ball.z);
  const run = (a, v) => simulate(T, { x: ball.x, z: ball.z, angle: a, v0: v, stimp, hole, holeActive: false, dt: 0.003, record: false, maxT: 25 });
  // Root-find the start line for speed v. A genuine root is where the signed miss passes through ~0
  // continuously (discontinuities happen when a slightly different line rolls back off a tier/ridge).
  let lastA: number | null = null;
  function refine(f, lo, flo, hi, fhi) {
    let side = 0;
    for (let i = 0; i < 40; i++) {
      const a = (lo * fhi - hi * flo) / (fhi - flo), fa = f(a);
      if (Math.abs(fa) < 0.0015 || Math.abs(hi - lo) < 2e-6) return Math.abs(fa) < 0.02 ? a : null;
      if (Math.sign(fa) === Math.sign(fhi)) { hi = a; fhi = fa; if (side === -1) flo /= 2; side = -1; }
      else { lo = a; flo = fa; if (side === 1) fhi /= 2; side = 1; }
    }
    return null;
  }
  function scan(v, center, span, step) {
    const f = a => run(a, v);
    const roots: number[] = []; let pa = center - span, pr = f(pa), bestA = pa, bestD = pr.minD;
    for (let a = pa + step; a <= center + span + 1e-9; a += step) {
      const r = f(a); if (r.minD < bestD) { bestD = r.minD; bestA = a; }
      const fa = r.signedMiss, pf = pr.signedMiss;
      if (Math.sign(fa) !== Math.sign(pf) && Math.min(Math.abs(fa), Math.abs(pf)) < 0.6) { const rt = refine(x => run(x, v).signedMiss, pa, pf, a, fa); if (rt !== null) roots.push(rt); }
      pa = a; pr = r;
    }
    if (roots.length) { roots.sort((p, q) => Math.abs(p - base) - Math.abs(q - base)); return roots[0]; }
    // no line reaches the hole at this speed: return the line that gets closest (golden-section refine)
    let lo = bestA - step, hi = bestA + step; const gr = 0.618;
    for (let i = 0; i < 14; i++) { const m1 = hi - gr * (hi - lo), m2 = lo + gr * (hi - lo); if (f(m1).minD < f(m2).minD) hi = m2; else lo = m1; }
    return (lo + hi) / 2;
  }
  function angleFor(v) {
    const f = a => run(a, v).signedMiss;
    if (lastA !== null) { // local search around the previous solution
      const f0 = f(lastA); if (Math.abs(f0) < 0.0015) return lastA;
      for (let k = 0, s = 0.004; k < 6; k++, s *= 2) {
        for (const sg of [1, -1]) { const a = lastA + sg * s, fa = f(a); if (Math.sign(fa) !== Math.sign(f0)) { const r = refine(f, lastA, f0, a, fa); if (r !== null) return (lastA = r); } }
      }
    }
    return (lastA = scan(v, base, 0.5, 0.035));
  }
  const g = v => { const a = angleFor(v), r = run(a, v); return { a, v, r, f: r.minD > 0.08 ? -r.minD : r.past - target }; }; // can't reach the cup ⇒ treat as short
  let A = g(v0ForFlat(dist + target, stimp)), B: ReturnType<typeof g> | null = null;
  if (Math.abs(A.f) > 0.01) {
    for (let k = 0; k < 16; k++) {
      const v1 = A.f < 0 ? A.v * 1.2 : A.v / 1.2;
      B = g(v1); if (Math.sign(B.f) !== Math.sign(A.f)) break; A = B; B = null;
    }
    if (B) {
      let side = 0;
      for (let i = 0; i < 30; i++) {
        const v = (A.v * B.f - B.v * A.f) / (B.f - A.f), C = g(v);
        if (Math.abs(C.f) < 0.008) { A = C; break; }
        if (Math.sign(C.f) === Math.sign(B.f)) { B = C; if (side === -1) A.f /= 2; side = -1; }
        else { A = C; if (side === 1) B.f /= 2; side = 1; }
        if (i === 29) A = C;
      }
    }
  }
  const angle = A.a, v0 = A.v;
  let da = angle - base; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  const path = simulate(T, { x: ball.x, z: ball.z, angle, v0, stimp, hole, holeActive: false, dt: 0.001, record: true });
  return { angle, v0, path, dist, aimOffset: dist * Math.tan(da), playsLike: flatForV0(v0, stimp) - target, ok: path.minD < R_HOLE * 0.5 };
}

// Speed for which the (hole-covered) roll along `angle` has total length L
export function speedForLength(T: Terrain, stimp: number, ball: Pt, angle: number, L: number) {
  let lo = 0.05, hi = 10;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    const r = simulate(T, { x: ball.x, z: ball.z, angle, v0: m, stimp, holeActive: false, dt: 0.003, record: false, maxT: 25 });
    if (r.len < L) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}
