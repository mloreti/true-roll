// Putt setup and the HUD panels (info, hint, progress).
import { LICENSES, METRICS, arcLen, pastHole } from '../core';
import { viewPreset } from './camera';
import { fmtFI, fmtIn, grainText, lr, slopeRead } from './format';
import { putterPose, renderPower, resetPower } from './meter';
import { initDrawLine } from './drawLine';
import { fmtMetric, metricValue } from './sessions';
import { dailyPracticeProgress, dailyPracticeTitle, dailyProgress } from './daily';
import { survivalProgress, survivalTitle } from './survival';
import { readLabProgress } from './readLab';
import { hideResult } from './shot';
import { S, dirTo, distBH } from './state';
import { $ } from './ui';
import { setBall } from './world';
import { VH } from '../render/engine';
import { clearLines, lift, ribSurf, setLine } from '../render/lines';
import { aimMarker, cupGroup, flag, putter } from '../render/props';
import { U } from '../render/terrainMesh';
import { TOUCH } from '../device';
export function readLevel() { return S.read; }
export function setupPutt(opts: { keepCam?: boolean; instantCam?: boolean } = {}) {
  S.phase = 'aim'; S.meter = null; S.anim = null; S.ideal = null; S.draw = { pts: [], active: false };
  clearLines(); hideResult();
  setBall(S.ball);
  S.aimAngle = Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x);
  U.uGridO.value.set(S.ball.x, S.ball.z, S.aimAngle, S.T.h(S.hole.x, S.hole.z));
  flag.visible = S.flagIn && distBH() > 1.2;
  cupGroup.visible = true; U.uHole.value.z = 1;
  putterPose(0); putter.visible = S.mode === 'strike';
  if (S.mode === 'strike') resetPower(); else initDrawLine();
  updateAimVisual(); updateInfo(); updateBottom(); updateProgress();
  if (!opts.keepCam) viewPreset('crouch', opts.instantCam);
}
export function updateAimVisual() {
  if (S.mode !== 'strike' || S.phase === 'rolling' || S.phase === 'result') { setLine('aim', null); aimMarker.visible = false; return; }
  const L = Math.max(distBH(), 1) + 0.6, pts = [];
  for (let s = 0.03; s <= L; s += 0.05) pts.push([S.ball.x + Math.cos(S.aimAngle) * s, S.ball.z + Math.sin(S.aimAngle) * s]);
  setLine('aim', ribSurf((pts), 0.006, 0xffffff, 0.55));
  const ap = { x: S.ball.x + Math.cos(S.aimAngle) * distBH(), z: S.ball.z + Math.sin(S.aimAngle) * distBH() };
  aimMarker.position.set(ap.x, VH(S.T, ap.x, ap.z) + lift, ap.z); aimMarker.visible = true;
  putter.position.set(S.ball.x, VH(S.T, S.ball.x, S.ball.z), S.ball.z); putter.rotation.y = Math.atan2(-Math.sin(S.aimAngle), Math.cos(S.aimAngle));
}
export function aimOffsetIn() { // lateral offset (m) of the aim line at the hole distance; + = right
  let da = S.aimAngle - Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x); while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  return distBH() * Math.tan(da);
}

export function updateInfo() {
  const T = S.T, d = dirTo(S.ball, S.hole), dist = distBH(), el = T.h(S.hole.x, S.hole.z) - T.h(S.ball.x, S.ball.z);
  const rl = readLevel();
  let html = `<div class="big">${fmtFI(dist)}</div>`;
  if (rl !== 'none') html += `<div class="row"><span>Elevation</span><b>${el >= 0 ? '▲' : '▼'} ${fmtIn(el)} ${el >= 0 ? 'uphill' : 'downhill'}</b></div>`;
  html += `<div class="row"><span>Green speed</span><b>Stimp ${S.stimp.toFixed(1)}</b></div>`;
  html += `<div class="row"><span>Green</span><b>${T.def.name}</b></div>`;
  if (T.grain) html += `<div class="row"><span>Grain</span><b>${grainText(T.grain, d)}</b></div>`;
  if (rl === 'feet' || rl === 'full') {
    const a = slopeRead(T, S.ball.x, S.ball.z, d);
    html += `<hr><div class="row"><span>Under your feet</span><b>${a.pct.toFixed(1)}%</b></div><div class="row"><span>&nbsp;· across line</span><b>${a.cross.toFixed(1)}% ${a.breaks}</b></div>`;
  }
  if (rl === 'full') {
    const m = slopeRead(T, (S.ball.x + S.hole.x) / 2, (S.ball.z + S.hole.z) / 2, d), h = slopeRead(T, S.hole.x - d.x * 0.6, S.hole.z - d.z * 0.6, d);
    html += `<div class="row"><span>Midway</span><b>${m.cross.toFixed(1)}% ${m.breaks} · ${m.along >= 0 ? '▲' : '▼'}${Math.abs(m.along).toFixed(1)}%</b></div>`;
    html += `<div class="row"><span>Around hole</span><b>${h.cross.toFixed(1)}% ${h.breaks} · ${h.along >= 0 ? '▲' : '▼'}${Math.abs(h.along).toFixed(1)}%</b></div>`;
  }
  if (S.ideal && S.ctx === 'practice') html += `<hr><div class="row"><span>Ideal aim</span><b style="color:var(--acc2)">${lr(S.ideal.aimOffset)}</b></div><div class="row"><span>Plays like</span><b style="color:var(--acc2)">${fmtFI(S.ideal.playsLike)}</b></div>`;
  $('info').innerHTML = html;
}
export function updateProgress() {
  if (S.ctx === 'test') {
    const t = S.test, M = METRICS[t.metric];
    const card = LICENSES.includes(S.lic);
    $('hudTitle').textContent = card ? `${t.id} · ${t.name}` : t.name; $('hudSub').textContent = `${S.lic.name}${card ? ' Card' : ` · Read ${S.lic.tests.indexOf(t) + 1}`} · ${M.label}`;
    $('progress').classList.remove('hidden');
    $('progress').innerHTML = `Ball <b>${Math.min(S.ballIdx + 1, t.balls.length)}/${t.balls.length}</b>${t.metric === 'strokes' ? ` · Stroke <b>${S.strokes + 1}</b>` : ''} · <span class="small">${currentMetricText()}</span>`;
  } else if (S.ctx === 'read') { readLabProgress();
  } else if (S.ctx === 'survival') {
    const [t, sub] = survivalTitle(); $('hudTitle').textContent = t; $('hudSub').textContent = sub;
    $('progress').classList.remove('hidden'); $('progress').innerHTML = survivalProgress();
  } else if (S.ctx === 'daily') {
    const D = S.daily; $('hudTitle').textContent = `Daily #${D.R.day} · Hole ${D.idx + 1}`; $('hudSub').textContent = `${S.T.def.name} · Stimp ${S.stimp}`;
    $('progress').classList.remove('hidden'); $('progress').innerHTML = dailyProgress();
  } else if (S.dpr) {
    const [t, sub] = dailyPracticeTitle(); $('hudTitle').textContent = t; $('hudSub').textContent = sub;
    $('progress').classList.remove('hidden'); $('progress').innerHTML = dailyPracticeProgress();
  } else {
    $('hudTitle').textContent = 'Practice Green'; $('hudSub').textContent = `${S.T.def.name} · ${S.mode === 'draw' ? 'Draw the break' : 'Stroke'} mode`;
    $('progress').classList.add('hidden');
  }
}
export function currentMetricText() {
  const r = S.results; if (!r.length) return '—';
  const v = metricValue(S.test, r); return fmtMetric(S.test.metric, v, S.test);
}
export function updateBottom() {
  const strike = S.mode === 'strike';
  $('meter').classList.toggle('hidden', !strike || !['aim', 'back', 'down'].includes(S.phase));
  $('drawBar').classList.toggle('hidden', strike || S.phase !== 'aim');
  $('btnSubmit').disabled = S.draw.pts.length < 3;
  let hint = '';
  const click = TOUCH ? 'Tap' : 'Click';
  if (S.placing) hint = S.placing === 'ball' ? `${click} the green to place the ball` : `${click} the green to cut the hole`;
  else if (S.phase === 'aim' && strike) hint = TOUCH ? `Aim: <b>${lr(aimOffsetIn())}</b> of the hole<span class="small"> · tap the green to aim · ◀ ▶ fine-tune</span>`
    : `Aim: <b>${lr(aimOffsetIn())}</b> of the hole · click green or <kbd>←</kbd><kbd>→</kbd> (<kbd>Shift</kbd> fine) · set power with the slider · <kbd>Space</kbd> to putt`;
  else if (S.phase === 'aim' && !strike) hint = `${drawReadout()}<br><span class="small">${TOUCH
    ? 'Drag the line to bend it · hold a point to remove it'
    : 'Drag the line to bend it · double-click a point to remove it · <kbd>↑</kbd><kbd>↓</kbd> move the end point longer/shorter, <kbd>←</kbd><kbd>→</kbd> sideways (<kbd>Shift</kbd> fine)'}</span>`;
  else if (S.phase === 'rolling') hint = TOUCH ? 'Rolling… tap to fast-forward' : 'Rolling… <kbd>Space</kbd> to fast-forward';
  $('hint').innerHTML = hint; $('hint').classList.toggle('hidden', !hint);
  if (strike && S.meterMax) renderPower();
}
export function drawReadout() {
  const P = S.draw.pts; if (P.length < 2) return '';
  const L = arcLen(P), past = pastHole(P, S.hole);
  const end = Math.abs(past) < 0.0127 ? 'ends at the hole' : past > 0 ? 'ends ' + fmtFI(past) + ' past the hole' : 'ends ' + fmtFI(-past) + ' short';
  return `Path ${fmtFI(L)} · ${end}${TOUCH ? '' : ' · <kbd>Enter</kbd> to putt'}`;
}
