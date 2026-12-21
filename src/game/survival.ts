// Survival: hole a 3-footer, then step back 2 ft for each putt you make, on a new green and pin every time, with the
// greens getting a little quicker. One miss ends the run. Best run is saved.
import { FT, TEMPLATE_KEYS, type Pt } from '../core';
import { applyAids } from './aids';
import { setupPutt } from './hud';
import { enterGame, showMenu } from './sessions';
import { S, SAVE, persist, terrainFor } from './state';
import { $, closeModal, openModal } from './ui';
import { loadGreen, setHole } from './world';

const START = 3, STEP = 2, ACCENT = '#ff7a6b';
type Saved = { best: number; bestMakes: number; runs: number; recent: number[] };
const store = (): Saved => (SAVE.survival ||= { best: 0, bestMakes: 0, runs: 0, recent: [] });
/** Live run: putts made so far and the current putt. */
export const RUN = { makes: 0, longest: 0, green: '', ft: START, over: false, prevBest: 0 };

const lengthFor = (makes: number) => START + STEP * makes;
const stimpFor = (makes: number) => Math.min(13, 10 + Math.floor(makes / 3) * 0.5);

export function survivalSummary() { const s = store(); return { best: s.best, bestMakes: s.bestMakes, runs: s.runs }; }

export function openSurvival() {
  const s = store();
  openModal(`
    <div class="bhead" style="--lc:${ACCENT}">
      <div class="btag"><span class="bdot"></span>Arcade</div>
      <h2>Survival</h2>
      <span class="bmode">◎ Stroke</span>
    </div>
    <div class="bsec"><p class="bdesc" style="margin:0">Start with a 3-footer. Hole it and you move <b>2 ft further back</b>, on a new green and pin. The greens get quicker as you go. <b>One miss and the run is over.</b></p></div>
    <div class="bsec"><div class="dstats" style="grid-template-columns:repeat(3,1fr)">
      <div><b>${s.best ? `${s.best} ft` : '—'}</b><span>Longest holed</span></div><div><b>${s.bestMakes}</b><span>Best run</span></div><div><b>${s.runs}</b><span>Runs</span></div>
    </div></div>
    <div class="btns"><button data-act="cancel">Cancel</button><button class="primary" data-act="go">Start run ▶</button></div>`,
    { cancel: closeModal, go: () => { closeModal(); startSurvival(); } }, 'brief daily');
}

export function startSurvival() {
  S.ctx = 'survival'; S.test = null; S.lic = null; S.daily = null; S.mode = 'strike'; S.noise = 0; S.read = 'feet';
  S.allowed = { dots: false, heat: false, contours: true, relief: true, grid: true, tint: true };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  Object.assign(RUN, { makes: 0, longest: 0, green: '', ft: START, over: false, prevBest: store().bestMakes });
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden');
  nextPutt();
}

/** A new green (never the last one), a random pin, and a ball the right distance away, on the green. */
function place(ft: number): { green: string; hole: Pt; ball: Pt } | null {
  const keys = TEMPLATE_KEYS.filter(k => k !== RUN.green).sort(() => Math.random() - 0.5), d = ft * FT;
  for (const green of keys) {
    const T = terrainFor(green), pins = Object.keys(T.def.pins);
    for (let k = 0; k < 160; k++) {
      const p = T.def.pins[pins[Math.floor(Math.random() * pins.length)]], hole = { x: p[0], z: p[1] }, b = Math.random() * Math.PI * 2;
      const ball = { x: hole.x + d * Math.sin(b), z: hole.z + d * Math.cos(b) };
      if (T.edge(ball.x, ball.z) < -0.6 && T.edge((ball.x + hole.x) / 2, (ball.z + hole.z) / 2) < -0.3) return { green, hole, ball };
    }
  }
  return null;
}
function nextPutt() {
  let ft = lengthFor(RUN.makes), spot = place(ft);
  while (!spot && ft > START) { ft -= 1; spot = place(ft); } // past the size of every green: the longest that fits
  RUN.ft = ft; RUN.green = spot.green;
  loadGreen(spot.green); setHole(spot.hole); S.stimp = stimpFor(RUN.makes); applyAids();
  S.strokes = 0; S.firstProx = null; S.seedBase = 5000 + RUN.makes * 17; S.ball = { ...spot.ball };
  setupPutt();
}

/** Called when a survival putt stops: a make extends the run and saves any new best; a miss ends it. */
export function survivalPutt(L) {
  const holed = L.sim.outcome === 'holed', s = store();
  L.ballDone = true; L.surv = { holed, ft: RUN.ft };
  if (holed) {
    RUN.makes++; RUN.longest = RUN.ft;
    if (RUN.ft > s.best) s.best = RUN.ft;
    if (RUN.makes > s.bestMakes) s.bestMakes = RUN.makes;
  } else {
    RUN.over = true; s.runs++; s.recent = [RUN.makes, ...s.recent].slice(0, 20);
  }
  persist();
}
export function survivalResultLines(L) {
  const v = L.surv; if (!v) return '';
  return v.holed ? `<div>Holed from <b>${v.ft} ft</b> · ${RUN.makes} in a row. Next: <b>${lengthFor(RUN.makes)} ft</b>.</div>`
    : `<div>Missed from <b>${v.ft} ft</b>. The run ends at <b>${RUN.makes}</b> in a row.</div>`;
}
export const survivalButton = () => RUN.over ? 'See results ▶' : `Next: ${lengthFor(RUN.makes)} ft ▶`;
export function nextInSurvival() { if (RUN.over) finishRun(); else nextPutt(); }
export function survivalProgress() {
  const s = store();
  return `<b>${RUN.ft} ft</b> · <b>${RUN.makes}</b> in a row · <span class="small">best ${s.bestMakes}</span>`;
}
export const survivalTitle = () => [`Survival · ${RUN.ft} ft`, `${S.T.def.name} · Stimp ${S.stimp}`];

function finishRun() {
  const s = store(), newBest = RUN.makes > RUN.prevBest;
  showMenu();
  openModal(`
    <div class="bhead" style="--lc:${ACCENT}">
      <div class="btag"><span class="bdot"></span>Survival</div>
      <h2>${newBest ? 'New best run!' : RUN.makes ? 'Run over' : 'Missed the first one'}</h2>
    </div>
    <div class="dscore"><div><b style="color:${ACCENT}">${RUN.makes}</b><span>In a row</span></div><div><b>${RUN.longest ? `${RUN.longest} ft` : '—'}</b><span>Longest holed</span></div></div>
    <div class="bsec"><div class="dstats" style="grid-template-columns:repeat(3,1fr)">
      <div><b>${s.bestMakes}</b><span>Best run</span></div><div><b>${s.best ? `${s.best} ft` : '—'}</b><span>Longest ever</span></div><div><b>${s.runs}</b><span>Runs</span></div>
    </div></div>
    <div class="btns"><button data-act="cancel">Menu</button><button class="primary" data-act="go">Play again ▶</button></div>`,
    { cancel: closeModal, go: () => { closeModal(); startSurvival(); } }, 'brief daily');
}
