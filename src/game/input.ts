// Pointer, keyboard and UI wiring.
import * as THREE from 'three';
import { GREENS, LICENSES, MU_SKID, STIMP_V0, makeCustomGreen } from '../core';
import { toggleAid } from './aids';
import { VIEW_KEYS, cam, endFlyover, startFlyover, viewPreset } from './camera';
import { setupPutt, updateAimVisual, updateBottom, updateInfo } from './hud';
import { meterPress, nudgePower, setPowerFrac } from './meter';
import { initDrawInput, nudgeEnd, resetDrawLine } from './drawLine';
import { toggleMinimap } from './minimap';
import { briefTest, confirmLeave, fillPracticePanel, nextInTest, randomBall, showMenu } from './sessions';
import { drawSubmit, replay, showIdeal } from './shot';
import { backToDailyResults, nextDailyPractice, nextInDaily } from './daily';
import { RUN, nextInSurvival } from './survival';
import { ensureGreen } from './realGreens';
import { lessonClick, lessonKey } from './lessons';
import { readLabClick, readLabEnter, readLabNudge, readLabSlider } from './readLab';
import { S, SAVE, persist, terrainCache } from './state';
import { $, closeModal, modal, openModal, toast } from './ui';
import { loadGreen, setHole } from './world';
import { VH, camera, canvas } from '../render/engine';
import { clearLines } from '../render/lines';
import { setPostFX } from '../render/post';
import { COMPACT, TOUCH } from '../device';
export const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
export function pickGround(cx, cy) {
  const r = canvas.getBoundingClientRect(); ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction, T = S.T; if (!T) return null;
  let tPrev = 0, step = 0.05;
  if (o.y < VH(T, o.x, o.z)) return null;
  for (let t = step; t < 400; t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < VH(T, x, z)) { let a = tPrev, b = t; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (o.y + d.y * m < VH(T, o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return { x: o.x + d.x * b, z: o.z + d.z * b }; }
    tPrev = t; step = Math.min(1, step * 1.04 + 0.002 * t);
  }
  return null;
}
export let down = null;
const IN_M = 0.0254;
/** Turn the aim line by `rad` (+ = right). */
function nudgeAim(rad: number) { if (S.mode !== 'strike' || S.phase !== 'aim') return; S.aimAngle += rad; updateAimVisual(); updateBottom(); }
/** On-screen fine-tune buttons (touch): one step per tap, repeating while held. */
const REPEAT: Record<string, () => void> = {
  aimL: () => nudgeAim(-0.0015), aimR: () => nudgeAim(0.0015),
  powD: () => nudgePower(-0.1), powU: () => nudgePower(0.1),
  endS: () => nudgeEnd(-3 * IN_M, 0), endL: () => nudgeEnd(3 * IN_M, 0),
  endLeft: () => nudgeEnd(0, -IN_M), endRight: () => nudgeEnd(0, IN_M),
};
function initRepeatButtons() {
  let timer = 0;
  const stop = () => { clearTimeout(timer); clearInterval(timer); timer = 0; };
  document.querySelectorAll<HTMLElement>('[data-rep]').forEach(b => {
    const act = REPEAT[b.dataset.rep];
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); stop(); act();
      timer = window.setTimeout(() => { timer = window.setInterval(act, 70); }, 380);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, stop);
    b.addEventListener('contextmenu', e => e.preventDefault());
  });
}
/** Small screens: the View / Green reading panel opens from the 👁 button. */
function toggleTools(open = !$('tools').classList.contains('open')) {
  $('tools').classList.toggle('open', open); $('btnTools').classList.toggle('on', open);
  if (open && COMPACT.matches && !$('practice').classList.contains('hidden')) { $('practice').classList.add('hidden'); $('practiceToggle').classList.remove('hidden'); }
}
/** Replay the 360° flyover (not while the ball is rolling). */
function flyover() {
  if (S.phase === 'rolling' || S.phase === 'drawing' || S.ctx === 'lesson') return;
  if (S.ctx === 'test') startFlyover(S.test.name, `${S.lic.name} Card · Test ${S.test.id}`);
  else if (S.ctx === 'read') startFlyover(S.T.def.name, 'Read Lab');
  else if (S.ctx === 'daily') startFlyover(`Hole ${S.daily.idx + 1}`, `Daily #${S.daily.R.day} · ${S.T.def.name}`);
  else if (S.ctx === 'survival') startFlyover(`${RUN.ft} ft`, `Survival · ${S.T.def.name}`);
  else startFlyover(S.T.def.name, 'Practice');
}

export function initInput() {
// a click during the flyover skips it (registered first so nothing else sees the click)
canvas.addEventListener('pointerdown', e => { if (cam.intro) { endFlyover(true); e.stopImmediatePropagation(); } }, { capture: true });
initDrawInput();
canvas.addEventListener('pointerdown', e => {
  if (S.screen !== 'game') return;
  down = { x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button };
}, { capture: true });
window.addEventListener('pointerup', e => {
  if (!down || S.screen !== 'game' || e.target !== canvas) { down = null; return; }
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dur = performance.now() - down.t; const btn = down.btn; down = null;
  if (moved > 8 || dur > 450 || btn !== 0) return;
  if (COMPACT.matches && $('tools').classList.contains('open')) { toggleTools(false); return; } // first tap closes the panel
  if (S.phase === 'rolling' && e.pointerType === 'touch') { meterPress(); return; } // tap to fast-forward
  const g = pickGround(e.clientX, e.clientY); if (!g) return;
  if (S.placing) {
    if (S.T.edge(g.x, g.z) > -0.1) { toast('Must be on the putting surface'); return; }
    if (S.placing === 'ball') { S.ball = g; } else { S.pinName = 'Custom'; setHole(g); fillPracticePanel(); }
    S.placing = null; S.ideal = null; setupPutt(); return;
  }
  if (S.ctx === 'lesson') { lessonClick(g); return; }
  if (S.phase === 'read') { readLabClick(g); return; }
  if (S.mode === 'strike' && S.phase === 'aim') { S.aimAngle = Math.atan2(g.z - S.ball.z, g.x - S.ball.x); updateAimVisual(); updateBottom(); }
});
window.addEventListener('keydown', e => {
  const tg = (e.target as HTMLElement).tagName; if (tg === 'INPUT' || tg === 'SELECT') return;
  if (!$('modal').classList.contains('hidden')) { if (e.key === 'Escape' && modal.acts.cancel) modal.acts.cancel(); if (e.key === 'Enter' && modal.acts.go) modal.acts.go(); return; }
  if (S.screen !== 'game') return;
  if (cam.intro) { e.preventDefault(); endFlyover(true); return; }
  const k = e.key;
  if (S.ctx === 'lesson' && lessonKey(e)) { e.preventDefault(); return; }
  if (S.ctx === 'read') {
    if (k === 'Enter') { e.preventDefault(); readLabEnter(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); readLabNudge(k === 'ArrowLeft' ? -1 : 1, e.shiftKey); return; }
  }
  if (k === ' ') { e.preventDefault(); if (S.mode === 'strike' || S.phase === 'rolling') meterPress(); return; }
  if (k === 'Escape') { if (S.placing) { S.placing = null; updateBottom(); } else confirmLeave(); return; }
  if (k === 'Enter') {
    e.preventDefault();
    if (S.phase === 'result') { if (S.ctx === 'test') nextInTest(); else if (S.ctx === 'daily') nextInDaily(); else if (S.ctx === 'survival') nextInSurvival(); else { S.ball = { ...S.last.from }; setupPutt({ keepCam: false }); } }
    else if (S.mode === 'draw') drawSubmit();
    return;
  }
  if ((k === 'Backspace' || k === 'Delete') && S.mode === 'draw' && S.phase === 'aim') { resetDrawLine(); return; }
  if ((k === 'ArrowLeft' || k === 'ArrowRight') && S.mode === 'strike' && S.phase === 'aim') {
    e.preventDefault(); nudgeAim((e.shiftKey ? 0.0005 : 0.003) * (k === 'ArrowLeft' ? -1 : 1)); return;
  }
  if ((k === 'ArrowUp' || k === 'ArrowDown') && S.mode === 'strike' && S.phase === 'aim') {
    e.preventDefault(); nudgePower((e.shiftKey ? 0.1 : 0.5) * (k === 'ArrowUp' ? 1 : -1)); return;
  }
  if (k.startsWith('Arrow') && S.mode === 'draw' && S.phase === 'aim') {
    e.preventDefault(); const f = e.shiftKey ? 0.25 : 1;
    if (k === 'ArrowUp' || k === 'ArrowDown') nudgeEnd((k === 'ArrowUp' ? 3 : -3) * f * IN_M, 0);
    else nudgeEnd(0, (k === 'ArrowRight' ? 1 : -1) * f * IN_M);
    return;
  }
  const views = { '1': 'address', '2': 'crouch', '3': 'hole', '4': 'side', '5': 'top', '6': 'ball' };
  if (views[k]) { viewPreset(views[k]); return; }
  const lk = k.toLowerCase();
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const byLetter = Object.keys(VIEW_KEYS).find(v => VIEW_KEYS[v] === lk);
  if (byLetter) { viewPreset(byLetter); return; }
  if (lk === 'p') { flyover(); return; }
  if (lk === 'm') { toggleMinimap(); return; }
  if (lk === 'd') toggleAid('dots'); else if (lk === 'h') toggleAid('heat'); else if (lk === 'c') toggleAid('contours'); else if (lk === 'g') toggleAid('grid'); else if (lk === 't') toggleAid('tint'); else if (lk === 'f') toggleAid('flag'); else if (lk === 'e') toggleAid('relief'); else if (lk === 's') toggleAid('shade');
  else if (lk === 'i' && S.ctx === 'practice') showIdeal();
  else if (lk === 'n' && S.ctx === 'practice' && S.phase !== 'rolling') { if (S.dpr) nextDailyPractice(); else { randomBall(); setupPutt(); } }
  else if (lk === 'r' && S.phase === 'result' && S.ctx !== 'read') replay();
});
// UI wiring
$('btnMenu').onclick = confirmLeave;
$('pow').addEventListener('input', e => setPowerFrac(+(e.target as HTMLInputElement).value));
$('pow').addEventListener('change', e => (e.target as HTMLElement).blur()); // hand Space/arrows back to the game
$('btnHit').onclick = e => { (e.currentTarget as HTMLElement).blur(); meterPress(); };
$('btnClear').onclick = resetDrawLine;
$('btnSubmit').onclick = drawSubmit;
document.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.onclick = () => { viewPreset(b.dataset.view); if (COMPACT.matches) toggleTools(false); });
$('btnTools').onclick = () => toggleTools();
$('info').onclick = () => $('info').classList.toggle('open'); // compact layout: tap for the full read
initRepeatButtons();
$('btnFly').onclick = e => { (e.currentTarget as HTMLElement).blur(); if (COMPACT.matches) toggleTools(false); flyover(); };
document.querySelectorAll<HTMLElement>('[data-aid]').forEach(b => b.onclick = () => toggleAid(b.dataset.aid));
$('result').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act;
  if (a === 'next') { if (S.ctx === 'daily') nextInDaily(); else if (S.ctx === 'survival') nextInSurvival(); else nextInTest(); }
  else if (a === 'again') { S.ball = { ...S.last.from }; setupPutt(); }
  else if (a === 'putout') { setupPutt(); }
  else if (a === 'new') { randomBall(); setupPutt(); }
  else if (a === 'dnext') nextDailyPractice();
  else if (a === 'dres') backToDailyResults();
  else if (a === 'ideal') showIdeal();
  else if (a === 'replay') replay();
});
$('licBack').onclick = showMenu;
$('rbAim').addEventListener('input', e => readLabSlider(+(e.target as HTMLInputElement).value));
$('rbAim').addEventListener('change', e => (e.target as HTMLElement).blur());
$('rbLock').onclick = e => { (e.currentTarget as HTMLElement).blur(); readLabEnter(); };
$('licGrid').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).dataset.test) (e.target as HTMLElement).click(); });
$('licGrid').addEventListener('click', e => { const t = e.target.closest('[data-test]'); if (!t) return; const L = LICENSES[+t.dataset.lic]; briefTest(L, L.tests.find(x => x.id === t.dataset.test)); });
$('mHow').onclick = () => openModal(`<h2>How it works</h2>
  <p><b>Physics.</b> The ball is launched off the putter face, <b>skids</b> (sliding friction ${MU_SKID}) until friction spins it up to true roll (it loses ~2/7 of its speed doing so), then <b>rolls</b> with a constant rolling resistance derived from the Stimpmeter reading (ramp exit speed ${STIMP_V0} m/s). On slopes a rolling ball feels 5/7 of the gravity component along the surface. The cup is a true 3-D 4¼″ hole: the edge, wall and bottom are collision surfaces, so lip-outs, horseshoes and side-door drops happen for real — straight at the centre, a ball dropping in can be travelling up to ~1.5 m/s.</p>
  <p><b>Greens.</b> Each green is modelled on a classic architectural template (Redan, Biarritz, Punchbowl, Double Plateau, crowned turtleback, two-tier Bermuda) with realistic slope magnitudes (1–4% on hole locations) and sub-inch micro-undulation. Practice also has real greens from Torrey Pines South, Chambers Bay and Amsterdam Old Course, built from airborne lidar surveys (USGS 3DEP, AHN4) and OpenStreetMap outlines, and you can import your own height data (PNG heightmap or JSON grid).</p>
  <p><b>Stroke mode.</b> Aim with a click or <kbd>←</kbd><kbd>→</kbd>. Set power on the slider (or <kbd>↑</kbd><kbd>↓</kbd>, <kbd>Shift</kbd> for fine steps); it is scaled in flat-green feet, so you choose how far the putt would roll on a flat green, and the gold ▲ marks the hole distance. <kbd>Space</kbd> or <b>Putt</b> makes the stroke.</p>
  <p><b>Draw the break.</b> A line runs from the ball to the hole. Drag anywhere on it to add a bend point, drag points to shape the curve (double-click one to remove it). The line ends where the ball would stop if the hole were covered: move that end point with <kbd>↑</kbd><kbd>↓</kbd> (3″ steps, longer/shorter) and <kbd>←</kbd><kbd>→</kbd> (1″ sideways); <kbd>Shift</kbd> for quarter steps. Your start line and path length define the stroke. You're scored on read accuracy, pace (ideal ≈17″ past) and result, and shown the ideal line.</p>
  ${TOUCH ? '<p><b>On a phone or tablet.</b> Drag with one finger to look around, pinch to zoom, two fingers to pan. Tap the green to aim; ◀ ▶ and − + fine-tune aim and power. In Draw the break, press and hold a point to remove it and move the end point with the End buttons. Tap a rolling ball to fast-forward. Landscape gives the most room.</p>' : ''}
  <p><b>Reading.</b> Flow dots (water-run), slope heat map (blue 0% → red 4%+), 1-inch contour lines, slope % at your feet, midway and near the hole. Higher tour cards take aids away.</p>
  <p class="small">Keys: <kbd>A</kbd> address · <kbd>K</kbd> crouch · <kbd>V</kbd> from hole · <kbd>L</kbd> low side · <kbd>O</kbd> overhead · <kbd>B</kbd> ball cam (or <kbd>1</kbd>–<kbd>6</kbd>) · <kbd>P</kbd> 360° flyover · <kbd>D</kbd> flow · <kbd>H</kbd> heat · <kbd>C</kbd> contours · <kbd>G</kbd> grid · <kbd>T</kbd> height tint · <kbd>F</kbd> flag · <kbd>M</kbd> minimap size · <kbd>E</kbd> relief (exaggerated elevation) · <kbd>S</kbd> shading · <kbd>I</kbd> ideal line (practice) · <kbd>N</kbd> new putt · <kbd>R</kbd> replay · <kbd>Esc</kbd> pause. Right-drag / two-finger to pan, scroll / pinch to zoom.</p>
  <div class="btns"><button class="primary" data-act="cancel">Got it</button></div>`, { cancel: closeModal });
$('mSettings').onclick = () => {
  openModal(`<h2>Settings</h2>
    <p><label><input type="checkbox" id="sSound" ${SAVE.settings.sound ? 'checked' : ''}> Sound</label></p>
    <p><label><input type="checkbox" id="sUnlock" ${SAVE.settings.unlockAll ? 'checked' : ''}> Unlock all tour cards (skip progression)</label></p>
    <p><label><input type="checkbox" id="sGfx" ${SAVE.settings.gfx !== 'standard' ? 'checked' : ''}> High graphics (ambient occlusion) — turn off on slow devices</label></p>
    <p><button id="sReset">Reset all progress</button></p>
    <div class="btns"><button class="primary" data-act="cancel">Done</button></div>`, {
    cancel: () => { SAVE.settings.sound = $('sSound').checked; SAVE.settings.unlockAll = $('sUnlock').checked; SAVE.settings.gfx = $('sGfx').checked ? 'high' : 'standard'; setPostFX(SAVE.settings.gfx !== 'standard'); persist(); closeModal(); }
  });
  $('sReset').onclick = () => { SAVE.medals = {}; SAVE.best = {}; persist(); toast('Progress reset'); };
};
// practice panel
$('pGreen').onchange = async e => {
  const key = e.target.value;
  if (!GREENS[key]) { toast('Loading green…'); try { await ensureGreen(key); } catch { toast('Could not load that green'); fillPracticePanel(); return; } }
  if (S.ctx !== 'practice') return;
  loadGreen(key); const pins = S.T.def.pins; S.pinName = Object.keys(pins)[0]; setHole({ x: pins[S.pinName][0], z: pins[S.pinName][1] }); S.stimp = S.T.def.stimp; randomBall(); fillPracticePanel(); setupPutt(); };
$('pPin').onchange = e => { const p = S.T.def.pins[e.target.value]; if (!p) return; S.pinName = e.target.value; setHole({ x: p[0], z: p[1] }); randomBall(); setupPutt(); };
$('pStimp').oninput = e => { S.stimp = +e.target.value; $('pStimpV').textContent = S.stimp.toFixed(1); S.ideal = null; clearLines('ideal'); updateInfo(); };
$('pNoise').onchange = e => { S.noise = +e.target.value; };
$('pRandom').onclick = () => { randomBall(); setupPutt(); doneSetup(); };
$('pPlaceBall').onclick = () => { S.placing = 'ball'; updateBottom(); viewPreset('top'); doneSetup(); };
$('pPlaceHole').onclick = () => { S.placing = 'hole'; updateBottom(); viewPreset('top'); doneSetup(); };
$('pIdeal').onclick = showIdeal;
const showPractice = (open: boolean) => { $('practice').classList.toggle('hidden', !open); $('practiceToggle').classList.toggle('hidden', open); if (open && COMPACT.matches) toggleTools(false); };
/** Compact layout: the panel covers the green, so close it once you've picked a putt. */
const doneSetup = () => { if (COMPACT.matches) showPractice(false); };
$('practiceClose').onclick = () => showPractice(false);
$('practiceToggle').onclick = () => showPractice(true);
$('pFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const W = +$('pW').value || 32, rel = +$('pRel').value || 0.8; let def;
    if (f.name.toLowerCase().endsWith('.json')) {
      const j = JSON.parse(await f.text());
      const data = Float32Array.from(j.heights.flat ? j.heights.flat() : j.heights);
      def = makeCustomGreen(data, j.cols, j.rows, j.width, j.depth, j.name);
      if (j.stimp) def.stimp = j.stimp; if (j.pins) def.pins = j.pins;
    } else {
      const img = await createImageBitmap(f); const c = document.createElement('canvas'); const maxN = 256, sc = Math.min(1, maxN / Math.max(img.width, img.height));
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc); const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height).data, data = new Float32Array(c.width * c.height);
      for (let i = 0; i < data.length; i++) data[i] = (px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114) / 255 * rel;
      def = makeCustomGreen(data, c.width, c.height, W, W * c.height / c.width, f.name.replace(/\.[^.]+$/, ''));
    }
    GREENS.custom = def; delete terrainCache.custom; S.greenKey = null;
    loadGreen('custom'); S.pinName = 'Center'; setHole({ x: 0, z: 0 }); S.stimp = def.stimp; randomBall(); fillPracticePanel(); setupPutt();
    toast('Imported ' + def.name);
  } catch (err) { console.error(err); toast('Could not read that file'); }
};
}
