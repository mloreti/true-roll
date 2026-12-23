// Read Lab: quick-fire green-reading drills with no stroke. Break call (pick your aim point, then see the true line)
// and Fall line (find the straight-uphill line into the hole). Tracks how much of the break you read, by category.
import { FT, IN, TEMPLATE_KEYS, clamp, simulate, solveIdeal, type IdealResult, type Pt } from '../core';
import { menuGo } from './menu';
import { applyAids } from './aids';
import { viewPreset } from './camera';
import { fmtFI } from './format';
import { updateInfo } from './hud';
import { REAL, ensureGreen, loadRealIndex } from './realGreens';
import { breakVerdict, hideResult } from './shot';
import { enterGame, showMenu } from './sessions';
import { S, SAVE, dirTo, persist, terrainFor } from './state';
import { $, closeModal, openModal } from './ui';
import { loadGreen, setBall, setHole } from './world';
import { VH } from '../render/engine';
import { clearLines, lift, ribSim, ribSurf, setLine } from '../render/lines';
import { aimMarker, ball, cupGroup, flag, putter } from '../render/props';
import { U } from '../render/terrainMesh';
import { TOUCH } from '../device';

type Drill = 'break' | 'fall';
interface Rep { d: Drill; t: number; g: string; ft?: number; ideal?: number; user?: number; up?: number; deg?: number; slope?: number; score: number; lvl: number }
interface Lab { drill: Drill; n: number; reps: Rep[]; cur: any; busy: boolean }
const PER_SESSION = 10, ACCENT = '#c792ff', CUP = 4.25;
/** Difficulty: putt length, how clear the break is, green speed and which greens. */
const LEVELS = [
  { name: 'Clear breaks', ft: [8, 15], minBreak: 5, stimp: 10, real: false },
  { name: 'Mid-range', ft: [10, 22], minBreak: 3, stimp: 11, real: false },
  { name: 'Subtle reads', ft: [12, 30], minBreak: 0, stimp: 11.5, real: true },
  { name: 'Tour reads', ft: [15, 40], minBreak: 0, stimp: 12.5, real: true },
];
let L: Lab | null = null;

function store() { return (SAVE.readLab ||= { reps: [] as Rep[], level: 0 }); }
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const wait = () => new Promise(r => setTimeout(r, 0));

// ---------- stats ----------
/** Share of the true break you played (100% = perfect, < 100% = under-read). Straight-ish putts are left out. */
function readPct(R: Rep[]) { const B = R.filter(r => r.d === 'break' && Math.abs(r.ideal) >= 2); if (!B.length) return null; return 100 * B.reduce((a, r) => a + r.user * Math.sign(r.ideal), 0) / B.reduce((a, r) => a + Math.abs(r.ideal), 0); }
const avg = (R: Rep[], f: (r: Rep) => number) => R.length ? R.reduce((a, r) => a + f(r), 0) / R.length : null;
const CATS: [string, (r: Rep) => boolean][] = [
  ['All putts', () => true], ['Right-to-left', r => r.ideal > 0], ['Left-to-right', r => r.ideal < 0],
  ['Uphill', r => r.up > 0], ['Downhill', r => r.up < 0], ['Under 15 ft', r => r.ft < 15], ['15 ft and longer', r => r.ft >= 15],
];
function breakTable(R: Rep[]) {
  const B = R.filter(r => r.d === 'break'); if (!B.length) return '';
  const rows = CATS.map(([nm, f]) => { const S2 = B.filter(f); if (S2.length < 2 && nm !== 'All putts') return ''; const p = readPct(S2);
    return `<tr><td>${nm}</td><td>${S2.length}</td><td>${avg(S2, r => Math.abs(r.user - r.ideal)).toFixed(1)}″</td><td class="${p == null ? '' : p < 85 ? 'under' : p > 115 ? 'over' : 'good'}">${p == null ? '—' : p.toFixed(0) + '%'}</td></tr>`; }).join('');
  return `<table class="rtable"><tr><th>Putts</th><th>Reads</th><th>Avg miss</th><th>Break played</th></tr>${rows}</table>`;
}
function insight(R: Rep[]) {
  const B = R.filter(r => r.d === 'break'); if (B.length < 3) return '';
  let worst = null as null | { nm: string; p: number };
  for (const [nm, f] of CATS.slice(1)) { const S2 = B.filter(f); if (S2.length < 3) continue; const p = readPct(S2); if (p != null && (!worst || Math.abs(p - 100) > Math.abs(worst.p - 100))) worst = { nm, p }; }
  const all = readPct(B); if (all == null) return '';
  const main = Math.abs(all - 100) < 12 ? `You play about the right amount of break overall (${all.toFixed(0)}%).` : all < 100 ? `You under-read: you play ${all.toFixed(0)}% of the real break.` : `You over-read: you play ${all.toFixed(0)}% of the real break.`;
  const wrong = B.filter(r => Math.abs(r.ideal) >= 2 && Math.sign(r.user) !== Math.sign(r.ideal)).length;
  const tend = worst && Math.abs(worst.p - 100) >= 15 ? ` Biggest tendency: ${worst.nm.toLowerCase()} putts, where you play ${worst.p.toFixed(0)}%.` : '';
  return `<p class="rinsight">${main}${tend}${wrong ? ` ${wrong} read${wrong > 1 ? 's' : ''} went the wrong way.` : ''}</p>`;
}

// ---------- screens ----------
/** Reading handicap from the last 50 reads (needs 10): a 90 average is scratch, each point below adds 0.4, and harder levels earn credit. */
const HCP_N = 50, HCP_MIN = 10;
export function readingHandicap(R: Rep[]) {
  if (R.length < HCP_MIN) return null;
  const last = R.slice(-HCP_N), adj = avg(last, r => Math.min(100, r.score + 5 * r.lvl));
  return clamp(Math.round(36 - 0.4 * adj), -6, 36);
}
const fmtHcp = (h: number) => h < 0 ? `+${-h}` : `${h}`;
function hcpBand(h: number) { return h <= 0 ? 'Tour-level reader' : h <= 5 ? 'Elite amateur' : h <= 12 ? 'Solid club player' : h <= 20 ? 'Weekend golfer' : 'Just starting out'; }
function hcpCard(h: number | null, n: number, before?: number | null) {
  if (h == null) return `<div class="rhcp"><b>—</b><span>Reading handicap<i>${HCP_MIN - n} more read${HCP_MIN - n === 1 ? '' : 's'} to get one</i></span></div>`;
  const d = before == null ? '' : h < before ? `<em class="up">▼ ${before - h} from ${fmtHcp(before)}</em>` : h > before ? `<em class="dn">▲ ${h - before} from ${fmtHcp(before)}</em>` : '<em>No change</em>';
  return `<div class="rhcp"><b>${fmtHcp(h)}</b><span>Reading handicap${d}<i>${hcpBand(h)} · last ${Math.min(n, HCP_N)} reads</i></span></div>`;
}

/** Read Lab lives in the main menu's Train tab. */
export function openReadLab(sub: '' | 'lessons' | 'stats' = '') { showMenu(); menuGo('train', sub); }
/** Numbers for the Train tab's cards. */
export function readLabSummary() {
  const st = store(), R = st.reps, B = R.filter(r => r.d === 'break'), F = R.filter(r => r.d === 'fall'), lvl = LEVELS[st.level], h = readingHandicap(R);
  return {
    hcp: h == null ? null : fmtHcp(h), band: h == null ? `${HCP_MIN - R.length} more read${HCP_MIN - R.length === 1 ? '' : 's'} to get one` : hcpBand(h), n: R.length,
    level: `Level ${st.level + 1} of ${LEVELS.length} · ${lvl.name}`, levelInfo: `${lvl.ft[0]}–${lvl.ft[1]} ft · Stimp ${lvl.stimp}${lvl.real ? ' · real greens' : ''}`,
    breakLine: B.length ? `${B.length} reads · avg miss ${avg(B, r => Math.abs(r.user - r.ideal)).toFixed(1)}″` : 'Not tried yet',
    fallLine: F.length ? `${F.length} reads · avg ${avg(F, r => r.deg).toFixed(0)}° off` : 'Not tried yet',
  };
}
/** The Train tab's "Your reading" page. */
/** `after`: shown right under the handicap. */
export function readStatsHTML(after = '') {
  const st = store(), R = st.reps, B = R.filter(r => r.d === 'break'), F = R.filter(r => r.d === 'fall');
  const fall = F.length ? `<p class="rinsight">Fall line: ${F.length} reads, average ${avg(F, r => r.deg).toFixed(0)}° off.${F.filter(r => r.deg > 90).length ? ` ${F.filter(r => r.deg > 90).length} picked the high side.` : ''}</p>` : '';
  return `${hcpCard(readingHandicap(R), R.length)}${after}
    ${B.length >= 3 ? `<h4>Break call · last ${Math.min(60, B.length)} reads</h4>${insight(B.slice(-60))}${breakTable(B.slice(-60))}` : `<p class="rinsight">Make at least 3 Break call reads to see which putts you misread.</p>`}
    ${fall}`;
}

export function startReadLab(drill: Drill) {
  L = { drill, n: 0, reps: [], cur: null, busy: false };
  S.ctx = 'read'; S.test = null; S.lic = null; S.mode = 'strike'; S.noise = 0; S.read = 'none';
  S.allowed = { dots: false, heat: false, contours: false, relief: false, grid: false, tint: false };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden');
  nextRep();
}

async function nextRep() {
  if (!L || L.busy) return;
  if (L.n >= PER_SESSION) { finish(); return; }
  L.busy = true; hideResult(); clearLines(); aimMarker.visible = false; $('hint').classList.add('hidden'); $('meter').classList.add('hidden');
  showBar('Finding a putt…', false);
  const lvl = LEVELS[store().level];
  let found = null;
  try { found = L.drill === 'break' ? await pickBreak(lvl) : await pickFall(lvl); }
  finally { if (L) L.busy = false; }
  if (!L || S.ctx !== 'read') return;
  if (!found) { nextRep(); return; }
  L.cur = found;
  const c = L.cur;
  S.stimp = lvl.stimp; loadGreen(c.key); setHole(c.hole); applyAids();
  S.phase = 'read'; S.ball = { ...c.ball }; setBall(S.ball);
  S.aimAngle = Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x);
  U.uGridO.value.set(S.ball.x, S.ball.z, S.aimAngle, S.T.h(S.hole.x, S.hole.z));
  flag.visible = S.flagIn; cupGroup.visible = true; U.uHole.value.z = 1; putter.visible = false;
  $('info').classList.toggle('hidden', L.drill === 'fall');
  if (L.drill === 'fall') { ball.visible = false; c.user = null; }
  else { c.user = 0; const mx = c.maxIn; ($('rbAim') as HTMLInputElement).min = String(-mx); ($('rbAim') as HTMLInputElement).max = String(mx); ($('rbAim') as HTMLInputElement).value = '0'; }
  updateInfo(); progress(); viewPreset('crouch');
  if (L.drill === 'break') { setAim(0); showBar('Where do you aim? Pick the point at the hole’s distance that a putt finishing 17″ past would start toward.', true); }
  else showBar(TOUCH ? 'Tap the green where a dead-straight uphill putt to this hole would start. Walk around the hole to read it.' : 'Click the green where a dead-straight uphill putt to this hole would start. Drag to walk around the hole first.', false);
}

/** Random hole location: a listed pin, nudged up to 1.5 m, on a holeable slope. */
function holeOn(T, pinsOnly = false): Pt | null {
  const pins = Object.values(T.def.pins) as number[][];
  for (let k = 0; k < 30; k++) {
    const p = pick(pins), j = pinsOnly ? 0 : 1.5, h = { x: p[0] + (Math.random() * 2 - 1) * j, z: p[1] + (Math.random() * 2 - 1) * j };
    if (T.edge(h.x, h.z) > -2.2) continue;
    const g = T.grad(h.x, h.z), s = Math.hypot(g[0], g[1]) * 100; if (s > 3.2) continue;
    return h;
  }
  return null;
}
async function greenPool(lvl) {
  const keys = TEMPLATE_KEYS.slice();
  if (lvl.real) { await loadRealIndex(); for (const c of REAL.courses) for (const g of c.greens) keys.push(g.id); }
  return keys;
}
async function pickBreak(lvl) {
  const pool = await greenPool(lvl);
  let best = null;
  for (let tries = 0; tries < 40; tries++) {
    const key = pick(pool); try { await ensureGreen(key); } catch { continue; }
    const T = terrainFor(key), hole = holeOn(T); if (!hole) continue;
    const ft = lvl.ft[0] + Math.random() * (lvl.ft[1] - lvl.ft[0]), d = ft * FT, a = Math.random() * Math.PI * 2;
    const b = { x: hole.x + Math.cos(a) * d, z: hole.z + Math.sin(a) * d };
    if (T.edge(b.x, b.z) > -0.6 || T.edge((b.x + hole.x) / 2, (b.z + hole.z) / 2) > -0.4) continue;
    await wait();
    const id: IdealResult = solveIdeal(T, lvl.stimp, b, hole);
    const maxIn = Math.round(clamp(ft * 2.6, 24, 96));
    if (!id.ok || Math.abs(id.aimOffset / IN) > maxIn * 0.85) continue;
    const c = { key, hole, ball: b, ft, ideal: id, maxIn };
    if (Math.abs(id.aimOffset / IN) >= lvl.minBreak) return c;
    best ||= c;
  }
  return best;
}
async function pickFall(lvl) {
  const pool = await greenPool(lvl);
  for (let tries = 0; tries < 60; tries++) {
    const key = pick(pool); try { await ensureGreen(key); } catch { continue; }
    const T = terrainFor(key);
    const R = T.bound, h = { x: (Math.random() * 2 - 1) * R, z: (Math.random() * 2 - 1) * R };
    if (T.edge(h.x, h.z) > -2.5) continue;
    let gx = 0, gz = 0; // slope around the hole, averaged over a 0.6 m ring
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, g = T.grad(h.x + Math.cos(a) * 0.6, h.z + Math.sin(a) * 0.6); gx += g[0] / 8; gz += g[1] / 8; }
    const s = Math.hypot(gx, gz) * 100; if (s < (lvl.minBreak >= 3 ? 1.3 : 0.9) || s > 3.5) continue;
    const down = { x: -gx / Math.hypot(gx, gz), z: -gz / Math.hypot(gx, gz) };
    const a = Math.random() * Math.PI * 2, cam = { x: h.x + Math.cos(a) * 3.5, z: h.z + Math.sin(a) * 3.5 }; // where you start looking from
    if (T.edge(cam.x, cam.z) > 0.5) continue;
    return { key, hole: h, ball: cam, down, slope: s };
  }
  return null;
}

// ---------- input ----------
function showBar(q: string, slider: boolean) {
  $('readBar').classList.remove('hidden'); $('rbQ').textContent = q;
  $('rbSlider').classList.toggle('hidden', !slider); $('rbVal').classList.toggle('hidden', !slider); $('rbKeys').classList.toggle('hidden', !slider);
  const busy = !!L?.busy; ($('rbLock') as HTMLButtonElement).disabled = busy || (L?.drill === 'fall' && !L?.cur?.user);
  $('rbLock').classList.toggle('hidden', busy);
}
function readText(inches: number) { const a = Math.abs(inches); return a < 0.25 ? 'Center of the hole' : `${a.toFixed(1)}″ ${inches > 0 ? 'right' : 'left'}${a >= CUP ? ` · ${(a / CUP).toFixed(1)} cups out` : ''}`; }
/** Aim point `inches` right (+) or left (−) of the hole, at the hole's distance. */
function setAim(inches: number) {
  const c = L.cur; c.user = clamp(Math.round(inches * 2) / 2, -c.maxIn, c.maxIn);
  ($('rbAim') as HTMLInputElement).value = String(c.user);
  const d = dirTo(S.ball, S.hole), dist = Math.hypot(S.hole.x - S.ball.x, S.hole.z - S.ball.z), off = c.user * IN;
  const ap = { x: S.hole.x - d.z * off, z: S.hole.z + d.x * off };
  aimMarker.position.set(ap.x, VH(S.T, ap.x, ap.z) + lift, ap.z); aimMarker.visible = true;
  const pts = [], L2 = Math.hypot(ap.x - S.ball.x, ap.z - S.ball.z); for (let s = 0.05; s <= L2; s += 0.05) pts.push([S.ball.x + (ap.x - S.ball.x) * s / L2, S.ball.z + (ap.z - S.ball.z) * s / L2]);
  setLine('aim', ribSurf(pts, 0.006, 0xffd34d, 0.75));
  $('rbVal').textContent = readText(c.user); void dist;
}
export function readLabClick(g: Pt) {
  if (!L || S.phase !== 'read' || L.busy) return;
  const c = L.cur;
  if (L.drill === 'break') { // click anywhere: project onto the line across the hole
    const d = dirTo(S.ball, S.hole), lat = (g.x - S.hole.x) * -d.z + (g.z - S.hole.z) * d.x;
    setAim(lat / IN); return;
  }
  const dx = g.x - S.hole.x, dz = g.z - S.hole.z, l = Math.hypot(dx, dz); if (l < 0.15) return;
  c.user = { x: dx / l, z: dz / l };
  const pts = []; for (let s = -1.2; s <= Math.max(2.5, l); s += 0.05) pts.push([S.hole.x + c.user.x * s, S.hole.z + c.user.z * s]);
  setLine('aim', ribSurf(pts, 0.008, 0xffd34d, 0.85));
  aimMarker.position.set(g.x, VH(S.T, g.x, g.z) + lift, g.z); aimMarker.visible = true;
  ($('rbLock') as HTMLButtonElement).disabled = false;
}
export function readLabNudge(dir: number, fine: boolean) { if (L && S.phase === 'read' && L.drill === 'break' && !L.busy) setAim(L.cur.user + dir * (fine ? 0.5 : 2)); }
export function readLabEnter() { if (!L) return; if (S.phase === 'read') lockIn(); else if (S.phase === 'result') nextRep(); }

// ---------- reveal ----------
function lockIn() {
  const c = L.cur; if (!c || L.busy) return;
  if (L.drill === 'fall' && !c.user) return;
  S.phase = 'result'; $('readBar').classList.add('hidden');
  const lvl = store().level; let rep: Rep, h = '';
  if (L.drill === 'break') {
    const ideal = c.ideal.aimOffset / IN, user = c.user, err = user - ideal, tol = 3 + 0.25 * Math.abs(ideal);
    const score = Math.round(100 * clamp(1 - Math.abs(err) / (2 * tol), 0, 1));
    // your start line at the ideal pace
    const base = Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x), dist = Math.hypot(S.hole.x - S.ball.x, S.hole.z - S.ball.z), ang = base + Math.atan2(user * IN, dist);
    const sim = simulate(S.T, { x: S.ball.x, z: S.ball.z, angle: ang, v0: c.ideal.v0, stimp: S.stimp, hole: S.hole, holeActive: true, record: true });
    setLine('ideal', ribSim(c.ideal.path.path, 0.012, 0x4fd2ff, 0.95));
    setLine('trail', ribSim(sim.path, 0.01, 0xffd34d, 0.85));
    const up = S.T.h(S.hole.x, S.hole.z) - S.T.h(S.ball.x, S.ball.z);
    rep = { d: 'break', t: Date.now(), g: c.key, ft: c.ft, ideal, user, up: Math.sign(up), score, lvl };
    const pct = Math.abs(ideal) >= 2 ? 100 * user * Math.sign(ideal) / Math.abs(ideal) : null;
    const verdict = Math.abs(err) < 1 ? 'Spot on!' : Math.abs(ideal) >= 1 && Math.sign(user) !== Math.sign(ideal) && Math.abs(user) >= 1 ? 'Wrong side of the hole' : breakVerdict(user * IN, ideal * IN).replace(/^./, m => m.toUpperCase());
    const ex = sim.end.x - S.hole.x, ez = sim.end.z - S.hole.z, dd = dirTo(S.ball, S.hole), lat = ex * -dd.z + ez * dd.x;
    const finish = sim.outcome === 'holed' ? 'drops in' : `misses ${fmtFI(Math.abs(lat))} ${lat * Math.sign(ideal || 1) > 0 ? 'high' : 'low'}, ${fmtFI(Math.hypot(ex, ez))} from the hole`;
    h = `<h2 style="color:${score >= 80 ? 'var(--acc)' : 'var(--txt)'}">${verdict}</h2>
      <div class="lines">
        <div>Your read: <b>${readText(user)}</b></div>
        <div>True aim: <b style="color:var(--acc2)">${readText(ideal)}</b> · plays like ${fmtFI(c.ideal.playsLike)} · ${Math.abs(up) > 0.5 * IN ? `${(Math.abs(up) / IN).toFixed(1)}″ ${up > 0 ? 'uphill' : 'downhill'}` : 'level'}</div>
        ${pct != null ? `<div>You played <b>${pct.toFixed(0)}%</b> of the break</div>` : ''}
        <div>At the right pace, your line <b>${finish}</b></div>
        <div class="legend"><span style="--c:#4fd2ff">True line</span><span style="--c:#ffd34d">Your read</span></div>
      </div>`;
  } else {
    const dot = clamp(c.user.x * c.down.x + c.user.z * c.down.z, -1, 1), deg = Math.acos(dot) * 180 / Math.PI;
    const score = Math.round(100 * clamp(1 - deg / 45, 0, 1));
    const pts = []; for (let s = -1.5; s <= 3.5; s += 0.05) pts.push([S.hole.x + c.down.x * s, S.hole.z + c.down.z * s]);
    setLine('ideal', ribSurf(pts, 0.012, 0x4fd2ff, 0.95));
    ball.visible = true; const st = { x: S.hole.x + c.down.x * 2, z: S.hole.z + c.down.z * 2 }; setBall(st); // a ball on the true fall line, 2 m below
    rep = { d: 'fall', t: Date.now(), g: c.key, deg, slope: c.slope, score, lvl };
    h = `<h2 style="color:${score >= 80 ? 'var(--acc)' : 'var(--txt)'}">${deg < 5 ? 'Spot on!' : deg > 120 ? 'That’s the high side' : `Off by ${deg.toFixed(0)}°`}</h2>
      <div class="lines">
        <div>Slope at the hole: <b>${c.slope.toFixed(1)}%</b>${c.slope < 1.4 ? ' (gentle, so the fall line is subtle)' : ''}</div>
        <div>The ball shows where a dead-straight uphill putt starts, 2 m below the hole.</div>
        <div class="legend"><span style="--c:#4fd2ff">True fall line</span><span style="--c:#ffd34d">Your line</span></div>
      </div>`;
  }
  L.reps.push(rep); L.n++;
  const st = store(); st.reps.push(rep); if (st.reps.length > 600) st.reps.splice(0, st.reps.length - 600); persist();
  h += `<div class="rscore"><span>Score</span><div class="bar"><i style="width:${rep.score}%"></i></div><b>${rep.score}</b></div>
    <div class="btns"><button class="primary" data-act="rnext">${L.n >= PER_SESSION ? 'See results ▶' : 'Next read ▶'} <kbd>Enter</kbd></button></div>`;
  const el = $('result'); el.innerHTML = h; el.classList.remove('hidden'); el.style.borderColor = rep.score >= 80 ? 'var(--acc)' : '';
  progress(); viewPreset('top');
}
$('result').addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-act="rnext"]')) nextRep(); });

function progress() {
  if (!L) return;
  $('hudTitle').textContent = `Read Lab · ${L.drill === 'break' ? 'Break call' : 'Fall line'}`;
  $('hudSub').textContent = `${S.T.def.name} · Stimp ${S.stimp} · Level ${store().level + 1}`;
  const a = avg(L.reps, r => r.score);
  $('progress').classList.remove('hidden');
  $('progress').innerHTML = `Read <b>${Math.min(L.n + (S.phase === 'read' ? 1 : 0), PER_SESSION)}/${PER_SESSION}</b> · <span class="small">avg score <b>${a == null ? '—' : a.toFixed(0)}</b></span>`;
}
export function readLabProgress() { progress(); }

function finish() {
  const R = L.reps, drill = L.drill, a = avg(R, r => r.score), st = store(), before = st.level, hNow = readingHandicap(st.reps), hBefore = readingHandicap(st.reps.slice(0, -R.length));
  if (a >= 75 && st.level < LEVELS.length - 1) st.level++; else if (a < 40 && st.level > 0) st.level--;
  persist(); L = null; showMenu();
  const moved = st.level > before ? `<p class="rinsight">⬆ Level up: <b>${LEVELS[st.level].name}</b> next session.</p>` : st.level < before ? `<p class="rinsight">Back to <b>${LEVELS[st.level].name}</b> next session.</p>` : '';
  const body = drill === 'break' ? `${insight(R)}${breakTable(R)}` : `<p class="rinsight">Average ${avg(R, r => r.deg).toFixed(0)}° off the true fall line. ${R.filter(r => r.deg > 90).length ? `${R.filter(r => r.deg > 90).length} picked the high side.` : ''}</p>`;
  openModal(`
    <div class="bhead" style="--lc:${ACCENT}"><div class="btag"><span class="bdot"></span>Read Lab · ${drill === 'break' ? 'Break call' : 'Fall line'}</div><h2>Session score ${a.toFixed(0)}</h2></div>
    <div class="bsec">${hcpCard(hNow, st.reps.length, hBefore)}</div>
    <div class="bsec" style="display:block">${moved}${body}</div>
    <div class="btns"><button data-act="cancel">Done</button><button data-act="lab">Your stats</button><button class="primary" data-act="go">Another ${PER_SESSION} ▶</button></div>`,
    { cancel: closeModal, lab: () => { closeModal(); openReadLab('stats'); }, go: () => { closeModal(); startReadLab(drill); } }, 'brief readlab');
}
export const readLabActive = () => !!L;
export function readLabSlider(v: number) { if (L && S.phase === 'read' && L.drill === 'break' && !L.busy) setAim(v); }
