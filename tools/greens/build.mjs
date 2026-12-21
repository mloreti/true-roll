#!/usr/bin/env node
// Builds real greens for the game from public data:
//   • green, bunker and hole outlines from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL)
//   • bare-earth lidar elevation: USGS 3DEP 1 m DEM (public domain) or Dutch AHN4 0.5 m DTM (CC0)
// Usage: node tools/greens/build.mjs [courseKey ...]
// Downloads are cached in tools/greens/.cache (git-ignored); output goes to public/greens/.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTiff } from './tiff.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = join(ROOT, 'tools/greens/.cache'), OUT = join(ROOT, 'public/greens');
const UA = 'true-roll-green-tool/0.1';
const CELL = 0.5, PAD = 16; // grid spacing (m); grid half-size = furthest outline point + PAD

export const COURSES = {
  'torrey-south': {
    name: 'Torrey Pines South', place: 'San Diego, California', stimp: 11, grass: 'Poa annua',
    osm: { lat: 32.8971363, lon: -117.247647, r: 1400, area: 3600000000 + 21909524 }, // the South course only (North is next door)
    dem: { kind: '3dep', rasters: [['CA_SanDiegoCo_D24', 'USGS 3DEP 1 m lidar DEM (2024)'], ['San_Diego_CA_2014_LiDAR', 'USGS 3DEP 1 m lidar DEM (2014)']] },
  },
  'chambers-bay': {
    name: 'Chambers Bay', place: 'University Place, Washington', stimp: 10.5, grass: 'Fescue / Poa',
    osm: { lat: 47.2065845, lon: -122.5753553, r: 1100 },
    dem: { kind: '3dep', rasters: [['WA_PierceCounty_2020_A20', 'USGS 3DEP 1 m lidar DEM (2020)']] },
  },
  'amsterdam-old': {
    name: 'Amsterdam Old Course', place: 'Amsterdam, Netherlands', stimp: 10, grass: 'Bentgrass / Poa',
    osm: { lat: 52.3200157, lon: 4.9343517, r: 1100 },
    dem: { kind: 'ahn', label: 'AHN4 0.5 m lidar DTM (Netherlands)' },
  },
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function cached(file, fetcher) {
  const p = join(CACHE, file);
  if (existsSync(p)) return readFileSync(p);
  mkdirSync(dirname(p), { recursive: true });
  const buf = await fetcher(); writeFileSync(p, buf); return buf;
}
async function get(url, init = {}) {
  for (let k = 0; k < 6; k++) {
    const r = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * (k + 1)); continue; }
    throw new Error(`${r.status} ${url}`);
  }
  throw new Error('gave up: ' + url);
}

// ---------- OSM ----------
async function osmFeatures(key, c) {
  const { lat, lon, r, area } = c.osm, f = area ? '(area.a)' : `(around:${r},${lat},${lon})`;
  const q = `[out:json][timeout:120];${area ? `area(${area})->.a;` : ''}( way["golf"="green"]${f}; way["golf"="bunker"]${f}; way["golf"="hole"]${f}; );out geom tags;`;
  const buf = await cached(`osm/${key}.json`, () => get('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }) }));
  return JSON.parse(buf.toString()).elements;
}

// ---------- geometry ----------
const M_LAT = 110574, mLon = lat => 111320 * Math.cos(lat * Math.PI / 180);
function pip(pts, x, z) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)) : 0; return Math.hypot(px - ax - t * dx, pz - az - t * dz); }
function polyDist(pts, x, z) { let d = 1e9; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) d = Math.min(d, segDist(x, z, pts[j][0], pts[j][1], pts[i][0], pts[i][1])); return pip(pts, x, z) ? -d : d; }
const centroid = pts => { let a = 0, cx = 0, cz = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; a += f; cx += (pts[j][0] + pts[i][0]) * f; cz += (pts[j][1] + pts[i][1]) * f; } return [cx / (3 * a), cz / (3 * a)]; };

// ---------- elevation ----------
// USGS crops mark missing data with exactly 0 (and no nodata tag)
const isBad = (t, v) => !isFinite(v) || Math.abs(v) > 1e4 || v === t.nodata || (t.zeroIsNoData && v === 0);
const coverage = t => { let ok = 0; for (const v of t.data) if (!isBad(t, v)) ok++; return ok / t.data.length; };
/** The newest survey that covers the whole crop (USGS), or AHN. Returns the raster and a label for the data source. */
async function demFor(key, c, id, b) {
  if (c.dem.kind === 'ahn') return { tif: await demCrop(key, c, id, b), label: c.dem.label };
  let best = null;
  for (const [raster, label] of c.dem.rasters) {
    const tif = await demCrop(key, c, `${id}-${raster}`, b, raster), cov = coverage(tif);
    if (cov > 0.98) return { tif, label };
    if (!best || cov > best.cov) best = { tif, label, cov };
  }
  return best;
}
async function demCrop(key, c, id, b, raster = '') { // b: lon0, lat0, lon1, lat1
  const pxLat = CELL / M_LAT, pxLon = CELL / mLon((b[1] + b[3]) / 2); // the grid spacing (sources are 0.5–1 m)
  const w = Math.ceil((b[2] - b[0]) / pxLon), h = Math.ceil((b[3] - b[1]) / pxLat);
  if (c.dem.kind === '3dep') {
    const mosaic = JSON.stringify({ mosaicMethod: 'esriMosaicNorthwest', where: `Name = '${raster}'` }); // one survey only (tiles share its name)
    const url = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?' + new URLSearchParams({
      bbox: b.join(','), bboxSR: '4326', imageSR: '4326', size: `${w},${h}`, format: 'tiff', pixelType: 'F32', compression: 'LZ77',
      interpolation: 'RSP_BilinearInterpolation', mosaicRule: mosaic, f: 'image' });
    return { ...readTiff(await cached(`dem/${key}/${id}.tif`, () => get(url))), zeroIsNoData: true };
  }
  const crs = 'http://www.opengis.net/def/crs/EPSG/0/4326';
  const url = 'https://service.pdok.nl/rws/ahn/wcs/v1_0?' + new URLSearchParams([['SERVICE', 'WCS'], ['VERSION', '2.0.1'], ['REQUEST', 'GetCoverage'], ['COVERAGEID', 'dtm_05m'], ['FORMAT', 'image/tiff'],
    ['SUBSETTINGCRS', crs], ['OUTPUTCRS', crs], ['SUBSET', `Lat(${b[1]},${b[3]})`], ['SUBSET', `Long(${b[0]},${b[2]})`]]);
  return readTiff(await cached(`dem/${key}/${id}.tif`, () => get(url)));
}
function sampler(t) { // bilinear in lon/lat; NaN where there is no data
  const bad = v => isBad(t, v);
  return (lon, lat) => {
    const fx = (lon - t.origin[0]) / t.pixel[0] - 0.5, fy = (t.origin[1] - lat) / t.pixel[1] - 0.5;
    const i = Math.max(0, Math.min(t.W - 2, Math.floor(fx))), j = Math.max(0, Math.min(t.H - 2, Math.floor(fy))), u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fy - j));
    const a = t.data[j * t.W + i], b = t.data[j * t.W + i + 1], c = t.data[(j + 1) * t.W + i], d = t.data[(j + 1) * t.W + i + 1];
    if ([a, b, c, d].some(bad)) return NaN;
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}
function gaussBlur(g, n, sigmaCells) {
  const r = Math.ceil(sigmaCells * 3), k = []; let s = 0;
  for (let i = -r; i <= r; i++) { const w = Math.exp(-i * i / (2 * sigmaCells * sigmaCells)); k.push(w); s += w; }
  const tmp = new Float64Array(g.length), out = new Float64Array(g.length);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 0; for (let m = -r; m <= r; m++) a += g[j * n + Math.max(0, Math.min(n - 1, i + m))] * k[m + r]; tmp[j * n + i] = a / s; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let a = 0; for (let m = -r; m <= r; m++) a += tmp[Math.max(0, Math.min(n - 1, j + m)) * n + i] * k[m + r]; out[j * n + i] = a / s; }
  return out;
}
function fillHoles(g, n) { // nearest-neighbour fill for no-data cells (water, buildings)
  for (let pass = 0; pass < 200; pass++) {
    let left = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!isNaN(g[j * n + i])) continue;
      let s = 0, c = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const v = g[jj * n + ii]; if (!isNaN(v)) { s += v; c++; } }
      if (c) g[j * n + i] = s / c; else left++;
    }
    if (!left) return;
  }
}

// ---------- pins ----------
function choosePins(heightAt, outline, half) {
  const cand = [];
  for (let z = -half; z <= half; z += 0.5) for (let x = -half; x <= half; x += 0.5) {
    if (polyDist(outline, x, z) > -3.2) continue;
    let gx = 0, gz = 0; // slope averaged over a 1.2 m radius
    for (const [ox, oz] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) { gx += (heightAt(x + ox + 0.4, z + oz) - heightAt(x + ox - 0.4, z + oz)) / 0.8; gz += (heightAt(x + ox, z + oz + 0.4) - heightAt(x + ox, z + oz - 0.4)) / 0.8; }
    cand.push({ x, z, s: Math.hypot(gx, gz) / 5 * 100 });
  }
  for (const lim of [2.5, 3.2, 4.5, 99]) {
    const ok = cand.filter(c => c.s <= lim); if (ok.length < 3) continue;
    const pick = [ok.reduce((a, b) => (Math.hypot(a.x, a.z) < Math.hypot(b.x, b.z) ? a : b))];
    while (pick.length < 5) { // farthest-point sampling
      let best = null, bd = 0;
      for (const c of ok) { const d = Math.min(...pick.map(p => Math.hypot(p.x - c.x, p.z - c.z))); if (d > bd) { bd = d; best = c; } }
      if (!best || bd < 6) break; pick.push(best);
    }
    const pins = {}, cz = pick.reduce((a, p) => a + p.z, 0) / pick.length, cx = pick.reduce((a, p) => a + p.x, 0) / pick.length;
    for (const p of pick) {
      const fb = p.z - cz > 3 ? 'Front' : p.z - cz < -3 ? 'Back' : '', lr = p.x - cx > 3 ? 'Right' : p.x - cx < -3 ? 'Left' : '';
      let nm = [fb, lr].filter(Boolean).join(' ') || 'Middle', k = 2; const base = nm;
      while (pins[nm]) nm = `${base} ${k++}`;
      pins[nm] = [+p.x.toFixed(2), +p.z.toFixed(2)];
    }
    return { pins, maxSlope: lim };
  }
  return { pins: { Middle: [0, 0] }, maxSlope: 99 };
}

// ---------- build ----------
async function buildCourse(key) {
  const c = COURSES[key], els = await osmFeatures(key, c);
  const ll = e => e.geometry.map(p => [p.lon, p.lat]);
  const greens = els.filter(e => e.tags.golf === 'green' && e.geometry?.length > 3).map(e => ({ id: e.id, ll: ll(e) }));
  const bunkers = els.filter(e => e.tags.golf === 'bunker' && e.geometry?.length > 3).map(ll);
  const holeNo = e => parseInt(e.tags.ref, 10); // 9-hole courses tag refs like "3/12"
  const holes = els.filter(e => e.tags.golf === 'hole' && holeNo(e) > 0 && e.geometry?.length > 1);
  const seen = new Set(), out = [];
  holes.sort((a, b) => holeNo(a) - holeNo(b));
  for (const hole of holes) {
    const ref = holeNo(hole); if (seen.has(ref)) continue;
    const g = hole.geometry, end = g[g.length - 1], prev = g[g.length - 2];
    // the green this hole plays to: contains the end of the hole line, else the nearest one within 45 m
    const lat0 = end.lat, kx = mLon(lat0);
    const loc = (p, o) => [(p[0] - o.lon) * kx, (p[1] - o.lat) * M_LAT];
    let green = greens.find(gr => pip(gr.ll.map(p => loc(p, end)), 0, 0));
    if (!green) { let bd = 45; for (const gr of greens) { const d = polyDist(gr.ll.map(p => loc(p, end)), 0, 0); if (d < bd) { bd = d; green = gr; } } }
    if (!green) { console.warn(`  hole ${ref}: no green found`); continue; }
    seen.add(ref);
    // local frame: origin at the green's centroid; rotate so the approach comes from the front (+z), like the built-in greens
    const en0 = green.ll.map(p => [(p[0] - end.lon) * kx, (p[1] - end.lat) * M_LAT]), [ce, cn] = centroid(en0);
    const o = { lon: end.lon + ce / kx, lat: end.lat + cn / M_LAT };
    const ax = (end.lon - prev.lon) * kx, an = (end.lat - prev.lat) * M_LAT; // travel direction (east, north)
    const th = -Math.PI / 2 - Math.atan2(-an, ax), C = Math.cos(th), S = Math.sin(th);
    const toLocal = p => { const e = (p[0] - o.lon) * kx, n = (p[1] - o.lat) * M_LAT, z0 = -n; return [e * C - z0 * S, e * S + z0 * C]; };
    const toLL = (x, z) => { const e = x * C + z * S, z0 = -x * S + z * C; return [o.lon + e / kx, o.lat - z0 / M_LAT]; };
    const outline = green.ll.map(toLocal); if (outline.length > 2 && outline[0][0] === outline.at(-1)[0] && outline[0][1] === outline.at(-1)[1]) outline.pop();
    const R = Math.max(...outline.map(p => Math.hypot(p[0], p[1]))), half = Math.ceil((R + PAD) / CELL) * CELL, n = Math.round(2 * half / CELL) + 1;
    // elevation crop covering the rotated grid
    const corners = [[-half, -half], [half, -half], [-half, half], [half, half]].map(([x, z]) => toLL(x, z));
    const pad = 3 / M_LAT, b = [Math.min(...corners.map(p => p[0])) - pad * 1.5, Math.min(...corners.map(p => p[1])) - pad, Math.max(...corners.map(p => p[0])) + pad * 1.5, Math.max(...corners.map(p => p[1])) + pad];
    const { tif, label } = await demFor(key, c, `hole${String(ref).padStart(2, '0')}`, b), at = sampler(tif);
    let g0 = new Float64Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const [lo, la] = toLL(-half + i * CELL, -half + j * CELL); g0[j * n + i] = at(lo, la); }
    const missing = g0.filter(v => isNaN(v)).length; fillHoles(g0, n);
    // 1 m sources were upsampled bilinearly: smooth a little more to remove the kinks between source cells
    const sm = gaussBlur(g0, n, c.dem.kind === 'ahn' ? 0.9 : 1.3);
    const ci = Math.round(half / CELL), base = sm[ci * n + ci];
    const heightAt = (x, z) => { const fx = Math.max(0, Math.min(n - 1.001, (x + half) / CELL)), fz = Math.max(0, Math.min(n - 1.001, (z + half) / CELL)), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; return (sm[j * n + i] * (1 - u) + sm[j * n + i + 1] * u) * (1 - v) + (sm[(j + 1) * n + i] * (1 - u) + sm[(j + 1) * n + i + 1] * u) * v - base; };
    const mm = new Int16Array(n * n); for (let k = 0; k < n * n; k++) mm[k] = Math.max(-32000, Math.min(32000, Math.round((sm[k] - base) * 1000)));
    const bk = bunkers.map(p => p.map(toLocal)).filter(p => p.some(([x, z]) => Math.abs(x) < half && Math.abs(z) < half));
    const { pins, maxSlope } = choosePins(heightAt, outline, half);
    // stats for the log: slope across the putting surface
    let sMax = 0, sSum = 0, sN = 0, hMin = 1e9, hMax = -1e9;
    for (let z = -half; z <= half; z += 0.5) for (let x = -half; x <= half; x += 0.5) {
      if (polyDist(outline, x, z) > -0.5) continue;
      const s = Math.hypot(heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5)) * 100; sMax = Math.max(sMax, s); sSum += s; sN++;
      const h = heightAt(x, z); hMin = Math.min(hMin, h); hMax = Math.max(hMax, h);
    }
    const area = Math.abs(outline.reduce((a, p, i) => { const q = outline[(i + 1) % outline.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const id = `${key}-${String(ref).padStart(2, '0')}`;
    const rec = {
      id, course: c.name, place: c.place, hole: ref, stimp: c.stimp, grass: c.grass, source: label,
      origin: [+o.lat.toFixed(7), +o.lon.toFixed(7)], rotDeg: +(th * 180 / Math.PI).toFixed(2),
      cell: CELL, n, half, heights: Buffer.from(mm.buffer).toString('base64'),
      outline: outline.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]), bunkers: bk.map(p => p.map(q => [+q[0].toFixed(2), +q[1].toFixed(2)])),
      pins, stats: { areaM2: Math.round(area), meanSlopePct: +(sSum / sN).toFixed(2), maxSlopePct: +sMax.toFixed(1), reliefM: +(hMax - hMin).toFixed(2), pinSlopeLimitPct: maxSlope, missingCells: missing },
    };
    writeFileSync(join(OUT, `${id}.json`), JSON.stringify(rec));
    out.push({ id, source: label, hole: ref, area: rec.stats.areaM2, stats: rec.stats, pins: Object.keys(pins).length });
    console.log(`  ${id}: ${n}×${n}, ${rec.stats.areaM2} m², mean slope ${rec.stats.meanSlopePct}%, max ${rec.stats.maxSlopePct}%, relief ${rec.stats.reliefM} m, ${Object.keys(pins).length} pins ≤${maxSlope}%${missing ? `, ${missing} no-data cells filled` : ''}`);
    await sleep(c.dem.kind === 'ahn' ? 300 : 600);
  }
  return { key, name: c.name, place: c.place, source: [...new Set(out.map(g => g.source))].join(' · '), greens: out.map(g => ({ id: g.id, hole: g.hole, area: g.area })) };
}

mkdirSync(OUT, { recursive: true });
const keys = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(COURSES);
const idxPath = join(OUT, 'index.json'), index = existsSync(idxPath) ? JSON.parse(readFileSync(idxPath, 'utf8')) : { courses: [] };
for (const k of keys) {
  console.log(`${COURSES[k].name}`);
  const course = await buildCourse(k);
  index.courses = index.courses.filter(x => x.key !== k).concat(course);
}
index.courses.sort((a, b) => Object.keys(COURSES).indexOf(a.key) - Object.keys(COURSES).indexOf(b.key));
index.attribution = 'Green, bunker and hole outlines © OpenStreetMap contributors (ODbL). Elevation: USGS 3D Elevation Program (public domain); AHN4, Rijkswaterstaat (CC0).';
writeFileSync(idxPath, JSON.stringify(index, null, 1));
console.log('wrote', idxPath);
