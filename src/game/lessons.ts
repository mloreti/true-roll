// Read Lab lessons: controlled experiments on a generated test green. Each lesson lays out "lanes" that share one
// slope and change one thing (uphill vs downhill, pace, Stimp, grain, length…), solves the true line for each with the
// real physics, and shows them side by side. Sliders rerun the experiment; a short quiz checks the idea.
import * as THREE from 'three';
import { FT, IDEAL_PAST, IN, R_BALL, R_HOLE, clamp, makeTerrain, solveIdeal, type GreenDef, type IdealResult, type Pt, type Terrain } from '../core';
import { applyAids } from './aids';
import { overheadFrame } from './camera';
import { fmtFI } from './format';
import { enterGame } from './sessions';
import { S, SAVE, persist } from './state';
import { $ } from './ui';
import { useTerrain } from './world';
import { VH, camera, scene } from '../render/engine';
import { clearLines, lift, ribSim, ribSurf, setLine } from '../render/lines';
import { aimMarker, ball, cupGroup, flag, putter } from '../render/props';
import { U } from '../render/terrainMesh';
import { openReadLab } from './readLab';

type Grain = { x: number; z: number; s: number } | null;
interface Lane { label: string; color: string; ball: Pt; hole: Pt; stimp: number; past?: number; grain?: Grain }
interface Setup { h: (x: number, z: number) => number; laneH?: ((x: number, z: number) => number)[]; lanes: Lane[]; grainAt?: (x: number, z: number) => Grain; R: number; thirds?: boolean }
interface Params { side: number; ft: number; stimp: number }
interface Quiz { q: string; a: string[]; ok: number; why: string }
interface Lesson { id: string; title: string; blurb: string; body: string; takeaway: string; controls: (keyof Params)[]; p: Params; build: (p: Params) => Setup; quiz: Quiz[]; note?: (r: Result[], p: Params) => string }
interface Result { lane: Lane; id: IdealResult; aimIn: number; breakIn: number; thirds?: number[]; aimThirds?: number[] }

const C = ['#4fd2ff', '#ffd34d', '#ff7a6b', '#86d971', '#c792ff', '#ff9f43', '#6be1c4', '#f78fb3'];
const SP = 4.5; // metres between lanes
const BS = 1.6; // lesson balls are drawn a little larger so they show from the overhead view; cups are true size

/** Lanes side by side, all putting toward −z (north); ground rises to +x by `side` %, so every putt breaks left. */
function lanes(p: Params, defs: { label: string; along?: number; stimp?: number; past?: number; grain?: Grain; ft?: number; f?: (xl: number, z: number) => number }[]): Setup {
  const n = defs.length, x0 = -(n - 1) / 2 * SP, s = p.side / 100;
  const L = defs.map((d, i) => { const ft = d.ft ?? p.ft, dz = ft * FT, x = x0 + i * SP; return { label: d.label, color: C[i % C.length], hole: { x, z: -dz / 2 }, ball: { x, z: dz / 2 }, stimp: d.stimp ?? p.stimp, past: d.past, grain: d.grain ?? null }; });
  // each lane has its own surface; neighbours blend smoothly in the gap between lanes
  const hs = defs.map((d, i) => d.f ? (x: number, z: number) => d.f(x - (x0 + i * SP), z) : (x: number, z: number) => s * x - (d.along ?? 0) / 100 * z); // + along = uphill toward the hole (−z)
  const h = (x: number, z: number) => { if (n < 2) return hs[0](x, z); const f = clamp((x - x0) / SP, 0, n - 1), i = Math.min(n - 2, Math.floor(f)); const t = clamp((f - i - 0.35) / 0.3, 0, 1), k = t * t * (3 - 2 * t); return k === 0 ? hs[i](x, z) : k === 1 ? hs[i + 1](x, z) : hs[i](x, z) * (1 - k) + hs[i + 1](x, z) * k; };
  const laneAt = (x: number) => clamp(Math.round((x - x0) / SP), 0, n - 1);
  const maxFt = Math.max(...L.map(l => Math.abs(l.ball.z - l.hole.z))) / FT;
  return {
    h, laneH: hs, lanes: L, R: Math.max((n - 1) / 2 * SP + 4, maxFt * FT / 2 + 5),
    grainAt: defs.some(d => d.grain) ? (x, _z) => L[laneAt(x)].grain : undefined,
  };
}

const LESSONS: Lesson[] = [
  {
    id: 'uphill', title: 'Uphill vs downhill', blurb: 'The same side slope breaks far more downhill.',
    body: 'All three putts cross the same side slope. Only the up or down tilt changes. A downhill putt is struck softly and gravity keeps it rolling, so it spends longer moving slowly, and slope bends a slow ball the most. An uphill putt is struck firmly and decelerates quickly, so it has less time to curve.',
    takeaway: 'Uphill: play less break and be firm. Downhill: play more break and let it die in.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 10, stimp: 11 },
    build: p => lanes(p, [{ label: 'Uphill 2%', along: 2 }, { label: 'Level', along: 0 }, { label: 'Downhill 2%', along: -2 }]),
    quiz: [
      { q: 'Two 10-footers cross the same side slope, one uphill and one downhill. Which needs more break?', a: ['The uphill putt', 'The downhill putt', 'They need the same'], ok: 1, why: 'The downhill putt rolls slowly for longer, so the side slope has more time to curve it.' },
      { q: 'Why does an uphill putt break less?', a: ['It is struck harder and slows down sooner', 'Uphill greens have less slope', 'The hole is easier to see'], ok: 0, why: 'More speed and quick deceleration leave less time for the side slope to act.' },
      { q: 'On a fast downhill putt, what is usually the better plan?', a: ['Hit it firmly to take the break out', 'Play the full break and let it die in', 'Aim straight and hope'], ok: 1, why: 'Firm downhill putts run far past. Playing the break at dying pace keeps the next putt short.' },
    ],
  },
  {
    id: 'pace', title: 'Speed changes break', blurb: 'One putt, three paces, three different lines.',
    body: 'Every read is a read for a certain speed. These three putts are identical except for how far past the hole they would finish. A dying putt needs the widest line. A firm putt can be aimed closer to the hole, but it must hit the hole near the centre to stay in, and it leaves a longer comebacker when it misses.',
    takeaway: 'Choose your speed first, then read the line for that speed. About 17″ past is a good default.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: 'Dying (2″ past)', past: 2 * IN }, { label: '17″ past', past: 17 * IN }, { label: 'Firm (3′ past)', past: 36 * IN }]),
    quiz: [
      { q: 'You decide to hit a breaking putt more firmly. What happens to the line?', a: ['It needs more break', 'It needs less break', 'It stays the same'], ok: 1, why: 'A faster ball spends less time on the slope, so it curves less.' },
      { q: 'What is the cost of a firm line?', a: ['A smaller target and a longer comebacker', 'The ball skids more', 'Nothing'], ok: 0, why: 'A firm ball has to hit nearer the centre of the cup, and misses run further past.' },
    ],
  },
  {
    id: 'stimp', title: 'Green speed', blurb: 'Faster greens break more on the same slope.',
    body: 'Same slope, same length; only the Stimpmeter reading changes. On a faster green you start the ball softer and it slows down more gently, so it spends longer at low speed, and that is when slope bends it most. A slope that barely moves the ball at Stimp 8 can be a big break at 14.',
    takeaway: 'When the greens are quick, add break; when they are slow, take some out.',
    controls: ['side', 'ft'], p: { side: 2, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: 'Stimp 8', stimp: 8 }, { label: 'Stimp 11', stimp: 11 }, { label: 'Stimp 14', stimp: 14 }]),
    quiz: [
      { q: 'You move from Stimp 9 greens to Stimp 13 greens. How should your reads change?', a: ['Play more break', 'Play less break', 'Same break, just hit softer'], ok: 0, why: 'On faster greens the ball is struck softer and lingers at low speed, so it breaks more.' },
      { q: 'Why does a slow green break less?', a: ['The grass is longer and slows the ball sooner', 'Slow greens are flatter', 'The ball skids further'], ok: 0, why: 'Higher rolling resistance means a firmer strike and a ball that stops sooner, with less time to curve.' },
    ],
  },
  {
    id: 'grain', title: 'Grain', blurb: 'Two putts on the same slope can break differently.',
    body: 'On Bermuda, Kikuyu and Paspalum greens the grass blades lean one way: toward water, drainage or the setting sun. A ball rolling with the grain runs faster, and into the grain slower. Grain running across the putt pushes the ball sideways like extra slope. All five putts below have the same slope; only the grain differs. Clues on the course: down-grain grass looks shiny, into-grain grass looks dull, and the ragged side of the cup faces the way the grain runs.',
    takeaway: 'Cross-grain toward the low side adds break; toward the high side takes it away. Into the grain, hit firmer; down-grain, softer.',
    controls: ['side', 'ft'], p: { side: 1.5, ft: 12, stimp: 10.5 },
    build: p => lanes(p, [
      { label: 'No grain' },
      { label: 'Grain toward low side', grain: { x: -1, z: 0, s: 1 } },
      { label: 'Grain toward high side', grain: { x: 1, z: 0, s: 1 } },
      { label: 'Down-grain', grain: { x: 0, z: -1, s: 1 } },
      { label: 'Into the grain', grain: { x: 0, z: 1, s: 1 } },
    ]),
    note: r => { const f = (i: number) => r[i] ? `${Math.abs(r[i].aimIn).toFixed(1)}″` : '—'; return `Same slope, aim ${f(1)} with the grain toward the low side vs ${f(2)} with it toward the high side. Down-grain plays like ${r[3] ? fmtFI(r[3].id.playsLike) : '—'}; into the grain like ${r[4] ? fmtFI(r[4].id.playsLike) : '—'}.`; },
    quiz: [
      { q: 'The slope breaks right to left and the grain runs left. Compared with no grain, the putt will…', a: ['Break more', 'Break less', 'Break the same'], ok: 0, why: 'Grain toward the low side pushes the ball the same way the slope does.' },
      { q: 'Looking along your line, the grass looks dull and dark. You are putting…', a: ['Down-grain: hit it softer', 'Into the grain: hit it firmer', 'Cross-grain'], ok: 1, why: 'Grass leaning toward you shows its darker base: that is into the grain, which slows the ball.' },
      { q: 'Where can you see which way the grain runs?', a: ['The ragged edge of the cup', 'The colour of the flag', 'The ball mark'], ok: 0, why: 'Blades get cut against the grain on one side of the cup, leaving a ragged edge on the side the grain runs toward.' },
    ],
  },
  {
    id: 'thirds', title: 'Where the break happens', blurb: 'The ball curves late, but early slope counts too.',
    body: 'Slope bends a slow ball far more than a fast one, and the ball is slowest in its last few feet, so most of the visible curve happens in the final third. Slope near the ball still matters: a small nudge early is carried all the way to the hole. The markers split the putt into thirds. The panel shows both: where the ball curves, and how much each third\'s slope adds to your aim point.',
    takeaway: 'The ball curves most near the hole, but read the whole putt: slope in the first few feet moves your aim point at least as much as the slope around the cup.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 20, stimp: 11 },
    build: p => ({ ...lanes(p, [{ label: 'Your putt' }]), thirds: true }),
    note: r => { const t = r[0]?.thirds, a = r[0]?.aimThirds; if (!t) return ''; const pc = (v: number[]) => { const tot = v.reduce((x, y) => x + y, 0) || 1; return v.map(x => `<b>${(100 * x / tot).toFixed(0)}%</b>`); }, c = pc(t);
      return `Where the ball curves: first third ${c[0]}, middle ${c[1]}, last third ${c[2]}.${a ? `<br>Aim added by each third's slope: first <b>${a[0].toFixed(1)}″</b>, middle <b>${a[1].toFixed(1)}″</b>, last <b>${a[2].toFixed(1)}″</b>.` : ' Working out each third\'s aim…'}`; },
    quiz: [
      { q: 'Where does a breaking putt visibly curve the most?', a: ['Right after it leaves the putter', 'In the middle', 'In the last few feet'], ok: 2, why: 'The ball is slowest near the hole, and slope bends slow balls the most.' },
      { q: 'You read only the slope around the hole on a 25-footer. What goes wrong?', a: ['Nothing: that is where the break is', 'You miss the early slope, whose push is carried all the way to the hole', 'You misjudge the speed only'], ok: 1, why: 'Early slope bends the ball only a little, but that small change in direction grows over the rest of the putt.' },
      { q: 'Why does slope near the ball affect the aim point so much when the ball is moving fast there?', a: ['The ball skids there', 'A small change in direction early grows over the whole remaining distance', 'The putter face twists'], ok: 1, why: 'Think of it as a lever: the earlier the nudge, the longer the arm.' },
    ],
  },
  {
    id: 'distance', title: 'Length and break', blurb: 'Double the length, more than double the break.',
    body: 'All three putts cross the same slope. The break grows faster than the length: a longer putt both covers more ground and spends more time crawling at low speed near the hole.',
    takeaway: 'Don\'t scale a short-putt read up in proportion. Long putts need a lot more break than they look.',
    controls: ['side', 'stimp'], p: { side: 1.5, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: '6 ft', ft: 6 }, { label: '12 ft', ft: 12 }, { label: '24 ft', ft: 24 }]),
    note: r => r.length === 3 ? `From 6 to 12 ft the aim grows <b>${(Math.abs(r[1].aimIn) / Math.max(0.1, Math.abs(r[0].aimIn))).toFixed(1)}×</b>; from 12 to 24 ft, <b>${(Math.abs(r[2].aimIn) / Math.max(0.1, Math.abs(r[1].aimIn))).toFixed(1)}×</b>.` : '',
    quiz: [
      { q: 'A 10-footer breaks 3″. On the same slope, a 20-footer will break about…', a: ['3″', '6″', 'More than 6″'], ok: 2, why: 'Break grows faster than distance because the ball spends longer at low speed.' },
    ],
  },
  {
    id: 'fall', title: 'Fall line and straight putts', blurb: 'Only two putts to any hole are straight.',
    body: 'The fall line is the direction water would run away from the hole. Putts along it, from straight below or straight above, don\'t break. Every other putt curves toward the low side, and sidehill putts across the fall line break the most. Good readers find the fall line first and judge each putt against it.',
    takeaway: 'Find the fall line through the hole first. The putt from straight below is your straight reference.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 10, stimp: 11 },
    build: p => {
      const s = p.side / 100, d = p.ft * FT, names = ['Straight downhill', 'Down and across', 'Sidehill', 'Up and across', 'Straight uphill', 'Up and across', 'Sidehill', 'Down and across'];
      // ground rises to +x: the hole's fall line runs toward −x; balls sit at 8 points around the hole
      const L = names.map((label, k) => { const a = k * Math.PI / 4; return { label, color: C[k], hole: { x: 0, z: 0 }, ball: { x: Math.cos(a) * d, z: Math.sin(a) * d }, stimp: p.stimp }; });
      return { h: (x, _z) => s * x, lanes: L, R: d + 5 };
    },
    quiz: [
      { q: 'Which putts to a hole are straight?', a: ['Only those on the fall line', 'Any putt under 6 feet', 'Putts across the slope'], ok: 0, why: 'Only a putt running directly up or down the slope has no sideways pull.' },
      { q: 'Which putt breaks the most?', a: ['Straight uphill', 'Sidehill, across the fall line', 'Straight downhill'], ok: 1, why: 'Across the fall line the full slope pushes sideways.' },
    ],
  },
  {
    id: 'double', title: 'Double breakers', blurb: 'Two breaks on one putt mostly cancel.',
    body: 'The first lane tilts only in the half near the ball, the second only in the half near the hole, and the third has both, tilting opposite ways. The ball visibly curves more through the late break, but the early break\'s push is carried all the way to the hole, so the two end up close in aim. Together they mostly cancel: a double breaker often starts close to straight at the hole and snakes.',
    takeaway: 'Add the two breaks together and expect them to cancel. Don\'t play only the break nearest the hole.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 20, stimp: 11 },
    build: p => {
      const s = p.side / 100, e = (z: number) => 0.5 * (1 + Math.tanh(z / 0.5)); // e = 1 on the ball's half (z > 0)
      return lanes(p, [
        { label: 'Early break only', f: (x, z) => -s * x * e(z) },
        { label: 'Late break only', f: (x, z) => s * x * (1 - e(z)) },
        { label: 'Both (double)', f: (x, z) => s * x * (1 - 2 * e(z)) },
      ]);
    },
    note: r => r.length === 3 ? `The early break alone needs <b>${Math.abs(r[0].aimIn).toFixed(1)}″</b>, the late break alone <b>${Math.abs(r[1].aimIn).toFixed(1)}″</b> the other way. Together: <b>${Math.abs(r[2].aimIn) < 0.3 ? 'straight' : `${Math.abs(r[2].aimIn).toFixed(1)}″ ${r[2].aimIn > 0 ? 'right' : 'left'}`}</b>.` : '',
    quiz: [
      { q: 'A putt breaks left early and right late, about equally. The start line is usually…', a: ['Well right, for the late break', 'Close to straight, because the breaks mostly cancel', 'Well left, for the early break'], ok: 1, why: 'Each break moves the aim a similar amount in opposite directions.' },
      { q: 'On the double breaker, where does the ball visibly curve the most?', a: ['Through the early break', 'Through the late break, near the hole', 'It rolls straight'], ok: 1, why: 'The ball is slowest near the hole, so the late slope bends it hardest, even though both breaks move the aim about the same.' },
    ],
  },
];

// ---------- runtime ----------
const ST = { i: 0, p: null as Params | null, res: [] as Result[], setup: null as Setup | null, balls: [] as THREE.Mesh[], holes: [] as THREE.Object3D[], labels: [] as HTMLElement[], roll: null as null | { t: number }, busy: 0, quiz: 0, picked: -1 };
const holeGeo = new THREE.CircleGeometry(R_HOLE, 32), holeMat = new THREE.MeshBasicMaterial({ color: 0x050505 }), rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
const rimGeo = new THREE.RingGeometry(R_HOLE, R_HOLE + 0.004, 32);
function store() { const r = (SAVE.readLab ||= { reps: [], level: 0 }); return (r.lessons ||= {} as Record<string, { done?: boolean; quiz?: number }>); }
export const LESSON_LIST = LESSONS;
export const lessonState = (id: string) => store()[id] || {};

export function startLesson(i: number) {
  ST.i = (i + LESSONS.length) % LESSONS.length; ST.p = { ...LESSONS[ST.i].p }; ST.quiz = 0; ST.picked = -1; right = 0;
  S.ctx = 'lesson'; S.test = null; S.lic = null; S.mode = 'strike'; S.read = 'none'; S.noise = 0; S.phase = 'idle';
  S.allowed = { dots: true, heat: true, contours: true, relief: true, grid: true, tint: true };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden'); $('info').classList.add('hidden'); $('progress').classList.add('hidden');
  $('lessonPanel').classList.remove('hidden'); $('bottom').classList.add('hidden');
  const L = LESSONS[ST.i]; $('hudTitle').textContent = `Lesson ${ST.i + 1} · ${L.title}`; $('hudSub').textContent = 'Read Lab';
  rebuild(true);
}
export function leaveLesson() {
  for (const m of [...ST.balls, ...ST.holes]) scene.remove(m); ST.balls = []; ST.holes = [];
  for (const l of ST.labels) l.remove(); ST.labels = []; ST.roll = null;
  if (!$('lessonPanel').classList.contains('hidden')) $('bottom').classList.remove('hidden');
  $('lessonPanel').classList.add('hidden'); ball.visible = true; cupGroup.visible = true; U.uHole.value.z = 1;
}

async function rebuild(frame: boolean) {
  const L = LESSONS[ST.i], p = ST.p, token = ++ST.busy;
  const su = L.build(p); ST.setup = su; ST.res = []; ST.roll = null;
  const def: GreenDef = { name: `Lesson green ${L.id} ${p.side}/${p.ft}/${p.stimp}`, style: 'Test green', grass: 'Bentgrass', stimp: p.stimp, falloff: 0.15, stripe: 0.4, shape: { rx: su.R, rz: su.R, rot: 0, harm: [] }, bunkers: [], h: su.h, pins: {} };
  const T: Terrain = makeTerrain(def); if (su.grainAt) T.grainAt = su.grainAt;
  S.stimp = p.stimp; useTerrain('lesson', T);
  const mid = su.lanes[Math.floor((su.lanes.length - 1) / 2)];
  S.ball = { ...mid.ball }; S.hole = { ...mid.hole }; S.aimAngle = Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x);
  U.uGridO.value.set(S.ball.x, S.ball.z, S.aimAngle, T.h(S.hole.x, S.hole.z)); U.uHole.value.z = 0;
  ball.visible = false; cupGroup.visible = false; flag.visible = false; putter.visible = false; aimMarker.visible = false; applyAids();
  clearLines(); placeProps(su);
  renderPanel(true);
  if (frame) overheadFrame(su.lanes.flatMap(l => [l.ball, l.hole]), { x: S.ball.x, z: S.ball.z }, 0.1);
  for (const [k, lane] of su.lanes.entries()) {
    await new Promise(r => setTimeout(r, 0)); if (token !== ST.busy) return;
    // solve on the lane's own surface: identical along its path, and the solver's wide scans can't wander into a neighbour's slope
    let LT = T;
    if (su.laneH && su.lanes.length > 1) { LT = makeTerrain({ ...def, name: `${def.name} lane ${k}`, h: su.laneH[k] }); const g = lane.grain ?? null; if (g) LT.grain = g; }
    const id = solveIdeal(LT, lane.stimp, lane.ball, lane.hole, lane.past ?? IDEAL_PAST);
    const r: Result = { lane, id, aimIn: id.aimOffset / IN, breakIn: maxDev(id, lane) / IN };
    if (su.thirds) r.thirds = thirds(id, lane);
    ST.res[k] = r; drawLane(k, r);
    renderPanel(false);
  }
  if (su.thirds) { // aim added by each third's slope alone: the same surface masked to one third at a time
    const l = su.lanes[0], zb = l.ball.z, zh = l.hole.z, cut = (a: number, b: number) => (z: number) => { const u = (zb - z) / (zb - zh), sm = (v: number) => 0.5 * (1 + Math.tanh(v / 0.07)); return sm(u - a) * sm(b - u); };
    const out: number[] = [];
    for (const [a, b] of [[-1, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2]]) {
      await new Promise(r => setTimeout(r, 0)); if (token !== ST.busy) return;
      const m = cut(a, b), dm: GreenDef = { ...def, name: `${def.name} third ${a}`, h: (x, z) => su.h(x, z) * m(z) };
      out.push(Math.abs(solveIdeal(makeTerrain(dm), l.stimp, l.ball, l.hole, IDEAL_PAST).aimOffset / IN));
    }
    if (ST.res[0]) { ST.res[0].aimThirds = out; renderPanel(false); }
  }
  if (token === ST.busy) { const s = store(); (s[L.id] ||= {}).done = true; persist(); }
}
function maxDev(id: IdealResult, l: Lane) { const d = { x: l.hole.x - l.ball.x, z: l.hole.z - l.ball.z }, n = Math.hypot(d.x, d.z); let m = 0; for (const q of id.path.path) { const c = Math.abs(((q[1] - l.ball.x) * d.z - (q[3] - l.ball.z) * d.x) / n); m = Math.max(m, c); } return m; }
/** Curve added in each third of the distance: deviation from the start line, split by distance travelled toward the hole. */
function thirds(id: IdealResult, l: Lane) {
  const a = id.angle, ux = Math.cos(a), uz = Math.sin(a), D = Math.hypot(l.hole.x - l.ball.x, l.hole.z - l.ball.z);
  // how much the ball's heading turns within each third of the distance
  const ang = (frac: number) => { const P = id.path.path; let i = 0; for (; i < P.length - 2; i++) { const ax = (P[i][1] - l.ball.x) * ux + (P[i][3] - l.ball.z) * uz; if (ax >= frac * D) break; } const j = Math.min(P.length - 1, i + 3); return Math.atan2(P[j][3] - P[i][3], P[j][1] - P[i][1]); };
  const t0 = ang(0.02), t1 = ang(1 / 3), t2 = ang(2 / 3), t3 = ang(0.99), dd = (x: number, y: number) => { let v = y - x; while (v > Math.PI) v -= 2 * Math.PI; while (v < -Math.PI) v += 2 * Math.PI; return Math.abs(v); };
  return [dd(t0, t1), dd(t1, t2), dd(t2, t3)];
}

function placeProps(su: Setup) {
  for (const m of [...ST.balls, ...ST.holes]) scene.remove(m); ST.balls = []; ST.holes = [];
  for (const l of ST.labels) l.remove(); ST.labels = [];
  const T = S.T, seen = new Set<string>();
  su.lanes.forEach((l, k) => {
    const b = new THREE.Mesh(ball.geometry, ball.material); b.castShadow = true; b.scale.setScalar(BS); b.position.set(l.ball.x, VH(T, l.ball.x, l.ball.z) + R_BALL * BS, l.ball.z); scene.add(b); ST.balls.push(b);
    const key = `${l.hole.x.toFixed(2)},${l.hole.z.toFixed(2)}`;
    if (!seen.has(key)) {
      seen.add(key); const g = new THREE.Group(), y = VH(T, l.hole.x, l.hole.z) + 0.006;
      const disc = new THREE.Mesh(holeGeo, holeMat), rim = new THREE.Mesh(rimGeo, rimMat); disc.rotation.x = rim.rotation.x = -Math.PI / 2;
      g.add(disc, rim); g.position.set(l.hole.x, y, l.hole.z); scene.add(g); ST.holes.push(g);
    }
    const el = document.createElement('div'); el.className = 'llabel'; el.style.setProperty('--c', l.color); el.textContent = l.label; $('lessonLabels').appendChild(el); ST.labels.push(el);
    void k;
  });
}
function drawLane(k: number, r: Result) {
  const l = r.lane, col = new THREE.Color(l.color).getHex();
  setLine('lp' + k, ribSim(r.id.path.path, 0.012, col, 0.95));
  // straight start line toward the aim point
  const a = r.id.angle, D = Math.hypot(l.hole.x - l.ball.x, l.hole.z - l.ball.z) / Math.cos(Math.atan2(r.id.aimOffset, Math.hypot(l.hole.x - l.ball.x, l.hole.z - l.ball.z))), pts = [];
  for (let s = 0.05; s <= D; s += 0.05) pts.push([l.ball.x + Math.cos(a) * s, l.ball.z + Math.sin(a) * s]);
  setLine('la' + k, ribSurf(pts, 0.005, col, 0.45));
  if (ST.setup?.thirds) { // tick marks at the thirds
    const d = { x: l.hole.x - l.ball.x, z: l.hole.z - l.ball.z }, n = Math.hypot(d.x, d.z);
    [1 / 3, 2 / 3].forEach((f, j) => { const c = { x: l.ball.x + d.x * f, z: l.ball.z + d.z * f }, px = -d.z / n * 0.9, pz = d.x / n * 0.9; setLine('lt' + j, ribSurf([[c.x - px, c.z - pz], [c.x + px, c.z + pz]], 0.012, 0xffffff, 0.7)); });
  }
}

/** Per frame: rolling balls and the floating lane labels. */
export function updateLesson(dt: number) {
  if (S.ctx !== 'lesson' || !ST.setup) return;
  const T = S.T;
  if (ST.roll) {
    ST.roll.t += dt; let live = false;
    ST.res.forEach((r, k) => {
      const P = r?.id.path.path, b = ST.balls[k]; if (!P || !b) return;
      const h = r.lane.hole; let i = 0, sunk = false;
      while (i < P.length - 1 && P[i + 1][0] <= ST.roll.t) { i++; if (Math.hypot(P[i][1] - h.x, P[i][3] - h.z) < R_HOLE * 0.7) { sunk = true; break; } }
      if (sunk) { b.position.set(h.x, VH(T, h.x, h.z) - R_BALL * BS * 0.6, h.z); return; } // drops in
      if (i < P.length - 1) live = true;
      const q = P[i]; b.position.set(q[1], VH(T, q[1], q[3]) + R_BALL * BS, q[3]);
    });
    if (!live) ST.roll = null;
  }
  const w = innerWidth, h = innerHeight, v = new THREE.Vector3();
  ST.labels.forEach((el, k) => {
    const l = ST.setup.lanes[k]; if (!l) return;
    v.set(l.ball.x, VH(T, l.ball.x, l.ball.z), l.ball.z).project(camera);
    const vis = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
    el.style.display = vis ? '' : 'none';
    if (vis) el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h + 14).toFixed(1)}px) translateX(-50%)`;
  });
}
export function lessonRoll() {
  if (!ST.setup || ST.res.length < ST.setup.lanes.length) return;
  ST.setup.lanes.forEach((l, k) => ST.balls[k]?.position.set(l.ball.x, VH(S.T, l.ball.x, l.ball.z) + R_BALL * BS, l.ball.z));
  ST.roll = { t: -0.3 };
}

// ---------- panel ----------
const CTRL = { side: { label: 'Side slope', min: 0.5, max: 4, step: 0.25, fmt: (v: number) => `${v}%` }, ft: { label: 'Length', min: 4, max: 35, step: 1, fmt: (v: number) => `${v} ft` }, stimp: { label: 'Stimp', min: 7, max: 14, step: 0.5, fmt: (v: number) => `${v}` } };
function renderPanel(full: boolean) {
  const L = LESSONS[ST.i], p = ST.p, el = $('lessonPanel');
  const rows = (ST.setup?.lanes || []).map((l, k) => { const r = ST.res[k];
    return `<tr><td><i style="background:${l.color}"></i>${l.label}</td><td>${r ? (Math.abs(r.aimIn) < 0.3 ? 'Straight' : `${Math.abs(r.aimIn).toFixed(1)}″ ${r.aimIn > 0 ? 'R' : 'L'}`) : '…'}</td><td>${r ? `${r.id.path.t.toFixed(1)}s` : ''}</td><td>${r ? fmtFI(r.id.playsLike) : ''}</td></tr>`; }).join('');
  const table = `<table class="ltable"><tr><th>Putt</th><th>Aim</th><th>Roll time</th><th>Plays like</th></tr>${rows}</table>${L.note && ST.res.filter(Boolean).length === ST.setup?.lanes.length ? `<p class="lnote">${L.note(ST.res, p)}</p>` : ''}`;
  if (!full) { $('lpTable').innerHTML = table; return; }
  const q = L.quiz[ST.quiz], qs = store()[L.id]?.quiz;
  el.innerHTML = `
    <div class="lphead"><span>Lesson ${ST.i + 1} of ${LESSONS.length}</span><button data-l="all" class="x">All lessons</button></div>
    <h3>${L.title}</h3>
    <p class="lbody">${L.body}</p>
    <div class="lctrls">${L.controls.map(c => `<label>${CTRL[c].label}<input type="range" data-c="${c}" min="${CTRL[c].min}" max="${CTRL[c].max}" step="${CTRL[c].step}" value="${p[c]}"><b>${CTRL[c].fmt(p[c])}</b></label>`).join('')}</div>
    <div id="lpTable">${table}</div>
    <div class="lbtns"><button class="primary" data-l="roll">Roll them <kbd class="keysOnly">Enter</kbd></button><button data-l="reset">Reset sliders</button></div>
    <div class="ltake"><b>Takeaway</b> ${L.takeaway}</div>
    <div class="lquiz"><div class="lqh"><b>Check yourself</b><span>${ST.quiz + 1}/${L.quiz.length}${qs != null ? ` · best ${qs}/${L.quiz.length}` : ''}</span></div>
      <p>${q.q}</p><div class="lqa">${q.a.map((a, k) => `<button data-qa="${k}" class="${ST.picked < 0 ? '' : k === q.ok ? 'ok' : k === ST.picked ? 'bad' : ''}" ${ST.picked >= 0 ? 'disabled' : ''}>${a}</button>`).join('')}</div>
      ${ST.picked >= 0 ? `<p class="lwhy">${ST.picked === q.ok ? '✓ Right. ' : '✕ Not quite. '}${q.why}</p>${ST.quiz + 1 < L.quiz.length ? '<button data-l="nextq">Next question ▶</button>' : `<p class="lwhy"><b>${right}/${L.quiz.length}</b> right. <button data-l="retake">Retake</button></p>`}` : ''}</div>
    <div class="lnav"><button data-l="prev">◀ ${LESSONS[(ST.i + LESSONS.length - 1) % LESSONS.length].title}</button><button class="primary" data-l="next">${LESSONS[(ST.i + 1) % LESSONS.length].title} ▶</button></div>`;
}
let right = 0;
$('lessonPanel').addEventListener('input', e => { const t = e.target as HTMLInputElement, c = t.dataset.c as keyof Params; if (!c) return; ST.p[c] = +t.value; (t.nextElementSibling as HTMLElement).textContent = CTRL[c].fmt(+t.value); });
$('lessonPanel').addEventListener('change', e => { const t = e.target as HTMLInputElement; if (!t.dataset.c) return; t.blur(); rebuild(false); });
$('lessonPanel').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return; (b as HTMLElement).blur();
  const L = LESSONS[ST.i], a = b.dataset.l;
  if (b.dataset.qa != null) {
    ST.picked = +b.dataset.qa; if (ST.picked === L.quiz[ST.quiz].ok) right++;
    if (ST.quiz + 1 >= L.quiz.length) { const s = store(); const e2 = (s[L.id] ||= {}); e2.quiz = Math.max(e2.quiz ?? 0, right); persist(); }
    renderPanel(true); return;
  }
  if (a === 'roll') lessonRoll();
  else if (a === 'reset') { ST.p = { ...L.p }; renderPanel(true); rebuild(false); }
  else if (a === 'nextq') { ST.quiz++; ST.picked = -1; renderPanel(true); }
  else if (a === 'retake') { ST.quiz = 0; ST.picked = -1; right = 0; renderPanel(true); }
  else if (a === 'next' || a === 'prev') { leaveLesson(); startLesson(ST.i + (a === 'next' ? 1 : -1)); }
  else if (a === 'all') openReadLab('lessons');
});
export function lessonKey(k: string) { if (k === 'Enter' || k === 'r' || k === 'R') { lessonRoll(); return true; } return false; }
