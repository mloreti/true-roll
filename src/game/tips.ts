// Reading tips (Train tab): a break finder solved with the real physics, a break chart, a rule of thumb for working
// out break in your head, and habits for reading greens on the course.
import { FT, IDEAL_PAST, IN, makeTerrain, solveIdeal, type GreenDef } from '../core';

const CUP = 4.25;
const F = { ft: 12, side: 2, along: 0, stimp: 11 }; // along: + uphill to the hole, − downhill
type Solved = { aim: number; path: number[][] };
const memo = new Map<string, Solved>();

/** A straight-up green tilted `side` % across the putt and `along` % up (+) or down (−) toward the hole. */
function solve(ft: number, side: number, along: number, stimp: number): Solved {
  const key = `${ft}/${side}/${along}/${stimp}`, hit = memo.get(key); if (hit) return hit;
  const s = side / 100, a = along / 100, dz = ft * FT, R = dz / 2 + 5;
  const def: GreenDef = { name: `Tips ${key}`, style: 'Test green', grass: 'Bentgrass', stimp, falloff: 0.15, stripe: 0.4, shape: { rx: R, rz: R, rot: 0, harm: [] }, bunkers: [], h: (x, z) => s * x - a * z, pins: {} };
  const id = solveIdeal(makeTerrain(def), stimp, { x: 0, z: dz / 2 }, { x: 0, z: -dz / 2 }, IDEAL_PAST);
  const out = { aim: Math.abs(id.aimOffset / IN), path: id.path.path };
  memo.set(key, out); return out;
}

// The rule of thumb, fitted to the physics: inches ≈ slope % × (¾ × feet − 1), then +10% per foot of Stimp above 11
// (−10% below), +25% per 1% downhill, −10% per 1% uphill. Each step, for showing the working.
function thumb(ft: number, side: number, along: number, stimp: number) {
  const base = side * (0.75 * ft - 1), steps: { why: string; pct: number; v: number }[] = [];
  let v = base;
  const sp = Math.round(10 * (stimp - 11)); if (sp) { v *= 1 + sp / 100; steps.push({ why: `Stimp ${stimp}`, pct: sp, v }); }
  const ud = along < 0 ? Math.round(-25 * along) : Math.round(-10 * along); if (ud) { v *= 1 + ud / 100; steps.push({ why: alongText(along), pct: ud, v }); }
  return { base, steps, v };
}
const fmtIn = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}″`;
const num = (v: number) => String(Math.round(v * 100) / 100);
const cups = (v: number) => { const c = Math.round(v / CUP * 2) / 2; return c < 0.5 ? 'inside the cup' : `${c} cup${c === 1 ? '' : 's'}`; };
const alongText = (a: number) => a === 0 ? 'Level' : `${Math.abs(a)}% ${a > 0 ? 'uphill' : 'downhill'}`;

const SL = {
  ft: { label: 'Length', min: 3, max: 30, step: 1, fmt: (v: number) => `${v} ft` },
  side: { label: 'Side slope', min: 0.5, max: 3, step: 0.25, fmt: (v: number) => `${v}%` },
  along: { label: 'Up / down', min: -3, max: 3, step: 1, fmt: alongText },
  stimp: { label: 'Green speed', min: 8, max: 13, step: 0.5, fmt: (v: number) => `Stimp ${v}` },
} as const;
type Key = keyof typeof SL;

/** Top-down sketch of the putt: ball at the bottom, hole near the top, the line curving in (sideways drawn ×2). */
function sketch(r: Solved, ft: number) {
  const W = 132, H = 236, pad = 22, dz = ft * FT, k = (H - 2 * pad) / dz, X = (x: number) => W / 2 + x * k * 2, Y = (z: number) => pad + (z + dz / 2) * k;
  const lead = Math.min(dz, 0.6 + dz * 0.04); // how far past the hole to keep drawing
  const pts = r.path.filter(q => q[3] > -dz / 2 - lead).map(q => `${X(q[1]).toFixed(1)},${Y(q[3]).toFixed(1)}`).join(' ');
  const aimX = r.aim * IN, hole = Y(-dz / 2), ball = Y(dz / 2);
  return `<svg class="tsk" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <line x1="${X(0)}" y1="${ball}" x2="${X(aimX)}" y2="${hole}" class="tsa"/>
    <polyline points="${pts}" class="tsl"/>
    <circle cx="${X(0)}" cy="${hole}" r="${Math.max(3.5, 0.054 * k)}" class="tsh"/>
    <circle cx="${X(aimX)}" cy="${hole}" r="2.5" class="tsp"/>
    <circle cx="${X(0)}" cy="${ball}" r="3.5" class="tsb"/>
    <text x="${W - 4}" y="${H - 6}" text-anchor="end">high side →</text>
  </svg>`;
}

function finderHTML() {
  return `<div class="tfind">
    <div class="tctl">${(Object.keys(SL) as Key[]).map(k => { const c = SL[k]; return `<label>${c.label}<input type="range" data-t="${k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${F[k]}"><b>${c.fmt(F[k])}</b></label>`; }).join('')}</div>
    <div class="tout" id="tOut"></div>
  </div>`;
}
function outHTML() {
  const r = solve(F.ft, F.side, F.along, F.stimp), t = thumb(F.ft, F.side, F.along, F.stimp);
  return `${sketch(r, F.ft)}<div class="tres"><span>Aim</span><b>${fmtIn(r.aim)}</b><em>${r.aim < 0.25 ? 'straight at the middle' : `high side of centre · ${cups(r.aim)}`}</em>
    <div class="tform"><span>In your head</span>
      <p>${num(F.side)} × (¾ × ${F.ft} − 1) = <b>${fmtIn(t.base)}</b></p>
      ${t.steps.map(x => `<p>${x.why}: ${x.pct > 0 ? '+' : '−'}${Math.abs(x.pct)}% → <b>${fmtIn(x.v)}</b></p>`).join('')}
    </div></div>`;
}

const CHART_FT = [5, 10, 15, 20, 30], CHART_SIDE = [1, 2, 3];
function chartHTML(stimp: number, fill: boolean) {
  const rows = CHART_FT.map(ft => `<tr><td>${ft} ft</td>${CHART_SIDE.map(s => { const k = `${ft}/${s}/0/${stimp}`, r = fill ? solve(ft, s, 0, stimp) : memo.get(k); return `<td>${r ? `<b>${fmtIn(r.aim)}</b><i>${cups(r.aim)}</i>` : '…'}</td>`; }).join('')}</tr>`).join('');
  return `<table class="tchart"><tr><th>Level putt</th>${CHART_SIDE.map(s => `<th>${s}% slope</th>`).join('')}</tr>${rows}</table>`;
}

const ruleHTML = () => `<div class="trule">
  <div class="tformula"><p class="tbig">Break ≈ slope × (¾ × length − 1)</p><p>Break in inches, slope in %, length in feet.</p>
    <p class="tmath">10 ft across 2%: 2 × (7.5 − 1) = <b>13″</b>, about 3 cups.</p></div>
  <h4>Then adjust</h4>
  <div class="tadj">
    <div><b>Fast or slow green</b><p>+10% for each foot of Stimp above 11.<br>−10% for each foot below.</p></div>
    <div><b>Downhill</b><p>+25% for each 1% downhill.</p></div>
    <div><b>Uphill</b><p>−10% for each 1% uphill.</p></div>
  </div>
  <div class="tex"><b>Try one</b><p>20 ft, 2% across, 1% downhill, Stimp 12</p>
    <p class="tmath">2 × (15 − 1) = 28″ → +10% = 31″ → +25% ≈ <b>39″</b> <span>physics: 37″</span></p></div>
  <p class="small dim">Usually within 10–15% of the physics, and within an inch or two on short putts.</p>
</div>`;

// Habits for the course, in the order you use them.
const TIPS: { h: string; tips: [string, string][] }[] = [
  { h: 'As you walk up', tips: [
    ['Find the low side', 'Notice where rain would run off the green. Every putt breaks toward that side.'],
    ['Find the fall line', 'The putt from straight below the hole is the straight one. Judge every other putt against it.'],
    ['Read from below', 'Look from behind the ball and from the low side. Slope is easier to see looking up at it.'],
  ] },
  { h: 'Reading the line', tips: [
    ['Feel it with your feet', 'Stand halfway along the putt, straddling the line. Your weight drifts toward the low side.'],
    ['Weight the last third', 'The slow ball curves most near the hole, but slope near the ball still moves your start line.'],
    ['Check the grain', 'On Bermuda, shiny grass runs with the grain (faster) and dull grass into it (slower).'],
  ] },
  { h: 'Hitting it', tips: [
    ['Speed first, then line', 'A firm putt breaks less than a dying one. About 17″ past is a good default.'],
    ['Miss on the high side', 'A ball above the hole can still fall in; one below never will. When in doubt, play more.'],
    ['Pick a spot short', 'On downhill putts, roll the ball over a mark a foot or two ahead on your line.'],
  ] },
];
const courseHTML = () => `<div class="tgroups">${TIPS.map(g => `<section><h4>${g.h}</h4>${g.tips.map(([t, d]) => `<div class="ttip"><b>${t}</b><p>${d}</p></div>`).join('')}</section>`).join('')}</div>`;

const CHART_STIMP = [9, 10, 11, 12, 13];
const chartPage = () => `<div class="tbar"><span>Green speed</span>${CHART_STIMP.map(v => `<button data-cs="${v}" class="${v === F.stimp ? 'on' : ''}">${v}</button>`).join('')}</div>
  <div id="tChart">${chartHTML(F.stimp, false)}</div><p class="small dim">Aim for level putts, from the centre of the hole. One cup is 4¼″.</p>`;

const TABS = [
  { id: 'find', label: 'Break finder', sub: 'Set up a putt and see where to aim.' },
  { id: 'rule', label: 'Rule of thumb', sub: 'One formula to remember, then adjust for green speed and uphill or downhill.' },
  { id: 'chart', label: 'Break chart', sub: 'The aim for common lengths and slopes at a glance.' },
  { id: 'course', label: 'On the course', sub: 'Nine habits of good green readers.' },
] as const;
type Tab = typeof TABS[number]['id'];
let tab: Tab = 'find';

function tabBody() {
  const t = TABS.find(x => x.id === tab);
  return `<p class="tsub">${t.sub}</p>${tab === 'find' ? finderHTML() : tab === 'rule' ? ruleHTML() : tab === 'chart' ? chartPage() : courseHTML()}`;
}
export function tipsHTML() {
  return `<div class="tips"><div class="ttabs" role="tablist">${TABS.map(t => `<button role="tab" data-tt="${t.id}" class="${t.id === tab ? 'on' : ''}">${t.label}</button>`).join('')}</div>
    <div class="mpanel tpanel" id="tBody">${tabBody()}</div></div>`;
}

let token = 0;
const frame = () => new Promise(r => setTimeout(r, 0));
async function fillChart(stimp: number) {
  const me = ++token;
  for (const ft of CHART_FT) for (const s of CHART_SIDE) {
    if (memo.has(`${ft}/${s}/0/${stimp}`)) continue;
    await frame(); if (me !== token) return;
    solve(ft, s, 0, stimp);
    const el = document.getElementById('tChart'); if (!el) return; el.innerHTML = chartHTML(stimp, false);
  }
}
let pend = 0;
function refresh() {
  const me = ++pend;
  requestAnimationFrame(() => setTimeout(() => {
    if (me !== pend) return; const o = document.getElementById('tOut'); if (o) o.innerHTML = outHTML();
  }, 0));
}
function showTab() {
  const b = document.getElementById('tBody'); if (!b) return;
  b.innerHTML = tabBody();
  document.querySelectorAll<HTMLElement>('.ttabs [data-tt]').forEach(x => x.classList.toggle('on', x.dataset.tt === tab));
  if (tab === 'find') { const o = document.getElementById('tOut'); if (o) o.innerHTML = '<p class="small dim">Working it out…</p>'; refresh(); }
  if (tab === 'chart') fillChart(F.stimp);
}

/** Wire up the page after the menu renders it. */
export function mountTips() {
  const root = document.querySelector<HTMLElement>('.tips'); if (!root) return;
  showTab();
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.tt) { b.blur(); tab = b.dataset.tt as Tab; showTab(); }
    else if (b.dataset.cs) { b.blur(); F.stimp = +b.dataset.cs; showTab(); }
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement, k = t.dataset.t as Key; if (!k) return;
    F[k] = +t.value; (t.nextElementSibling as HTMLElement).textContent = SL[k].fmt(F[k]);
    refresh();
  });
}
