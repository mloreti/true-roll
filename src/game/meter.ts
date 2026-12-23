// Power slider: the player sets how hard to hit it (in flat-green feet), then the putter makes the stroke.
import { FT, IDEAL_PAST, R_BALL, clamp, v0ForFlat } from '../core';
import { aimOffsetIn, updateBottom } from './hud';
import { shoot } from './shot';
import { ac } from './sound';
import { S, distBH } from './state';
import { $ } from './ui';
import { putter } from '../render/props';

const SLIDER_STEPS = 1000;
const BACK_S = 0.55, DOWN_S = 0.3; // stroke animation timing (seconds)

/** Slider range: scaled to the putt so short putts get fine control. */
export function meterMaxFt() { const D = distBH() / FT; return D < 8 ? Math.max(8, Math.ceil(D * 1.6 + 3)) : clamp(Math.ceil((D * 1.6 + 6) / 5) * 5, 15, 110); }
/** Thumb-centre position (CSS) for a fraction of the slider, matching the 18px thumb. */
const tickLeft = (p: number) => `calc(9px + (100% - 18px) * ${clamp(p, 0, 1)})`;

/** Starting power: the hole distance, plus the ideal 17″ past on short putts (all of it up to 3 ft, fading out by 12 ft),
 *  so a tap-in set to its own distance doesn't die on the lip. */
export function defaultPowerFt() {
  const D = distBH() / FT, extra = IDEAL_PAST / FT * clamp((12 - D) / 9, 0, 1);
  return Math.max(1, Math.round((D + extra) * 2) / 2);
}
/** New putt: rescale the slider and start the power at the default (kept when re-hitting the same putt). */
export function resetPower() {
  const key = [S.ball.x, S.ball.z, S.hole.x, S.hole.z].map(v => v.toFixed(3)).join();
  S.meterMax = meterMaxFt();
  if (S.powerKey !== key) { S.powerKey = key; S.power = defaultPowerFt(); }
  S.power = clamp(S.power, 0.5, S.meterMax);
  const max = S.meterMax, step = max <= 12 ? 1 : max <= 25 ? 2.5 : max <= 50 ? 5 : 10; let h = '';
  for (let f = 0; f <= max + 1e-6; f += step) h += `<span style="left:${tickLeft(f / max)}">${f % 1 || (step === 1 && f % 2 && max > 10) ? '' : f}</span>`;
  h += `<span style="left:${tickLeft(distBH() / FT / max)};color:var(--gold)">▲</span>`;
  $('meterTicks').innerHTML = h;
  renderPower();
}
export function renderPower() {
  const p = S.power / S.meterMax, el = $('pow');
  el.value = String(Math.round(p * SLIDER_STEPS));
  el.style.setProperty('--p', `${p * 100}%`);
  $('powVal').textContent = `${S.power.toFixed(1)} ft`;
  el.disabled = S.phase !== 'aim'; $('btnHit').disabled = S.phase !== 'aim';
}
/** From the slider (0..SLIDER_STEPS). */
export function setPowerFrac(v: number) { S.power = clamp(v / SLIDER_STEPS * S.meterMax, 0.5, S.meterMax); renderPower(); }
/** Nudge power by `ft` (arrow keys). */
export function nudgePower(ft: number) { if (S.phase !== 'aim') return; S.power = clamp(Math.round((S.power + ft) * 10) / 10, 0.5, S.meterMax); renderPower(); }

/** Space / Putt button: start the stroke, or fast-forward a rolling ball. */
export function meterPress() {
  if (S.screen !== 'game') return;
  if (S.phase === 'aim' && S.mode === 'strike' && !S.placing) {
    S.phase = 'back'; S.meter = { t0: performance.now(), back: clamp(Math.sqrt(S.power / 40), 0.08, 1) };
    renderPower(); updateBottom(); ac();
  } else if (S.phase === 'rolling' && S.anim) S.anim.speed = 4;
}
export function updateMeter(now: number) {
  const M = S.meter; if (!M) return;
  const t = (now - M.t0) / 1000;
  if (S.phase === 'back') {
    const k = Math.min(t / BACK_S, 1); putterPose(-M.back * k * k * (3 - 2 * k));
    if (k >= 1) { S.phase = 'down'; M.t0 = now; }
  } else if (S.phase === 'down') {
    const k = Math.min(t / DOWN_S, 1); putterPose(-M.back * (1 - k * k));
    if (k >= 1) { S.meter = null; strike(); }
  }
}
export function putterPose(p) { // p<0 backstroke fraction, p>0 follow-through
  const club = putter.userData.club; const back = p < 0 ? -p : 0, thru = p > 0 ? p : 0;
  const dx = -(R_BALL + 0.014) - back * 0.42 + thru * 0.45;
  club.position.set(dx, back * back * 0.06 + thru * thru * 0.06, 0);
}
export function strike() {
  const v0 = v0ForFlat(S.power * FT, S.stimp);
  S.last = { kind: 'strike', flatFt: S.power, aimOffset: aimOffsetIn() };
  shoot(S.aimAngle, v0);
}
