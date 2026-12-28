// Shooting, ball animation, Draw-the-break scoring and the result card.
import * as THREE from 'three';
import { FT, IN, R_BALL, R_HOLE, arcLen, clamp, meanPolyDist, pointAtArc, resample, simulate, solveIdeal, speedForLength } from '../core';
import { followBall, overheadFrame, startFollow } from './camera';
import { fmtFI, lr } from './format';
import { updateBottom, updateInfo, updateProgress } from './hud';
import { putterPose } from './meter';
import { sndCup, sndStrike } from './sound';
import { S, dirTo } from './state';
import { commitDailyPutt, dailyLastHole, dailyResultLines } from './daily';
import { survivalButton, survivalPutt, survivalResultLines } from './survival';
import { $, toast } from './ui';
import { setBall } from './world';
import { view } from '../render/engine';
import { lines, ribSim, ribSurf, setLine } from '../render/lines';
import { aimMarker, ball, flag, putter } from '../render/props';

export function drawSubmit() {
  if (S.mode !== 'draw' || S.draw.pts.length < 3 || S.phase !== 'aim') return;
  const P = resample(S.draw.pts, 0.03); P[0] = [S.ball.x, S.ball.z];
  const L = arcLen(P); if (L < 0.3) { toast('Drag the end point further from the ball'); return; }
  const q = pointAtArc(P, Math.min(0.45, 0.2 * L)), angle = Math.atan2(q[1] - S.ball.z, q[0] - S.ball.x);
  $('hint').innerHTML = 'Computing…';
  setTimeout(() => {
    const v0 = speedForLength(S.T, S.stimp, S.ball, angle, L);
    S.last = { kind: 'draw', drawn: P, L, angle, v0 };
    S.aimAngle = angle;
    shoot(angle, v0);
  }, 20);
}
export function shoot(angle, v0) {
  S.phase = 'rolling';
  const noise = S.mode === 'draw' ? 0 : S.noise;
  const sim = simulate(S.T, { x: S.ball.x, z: S.ball.z, angle, v0, stimp: S.stimp, hole: S.hole, holeActive: true, noise, seed: (S.seedBase++ * 7919) | 0 });
  S.last.sim = sim; S.last.angle = angle; S.last.v0 = v0; S.last.from = { ...S.ball };
  if (S.ctx === 'daily') commitDailyPutt(S.last);
  S.anim = { sim, t: 0, i: 0, speed: 1, prev: ball.position.clone(), cupPlayed: false, putterT: 0 };
  flag.visible = false; setLine('aim', null); aimMarker.visible = false;
  const trail = ribSim((sim.path), 0.012, 0xffffff, 0.9);
  if (trail) { trail.geometry.setDrawRange(0, 0); setLine('trail', trail); }
  sndStrike(v0);
  putter.visible = true; putterPose(0.25);
  startFollow();
  updateBottom();
}
/** Lessons handle their own putt results. */
export const lessonHook = { done: null as null | (() => boolean) }; // true: the lesson framed the camera itself
export const _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
export function updateAnim(dt) {
  const A = S.anim; if (!A) return;
  A.putterT += dt; if (A.putterT > 0.7) putter.visible = false;
  const P = A.sim.path, end = P[P.length - 1][0];
  A.t = Math.min(end, A.t + dt * A.speed);
  while (A.i < P.length - 2 && P[A.i + 1][0] <= A.t) A.i++;
  const a = P[A.i], b = P[Math.min(A.i + 1, P.length - 1)], f = b[0] > a[0] ? clamp((A.t - a[0]) / (b[0] - a[0]), 0, 1) : 1;
  const x = a[1] + (b[1] - a[1]) * f, z = a[3] + (b[3] - a[3]) * f, y = a[2] + (b[2] - a[2]) * f + (view.vx - 1) * S.T.h(x, z);
  const dx = x - A.prev.x, dz = z - A.prev.z, dl = Math.hypot(dx, dz);
  if (dl > 1e-7) { _ax.set(dz / dl, 0, -dx / dl); _q.setFromAxisAngle(_ax, dl / R_BALL); ball.quaternion.premultiply(_q); }
  ball.position.set(x, y, z); A.prev.set(x, y, z);
  if (lines.trail) lines.trail.geometry.setDrawRange(0, Math.max(0, A.i) * 6);
  if (A.sim.holedT >= 0 && !A.cupPlayed && A.t >= A.sim.holedT) { A.cupPlayed = true; sndCup(); }
  followBall(ball.position, dx, dz, dt > 0 ? dl / (dt * A.speed) : 0, dt);
  if (A.t >= end) {
    S.anim = null;
    const L = S.last, e = A.sim.end;
    if (A.replay) { S.phase = 'result'; S.ball = A.sim.outcome === 'holed' ? { ...L.from } : { x: e.x, z: e.z }; showResult(); updateBottom(); } // replays don't count as strokes
    else if (S.ctx === 'lesson' && lessonHook.done) { if (lessonHook.done()) return; }
    else onPuttDone();
    overheadFrame([L.from, S.hole, { x: e.x, z: e.z }], L.from); // after the result card is up, so phones frame around it
  }
}
export function outcomeText(sim, from) {
  if (sim.outcome === 'holed') return { title: 'Holed!', cls: 'good' };
  if (sim.outcome === 'bunker') return { title: 'In the bunker…', cls: 'bad' };
  const d = dirTo(from, S.hole), ex = sim.end.x - S.hole.x, ez = sim.end.z - S.hole.z;
  const along = ex * d.x + ez * d.z, lat = ex * -d.z + ez * d.x, dist = Math.hypot(ex, ez);
  const parts = []; if (Math.abs(along) > 0.5 * IN) parts.push(`${fmtFI(along)} ${along > 0 ? 'long' : 'short'}`);
  if (Math.abs(lat) > 0.5 * IN) parts.push(`${fmtFI(lat)} ${lat > 0 ? 'right' : 'left'}`);
  const lipped = sim.minD < R_HOLE && sim.outcome !== 'holed';
  return { title: (lipped ? 'Lipped out — ' : 'Missed — ') + fmtFI(dist) + ' away', sub: parts.join(', '), cls: 'bad' };
}
export function onPuttDone() {
  const L = S.last, sim = L.sim, holed = sim.outcome === 'holed';
  S.strokes++;
  const endPos = { x: sim.end.x, z: sim.end.z }, distAfter = holed ? 0 : Math.hypot(endPos.x - S.hole.x, endPos.z - S.hole.z);
  if (S.strokes === 1) S.firstProx = distAfter;
  if (S.mode === 'draw') scoreDraw(L);
  S.phase = 'result';
  if (!holed) { S.ball = endPos; }
  let ballDone = true;
  if (S.ctx === 'test') {
    const t = S.test;
    if (t.metric === 'strokes' && !holed && sim.outcome !== 'bunker' && S.strokes < 5) ballDone = false;
    if (t.metric === 'strokes' && !holed && !ballDone && distAfter < 0.5 * FT) { // conceded tap-in still counts
      S.strokes++; ballDone = true; L.tapIn = true;
    }
    if (ballDone) S.results.push({ holed: holed || !!L.tapIn, firstProx: S.firstProx, strokes: t.metric === 'strokes' ? (holed || L.tapIn ? S.strokes : 5) : S.strokes, read: L.score ? L.score.total : null, firstHoled: S.strokes === 1 && holed });
  }
  if (S.ctx === 'daily') { S.strokes = L.daily.strokes; ballDone = L.daily.done; }
  L.ballDone = ballDone;
  if (S.ctx === 'survival') survivalPutt(L);
  showResult();
  updateProgress(); updateBottom();
}
export function scoreDraw(L) {
  const cov = simulate(S.T, { x: L.from.x, z: L.from.z, angle: L.angle, v0: L.v0, stimp: S.stimp, hole: S.hole, holeActive: false, record: true });
  const actual = cov.path.map(p => [p[1], p[3]]);
  const err = meanPolyDist(L.drawn, actual), errIn = err / IN;
  const pastFt = cov.past / FT;
  const holed = L.sim.outcome === 'holed', finalFt = holed ? 0 : Math.hypot(L.sim.end.x - S.hole.x, L.sim.end.z - S.hole.z) / FT;
  const readS = clamp(100 - 15 * errIn, 0, 100);
  const resS = holed ? 100 : clamp(100 * (1 - finalFt / 3.5), 0, 100);
  let paceS; if (pastFt >= 0.5 && pastFt <= 2.0) paceS = 100; else if (pastFt < 0.5) paceS = clamp(100 - (0.5 - pastFt) * 45, 0, 100); else paceS = clamp(100 - (pastFt - 2) * 22, 0, 100);
  const total = Math.round(0.45 * readS + 0.25 * resS + 0.30 * paceS);
  L.cov = cov; L.score = { errIn, readS, resS, paceS, total, pastFt };
  const ideal = solveIdeal(S.T, S.stimp, L.from, S.hole); L.ideal = ideal;
  let da = L.angle - Math.atan2(S.hole.z - L.from.z, S.hole.x - L.from.x); while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  L.userAim = Math.hypot(S.hole.x - L.from.x, S.hole.z - L.from.z) * Math.tan(da);
  setLine('drawn', ribSurf((L.drawn), 0.014, 0xffd34d, 0.9));
  setLine('covered', ribSim((cov.path), 0.008, 0xffffff, 0.35));
  setLine('ideal', ribSim((ideal.path.path), 0.012, 0x4fd2ff, 0.9));
}
export function showIdeal() {
  if (!S.T || S.phase === 'rolling') return;
  const from = S.phase === 'result' && S.last ? S.last.from : S.ball;
  $('hint').innerHTML = 'Solving ideal line…'; $('hint').classList.remove('hidden');
  setTimeout(() => {
    const id = solveIdeal(S.T, S.stimp, from, S.hole);
    S.ideal = id; setLine('ideal', ribSim((id.path.path), 0.012, 0x4fd2ff, 0.9));
    updateInfo(); updateBottom();
    if (S.phase === 'result') showResult();
    if (!id.ok) toast('No holing line found from here — showing closest');
  }, 20);
}
export function showResult() {
  const L = S.last, sim = L.sim, o = outcomeText(sim, L.from), el = $('result');
  let h = `<h2 style="color:${sim.outcome === 'holed' ? 'var(--acc)' : 'var(--txt)'}">${o.title}</h2>`;
  if (o.sub) h += `<div class="small">${o.sub}</div>`;
  h += '<div class="lines">';
  if (L.kind === 'strike') {
    h += `<div>Power: <b>${L.flatFt.toFixed(1)} ft</b> flat-equivalent · ball speed <b>${(L.v0 / 0.44704).toFixed(2)} mph</b></div>`;
    h += `<div>Your aim: <b>${lr(L.aimOffset)}</b>${S.ideal ? ` · ideal <b style="color:var(--acc2)">${lr(S.ideal.aimOffset)}</b>, plays like <b style="color:var(--acc2)">${fmtFI(S.ideal.playsLike)}</b>` : ''}</div>`;
    if (sim.skidLen > 0) h += `<div>Skid: <b>${fmtFI(sim.skidLen)}</b> before true roll</div>`;
  } else if (L.score) {
    const s = L.score;
    h += `<div class="scorebars"><span>Read</span><div class="bar"><i style="width:${s.readS}%"></i></div><b>${Math.round(s.readS)}</b>
      <span>Pace</span><div class="bar"><i style="width:${s.paceS}%"></i></div><b>${Math.round(s.paceS)}</b>
      <span>Result</span><div class="bar"><i style="width:${s.resS}%"></i></div><b>${Math.round(s.resS)}</b>
      <span><b>Total</b></span><div class="bar"><i style="width:${s.total}%;background:var(--gold)"></i></div><b style="color:var(--gold)">${s.total}</b></div>`;
    h += `<div>Path error: <b>${s.errIn.toFixed(1)}″</b> average between your line and the real roll</div>`;
    h += `<div>Your start line: <b>${lr(L.userAim)}</b> · ideal <b style="color:var(--acc2)">${lr(L.ideal.aimOffset)}</b> (${breakVerdict(L.userAim, L.ideal.aimOffset)})</div>`;
    h += `<div>Your pace: would finish <b>${s.pastFt >= 0 ? fmtFI(s.pastFt * FT) + ' past' : fmtFI(-s.pastFt * FT) + ' short'}</b> · ideal 17″ past · plays like <b style="color:var(--acc2)">${fmtFI(L.ideal.playsLike)}</b></div>`;
    h += `<div class="legend"><span style="--c:#ffd34d">Your read</span><span style="--c:#fff">Actual roll</span><span style="--c:#4fd2ff">Ideal line</span></div>`;
  }
  if (S.ctx === 'test' && S.test.metric === 'strokes') h += `<div>Strokes on this ball: <b>${S.strokes}</b>${L.tapIn ? ' (incl. conceded tap-in)' : ''}${!L.ballDone ? ' — putt out' : ''}</div>`;
  if (S.ctx === 'daily') h += dailyResultLines(L);
  if (S.ctx === 'survival') h += survivalResultLines(L);
  h += '</div><div class="btns">';
  if (S.ctx === 'daily') {
    h += `<button class="primary" data-act="next">${!L.ballDone ? 'Putt out ▶' : dailyLastHole() ? 'Finish round ▶' : 'Next hole ▶'} <kbd>Enter</kbd></button>`;
    if (L.ballDone && L.kind === 'strike' && !S.ideal) h += `<button data-act="ideal">Show ideal line</button>`;
    h += `<button data-act="replay">Replay</button>`;
  } else if (S.ctx === 'survival') {
    h += `<button class="primary" data-act="next">${survivalButton()} <kbd>Enter</kbd></button>`;
    if (L.kind === 'strike' && !S.ideal && sim.outcome !== 'holed') h += `<button data-act="ideal">Show ideal line</button>`;
    h += `<button data-act="replay">Replay</button>`;
  } else if (S.ctx === 'test') {
    const last = L.ballDone && S.ballIdx + 1 >= S.test.balls.length;
    h += `<button class="primary" data-act="next">${last ? 'Finish test ▶' : L.ballDone ? 'Next ball ▶' : 'Putt out ▶'} <kbd>Enter</kbd></button>`;
    if (L.kind === 'strike' && !S.ideal) h += `<button data-act="ideal">Show ideal line</button>`;
    h += `<button data-act="replay">Replay</button>`;
  } else {
    h += `<button class="primary" data-act="again">Same putt again <kbd>Enter</kbd></button>`;
    if (sim.outcome !== 'holed' && sim.outcome !== 'bunker') h += `<button data-act="putout">Putt out from here</button>`;
    if (S.dpr) h += `<button data-act="dnext">Next hole <kbd>N</kbd></button><button data-act="dres">Round results</button>`;
    else h += `<button data-act="new">New random putt <kbd>N</kbd></button>`;
    if (L.kind === 'strike' && !S.ideal) h += `<button data-act="ideal">Show ideal line</button>`;
    h += `<button data-act="replay">Replay</button>`;
  }
  h += '</div>';
  el.innerHTML = h; el.classList.remove('hidden');
  el.style.borderColor = sim.outcome === 'holed' ? 'var(--acc)' : '';
}
export function breakVerdict(u, i) { const diff = (u - i) / IN; if (Math.abs(diff) < 1) return 'spot on'; const under = Math.sign(i) === Math.sign(u) ? Math.abs(u) < Math.abs(i) : Math.abs(u) < Math.abs(i) || Math.sign(u) !== Math.sign(i); return `${under ? 'under-read' : 'over-read'} by ${Math.abs(diff).toFixed(1)}″`; }
export function hideResult() { $('result').classList.add('hidden'); }
export function replay() {
  const L = S.last; if (!L) return;
  setBall(L.from); S.phase = 'rolling'; hideResult();
  S.anim = { sim: L.sim, t: 0, i: 0, speed: 1, prev: ball.position.clone(), cupPlayed: false, putterT: 0, replay: true };
  startFollow(); updateBottom();
}
