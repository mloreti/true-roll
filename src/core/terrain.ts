// Green geometry: analytic height fields modelled on classic template greens, plus imported grids.
// Coordinates: x = east (right from the front), z = south (front of green), y up. Heights in metres.
import { clamp, smoothstep, mulberry32 } from './units';

export type HFn = (x: number, z: number) => number;
export interface GreenDef {
  name: string; style: string; grass: string; stimp: number; falloff: number; stripe: number;
  grain?: { x: number; z: number; s: number };
  shape: { rx: number; rz: number; rot: number; harm: number[][] };
  /** [angle°, gap m, half-length m, half-width m] */
  bunkers: number[][];
  h: HFn;
  pins: Record<string, number[]>;
  /** Real greens: outlines in local metres (from OpenStreetMap), built by tools/greens. */
  real?: { id: string; course: string; place: string; hole: number; source: string; half: number; outline: number[][]; bunkers: number[][][] };
}
export interface Bunker { x: number; z: number; rl: number; rw: number; rot: number; c: number; s: number }
export interface Terrain {
  def: GreenDef; h: HFn; grad(x: number, z: number): [number, number]; edge: HFn; zone(x: number, z: number): number;
  bunkers: Bunker[]; bunkerQ: HFn; bound: number; radiusAt(th: number): number; grain: GreenDef['grain'] | null;
  /** Real greens: distance fields on a square grid (x0..x0+size): signed distance to the green edge (m) and bunker q. */
  zoneGrid?: { n: number; x0: number; size: number; edge: Float32Array; bq: Float32Array };
  /** Grain that varies across the surface (lesson greens); overrides `grain` when set. */
  grainAt?: (x: number, z: number) => { x: number; z: number; s: number } | null;
}

// ---------- height-field building blocks (metres) ----------
export const H = {
  plane: (sx, sz) => (x, z) => sx * x + sz * z,
  gauss: (x0, z0, a, sx, sz = sx) => (x, z) => a * Math.exp(-((x - x0) ** 2 / (2 * sx * sx) + (z - z0) ** 2 / (2 * sz * sz))),
  plateau: (x0, z0, R, a, w) => (x, z) => a * 0.5 * (1 - Math.tanh((Math.hypot(x - x0, z - z0) - R) / w)),
  tier: (ang, off, a, w) => { const c = Math.cos(ang), s = Math.sin(ang); return (x, z) => a * 0.5 * (1 + Math.tanh((x * c + z * s - off) / w)); },
  swale: (ang, off, a, w) => { const c = Math.cos(ang), s = Math.sin(ang); return (x, z) => { const u = x * c + z * s - off; return a * Math.exp(-u * u / (2 * w * w)); }; },
  bowl: (x0, z0, k, rmax) => (x, z) => { const r = Math.hypot(x - x0, z - z0); return r < rmax ? k * r * r : k * rmax * rmax + 2 * k * rmax * (r - rmax); },
  micro: (seed, amp = 0.004, n = 6) => {
    const r = mulberry32(seed), w = [];
    for (let i = 0; i < n; i++) { const ang = r() * Math.PI * 2, lam = 5 + r() * 9, k = 2 * Math.PI / lam; w.push([Math.cos(ang) * k, Math.sin(ang) * k, r() * 6.283, amp * (0.5 + r())]); }
    return (x, z) => { let h = 0; for (const q of w) h += q[3] * Math.sin(q[0] * x + q[1] * z + q[2]); return h; };
  },
};
export const sum = (...fs) => (x, z) => { let h = 0; for (const f of fs) h += f(x, z); return h; };

// ---------- Greens: modelled on classic golden-age template greens ----------
// Coordinates: x = east (right from the front), z = south (front of green), y up. Slopes are rise/run.
export function makeGreens(): Record<string, GreenDef> {
  return {
    practice: {
      name: 'Practice Green', style: 'Tour practice green — gentle back-to-front tilt with two soft humps', grass: 'Bentgrass', stimp: 11, falloff: 0.22, stripe: 0.35,
      shape: { rx: 16, rz: 12.5, rot: 0.15, harm: [[2, 0.06, 0.4], [3, 0.05, 1.9], [5, 0.025, 0.7]] },
      bunkers: [[150, 1.6, 2.4, 5.5], [25, 1.8, 2.2, 4.5], [265, 2.2, 2.0, 4]],
      h: sum(H.plane(0.004, -0.011), H.gauss(4, -4, 0.07, 3.8), H.gauss(-6, 4, -0.05, 3.4), H.micro(11)),
      pins: { 'Center': [-2.5, 3], 'Back Left': [-7, -6], 'Back Right': [7, -5], 'Front Left': [-6, 6], 'Front Right': [8, 5] },
    },
    redan: {
      name: 'Redan', style: 'Template: Redan — the whole green falls from front-right to back-left', grass: 'Bentgrass', stimp: 11, falloff: 0.3, stripe: -0.5,
      shape: { rx: 19, rz: 10.5, rot: -0.45, harm: [[2, 0.04, 1.0], [3, 0.05, 0.3], [4, 0.02, 2.0]] },
      bunkers: [[90, 1.5, 2.6, 7.5], [215, 1.8, 2.2, 5]],
      h: sum(H.plane(0.0165, 0.0135), H.gauss(13, 4, 0.16, 3.6, 3), H.micro(23)),
      pins: { 'Middle': [0, 0], 'Back Left': [-9, -3], 'Front Right': [4, 2.5], 'Back Center': [-4, -3.75] },
    },
    biarritz: {
      name: 'Biarritz', style: 'Template: Biarritz — a deep swale splits front and back plateaus', grass: 'Bentgrass', stimp: 11, falloff: 0.25, stripe: 1.4,
      shape: { rx: 11.5, rz: 21, rot: 0.05, harm: [[2, 0.03, 0.0], [3, 0.03, 1.2], [5, 0.02, 0.5]] },
      bunkers: [[0, 1.6, 2.2, 8], [180, 1.6, 2.2, 8]],
      h: sum(H.swale(Math.PI / 2, 0, -0.5, 2.6), H.plane(0.006, -0.008), H.micro(37)),
      pins: { 'Front Plateau': [0, 12], 'Back Plateau': [-2, -12], 'In the Swale': [1, 0.3], 'Back Right': [4, -16] },
    },
    punchbowl: {
      name: 'Punchbowl', style: 'Template: Punchbowl — surrounding banks gather the ball to the middle', grass: 'Bentgrass', stimp: 11, falloff: -0.1, stripe: 0.8,
      shape: { rx: 14.5, rz: 13, rot: 0.3, harm: [[2, 0.04, 0.2], [3, 0.06, 2.2], [4, 0.03, 0.9]] },
      bunkers: [[60, 2.0, 2.2, 4.5], [200, 2.2, 2.0, 5]],
      h: sum(H.bowl(-1, 1, 0.0012, 16), H.plane(0.004, -0.007), H.micro(47)),
      pins: { 'Center': [-1, 1], 'Left Bank': [-7, 0], 'Back': [0, -7], 'Front Right': [5, 6] },
    },
    plateau: {
      name: 'Double Plateau', style: 'Template: Double Plateau — raised decks front-left and back-right', grass: 'Bentgrass', stimp: 11.5, falloff: 0.3, stripe: -0.2,
      shape: { rx: 18, rz: 14, rot: -0.2, harm: [[2, 0.05, 0.6], [3, 0.04, 2.5], [5, 0.02, 1.3]] },
      bunkers: [[120, 1.6, 2.2, 5], [300, 1.6, 2.2, 5], [210, 2.0, 2.0, 4]],
      h: sum(H.plateau(-7, 5, 4.2, 0.32, 1.6), H.plateau(7.5, -5, 4.6, 0.38, 1.6), H.plane(0.002, -0.01), H.micro(41)),
      pins: { 'Front-Left Deck': [-7, 5.5], 'Back-Right Deck': [7.5, -5], 'Low Valley': [0, 1], 'Back Left': [-8, -6], 'Front Right': [9, 6] },
    },
    crown: {
      name: 'Turtleback', style: 'Crowned "turtleback" — everything sheds off the edges', grass: 'Bentgrass', stimp: 12, falloff: 0.35, stripe: 0.1,
      shape: { rx: 15, rz: 12, rot: 0.1, harm: [[2, 0.03, 1.1], [3, 0.04, 0.2], [4, 0.03, 2.0]] },
      bunkers: [[45, 1.5, 2.2, 5], [160, 1.5, 2.2, 5], [270, 1.8, 2, 4.5]],
      h: sum(H.gauss(0.5, -0.5, 0.45, 8.5, 7), H.plane(0, -0.006), H.micro(53)),
      pins: { 'Crown': [0.5, -0.5], 'Left Shoulder': [-6, 0], 'Back Shoulder': [2.5, -2.5], 'Front Right': [2.5, 2] },
    },
    bermuda: {
      name: 'Two-Tier (Bermuda)', style: 'Back tier over front; Bermuda grain runs west toward the water', grass: 'Bermuda (ultradwarf)', stimp: 12, falloff: 0.3, stripe: 1.57,
      grain: { x: -1, z: 0, s: 1 },
      shape: { rx: 16, rz: 14, rot: 0, harm: [[2, 0.05, 2.3], [3, 0.04, 0.5], [4, 0.03, 1.7]] },
      bunkers: [[20, 1.6, 2.2, 5], [140, 1.8, 2.2, 5.5]],
      h: sum(H.tier(-Math.PI / 2, 0.5, 0.42, 1.5), H.plane(0.004, -0.011), H.micro(67)),
      pins: { 'Back Tier': [3, -8], 'Front Tier': [-4, 7], 'Front Right': [8, 6], 'Back Left': [-7, -7] },
    },
  };
}
export const GREENS = makeGreens();
/** The hand-built template greens (the Daily Round draws only from these, so past rounds never change). */
export const TEMPLATE_KEYS = Object.keys(GREENS);

// Catmull-Rom bicubic sampler over a regular grid (for imported real-world data)
export function gridSampler(data, cols, rows, W, D) {
  const dx = W / (cols - 1), dz = D / (rows - 1);
  const at = (i, j) => data[clamp(j, 0, rows - 1) * cols + clamp(i, 0, cols - 1)];
  const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  return (x, z) => {
    const fx = (clamp(x, -W / 2, W / 2) + W / 2) / dx, fz = (clamp(z, -D / 2, D / 2) + D / 2) / dz;
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const r0 = cr(at(i - 1, j - 1), at(i, j - 1), at(i + 1, j - 1), at(i + 2, j - 1), tx);
    const r1 = cr(at(i - 1, j), at(i, j), at(i + 1, j), at(i + 2, j), tx);
    const r2 = cr(at(i - 1, j + 1), at(i, j + 1), at(i + 1, j + 1), at(i + 2, j + 1), tx);
    const r3 = cr(at(i - 1, j + 2), at(i, j + 2), at(i + 1, j + 2), at(i + 2, j + 2), tx);
    return cr(r0, r1, r2, r3, tz);
  };
}
export function makeCustomGreen(data: ArrayLike<number>, cols: number, rows: number, W: number, D: number, name?: string): GreenDef {
  // separable blur to remove 8-bit quantisation terraces
  const tmp = new Float32Array(data.length), out = Float32Array.from(data);
  const rad = 2, k = [1, 4, 6, 4, 1];
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { let s = 0, w = 0; for (let m = -rad; m <= rad; m++) { const ii = clamp(i + m, 0, cols - 1); s += out[j * cols + ii] * k[m + rad]; w += k[m + rad]; } tmp[j * cols + i] = s / w; }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { let s = 0, w = 0; for (let m = -rad; m <= rad; m++) { const jj = clamp(j + m, 0, rows - 1); s += tmp[jj * cols + i] * k[m + rad]; w += k[m + rad]; } out[j * cols + i] = s / w; }
  }
  const samp = gridSampler(out, cols, rows, W, D);
  const c0 = samp(0, 0);
  return {
    name: name || 'Imported Green', style: 'Imported height data (' + cols + '×' + rows + ' samples, ' + W.toFixed(1) + '×' + D.toFixed(1) + ' m)', grass: 'Bentgrass', stimp: 11, falloff: 0.2, stripe: 0.3,
    shape: { rx: W * 0.46, rz: D * 0.46, rot: 0, harm: [[2, 0, 0], [3, 0, 0], [4, 0, 0]] }, bunkers: [],
    h: (x, z) => samp(x, z) - c0,
    pins: { 'Center': [0, 0], 'Left': [-W * 0.25, 0], 'Right': [W * 0.25, 0], 'Back': [0, -D * 0.25], 'Front': [0, D * 0.25] },
  };
}

// ---------- real greens (tools/greens → public/greens/*.json) ----------
export interface RealGreenFile {
  id: string; course: string; place: string; hole: number; stimp: number; grass: string; source: string;
  cell: number; n: number; half: number; heights: string; outline: number[][]; bunkers: number[][][]; pins: Record<string, number[]>;
}
export function makeRealGreen(f: RealGreenFile): GreenDef {
  const bin = atob(f.heights), mm = new Int16Array(f.n * f.n), dv = new DataView(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) dv.setUint8(i, bin.charCodeAt(i));
  for (let i = 0; i < mm.length; i++) mm[i] = dv.getInt16(i * 2, true);
  const data = Float32Array.from(mm, v => v / 1000), W = 2 * f.half, samp = gridSampler(data, f.n, f.n, W, W);
  let R = 0; for (const p of f.outline) R = Math.max(R, Math.hypot(p[0], p[1]));
  return {
    name: `${f.course} · ${f.hole}`, style: `${f.place} · ${f.source}`, grass: f.grass, stimp: f.stimp, falloff: 0, stripe: 0.6,
    shape: { rx: R, rz: R, rot: 0, harm: [] }, bunkers: [], h: samp, pins: f.pins,
    real: { id: f.id, course: f.course, place: f.place, hole: f.hole, source: f.source, half: f.half, outline: f.outline, bunkers: f.bunkers },
  };
}
function pointInPoly(pts: number[][], x: number, z: number) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const xi = pts[i][0], zi = pts[i][1], xj = pts[j][0], zj = pts[j][1]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
function polySD(pts: number[][], x: number, z: number) {
  let d = 1e9;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = pts[j][0], az = pts[j][1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l = dx * dx + dz * dz;
    const t = l ? clamp(((x - ax) * dx + (z - az) * dz) / l, 0, 1) : 0; d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return pointInPoly(pts, x, z) ? -d : d;
}
/** Signed distance to the green edge and a bunker q (< 1 inside sand) on a 0.25 m grid, so lookups are cheap. */
function realZoneGrid(r: NonNullable<GreenDef['real']>) {
  const step = 0.25, x0 = -r.half, size = 2 * r.half, n = Math.round(size / step) + 1;
  const edge = new Float32Array(n * n), bq = new Float32Array(n * n).fill(99);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) edge[j * n + i] = polySD(r.outline, x0 + i * step, x0 + j * step);
  for (const b of r.bunkers) {
    let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9; for (const p of b) { a0 = Math.min(a0, p[0]); a1 = Math.max(a1, p[0]); c0 = Math.min(c0, p[1]); c1 = Math.max(c1, p[1]); }
    const i0 = Math.max(1, Math.floor((a0 - 3 - x0) / step)), i1 = Math.min(n - 2, Math.ceil((a1 + 3 - x0) / step)), j0 = Math.max(1, Math.floor((c0 - 3 - x0) / step)), j1 = Math.min(n - 2, Math.ceil((c1 + 3 - x0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = 1 + 0.25 * polySD(b, x0 + i * step, x0 + j * step); if (q < bq[j * n + i]) bq[j * n + i] = q; }
  }
  return { n, x0, size, edge, bq };
}

export function makeTerrain(def: GreenDef): Terrain {
  if (def.real) return makeRealTerrain(def);
  const sh = def.shape, cr = Math.cos(sh.rot), sr = Math.sin(sh.rot);
  function radiusAt(th) {
    const ct = Math.cos(th), st = Math.sin(th);
    const re = sh.rx * sh.rz / Math.sqrt((sh.rz * ct) ** 2 + (sh.rx * st) ** 2);
    let m = 1; for (const q of sh.harm) m += q[1] * Math.cos(q[0] * th + q[2]);
    return re * m;
  }
  // approx. signed distance to green edge (m): <0 on green, 0..0.9 collar, >0.9 rough
  function edge(x, z) { const lx = x * cr + z * sr, lz = -x * sr + z * cr; return Math.hypot(lx, lz) - radiusAt(Math.atan2(lz, lx)); }
  const bunkers = (def.bunkers || []).map(b => {
    const th = b[0] * Math.PI / 180, R = radiusAt(th) + b[1] + 0.6 + b[2];
    const lx = Math.cos(th) * R, lz = Math.sin(th) * R;
    return { x: lx * cr - lz * sr, z: lx * sr + lz * cr, rl: b[2], rw: b[3], rot: th + sh.rot, c: 1, s: 0 } as Bunker;
  });
  function bunkerQ(x, z) {
    let q = 99;
    for (const b of bunkers) { const dx = x - b.x, dz = z - b.z; const a = dx * b.c + dz * b.s, t = -dx * b.s + dz * b.c; q = Math.min(q, Math.hypot(a / b.rl, t / b.rw)); }
    return q;
  }
  let bound = 0; { let m = 1; for (const q of sh.harm) m += Math.abs(q[1]); bound = Math.max(sh.rx, sh.rz) * m; }
  let rMin = 1e9; for (let a = 0; a < 6.2832; a += 0.01) rMin = Math.min(rMin, radiusAt(a));
  const rIn2 = Math.max(0, rMin - 1.5) ** 2; // points inside this circle are certainly on the green
  for (const b of bunkers) { b.c = Math.cos(b.rot); b.s = Math.sin(b.rot); }
  const base = def.h(0, 0) - (def.falloff || 0);
  function h(x, z) {
    if (x * x + z * z < rIn2) return def.h(x, z);
    const e = edge(x, z);
    let y = def.h(x, z);
    if (e > 0.8) {
      y -= (def.falloff || 0) * smoothstep(0.8, 7, e);
      if (e > 9) { // blend into gently rolling surrounds far from the green
        const far = base + 0.9 * Math.sin(x * 0.045 + 1.3) * Math.sin(z * 0.038 + 0.4) + 0.5 * Math.sin(x * 0.11 - z * 0.07);
        y += (far - y) * smoothstep(9, 45, e);
      }
    }
    if (bunkers.length) { const q = bunkerQ(x, z); if (q < 1.5) y += 0.09 * Math.exp(-(((q - 1.12) / 0.13) ** 2)) - 0.5 * smoothstep(1.02, 0.45, q); }
    return y;
  }
  const EPS = 0.01;
  function grad(x: number, z: number): [number, number] { return [(h(x + EPS, z) - h(x - EPS, z)) / (2 * EPS), (h(x, z + EPS) - h(x, z - EPS)) / (2 * EPS)]; }
  function zone(x, z) { if (x * x + z * z < rIn2) return 0; if (bunkers.length && bunkerQ(x, z) < 0.97) return 3; const e = edge(x, z); return e <= 0 ? 0 : e < 0.9 ? 1 : 2; }
  return { def, h, grad, edge, zone, bunkers, bunkerQ, bound, radiusAt, grain: def.grain || null };
}

function makeRealTerrain(def: GreenDef): Terrain {
  const r = def.real!, Z = realZoneGrid(r), step = Z.size / (Z.n - 1);
  const lerp = (g: Float32Array, x: number, z: number) => {
    const fx = clamp((x - Z.x0) / step, 0, Z.n - 1.0001), fz = clamp((z - Z.x0) / step, 0, Z.n - 1.0001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = Z.n;
    return (g[j * n + i] * (1 - u) + g[j * n + i + 1] * u) * (1 - v) + (g[(j + 1) * n + i] * (1 - u) + g[(j + 1) * n + i + 1] * u) * v;
  };
  const lim = r.half;
  const edge = (x: number, z: number) => { const e = lerp(Z.edge, x, z), ox = Math.max(0, Math.abs(x) - lim), oz = Math.max(0, Math.abs(z) - lim); return ox || oz ? e + Math.hypot(ox, oz) : e; };
  const bunkerQ = (x: number, z: number) => Math.abs(x) > lim || Math.abs(z) > lim ? 99 : lerp(Z.bq, x, z);
  let bound = 0; for (const p of r.outline) bound = Math.max(bound, Math.hypot(p[0], p[1]));
  const RA = 360, radii = new Float32Array(RA); // furthest on-green point along each bearing
  for (let k = 0; k < RA; k++) { const a = k / RA * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); let best = 0.5; for (let d = 0; d <= bound + 1; d += 0.1) if (edge(c * d, s * d) < 0) best = d; radii[k] = best; }
  const radiusAt = (th: number) => { let f = (th / (Math.PI * 2)) % 1; if (f < 0) f += 1; const k = f * RA, i = Math.floor(k) % RA; return radii[i] + (radii[(i + 1) % RA] - radii[i]) * (k - Math.floor(k)); };
  const h = def.h, EPS = 0.01;
  const grad = (x: number, z: number): [number, number] => [(h(x + EPS, z) - h(x - EPS, z)) / (2 * EPS), (h(x, z + EPS) - h(x, z - EPS)) / (2 * EPS)];
  const zone = (x: number, z: number) => { if (bunkerQ(x, z) < 0.97) return 3; const e = edge(x, z); return e <= 0 ? 0 : e < 0.9 ? 1 : 2; };
  return { def, h, grad, edge, zone, bunkers: [], bunkerQ, bound, radiusAt, grain: null, zoneGrid: Z };
}
