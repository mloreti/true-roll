// Reading tips (Train tab): a break finder solved with the real physics, a break chart, a rule of thumb for working
// out break in your head, how much slope changes pace, and habits for reading greens on the course.
// Lengths can be shown in feet or in paces (one pace ≈ 1 yard), since pacing a putt off is easier than judging feet.
import { FT, IDEAL_PAST, IN, makeTerrain, solveIdeal, type GreenDef } from '../core';
import { SAVE, persist } from './state';

const CUP = 4.25;
const F = { ft: 12, side: 2, along: 0, stimp: 11 }; // along: + uphill to the hole, − downhill
type Solved = { aim: number; path: number[][]; plays: number };
const memo = new Map<string, Solved>();

/** A straight-up green tilted `side` % across the putt and `along` % up (+) or down (−) toward the hole. */
function solve(ft: number, side: number, along: number, stimp: number): Solved {
  const key = `${ft}/${side}/${along}/${stimp}`, hit = memo.get(key); if (hit) return hit;
  const s = side / 100, a = along / 100, dz = ft * FT, R = dz / 2 + 5;
  const def: GreenDef = { name: `Tips ${key}`, style: 'Test green', grass: 'Bentgrass', stimp, falloff: 0.15, stripe: 0.4, shape: { rx: R, rz: R, rot: 0, harm: [] }, bunkers: [], h: (x, z) => s * x - a * z, pins: {} };
  const id = solveIdeal(makeTerrain(def), stimp, { x: 0, z: dz / 2 }, { x: 0, z: -dz / 2 }, IDEAL_PAST);
  const out = { aim: Math.abs(id.aimOffset / IN), path: id.path.path, plays: id.playsLike / FT };
  memo.set(key, out); return out;
}

// The rule of thumb, fitted to the physics: inches ≈ slope % × (¾ × feet − 1), then +10% per foot of Stimp above 11
// (−10% below), +25% per 1% downhill, −10% per 1% uphill. Each step, for showing the working.
// In paces the base is 2 × slope × paces: exact at 4 paces, within about 10% from 2 to 10.
function thumb(ft: number, side: number, along: number, stimp: number) {
  const base = paces() ? 2 * side * (ft / 3) : side * (0.75 * ft - 1), steps: { why: string; pct: number; v: number }[] = [];
  let v = base;
  const sp = Math.round(10 * (stimp - 11)); if (sp) { v *= 1 + sp / 100; steps.push({ why: `Stimp ${stimp}`, pct: sp, v }); }
  const ud = along < 0 ? Math.round(-25 * along) : Math.round(-10 * along); if (ud) { v *= 1 + ud / 100; steps.push({ why: alongText(along), pct: ud, v }); }
  return { base, steps, v };
}
const fmtIn = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)}″`;
const num = (v: number) => String(Math.round(v * 100) / 100);
const cups = (v: number) => { const c = Math.round(v / CUP * 2) / 2; return c < 0.5 ? 'inside the cup' : `${c} cup${c === 1 ? '' : 's'}`; };
const alongText = (a: number) => a === 0 ? 'Level' : `${Math.abs(a)}% ${a > 0 ? 'uphill' : 'downhill'}`;

// ---------- feet or paces ----------
const paces = () => !!SAVE.settings.paces;
const half = (v: number) => { const h = Math.round(v * 2) / 2, w = Math.floor(h); return `${w || (h % 1 ? '' : 0)}${h % 1 ? '½' : ''}`; };
/** A length in feet, written in the chosen unit. */
const lenTxt = (ft: number) => { if (!paces()) return `${num(ft)} ft`; const p = Math.round(ft / 1.5) / 2; return `${half(p)} pace${p <= 1 ? '' : 's'}`; };
/** The Length slider: whole feet, or half paces. */
const lenDef = (maxFt: number) => paces()
  ? { min: 1, max: Math.floor(maxFt / 3), step: 0.5, toFt: (v: number) => v * 3, fromFt: (ft: number) => Math.round(ft / 1.5) / 2 }
  : { min: 3, max: maxFt, step: 1, toFt: (v: number) => v, fromFt: (ft: number) => Math.round(ft) };
const lenSlider = (attr: string, ft: number, maxFt: number) => { const d = lenDef(maxFt); return `<label>Length<input type="range" data-${attr}="ft" min="${d.min}" max="${d.max}" step="${d.step}" value="${d.fromFt(ft)}"><b>${lenTxt(ft)}</b></label>`; };
const FIND_MAX = 30, SPEED_MAX = 40;
const unitsHTML = () => `<div class="tbar tunits"><span>Length in</span><button data-u="ft" class="${paces() ? '' : 'on'}">Feet</button><button data-u="pace" class="${paces() ? 'on' : ''}" title="One pace ≈ 1 yard (3 ft)">Paces</button></div>`;

const SL = {
  side: { label: 'Side slope', min: 0.5, max: 3, step: 0.25, fmt: (v: number) => `${v}%` },
  along: { label: 'Up / down', min: -3, max: 3, step: 1, fmt: alongText },
  stimp: { label: 'Green speed', min: 8, max: 13, step: 0.5, fmt: (v: number) => `Stimp ${v}` },
} as const;
type Key = keyof typeof SL | 'ft';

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
    <div class="tctl">${lenSlider('t', F.ft, FIND_MAX)}${(Object.keys(SL) as (keyof typeof SL)[]).map(k => { const c = SL[k]; return `<label>${c.label}<input type="range" data-t="${k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${F[k]}"><b>${c.fmt(F[k])}</b></label>`; }).join('')}</div>
    <div class="tout" id="tOut"></div>
  </div>`;
}
function outHTML() {
  const r = solve(F.ft, F.side, F.along, F.stimp), t = thumb(F.ft, F.side, F.along, F.stimp);
  return `${sketch(r, F.ft)}<div class="tres"><span>Aim</span><b>${fmtIn(r.aim)}</b><em>${r.aim < 0.25 ? 'straight at the middle' : `high side of centre · ${cups(r.aim)}`}</em>
    <div class="tform"><span>In your head</span>
      <p>${paces() ? `2 × ${num(F.side)} × ${num(F.ft / 3)}` : `${num(F.side)} × (¾ × ${F.ft} − 1)`} = <b>${fmtIn(t.base)}</b></p>
      ${t.steps.map(x => `<p>${x.why}: ${x.pct > 0 ? '+' : '−'}${Math.abs(x.pct)}% → <b>${fmtIn(x.v)}</b></p>`).join('')}
    </div></div>`;
}

const CHART_SIDE = [1, 2, 3], chartFt = () => paces() ? [6, 9, 15, 21, 30] : [5, 10, 15, 20, 30];
function chartHTML(stimp: number, fill: boolean) {
  const rows = chartFt().map(ft => `<tr><td>${lenTxt(ft)}</td>${CHART_SIDE.map(s => { const k = `${ft}/${s}/0/${stimp}`, r = fill ? solve(ft, s, 0, stimp) : memo.get(k); return `<td>${r ? `<b>${fmtIn(r.aim)}</b><i>${cups(r.aim)}</i>` : '…'}</td>`; }).join('')}</tr>`).join('');
  return `<table class="tchart"><tr><th>Level putt</th>${CHART_SIDE.map(s => `<th>${s}% slope</th>`).join('')}</tr>${rows}</table>`;
}

const ruleHTML = () => `<div class="trule">
  ${paces() ? `<div class="tformula"><p class="tbig">Break ≈ 2 × slope × paces</p><p>Break in inches, slope in %, one pace ≈ 1 yard (3 ft).</p>
    <p class="tmath">4 paces across 2%: 2 × 2 × 4 = <b>16″</b>, about 4 cups.</p>
    <p class="small dim">Shorter stride, about 2½ ft? Take off one slope: 2 × slope × paces − slope.</p></div>`
  : `<div class="tformula"><p class="tbig">Break ≈ slope × (¾ × length − 1)</p><p>Break in inches, slope in %, length in feet.</p>
    <p class="tmath">10 ft across 2%: 2 × (7.5 − 1) = <b>13″</b>, about 3 cups.</p></div>`}
  <h4>Then adjust</h4>
  <div class="tadj">
    <div><b>Fast or slow green</b><p>+10% for each foot of Stimp above 11.<br>−10% for each foot below.</p></div>
    <div><b>Downhill</b><p>+25% for each 1% downhill.</p></div>
    <div><b>Uphill</b><p>−10% for each 1% uphill.</p></div>
  </div>
  ${paces() ? `<div class="tex"><b>Try one</b><p>7 paces, 2% across, 1% downhill, Stimp 12</p>
    <p class="tmath">2 × 2 × 7 = 28″ → +10% = 31″ → +25% ≈ <b>39″</b> <span>physics: 40″</span></p></div>`
  : `<div class="tex"><b>Try one</b><p>20 ft, 2% across, 1% downhill, Stimp 12</p>
    <p class="tmath">2 × (15 − 1) = 28″ → +10% = 31″ → +25% ≈ <b>39″</b> <span>physics: 37″</span></p></div>`}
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

// Pace on slopes. Slope adds to (uphill) or takes from (downhill) the green's own friction, so the change is a fixed
// share of the length per 1% of slope: about (Stimp + 4)% in the physics, a little more on short putts.
const P = { ft: 15, along: 2, stimp: 11 };
const PS = {
  along: { label: 'Slope', min: -4, max: 4, step: 0.5, fmt: alongText },
  stimp: { label: 'Green speed', min: 8, max: 13, step: 0.5, fmt: (v: number) => `Stimp ${v}` },
} as const;
type PKey = keyof typeof PS | 'ft';
const per1 = (stimp: number) => stimp + 4;
const ftTxt = (v: number) => v < 0.75 ? 'under 1 ft' : `${half(v)} ft`;
/** A pace length rounded to ½ in the chosen unit. */
const playTxt = (ft: number) => !paces() ? ftTxt(ft) : ft < 1.25 ? 'under ½ pace' : `${half(ft / 3)} pace${Math.round(ft / 1.5) <= 2 ? '' : 's'}`;
function speedHTML() {
  return `<div class="tfind">
    <div class="tctl">${lenSlider('p', P.ft, SPEED_MAX)}${(Object.keys(PS) as (keyof typeof PS)[]).map(k => { const c = PS[k]; return `<label>${c.label}<input type="range" data-p="${k}" min="${c.min}" max="${c.max}" step="${c.step}" value="${P[k]}"><b>${c.fmt(P[k])}</b></label>`; }).join('')}</div>
    <div class="tout" id="pOut"></div>
  </div>
  <div class="trule tspeed">
    <div class="tformula"><p class="tbig">Each 1% of slope ≈ (Stimp + 4)% of the length</p><p>Uphill, hit it that much harder. Downhill, that much softer. On a Stimp 11 green that is about 15% per 1%.</p>
      <p class="tmath">${paces() ? '5 paces, 2% uphill, Stimp 11: 15% × 2 = 30% → hit it like <b>6½ paces</b>.' : '15 ft, 2% uphill, Stimp 11: 15% × 2 = 30% → hit it like <b>19½ ft</b>.'}</p></div>
    <div class="tadj">
      <div><b>Downhill bites</b><p>${paces() ? 'At Stimp 13, a 3-pace putt 3% downhill plays like about 1½ paces.' : 'At Stimp 13, a 10-footer 3% downhill plays like about 4½ ft.'} Pick a spot short and just get it rolling.</p></div>
      <div><b>Uphill forgives</b><p>The slope slows the ball near the hole, so you can be firm. Missing short uphill is the waste.</p></div>
      <div><b>Pace changes break</b><p>Uphill putts break less and downhill putts break more. See the Rule of thumb tab.</p></div>
    </div>
    <p class="small dim">“Hit it like” is the length of a level putt with the same pace: set the power slider in the game to it${paces() ? ' (it counts in feet: 1 pace = 3 ft)' : ''}. The rule lands within a few percent of the physics; short putts take a touch more.</p>
  </div>`;
}
function speedOut() {
  const r = solve(P.ft, 0, P.along, P.stimp), pct = per1(P.stimp) * Math.abs(P.along), sign = P.along > 0 ? 1 : -1, head = P.ft * (1 + sign * pct / 100);
  const max = Math.max(P.ft, r.plays, 1), bar = (v: number, c: string, t: string) => `<div class="tbarrow"><span>${t}</span><i style="width:${(100 * v / max).toFixed(1)}%;background:${c}"></i><b>${playTxt(v)}</b></div>`;
  const verdict = !P.along ? 'Level: hit it its own length.' : `${P.along > 0 ? 'Firmer' : 'Softer'}: ${Math.round(Math.abs(r.plays / P.ft - 1) * 100)}% ${P.along > 0 ? 'more' : 'less'} than a level putt`;
  return `<div class="tres tsp"><span>Hit it like</span><b>${playTxt(r.plays)}</b><em>${verdict}${paces() ? ` · ${ftTxt(r.plays)} on the power meter` : ''}</em>
    <div class="tbars">${bar(P.ft, 'rgba(255,255,255,.35)', 'Distance')}${bar(r.plays, P.along > 0 ? 'var(--bronze)' : P.along < 0 ? 'var(--acc2)' : 'var(--acc)', 'Plays like')}</div>
    <div class="tform"><span>In your head</span>${P.along ? `<p>(${num(P.stimp)} + 4)% × ${num(Math.abs(P.along))} = ${num(Math.round(pct * 10) / 10)}% ${P.along > 0 ? 'more' : 'less'}</p><p>${lenTxt(P.ft)} → <b>${playTxt(Math.max(0, head))}</b></p>` : `<p>No slope: <b>${lenTxt(P.ft)}</b></p>`}</div></div>`;
}

const CHART_STIMP = [9, 10, 11, 12, 13];
const chartPage = () => `<div class="tbar"><span>Green speed</span>${CHART_STIMP.map(v => `<button data-cs="${v}" class="${v === F.stimp ? 'on' : ''}">${v}</button>`).join('')}</div>
  <div id="tChart">${chartHTML(F.stimp, false)}</div><p class="small dim">Aim for level putts, from the centre of the hole. One cup is 4¼″.</p>`;

const TABS = [
  { id: 'find', label: 'Break finder', sub: 'Set up a putt and see where to aim.' },
  { id: 'rule', label: 'Rule of thumb', sub: 'One formula to remember, then adjust for green speed and uphill or downhill.' },
  { id: 'chart', label: 'Break chart', sub: 'The aim for common lengths and slopes at a glance.' },
  { id: 'speed', label: 'Uphill & downhill', sub: 'How much harder or softer to hit it when the putt climbs or falls.' },
  { id: 'course', label: 'On the course', sub: 'Nine habits of good green readers.' },
] as const;
type Tab = typeof TABS[number]['id'];
let tab: Tab = 'find';

function tabBody() {
  const t = TABS.find(x => x.id === tab);
  return `<div class="thead"><p class="tsub">${t.sub}</p>${tab === 'course' ? '' : unitsHTML()}</div>${tab === 'find' ? finderHTML() : tab === 'rule' ? ruleHTML() : tab === 'chart' ? chartPage() : tab === 'speed' ? speedHTML() : courseHTML()}`;
}
export function tipsHTML() {
  return `<div class="tips"><div class="ttabs" role="tablist">${TABS.map(t => `<button role="tab" data-tt="${t.id}" class="${t.id === tab ? 'on' : ''}">${t.label}</button>`).join('')}</div>
    <div class="mpanel tpanel" id="tBody">${tabBody()}</div></div>`;
}

let token = 0;
const frame = () => new Promise(r => setTimeout(r, 0));
async function fillChart(stimp: number) {
  const me = ++token;
  for (const ft of chartFt()) for (const s of CHART_SIDE) {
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
    if (me !== pend) return;
    const o = document.getElementById('tOut'); if (o) o.innerHTML = outHTML();
    const p = document.getElementById('pOut'); if (p) p.innerHTML = speedOut();
  }, 0));
}
function showTab() {
  const b = document.getElementById('tBody'); if (!b) return;
  b.innerHTML = tabBody();
  document.querySelectorAll<HTMLElement>('.ttabs [data-tt]').forEach(x => x.classList.toggle('on', x.dataset.tt === tab));
  if (tab === 'find') { const o = document.getElementById('tOut'); if (o) o.innerHTML = '<p class="small dim">Working it out…</p>'; refresh(); }
  if (tab === 'chart') fillChart(F.stimp);
  if (tab === 'speed') { const o = document.getElementById('pOut'); if (o) o.innerHTML = '<p class="small dim">Working it out…</p>'; refresh(); }
}

/** Wire up the page after the menu renders it. */
export function mountTips() {
  const root = document.querySelector<HTMLElement>('.tips'); if (!root) return;
  showTab();
  root.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.tt) { b.blur(); tab = b.dataset.tt as Tab; showTab(); }
    else if (b.dataset.cs) { b.blur(); F.stimp = +b.dataset.cs; showTab(); }
    else if (b.dataset.u) {
      b.blur(); SAVE.settings.paces = b.dataset.u === 'pace'; persist();
      const f = lenDef(FIND_MAX), q = lenDef(SPEED_MAX); // snap the lengths to the new slider's steps
      F.ft = f.toFt(Math.min(f.max, Math.max(f.min, f.fromFt(F.ft)))); P.ft = q.toFt(Math.min(q.max, Math.max(q.min, q.fromFt(P.ft))));
      showTab();
    }
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement, k = t.dataset.t as Key, q = t.dataset.p as PKey;
    const label = t.nextElementSibling as HTMLElement;
    if (k === 'ft') { F.ft = lenDef(FIND_MAX).toFt(+t.value); label.textContent = lenTxt(F.ft); }
    else if (k) { F[k] = +t.value; label.textContent = SL[k].fmt(F[k]); }
    else if (q === 'ft') { P.ft = lenDef(SPEED_MAX).toFt(+t.value); label.textContent = lenTxt(P.ft); }
    else if (q) { P[q] = +t.value; label.textContent = PS[q].fmt(P[q]); }
    else return;
    refresh();
  });
}
