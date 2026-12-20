// Top-down mini map of a green for the test briefing: zones, bunkers, hole and every ball position.
// Slope shading and contour lines are only drawn when the test allows contour aids.
import { type Pt, type Terrain } from '../core';

export function drawGreenMap(cv: HTMLCanvasElement, T: Terrain, hole: Pt, balls: Pt[], showSlope: boolean) {
  const css = cv.clientWidth || 220, dpr = Math.min(2, devicePixelRatio || 1), N = Math.round(css * dpr);
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  // frame the putts: centred on the hole and balls, with room around them (at least 10 m across)
  const P = [hole, ...balls];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.max(5, Math.max(x1 - x0, z1 - z0) / 2 * 1.3 + 2);
  const m = (2 * R) / N, toPx = (x: number, z: number) => [(x - cx + R) / m, (z - cz + R) / m];

  ctx.imageSmoothingEnabled = true; ctx.drawImage(greenImage(T, cx, cz, R, Math.min(N, 260), showSlope), 0, 0, N, N);

  // putt lines, balls, hole
  const [hx, hy] = toPx(hole.x, hole.z), u = N / 220;
  ctx.setLineDash([3 * u, 4 * u]); ctx.lineWidth = 1.2 * u; ctx.strokeStyle = 'rgba(255,255,255,.55)';
  for (const p of balls) { const [x, y] = toPx(p.x, p.z); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(hx, hy); ctx.stroke(); }
  ctx.setLineDash([]);
  balls.forEach((p, i) => {
    const [x, y] = toPx(p.x, p.z);
    ctx.beginPath(); ctx.arc(x, y, 7.5 * u, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 1.5 * u; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.stroke();
    ctx.fillStyle = '#16301a'; ctx.font = `700 ${9 * u}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), x, y + 0.5 * u);
  });
  ctx.beginPath(); ctx.arc(hx, hy, 5 * u, 0, 7); ctx.fillStyle = '#0b0f0b'; ctx.fill(); ctx.lineWidth = 2 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy - 20 * u); ctx.strokeStyle = '#f4f4f4'; ctx.lineWidth = 1.5 * u; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(hx, hy - 20 * u); ctx.lineTo(hx + 11 * u, hy - 16.5 * u); ctx.lineTo(hx, hy - 13 * u); ctx.closePath(); ctx.fillStyle = '#e9c64a'; ctx.fill();
}

/** Top-down render of the square (cx±R, cz±R) at n×n px: zones, bunkers and, when allowed, slope shading + 3 cm contours. */
export function greenImage(T: Terrain, cx: number, cz: number, R: number, n: number, showSlope: boolean) {
  // height grid (one sample per pixel at low res, then scaled up)
  const s = (2 * R) / n, hg = new Float32Array(n * n), zg = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = cx - R + (i + 0.5) * s, z = cz - R + (j + 0.5) * s, k = j * n + i;
    hg[k] = T.h(x, z); zg[k] = T.zone(x, z);
  }
  const img = new ImageData(n, n), d = img.data, step = 0.03;
  const base = [[104, 170, 78], [80, 140, 60], [44, 88, 40], [222, 203, 150]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, zn = zg[k]; let [r, g, b] = base[zn];
    if (zn !== 3) {
      const hx = hg[j * n + Math.min(n - 1, i + 1)] - hg[j * n + Math.max(0, i - 1)], hz = hg[Math.min(n - 1, j + 1) * n + i] - hg[Math.max(0, j - 1) * n + i];
      const relief = showSlope || zn === 2 ? 1 : 0;
      const sh = relief * Math.max(-0.35, Math.min(0.35, (-hx - hz) / (2 * s) * (showSlope && zn < 2 ? 9 : 3)));
      r *= 1 + sh; g *= 1 + sh; b *= 1 + sh;
      if (showSlope && zn < 2) { // contour lines every 3 cm
        const c = Math.floor(hg[k] / step);
        if ((i < n - 1 && Math.floor(hg[k + 1] / step) !== c) || (j < n - 1 && Math.floor(hg[k + n] / step) !== c)) { r = r * 0.7 + 255 * 0.3; g = g * 0.7 + 255 * 0.3; b = b * 0.7 + 255 * 0.3; }
      }
    }
    const o = k * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = n; tmp.getContext('2d').putImageData(img, 0, 0);
  return tmp;
}
/** Square that holds the whole putting surface plus its collar (bunkers may be cropped at the edges). */
export function fullGreenFrame(T: Terrain) {
  let R = 0; for (let a = 0; a < 6.283; a += 0.05) R = Math.max(R, T.radiusAt(a));
  return { cx: 0, cz: 0, R: R + 1.8 };
}
