// Practice and tour-card test sessions, the Tour Cards screen and menus.
import { backToDailyResults } from './daily';
import { DRAW_CHALLENGE, FT, GREENS, LICENSES, METRICS, TEMPLATE_KEYS, TEST_ID_MOVES, TEST_ID_MOVES_3, CARD_TESTS_BEFORE_5, ballFromSpec } from '../core';
import { menuGo } from './menu';
import { REAL, loadRealIndex } from './realGreens';
import { SHADES, applyAids, setRelief, shade } from './aids';
import { fmtFI } from './format';
import { startFlyover } from './camera';
import { setupPutt } from './hud';
import { S, SAVE, persist, terrainFor } from './state';
import { drawGreenMap } from './briefMap';
import { $, closeModal, openModal } from './ui';
import { loadGreen, setBall, setHole } from './world';
import { dots } from '../render/dots';
import { RELIEF_DEFAULT, view } from '../render/engine';
import { clearLines } from '../render/lines';
import { aimMarker, flag, putter } from '../render/props';
import { U } from '../render/terrainMesh';
import { COMPACT } from '../device';
import { renderMenu } from './menu';
import { leaveLesson } from './lessons';
// The draw-the-line tests moved from the tour cards to the Draw the Break challenge and the rest were renumbered:
// carry saved medals and bests over to the new ids, once.
if (!SAVE.testIds2) {
  const M = {}, B = {};
  for (const [o, n] of Object.entries(TEST_ID_MOVES)) { if (SAVE.medals[o]) M[n] = SAVE.medals[o]; if (SAVE.best[o] != null) B[n] = SAVE.best[o]; }
  SAVE.medals = M; SAVE.best = B; SAVE.testIds2 = true; persist();
}
// Every card grew to five tests and the hole-outs moved to x-5. Remember the cards already earned so no one loses an unlock.
if (!SAVE.testIds3) {
  SAVE.cards ||= {};
  for (const [c, ids] of Object.entries(CARD_TESTS_BEFORE_5)) if (ids.every(id => SAVE.medals[id])) SAVE.cards[c] = true;
  const mv = (o: Record<string, any>) => { const r = {}; for (const [k, v] of Object.entries(o)) r[TEST_ID_MOVES_3[k] || k] = v; return r; };
  SAVE.medals = mv(SAVE.medals); SAVE.best = mv(SAVE.best); SAVE.testIds3 = true; persist();
}
/** A card is earned with a medal on every test, or if it was earned before new tests were added. */
export const cardEarned = (L) => !!SAVE.cards?.[L.id] || L.tests.every(t => SAVE.medals[t.id]);
const isCard = (lic) => LICENSES.includes(lic);
/** Back to where a test was picked: the tour cards, or the challenge list on the Train tab. */
function backToList(lic) { if (isCard(lic)) showLicenses(); else { showMenu(); menuGo('train', 'draw'); } }
const testTag = (lic, t) => isCard(lic) ? `${lic.name} Card · Test ${t.id}` : `${lic.name} · Read ${lic.tests.indexOf(t) + 1} of ${lic.tests.length}`;

export function enterGame() {
  S.screen = 'game';
  for (const id of ['menu', 'licenses']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden'); $('readBar').classList.add('hidden'); $('info').classList.remove('hidden'); leaveLesson();
}
export function startPractice(key?: string) {
  S.ctx = 'practice'; S.dpr = null; S.test = null; S.lic = null; S.mode = 'strike'; S.read = 'full'; S.allowed = { dots: true, heat: true, contours: true, relief: true, grid: true, tint: true }; S.aids.grid = true; S.aids.tint = true; if (shade.idx === 0) { shade.idx = 1; U.uShadeK.value = SHADES[1].k; }
  S.stimp = S.stimp || 11; S.noise = +$('pNoise').value;
  enterGame();
  if (key && key !== S.greenKey) { loadGreen(key); S.stimp = S.T.def.stimp; } else loadGreen(S.greenKey);
  fillPracticePanel(); loadRealIndex().then(() => { if (S.ctx === 'practice') fillPracticePanel(); });
  const pins = S.T.def.pins, pn = pins[S.pinName] ? S.pinName : Object.keys(pins)[0]; S.pinName = pn;
  setHole({ x: pins[pn][0], z: pins[pn][1] });
  randomBall();
  const compact = COMPACT.matches; $('practice').classList.toggle('hidden', compact); $('practiceToggle').classList.toggle('hidden', !compact);
  applyAids(); setupPutt();
}
export function randomBall() {
  const T = S.T, mn = Math.max(1, +$('pMin').value || 4) * FT, mx = Math.max(mn / FT + 1, +$('pMax').value || 30) * FT;
  for (let k = 0; k < 400; k++) {
    const d = mn + Math.random() * (mx - mn), a = Math.random() * Math.PI * 2, x = S.hole.x + Math.cos(a) * d, z = S.hole.z + Math.sin(a) * d;
    if (T.edge(x, z) < -0.5) { S.ball = { x, z }; return; }
  }
  S.ball = { x: S.hole.x, z: S.hole.z + 2 };
}
export function fillPracticePanel() {
  const opt = (k: string, label: string) => `<option value="${k}" ${k === S.greenKey ? 'selected' : ''}>${label}</option>`;
  const tpl = TEMPLATE_KEYS.concat(GREENS.custom ? ['custom'] : []).map(k => opt(k, GREENS[k].name)).join('');
  const real = REAL.courses.map(c => `<optgroup label="${c.name} · ${c.place}">${c.greens.map(g => opt(g.id, `${c.name} · ${g.hole}`)).join('')}</optgroup>`).join('');
  $('pGreen').innerHTML = `<optgroup label="Template greens">${tpl}</optgroup>${real}`;
  const r = S.T.def.real;
  $('pSource').innerHTML = r ? `Real green · ${r.source}. Outline © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors.` : REAL.courses.length ? `${REAL.courses.reduce((a, c) => a + c.greens.length, 0)} real greens from lidar surveys are in the list.` : '';
  const ps = $('pPin'); ps.innerHTML = Object.keys(S.T.def.pins).map(p => `<option ${p === S.pinName ? 'selected' : ''}>${p}</option>`).join('') + (S.pinName === 'Custom' ? '<option selected>Custom</option>' : '');
  $('pStimp').value = S.stimp; $('pStimpV').textContent = S.stimp.toFixed(1);
}
export function startTest(lic, test) {
  S.ctx = 'test'; S.lic = lic; S.test = test;
  S.mode = test.mode; S.stimp = test.stimp || lic.stimp; S.noise = test.noise ?? lic.noise;
  const aids = Object.assign({}, lic.aids, test.aids || {});
  S.allowed = { dots: !!aids.dots, heat: !!aids.heat, contours: !!aids.contours, relief: !!aids.contours, grid: !!aids.contours, tint: !!aids.contours }; S.read = aids.read;
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  S.ballIdx = 0; S.results = []; S.seedBase = 1000 + test.id.charCodeAt(0) * 31 + test.id.charCodeAt(2);
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden');
  loadGreen(test.green);
  const pin = S.T.def.pins[test.pin]; setHole({ x: pin[0], z: pin[1] });
  applyAids(); setupBallForTest();
  startFlyover(test.name, testTag(lic, test));
}
export function setupBallForTest() {
  S.strokes = 0; S.firstProx = null;
  S.ball = ballFromSpec(S.T, S.hole, S.test.balls[S.ballIdx]);
  setupPutt();
}
export function nextInTest() {
  if (!S.last.ballDone) { setupPutt(); return; }
  S.ballIdx++;
  if (S.ballIdx >= S.test.balls.length) finishTest(); else setupBallForTest();
}
export function metricValue(t, R) {
  if (t.metric === 'makes') return R.filter(r => r.firstHoled).length;
  if (t.metric === 'proximity') return R.reduce((s, r) => s + r.firstProx / FT, 0) / R.length;
  if (t.metric === 'strokes') return R.reduce((s, r) => s + r.strokes, 0);
  if (t.metric === 'read') return R.reduce((s, r) => s + (r.read || 0), 0) / R.length;
}
export function fmtMetric(m, v, t) {
  if (v == null || isNaN(v)) return '—';
  if (m === 'makes') return `${v} / ${t.balls.length}`; if (m === 'proximity') return `${v.toFixed(2)} ft`; if (m === 'read') return v.toFixed(0); return `${v}`;
}
export function medalFor(t, v) {
  const [b, s, g] = t.medals, hi = METRICS[t.metric].better === 'high';
  const ok = x => hi ? v >= x : v <= x;
  return ok(g) ? 'gold' : ok(s) ? 'silver' : ok(b) ? 'bronze' : null;
}
export const MEDAL_RANK = { gold: 3, silver: 2, bronze: 1 };
export function finishTest() {
  const t = S.test, v = metricValue(t, S.results), m = medalFor(t, v);
  const prev = SAVE.medals[t.id]; let improved = false;
  if (m && (!prev || MEDAL_RANK[m] > MEDAL_RANK[prev])) { SAVE.medals[t.id] = m; improved = true; }
  const better = METRICS[t.metric].better === 'high';
  if (SAVE.best[t.id] == null || (better ? v > SAVE.best[t.id] : v < SAVE.best[t.id])) SAVE.best[t.id] = v;
  persist();
  const lic = S.lic, wasEarned = isCard(lic) && cardEarned(lic), licDone = lic.tests.every(x => SAVE.medals[x.id]);
  const idx = lic.tests.indexOf(t), nextT = lic.tests[idx + 1];
  let rows = S.results.map((r, i) => `<tr><td>Ball ${i + 1}</td><td>${t.metric === 'read' ? 'Score ' + Math.round(r.read) : t.metric === 'strokes' ? r.strokes + ' strokes' : r.firstHoled ? 'Holed' : fmtFI(r.firstProx) + ' away'}</td></tr>`).join('');
  const mt = METRICS[t.metric];
  openModal(`
    <h2>${isCard(lic) ? t.id + ' · ' : ''}${t.name}</h2><div class="sub">${isCard(lic) ? lic.name + ' Card' : testTag(lic, t)}</div>
    <div class="medal ${m || 'none'} bigmedal">${m ? m[0].toUpperCase() : '✕'}</div>
    <div style="text-align:center;font-size:18px;font-weight:700">${m ? m.toUpperCase() + (improved ? ' — new best medal!' : '') : 'Not passed'}</div>
    <div style="text-align:center" class="small">${mt.label}: <b style="color:var(--txt)">${fmtMetric(t.metric, v, t)}</b> · Targets: ${medalTargets(t)}</div>
    <table>${rows}</table>
    ${licDone && improved && !isCard(lic) ? `<p style="color:var(--gold)">🏆 ${lic.name} complete: every read has a medal.</p>` : ''}
    ${licDone && improved && isCard(lic) && !wasEarned ? `<p style="color:var(--gold)">🏆 ${lic.name} Card earned${LICENSES[LICENSES.indexOf(lic) + 1] ? ' — ' + LICENSES[LICENSES.indexOf(lic) + 1].name + ' Card unlocked!' : '!'}</p>` : ''}
    <div class="btns"><button data-act="lic">${isCard(lic) ? 'Tour Cards' : 'All reads'}</button><button data-act="retry">Retry</button>${nextT ? `<button class="primary" data-act="nexttest">Next: ${nextT.name} ▶</button>` : ''}</div>`,
    { retry: () => { closeModal(); startTest(lic, t); }, nexttest: () => { closeModal(); briefTest(lic, nextT); }, lic: () => { closeModal(); backToList(lic); } });
}
export function medalTargets(t) { const hi = METRICS[t.metric].better === 'high', u = t.metric === 'proximity' ? ' ft' : '', op = hi ? '≥' : '≤'; return `<span style="color:var(--bronze)">B ${op}${t.medals[0]}${u}</span> · <span style="color:var(--silver)">S ${op}${t.medals[1]}${u}</span> · <span style="color:var(--gold)">G ${op}${t.medals[2]}${u}</span>`; }
const TARGET = {
  makes: (v, t) => `${v} of ${t.balls.length}`, proximity: v => `≤ ${v} ft`, strokes: v => `≤ ${v}`, read: v => `≥ ${v} pts`,
};
const SCORING = { makes: ['Putts holed', 'Hole as many as you can'], proximity: ['Proximity', 'Average distance from the hole'], strokes: ['Strokes', 'Total to hole every ball'], read: ['Read score', 'How close your line is to the real roll'] };
export function briefTest(lic, t) {
  const g = GREENS[t.green], st = t.stimp || lic.stimp, a = Object.assign({}, lic.aids, t.aids || {});
  const ft = t.balls.map(b => b[0]), lo = Math.min(...ft), hi = Math.max(...ft), noise = (t.noise ?? lic.noise) > 0;
  const best = SAVE.best[t.id], medal = SAVE.medals[t.id];
  const chip = (on, label) => `<span class="chip ${on ? 'on' : 'off'}">${on ? '✓' : '✕'} ${label}</span>`;
  const readTxt = a.read === 'full' ? 'Slope readout' : a.read === 'feet' ? 'Slope under your feet' : 'Slope readout';
  const [scN, scD] = SCORING[t.metric];
  openModal(`
    <div class="bhead" style="--lc:${lic.color}">
      <div class="btag"><span class="bdot"></span>${testTag(lic, t)}</div>
      <h2>${t.name}</h2>
      <span class="bmode">${t.mode === 'draw' ? '✎ Draw the break' : '◎ Stroke'}</span>
    </div>
    <div class="bbody">
      <div class="bmapw"><canvas id="briefMap" class="bmap"></canvas>
        <div class="bcap">${a.contours ? 'Contours every 3 cm' : 'Slope hidden for this test'}</div></div>
      <div class="bside">
        <p class="bdesc">${t.desc}</p>
        <div class="tiles">
          <div class="tile"><span>Putts</span><b>${t.balls.length}</b><i>${lo === hi ? lo + ' ft each' : lo + '–' + hi + ' ft'}</i></div>
          <div class="tile"><span>Green speed</span><b>Stimp ${st}</b><i>${g.grass || ''}${g.grain ? ' · grain' : ''}</i></div>
          <div class="tile wide"><span>Green</span><b>${g.name}</b><i>${g.style}</i></div>
        </div>
      </div>
    </div>
    <div class="bsec"><span class="blbl">${scN}</span><span class="small">${scD}${t.metric === 'strokes' ? ' · max 5 per ball · tap-ins under 6″ conceded (+1)' : ''}</span></div>
    <div class="medals">
      ${['bronze', 'silver', 'gold'].map((c, i) => `<div class="mtile ${c}${medal === c ? ' got' : ''}"><span class="medal ${c}">${c[0].toUpperCase()}</span><div><span>${c}</span><b>${TARGET[t.metric](t.medals[i], t)}</b></div></div>`).join('')}
      <div class="mtile best"><div><span>Your best</span><b>${best != null ? fmtMetric(t.metric, best, t) : '—'}</b></div></div>
    </div>
    <div class="bsec"><span class="blbl">Aids</span><div class="chips">
      ${chip(a.dots, 'Flow dots')}${chip(a.heat, 'Heat map')}${chip(a.contours, 'Contours & relief')}${chip(a.read !== 'none', readTxt)}${noise ? '<span class="chip warn">⚠ Imperfect surface</span>' : ''}
    </div></div>
    <div class="btns"><button data-act="cancel">Cancel</button><button class="primary" data-act="go">Start ${isCard(lic) ? 'test' : 'reading'} ▶</button></div>`,
    { cancel: () => { closeModal(); if (isCard(lic) && S.screen !== 'licenses') showLicenses(); else if (!isCard(lic) && S.screen !== 'menu') backToList(lic); }, go: () => { closeModal(); startTest(lic, t); } }, 'brief');
  const T = terrainFor(t.green), pin = g.pins[t.pin], hole = { x: pin[0], z: pin[1] };
  requestAnimationFrame(() => drawGreenMap($('briefMap') as HTMLCanvasElement, T, hole, t.balls.map(b => ballFromSpec(T, hole, b)), !!a.contours));
}
export function licUnlocked(i) { return SAVE.settings.unlockAll || i === 0 || cardEarned(LICENSES[i - 1]); }
export function showLicenses() {
  S.screen = 'licenses'; S.ctx = null; $('hud').classList.add('hidden'); $('menu').classList.add('hidden'); $('licenses').classList.remove('hidden');
  menuScene();
  const cnt = { gold: 0, silver: 0, bronze: 0 }; let total = 0, earned = 0, nextUp = -1;
  LICENSES.forEach((L, i) => {
    L.tests.forEach(t => { total++; const m = SAVE.medals[t.id]; if (m) cnt[m]++; });
    if (cardEarned(L)) earned++; else if (nextUp < 0 && licUnlocked(i)) nextUp = i;
  });
  const passed = cnt.gold + cnt.silver + cnt.bronze;
  $('licSummary').innerHTML = `
    <div class="lsum"><b>${earned}</b><span>/ ${LICENSES.length} cards</span></div>
    <div class="lsum"><span class="medal gold">G</span><b>${cnt.gold}</b><span class="medal silver">S</span><b>${cnt.silver}</b><span class="medal bronze">B</span><b>${cnt.bronze}</b></div>
    <div class="lsum lbar"><i style="width:${(passed / total * 100).toFixed(1)}%"></i><span>${passed}/${total} tests passed</span></div>`;
  $('licGrid').innerHTML = LICENSES.map((L, i) => {
    const un = licUnlocked(i), done = L.tests.filter(t => SAVE.medals[t.id]).length;
    const allGold = L.tests.every(t => SAVE.medals[t.id] === 'gold'), complete = cardEarned(L);
    const state = !un ? '<span class="lstate lock">🔒 Locked</span>' : allGold ? '<span class="lstate gold">★ All gold</span>' : complete ? '<span class="lstate done">✓ Earned</span>' : i === nextUp ? '<span class="lstate next">Next up</span>' : '';
    const segs = L.tests.map(t => `<i class="${SAVE.medals[t.id] || ''}"></i>`).join('');
    return `<div class="lrow ${un ? '' : 'locked'} ${i === nextUp ? 'current' : ''}" style="--lc:${L.color}">
      <div class="lcard">
        <div class="ltop"><div class="badge">${L.id}</div>${state}</div>
        <div class="nm">${L.name}</div>
        <div class="meta">Stimp ${L.stimp}${L.noise ? ' · imperfect greens' : ''}</div>
        <div class="blurb">${L.blurb}</div>
        <div class="lprog"><div class="segs">${segs}</div><span>${done}/${L.tests.length}</span></div>
        ${un ? '' : `<div class="req">Pass every ${LICENSES[i - 1].name} test to unlock</div>`}
      </div>
      <div class="tests">${L.tests.map(t => {
        const m = SAVE.medals[t.id], best = SAVE.best[t.id];
        return `<div class="test ${m || ''}" ${un ? `data-lic="${i}" data-test="${t.id}" tabindex="0"` : ''}>
          <div class="trow"><span class="id">${t.id}</span><span class="medal ${m || 'none'}">${m ? m[0].toUpperCase() : ''}</span></div>
          <div class="tn">${t.name}</div>
          <div class="md">${t.mode === 'draw' ? '✎ Draw' : '◎ Stroke'} · ${GREENS[t.green].name}</div>
          <div class="tb">${best != null ? 'Best ' + fmtMetric(t.metric, best, t) : un ? 'Not played' : ''}</div>
        </div>`;
      }).join('')}</div>
    </div>`;
  }).join('');
}
export function showMenu() {
  S.screen = 'menu'; S.ctx = null; $('hud').classList.add('hidden'); $('licenses').classList.add('hidden'); $('menu').classList.remove('hidden');
  menuScene(); renderMenu();
}
export function menuScene() {
  closeModal(); leaveLesson();
  S.phase = 'idle'; S.anim = null; S.meter = null; clearLines(); aimMarker.visible = false; putter.visible = false;
  if (!S.T || !Object.keys(S.T.def.pins).length) loadGreen('practice'); // lesson greens have no pins
  const pins = S.T.def.pins, p = pins[Object.keys(pins)[0]];
  setHole({ x: p[0], z: p[1] }); flag.visible = true; setBall({ x: p[0] - 1.5, z: p[1] + 3 });
  dots.visible = false; U.uHeat.value = 0; U.uContour.value = 0; U.uGrid.value = 0; U.uTint.value = 0;
  if (view.vx !== RELIEF_DEFAULT) setRelief(RELIEF_DEFAULT);
  shade.idx = 1; U.uShadeK.value = SHADES[1].k;
}
export function confirmLeave() {
  const sub = S.ctx === 'test' ? 'Leaving will abandon this test attempt.' : S.ctx === 'daily' ? 'Your round is saved after every putt. Come back today to finish it.' : S.ctx === 'read' ? 'Reads you’ve locked in are saved.' : S.ctx === 'lesson' ? 'Read Lab lesson' : S.ctx === 'survival' ? 'Leaving ends this run. Your best is already saved.' : S.dpr ? 'Practising a Daily hole. Your round score stays the same.' : 'Practice session';
  openModal(`<h2>Paused</h2><div class="sub">${sub}</div>
    <div class="btns"><button data-act="menu">Main menu</button>${S.ctx === 'test' ? `<button data-act="lic">${isCard(S.lic) ? 'Tour Cards' : 'All reads'}</button><button data-act="restart">Restart</button>` : ''}${S.dpr ? '<button data-act="dres">Round results</button>' : ''}<button class="primary" data-act="cancel">Resume</button></div>`,
    { cancel: closeModal, dres: () => { closeModal(); backToDailyResults(); }, menu: () => { closeModal(); showMenu(); }, lic: () => { closeModal(); backToList(S.lic); }, restart: () => { closeModal(); startTest(S.lic, S.test); } });
}
