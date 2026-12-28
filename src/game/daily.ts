// Daily Round: one 9-hole putting round per calendar day, identical for every player (seeded by the date),
// scored in strokes gained against the PGA Tour putting baseline. Results are shareable, Wordle-style.
import { FT, GREENS, TEMPLATE_KEYS, type Pt } from '../core';
import { applyAids } from './aids';
import { startFlyover } from './camera';
import { fmtFI } from './format';
import { setupPutt } from './hud';
import { enterGame, showMenu } from './sessions';
import { S, SAVE, persist, terrainFor } from './state';
import { $, closeModal, openModal, toast } from './ui';
import { loadGreen, setHole } from './world';
import { menuGo } from './menu';
import { TOUCH } from '../device';

export interface DailyHole { green: string; pin: string; hole: Pt; ball: Pt; ft: number }
export interface DailyRound { day: number; date: Date; stimp: number; holes: DailyHole[] }
export interface DailyHoleResult { strokes: number; sg: number; tapIn?: boolean; penalty?: boolean }
interface DailyRecord { holes: DailyHoleResult[]; cur?: { strokes: number; ball: Pt }; done?: boolean }

const EPOCH = Date.UTC(2026, 11, 20); // Daily #1
const HOLES = 9, MAX_STROKES = 5;
const ACCENT = '#4fd2ff';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Day number in the player's local calendar (#1 = 20 Dec 2026). */
export function dayNumber(d = new Date()) { return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / 864e5) + 1; }
function dateOf(day: number) { const u = new Date(EPOCH + (day - 1) * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); }
function rng(seed: number) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = <T,>(a: T[], r: () => number) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** PGA Tour average putts to hole out from a distance in feet (Broadie, ShotLink). */
const TOUR = [[0, 1], [2, 1.01], [3, 1.04], [4, 1.13], [5, 1.23], [6, 1.34], [7, 1.42], [8, 1.5], [9, 1.56], [10, 1.61], [15, 1.78], [20, 1.87], [30, 1.98], [40, 2.06], [50, 2.14], [60, 2.21], [90, 2.4]];
export function tourPutts(ft: number) {
  if (ft >= 90) return 2.4;
  for (let i = 1; i < TOUR.length; i++) { const [b, vb] = TOUR[i]; if (ft <= b) { const [a, va] = TOUR[i - 1]; return va + (vb - va) * (ft - a) / (b - a); } }
  return 2.4;
}

/** A spread of lengths: three short, three mid-range, three lags, in a seeded order. */
const BANDS = [[3, 6], [4, 8], [6, 10], [8, 13], [12, 18], [15, 24], [22, 32], [28, 42], [36, 55]];
const roundCache: Record<number, DailyRound> = {};
export function roundFor(day: number): DailyRound {
  if (roundCache[day]) return roundCache[day];
  const r = rng(day * 2654435761), keys = TEMPLATE_KEYS;
  const bands = shuffle(BANDS.slice(), r), used: Record<string, number> = {}, holes: DailyHole[] = [];
  let prev = '';
  for (let i = 0; i < HOLES; i++) {
    const opts = keys.filter(k => k !== prev && (used[k] || 0) < 2), green = opts[Math.floor(r() * opts.length)];
    used[green] = (used[green] || 0) + 1; prev = green;
    const T = terrainFor(green), pins = Object.keys(T.def.pins), pin = pins[Math.floor(r() * pins.length)], p = T.def.pins[pin], hole = { x: p[0], z: p[1] };
    const [lo, hi] = bands[i]; let ball: Pt | null = null, d = 0;
    for (let k = 0; k < 600 && !ball; k++) {
      const shrink = Math.pow(0.97, Math.floor(k / 60)); // long putts may not fit on small greens: come in a little
      d = (lo + r() * (hi - lo)) * shrink * FT; const b = r() * Math.PI * 2;
      const x = hole.x + d * Math.sin(b), z = hole.z + d * Math.cos(b);
      if (T.edge(x, z) < -0.6 && T.edge((x + hole.x) / 2, (z + hole.z) / 2) < -0.3) ball = { x, z };
    }
    if (!ball) { d = 2 * FT; ball = { x: hole.x, z: hole.z + d }; }
    holes.push({ green, pin, hole, ball, ft: d / FT });
  }
  const stimp = [10.5, 11, 11, 11.5, 12, 12, 12.5, 13][Math.floor(r() * 8)];
  return (roundCache[day] = { day, date: dateOf(day), stimp, holes });
}

function store(): Record<string, DailyRecord> { return (SAVE.daily ||= {}); }
function rec(day: number): DailyRecord { return (store()[day] ||= { holes: [] }); }
const sgOf = (R: DailyHoleResult[]) => R.reduce((s, h) => s + h.sg, 0);
const putts = (R: DailyHoleResult[]) => R.reduce((s, h) => s + h.strokes, 0);
export const fmtSG = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
const square = (h: DailyHoleResult) => h.strokes <= 1 ? '🟩' : h.strokes === 2 ? '🟨' : '🟥';
const dateText = (d: Date, long = false) => long ? d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : `${MONTHS[d.getMonth()]} ${d.getDate()}`;

function stats() {
  const all = store(), days = Object.keys(all).map(Number).filter(d => all[d].done).sort((a, b) => a - b);
  let best = -Infinity, sum = 0, max = 0, run = 0;
  days.forEach((d, i) => { const v = sgOf(all[d].holes); sum += v; best = Math.max(best, v); run = i && days[i - 1] === d - 1 ? run + 1 : 1; max = Math.max(max, run); });
  const today = dayNumber(), lastDay = days[days.length - 1], cur = lastDay === today || lastDay === today - 1 ? run : 0;
  return { played: days.length, streak: cur, max, best: days.length ? best : null, avg: days.length ? sum / days.length : null };
}
function statTiles() {
  const s = stats();
  return `<div class="dstats">
    <div><b>${s.played}</b><span>Played</span></div><div><b>${s.streak}</b><span>Streak</span></div>
    <div><b>${s.max}</b><span>Best streak</span></div><div><b>${s.best == null ? '—' : fmtSG(s.best)}</b><span>Best SG</span></div></div>`;
}

/** Menu button label: today's number, or today's score once played. */
export function dailySummary() {
  const day = dayNumber(), r = store()[day], s = stats();
  return { day, date: dateText(dateOf(day), true), state: r?.done ? 'done' : r?.holes.length || r?.cur ? 'progress' : 'new', hole: (r?.holes.length ?? 0) + 1, holes: HOLES,
    sg: r ? sgOf(r.holes) : 0, squares: r ? r.holes.map(square).join('') : '', streak: s.streak, played: s.played, best: s.best };
}
export function dailyMenuTag() {
  const day = dayNumber(), r = store()[day];
  return r?.done ? `#${day} · ✓ ${fmtSG(sgOf(r.holes))}` : r?.holes.length || r?.cur ? `#${day} · hole ${r.holes.length + 1}` : `#${day}`;
}
export function openDaily() {
  const day = dayNumber(), R = roundFor(day), r = store()[day];
  if (r?.done) { showDailyResults(day); return; }
  const ft = R.holes.map(h => h.ft), lo = Math.round(Math.min(...ft)), hi = Math.round(Math.max(...ft)), next = r ? r.holes.length : 0;
  const par = R.holes.reduce((s, h) => s + tourPutts(h.ft), 0);
  openModal(`
    <div class="bhead" style="--lc:${ACCENT}">
      <div class="btag"><span class="bdot"></span>Daily Round · #${day}</div>
      <h2>${dateText(R.date, true)}</h2>
      <span class="bmode">◎ Stroke</span>
    </div>
    <div class="bsec"><p class="bdesc" style="margin:0">Nine putts on nine greens, the same for every player today. Putt out each hole (6″ tap-ins are given, max ${MAX_STROKES} a hole). You score in <b>strokes gained</b> against the PGA Tour average from the same distance, so holing a 20-footer earns about +0.9. One attempt per day.</p></div>
    <div class="dholes">${R.holes.map((h, i) => `<div class="${i < next ? 'done' : i === next ? 'cur' : ''}"><span>${i + 1}</span><b>${Math.round(h.ft)}′</b><i>${GREENS[h.green].name.replace(/ \(.*\)/, '')}</i></div>`).join('')}</div>
    <div class="bsec" style="padding-top:12px"><div class="tiles" style="grid-template-columns:repeat(3,1fr);width:100%">
      <div class="tile"><span>Distances</span><b>${lo}–${hi} ft</b><i>Tour avg ${par.toFixed(1)} putts</i></div>
      <div class="tile"><span>Green speed</span><b>Stimp ${R.stimp}</b><i>All greens today</i></div>
      <div class="tile"><span>Scoring</span><b>Strokes gained</b><i>vs PGA Tour average</i></div>
    </div></div>
    <div class="bsec"><span class="blbl">Aids</span><div class="chips"><span class="chip on">✓ Contours & relief</span><span class="chip on">✓ Slope under your feet</span><span class="chip off">✕ Flow dots</span><span class="chip off">✕ Heat map</span><span class="chip off">✕ Ideal line</span></div></div>
    <div class="bsec">${statTiles()}</div>
    <div class="btns"><button data-act="cancel">Cancel</button>${stats().played ? '<button data-act="hist">History</button>' : ''}<button class="primary" data-act="go">${next ? `Resume at hole ${next + 1} ▶` : 'Start round ▶'}</button></div>`,
    { cancel: closeModal, hist: openHistory, go: () => { closeModal(); startDaily(); } }, 'brief daily');
}

export function startDaily() {
  const day = dayNumber(), R = roundFor(day), r = rec(day); persist();
  S.ctx = 'daily'; S.test = null; S.lic = null; S.mode = 'strike'; S.stimp = R.stimp; S.noise = 0; S.read = 'feet';
  S.allowed = { dots: false, heat: false, contours: true, relief: true, grid: true, tint: true };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  S.daily = { R, idx: r.holes.length }; S.results = [];
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden');
  loadHole();
}
function loadHole() {
  const D = S.daily, h = D.R.holes[D.idx], r = rec(D.R.day);
  S.seedBase = D.R.day * 100 + D.idx * 10;
  loadGreen(h.green); setHole(h.hole); applyAids();
  S.strokes = r.cur?.strokes ?? 0; S.firstProx = null; S.ball = r.cur?.ball ? { ...r.cur.ball } : { ...h.ball };
  setupPutt();
  startFlyover(`Hole ${D.idx + 1} · ${Math.round(h.ft)} ft`, `Daily #${D.R.day} · ${GREENS[h.green].name}`);
}

/** Called when the putt is struck, so leaving or reloading mid-roll can't take a stroke back. */
export function commitDailyPutt(L) {
  const D = S.daily, h = D.R.holes[D.idx], r = rec(D.R.day), sim = L.sim, holed = sim.outcome === 'holed';
  let n = S.strokes + 1, done = holed, tapIn = false, penalty = false;
  const dist = Math.hypot(sim.end.x - S.hole.x, sim.end.z - S.hole.z);
  if (!done && sim.outcome === 'bunker') { done = true; penalty = true; n = MAX_STROKES; }
  else if (!done && n >= MAX_STROKES) { done = true; penalty = true; n = MAX_STROKES; }
  else if (!done && dist < 0.5 * FT) { done = true; tapIn = true; n++; }
  if (done) { const res = { strokes: n, sg: tourPutts(h.ft) - n, tapIn, penalty }; r.holes[D.idx] = res; delete r.cur; L.daily = { done, ...res }; }
  else { r.cur = { strokes: n, ball: { x: sim.end.x, z: sim.end.z } }; L.daily = { done, strokes: n }; }
  persist();
}
export function nextInDaily() {
  if (!S.last?.daily?.done) { setupPutt(); return; }
  S.daily.idx++;
  if (S.daily.idx >= HOLES) finishDaily(); else loadHole();
}
function finishDaily() {
  const day = S.daily.R.day; rec(day).done = true; persist();
  showMenu(); showDailyResults(day);
}

export function dailyProgress() {
  const D = S.daily, r = rec(D.R.day), done = r.holes.slice(0, D.idx + (S.last?.daily?.done && S.phase === 'result' ? 1 : 0));
  return `Hole <b>${Math.min(D.idx + 1, HOLES)}/${HOLES}</b> · Putt <b>${S.strokes + (S.phase === 'result' ? 0 : 1)}</b> · <span class="small">SG <b>${done.length ? fmtSG(sgOf(done)) : '—'}</b> ${done.map(square).join('')}</span>`;
}
export function dailyResultLines(L) {
  const d = L.daily; if (!d) return '';
  if (!d.done) return `<div>Putts on this hole: <b>${S.strokes}</b> — putt out</div>`;
  const note = d.penalty ? (L.sim.outcome === 'bunker' ? ' (in the bunker: max score)' : ' (picked up)') : d.tapIn ? ' (incl. conceded tap-in)' : '';
  return `<div>Hole ${S.daily.idx + 1}: <b>${d.strokes} putt${d.strokes > 1 ? 's' : ''}</b>${note} · Tour avg ${tourPutts(S.daily.R.holes[S.daily.idx].ft).toFixed(2)} · <b style="color:${d.sg >= 0 ? 'var(--acc)' : '#ff8a7a'}">SG ${fmtSG(d.sg)}</b></div>`;
}
export const dailyLastHole = () => S.daily.idx + 1 >= HOLES;

function shareText(day: number) {
  const R = store()[day].holes, url = location.origin + location.pathname;
  return `True Roll Daily #${day} ⛳\n${putts(R)} putts · SG ${fmtSG(sgOf(R))}\n${R.map(square).join('')}\n${url}`;
}
async function share(day: number) {
  const text = shareText(day);
  try {
    if (TOUCH && navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text); toast('Result copied — paste it anywhere');
  } catch (e) { if ((e as Error)?.name !== 'AbortError') toast('Could not copy the result'); }
}
let tick = 0;
export function showDailyResults(day = dayNumber()) {
  const R = roundFor(day), H = store()[day].holes, sg = sgOf(H);
  const rows = H.map((h, i) => { const d = R.holes[i]; return `<tr><td>${square(h)} ${i + 1}</td><td>${GREENS[d.green].name}</td><td>${fmtFI(d.ft * FT)}</td><td>${h.strokes}${h.penalty ? '*' : ''}</td><td style="color:${h.sg >= 0 ? 'var(--acc)' : '#ff8a7a'}">${fmtSG(h.sg)}</td><td><button class="dpbtn" data-act="p${i}" title="Practice this putt">Practice ▶</button></td></tr>`; }).join('');
  const practice = Object.fromEntries(H.map((_, i) => [`p${i}`, () => { clearInterval(tick); closeModal(); practiceDailyHole(day, i); }]));
  openModal(`
    <div class="bhead" style="--lc:${ACCENT}">
      <div class="btag"><span class="bdot"></span>Daily Round · #${day}</div>
      <h2>${dateText(R.date, true)}</h2>
    </div>
    <div class="dscore"><div><b style="color:${sg >= 0 ? 'var(--acc)' : '#ff8a7a'}">${fmtSG(sg)}</b><span>Strokes gained</span></div><div><b>${putts(H)}</b><span>Putts</span></div><div class="dsq">${H.map(square).join('')}</div></div>
    <div class="bsec" style="display:block"><table class="dtable"><tr><th>Hole</th><th>Green</th><th>Length</th><th>Putts</th><th>SG</th><th></th></tr>${rows}</table>
      <p class="small dim dpnote">Practice any hole as often as you like. Your score for the round stays the same.</p></div>
    <div class="bsec">${statTiles()}</div>
    ${H.some(h => h.penalty) ? '<div class="bsec small">* Picked up at the maximum, or found a bunker</div>' : ''}
    <div class="bsec small" id="dNext"></div>
    <div class="btns"><button data-act="cancel">Close</button><button data-act="hist">History</button><button class="primary" data-act="share">${TOUCH && 'share' in navigator ? 'Share' : 'Copy result'} ⧉</button></div>`,
    { cancel: () => { clearInterval(tick); closeModal(); refreshMenuTag(); }, hist: () => { clearInterval(tick); openHistory(); }, share: () => share(day), ...practice }, 'brief daily');
  const upd = () => {
    const el = $('dNext'); if (!el) { clearInterval(tick); return; }
    const now = new Date(), mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), s = Math.max(0, Math.floor((+mid - +now) / 1000));
    el.innerHTML = `Next round in <b>${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s</b>`;
  };
  clearInterval(tick); upd(); tick = window.setInterval(upd, 1000);
}
// ---------- practising a hole after the round ----------
/** Play one hole of a finished round again, from the original spot, with every aid available. Nothing is scored. */
export function practiceDailyHole(day: number, idx: number) {
  const R = roundFor(day), h = R.holes[idx];
  S.ctx = 'practice'; S.dpr = { day, idx }; S.test = null; S.lic = null; S.mode = 'strike'; S.stimp = R.stimp; S.noise = 0; S.read = 'full';
  S.allowed = { dots: true, heat: true, contours: true, relief: true, grid: true, tint: true };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden');
  loadGreen(h.green); S.pinName = h.pin; setHole(h.hole); applyAids();
  S.strokes = 0; S.firstProx = null; S.ball = { ...h.ball };
  setupPutt();
  startFlyover(`Hole ${idx + 1} · ${Math.round(h.ft)} ft`, `Practice · Daily #${day} · ${GREENS[h.green].name}`);
}
/** The next hole of the same round (wraps from 9 to 1). */
export function nextDailyPractice() { const P = S.dpr; if (P) practiceDailyHole(P.day, (P.idx + 1) % HOLES); }
/** Leave practice for that round's results. */
export function backToDailyResults() { const P = S.dpr; if (!P) return; showMenu(); showDailyResults(P.day); }
export function dailyPracticeTitle(): [string, string] { const P = S.dpr; return [`Daily #${P.day} · Hole ${P.idx + 1}`, `Practice · ${S.T.def.name} · Stimp ${S.stimp}`]; }
export function dailyPracticeProgress() {
  const P = S.dpr, h = roundFor(P.day).holes[P.idx], r = store()[P.day]?.holes[P.idx];
  return `Practice · Hole <b>${P.idx + 1}/${HOLES}</b> · ${Math.round(h.ft)} ft${r ? ` · <span class="small">In the round: <b>${r.strokes} putt${r.strokes > 1 ? 's' : ''}</b>, SG ${fmtSG(r.sg)}</span>` : ''}`;
}
export function refreshMenuTag() { const t = $('mDailyTag'); if (t) t.textContent = dailyMenuTag(); }

// ---------- history ----------
function openHistory() { closeModal(); refreshMenuTag(); menuGo('play', 'dailyhist'); }
const sgCol = (v: number) => v >= 0 ? 'var(--acc)' : '#ff8a7a';
/** Strokes gained per round, oldest to newest, as bars above and below zero. Each bar opens that round. */
function sgChart(days: number[]) {
  const all = store(), v = days.map(d => sgOf(all[d].holes)), W = 600, H = 150, pad = 8, mid = H / 2;
  const m = Math.max(1.5, ...v.map(Math.abs)), k = (mid - pad) / m, bw = W / Math.max(days.length, 10), avg = v.reduce((a, b) => a + b, 0) / v.length;
  const bars = days.map((d, i) => { const h = Math.max(1.5, Math.abs(v[i]) * k), y = v[i] >= 0 ? mid - h : mid;
    return `<g data-go="dayres:${d}"><title>#${d} · ${dateText(dateOf(d))} · ${fmtSG(v[i])}</title><rect x="${i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${i * bw + bw * 0.15}" y="${y.toFixed(1)}" width="${bw * 0.7}" height="${h.toFixed(1)}" rx="2" fill="${sgCol(v[i])}"/></g>`; }).join('');
  const ay = mid - avg * k;
  return `<svg class="dchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Strokes gained by round">
    <line x1="0" x2="${W}" y1="${mid}" y2="${mid}" class="z"/>${bars}<line x1="0" x2="${W}" y1="${ay.toFixed(1)}" y2="${ay.toFixed(1)}" class="a"/></svg>
    <div class="dchartk"><span>#${days[0]}</span><span><i></i>Average ${fmtSG(avg)}</span><span>#${days[days.length - 1]}</span></div>`;
}
/** The Daily history page: totals, a strokes-gained chart, and every round, newest first. */
export function dailyHistoryHTML() {
  const all = store(), today = dayNumber(), s = stats();
  const days = Object.keys(all).map(Number).filter(d => all[d].done || (d < today && all[d].holes.length)).sort((a, b) => b - a);
  if (!days.length) return '<div class="mpanel dhist"><p class="dempty">No rounds yet. Play today’s nine and it will show up here.</p></div>';
  const done = days.filter(d => all[d].done), best = s.best, avgPutts = done.length ? done.reduce((a, d) => a + putts(all[d].holes), 0) / done.length : null;
  const tile = (b: string, l: string) => `<div><b>${b}</b><span>${l}</span></div>`;
  const rows = days.map(d => { const r = all[d], sg = sgOf(r.holes), date = dateText(dateOf(d));
    if (!r.done) return `<div class="drow off"><span class="dn">#${d}</span><span class="dd">${date}</span><span class="dsq">${r.holes.map(square).join('')}</span><span class="dp">Unfinished · ${r.holes.length} of ${HOLES}</span><span></span></div>`;
    return `<button class="drow" data-go="dayres:${d}"><span class="dn">#${d}${d === today ? ' <em>Today</em>' : ''}</span><span class="dd">${date}</span><span class="dsq">${r.holes.map(square).join('')}</span><span class="dp">${putts(r.holes)} putts</span><b style="color:${sgCol(sg)}">${sg === best ? '★ ' : ''}${fmtSG(sg)}</b></button>`; }).join('');
  return `<div class="dhist">
    <div class="dtiles">${tile(String(s.played), 'Rounds')}${tile(s.avg == null ? '—' : fmtSG(s.avg), 'Avg SG')}${tile(best == null ? '—' : fmtSG(best), 'Best SG')}${tile(avgPutts == null ? '—' : avgPutts.toFixed(1), 'Avg putts')}${tile(String(s.streak), 'Streak')}${tile(String(s.max), 'Best streak')}</div>
    ${done.length > 1 ? `<div class="mpanel"><h3>Strokes gained by round</h3>${sgChart(done.slice(0, 30).reverse())}</div>` : ''}
    <div class="mpanel"><h3>Rounds</h3><div class="drows">${rows}</div></div>
  </div>`;
}
