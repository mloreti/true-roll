// Read Lab lessons, learned by doing. Each lesson is a short run of putts on a generated test green: you pick the
// start line, the ball is struck at the right pace, and you watch it drop or miss and try again. Later putts change one
// thing (uphill, pace, Stimp, grain, length…) and ask you to predict how the break changes before you putt. Once a putt
// is done the green shows why: the true line coloured by ball speed, beside the line of the putt it was compared with.
// A final test putt with no hints ends the lesson, then a results card; "Experiment" opens every putt side by side.
import * as THREE from 'three';
import { FT, IDEAL_PAST, IN, R_BALL, R_HOLE, clamp, makeTerrain, solveIdeal, speedForLength, type GreenDef, type IdealResult, type Pt, type SimResult, type Terrain } from '../core';
import { applyAids } from './aids';
import { overheadFrame, viewPreset } from './camera';
import { fmtFI } from './format';
import { enterGame } from './sessions';
import { lessonHook, shoot } from './shot';
import { S, SAVE, dirTo, persist } from './state';
import { $ } from './ui';
import { setBall, setHole, useTerrain } from './world';
import { VH, camera, scene } from '../render/engine';
import { SPEED_CSS, clearLines, lift, ribSim, ribSimSpeed, ribSurf, setLine } from '../render/lines';
import { aimMarker, ball, cupGroup, flag, putter } from '../render/props';
import { U } from '../render/terrainMesh';
import { openReadLab } from './readLab';
import { TOUCH } from '../device';

type Grain = { x: number; z: number; s: number } | null;
interface Lane { label: string; color: string; ball: Pt; hole: Pt; stimp: number; past?: number; grain?: Grain }
interface Setup { h: (x: number, z: number) => number; laneH?: ((x: number, z: number) => number)[]; lanes: Lane[]; grainAt?: (x: number, z: number) => Grain; R: number; thirds?: boolean }
interface Params { side: number; ft: number; stimp: number }
/** A prediction asked before a putt: how its break compares with an earlier step's (`ref`). */
interface Ask { q: string; ref: number; x2?: boolean }
/** `own` gives the step its own green in place of the lesson's lanes; `test` marks the final, hint-free putt. */
interface PuttStep { tag: string; lane: number; say: string; ask?: Ask; then?: string; spot?: false; own?: (p: Params) => Setup; test?: boolean }
/** Place the ball on a circle round the hole where a dead-straight putt drops (the fall line). */
interface SpotStep { tag: string; spot: true; say: string; then?: string; lane?: undefined; ask?: undefined; own?: undefined; test?: undefined }
type Step = PuttStep | SpotStep;
interface Lesson {
  id: string; title: string; blurb: string; body: string; takeaway: string; controls: (keyof Params)[]; p: Params;
  build: (p: Params) => Setup; drills?: (p: Params) => Setup; steps: Step[]; ticks?: boolean; note?: (r: Result[], p: Params) => string;
}
interface Result { lane: Lane; id: IdealResult; aimIn: number; breakIn: number; thirds?: number[]; aimThirds?: number[] }

const C = ['#4fd2ff', '#ffd34d', '#ff7a6b', '#86d971', '#c792ff', '#ff9f43', '#6be1c4', '#f78fb3'];
const SP = 4.5; // metres between lanes
const BS = 1.6; // lab balls are drawn a little larger so they show from the overhead view; cups are true size
const CUP = 4.25;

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
const smooth = (v: number) => 0.5 * (1 + Math.tanh(v / 0.07));

const LESSONS: Lesson[] = [
  {
    id: 'uphill', title: 'Uphill vs downhill', blurb: 'The same side slope breaks far more downhill.',
    body: 'All three putts cross the same side slope. Only the up or down tilt changes. A downhill putt is struck softly and gravity keeps it rolling, so it spends longer moving slowly, and slope bends a slow ball the most. An uphill putt is struck firmly and decelerates quickly, so it has less time to curve.',
    takeaway: 'Uphill: play less break and be firm. Downhill: play more break and let it die in.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 10, stimp: 11 },
    build: p => lanes(p, [{ label: 'Uphill 2%', along: 2 }, { label: 'Level', along: 0 }, { label: 'Downhill 2%', along: -2 }]),
    steps: [
      { tag: 'Level', lane: 1, say: 'A level 10-footer across a 2% side slope. The ground rises to the right, so the putt breaks left: start it right of the hole and let it curve in.' },
      { tag: 'Uphill', lane: 0, say: 'Same 10 feet and same side slope, but now the putt climbs 2% to the hole.', ask: { q: 'Compared with the level putt, this uphill putt needs…', ref: 0 }, then: 'Uphill breaks less: the ball is struck harder and slows fast, so slope has less time to bend it.' },
      { tag: 'Downhill', lane: 2, say: 'Now the same putt running 2% downhill.', ask: { q: 'Compared with the level putt, this downhill putt needs…', ref: 0 }, then: 'Downhill breaks more: the ball crawls for longer, and slope bends a slow ball most.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: an 8-footer across a 1.5% slope, running 3% downhill.', own: () => lanes({ side: 1.5, ft: 8, stimp: 11 }, [{ label: 'Test', along: -3 }]) },
    ],
  },
  {
    id: 'pace', title: 'Speed changes break', blurb: 'One putt, three paces, three different lines.',
    body: 'Every read is a read for a certain speed. These three putts are identical except for how far past the hole they would finish. A dying putt needs the widest line. A firm putt can be aimed closer to the hole, but it must hit the hole near the centre to stay in, and it leaves a longer comebacker when it misses.',
    takeaway: 'Choose your speed first, then read the line for that speed. About 17″ past is a good default.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: 'Dying (2″ past)', past: 2 * IN }, { label: '17″ past', past: 17 * IN }, { label: 'Firm (3′ past)', past: 36 * IN }]),
    steps: [
      { tag: '17″ past', lane: 1, say: 'A 12-footer across a 2% slope, struck to finish 17″ past the hole if it missed: a good everyday pace.' },
      { tag: 'Firm', lane: 2, say: 'Same putt, now struck firmly enough to finish 3 feet past.', ask: { q: 'Hit firmer, the line needs…', ref: 0 }, then: 'Firmer breaks less: a quick ball spends less time on the slope. But a firm miss runs well past.' },
      { tag: 'Dying', lane: 0, say: 'Now let it die at the hole, finishing just 2″ past.', ask: { q: 'Dying at the hole, the line needs…', ref: 0 }, then: 'Dying breaks most: the ball crawls the last few feet, right where slope bends it hardest.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: an 8-footer across a steeper 2.5% slope, hit firm to finish 3 feet past.', own: () => lanes({ side: 2.5, ft: 8, stimp: 11 }, [{ label: 'Test', past: 36 * IN }]) },
    ],
  },
  {
    id: 'stimp', title: 'Green speed', blurb: 'Faster greens break more on the same slope.',
    body: 'Same slope, same length; only the Stimpmeter reading changes. On a faster green you start the ball softer and it slows down more gently, so it spends longer at low speed, and that is when slope bends it most. A slope that barely moves the ball at Stimp 8 can be a big break at 14.',
    takeaway: 'When the greens are quick, add break; when they are slow, take some out.',
    controls: ['side', 'ft'], p: { side: 2, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: 'Stimp 8', stimp: 8 }, { label: 'Stimp 11', stimp: 11 }, { label: 'Stimp 14', stimp: 14 }]),
    steps: [
      { tag: 'Stimp 11', lane: 1, say: 'A 12-footer across a 2% slope on a Stimp 11 green: medium-fast, like a well-kept club course.' },
      { tag: 'Stimp 14', lane: 2, say: 'Same slope and length on tournament-fast Stimp 14 greens.', ask: { q: 'On the faster green, the putt needs…', ref: 0 }, then: 'Fast greens break more: you hit it softer, so the ball lingers at low speed.' },
      { tag: 'Stimp 8', lane: 0, say: 'Now a slow, shaggy Stimp 8 green.', ask: { q: 'On the slow green, the putt needs…', ref: 0 }, then: 'Slow greens break less: you hit it harder, so it has less time to curve.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 15-footer across 1.5% on a quick Stimp 13 green.', own: () => lanes({ side: 1.5, ft: 15, stimp: 13 }, [{ label: 'Test' }]) },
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
    steps: [
      { tag: 'No grain', lane: 0, say: 'A 12-footer across a 1.5% slope on Bermuda grass with no grain.' },
      { tag: 'Grain to low side', lane: 1, say: 'Same slope, but the grass blades now lean toward the low side of the putt, the same way the slope falls.', ask: { q: 'With the grain running toward the low side, the putt needs…', ref: 0 }, then: 'Grain toward the low side adds break: it pushes the ball like extra slope.' },
      { tag: 'Grain to high side', lane: 2, say: 'Now the grain leans toward the high side, against the slope.', ask: { q: 'With the grain leaning against the slope, the putt needs…', ref: 0 }, then: 'Grain toward the high side takes break away. Shiny grass is down-grain; dull grass is into it.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 10-footer across a gentle 1% slope, with the grain running toward the low side.', own: () => lanes({ side: 1, ft: 10, stimp: 10.5 }, [{ label: 'Test', grain: { x: -1, z: 0, s: 1 } }]) },
    ],
  },
  {
    id: 'thirds', title: 'Where the break happens', blurb: 'The ball curves late, but early slope counts too.',
    body: 'Slope bends a slow ball far more than a fast one, and the ball is slowest in its last few feet, so most of the visible curve happens in the final third. Slope near the ball still matters: a small nudge early is carried all the way to the hole. The markers split the putt into thirds. The panel shows both: where the ball curves, and how much each third\'s slope adds to your aim point.',
    takeaway: 'The ball curves most near the hole, but read the whole putt: slope in the first few feet moves your aim point at least as much as the slope around the cup.',
    controls: ['side', 'ft', 'stimp'], p: { side: 2, ft: 20, stimp: 11 }, ticks: true,
    build: p => ({ ...lanes(p, [{ label: 'Your putt' }]), thirds: true }),
    drills: p => {
      const s = p.side / 100, dz = p.ft * FT, u = (z: number) => (dz / 2 - z) / dz; // u: 0 at the ball, 1 at the hole
      return lanes(p, [
        { label: 'Slope all the way', f: x => s * x },
        { label: 'Slope near the hole', f: (x, z) => s * x * smooth(u(z) - 2 / 3) },
        { label: 'Slope near the ball', f: (x, z) => s * x * smooth(1 / 3 - u(z)) },
      ]);
    },
    note: r => { const t = r[0]?.thirds, a = r[0]?.aimThirds; if (!t) return ''; const pc = (v: number[]) => { const tot = v.reduce((x, y) => x + y, 0) || 1; return v.map(x => `<b>${(100 * x / tot).toFixed(0)}%</b>`); }, c = pc(t);
      return `Where the ball curves: first third ${c[0]}, middle ${c[1]}, last third ${c[2]}.${a ? `<br>Aim added by each third's slope: first <b>${a[0].toFixed(1)}″</b>, middle <b>${a[1].toFixed(1)}″</b>, last <b>${a[2].toFixed(1)}″</b>.` : ' Working out each third\'s aim…'}`; },
    steps: [
      { tag: 'All the way', lane: 0, say: 'A 20-footer across a 2% side slope from start to finish. The white marks split it into thirds.' },
      { tag: 'Near the hole', lane: 1, say: 'Now the slope is only in the last third, around the hole. The rest of the putt is flat.', ask: { q: 'Slope only near the hole. Compared with slope all the way, the putt needs…', ref: 0 }, then: 'Slope by the hole bends the slow ball hard, but it is only part of the total break.' },
      { tag: 'Near the ball', lane: 2, say: 'Now the slope is only in the first third, near the ball, where the ball is still quick.', ask: { q: 'Compared with slope only near the hole, slope only near the ball needs…', ref: 1 }, then: 'The quick ball barely curves early, but that nudge carries all the way to the hole.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 16-footer that tilts 2% in the half near the ball, then runs flat to the hole.', own: () => { const dz = 16 * FT, u = (z: number) => (dz / 2 - z) / dz; return lanes({ side: 2, ft: 16, stimp: 11 }, [{ label: 'Test', f: (x, z) => 0.02 * x * smooth(0.5 - u(z)) }]); } },
    ],
  },
  {
    id: 'distance', title: 'Length and break', blurb: 'Double the length, more than double the break.',
    body: 'All three putts cross the same slope. The break grows faster than the length: a longer putt both covers more ground and spends more time crawling at low speed near the hole.',
    takeaway: 'Don\'t scale a short-putt read up in proportion. Long putts need a lot more break than they look.',
    controls: ['side', 'stimp'], p: { side: 1.5, ft: 12, stimp: 11 },
    build: p => lanes(p, [{ label: '6 ft', ft: 6 }, { label: '12 ft', ft: 12 }, { label: '24 ft', ft: 24 }]),
    note: r => r.length === 3 ? `From 6 to 12 ft the aim grows <b>${(Math.abs(r[1].aimIn) / Math.max(0.1, Math.abs(r[0].aimIn))).toFixed(1)}×</b>; from 12 to 24 ft, <b>${(Math.abs(r[2].aimIn) / Math.max(0.1, Math.abs(r[1].aimIn))).toFixed(1)}×</b>.` : '',
    steps: [
      { tag: '6 ft', lane: 0, say: 'A 6-footer across a 1.5% side slope.' },
      { tag: '12 ft', lane: 1, say: 'Double the length: 12 feet across the same slope.', ask: { q: 'Twice as long. The break will be…', ref: 0, x2: true }, then: 'More than double: a longer putt also spends longer crawling near the hole.' },
      { tag: '24 ft', lane: 2, say: 'Double it again: 24 feet.', ask: { q: 'Twice as long again. The break will be…', ref: 1, x2: true }, then: 'More than double again: long putts need far more break than they look.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 30-footer across a gentle 1% slope. Remember what doubling did.', own: () => lanes({ side: 1, ft: 30, stimp: 11 }, [{ label: 'Test' }]) },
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
    steps: [
      { tag: 'Find straight', spot: true, say: `Only two putts to any hole are dead straight. ${TOUCH ? 'Tap' : 'Click'} the circle to put the ball where a putt aimed straight at the middle of the cup will drop. The flow dots run the way water would.`, then: 'That is the fall line: water runs that way from the hole, and putts along it don\'t break.' },
      { tag: 'Sidehill', lane: 2, say: 'Now a 10-footer from the side, straight across the fall line.' },
      { tag: 'Up and across', lane: 3, say: 'Move partway round toward straight below the hole: this putt is uphill and across.', ask: { q: 'Compared with the sidehill putt, this one needs…', ref: 1 }, then: 'Less break: the nearer the fall line, the less sideways pull. Sidehill putts break most.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 12-footer from above and to the side of the hole, running downhill and across.', own: () => { const d = 12 * FT, a = 7 * Math.PI / 4; return { h: (x: number) => 0.02 * x, lanes: [{ label: 'Test', color: C[0], hole: { x: 0, z: 0 }, ball: { x: Math.cos(a) * d, z: Math.sin(a) * d }, stimp: 11 }], R: d + 5 }; } },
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
    steps: [
      { tag: 'Late break', lane: 1, say: 'A 20-footer that is flat for the first half, then tilts 2% in the half near the hole (rising to the right).' },
      { tag: 'Early break', lane: 0, say: 'Now the tilt is only in the half near the ball, and it rises to the left instead.', ask: { q: 'Compared with the late break, this early break needs…', ref: 0 }, then: 'Early break needs more aim: the push near the ball carries all the way to the hole.' },
      { tag: 'Both', lane: 2, say: 'Now both together: rising left near the ball, rising right near the hole. A double breaker.', ask: { q: 'Compared with the late break alone, the double breaker needs…', ref: 0 }, then: 'The two breaks mostly cancel: start it close to straight and let it snake in.' },
      { tag: 'Test', test: true, lane: 0, say: 'Final test: a 20-footer rising 2.5% to the right near the ball and 1% to the left near the hole.', own: () => { const e = (z: number) => 0.5 * (1 + Math.tanh(z / 0.5)); return lanes({ side: 2, ft: 20, stimp: 11 }, [{ label: 'Test', f: (x, z) => 0.025 * x * e(z) - 0.01 * x * (1 - e(z)) }]); } },
    ],
  },
];

// ---------- shared state ----------
const ST = { i: 0, p: null as Params | null, res: [] as Result[], setup: null as Setup | null, balls: [] as THREE.Mesh[], holes: [] as THREE.Object3D[], labels: [] as HTMLElement[], roll: null as null | { t: number }, busy: 0 };
/** A putt step, solved: its own small green with the ball and hole on it. */
interface Solved { T: Terrain; stimp: number; ball: Pt; hole: Pt; id: IdealResult | null; d: number; down?: Pt; maxIn: number }
/** What happened on a step: first read (inches, or degrees off the fall line), tries, holed, prediction. */
interface Rec { first: number; tries: number; done: boolean; holed: boolean; pickOk?: boolean }
const PS = { step: 0, cache: new Map<number, Solved>(), aim: 0, spot: null as Pt | null, tries: 0, done: false, pick: -1, msg: '', good: false, showing: false, log: [] as Rec[], token: 0, lab: false };
const holeGeo = new THREE.CircleGeometry(R_HOLE, 32), holeMat = new THREE.MeshBasicMaterial({ color: 0x050505 }), rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
const rimGeo = new THREE.RingGeometry(R_HOLE, R_HOLE + 0.004, 32);
type Saved = { done?: boolean; first?: number; of?: number; stars?: number };
function store() { const r = (SAVE.readLab ||= { reps: [], level: 0 }); return (r.lessons ||= {} as Record<string, Saved>) as Record<string, Saved>; }
export const LESSON_LIST = LESSONS;
export const lessonState = (id: string): Saved => store()[id] || {};
const lesson = () => LESSONS[ST.i];
const atEnd = () => PS.step >= lesson().steps.length; // the results card (or the Experiment lab, when PS.lab)
const inLab = () => atEnd() && PS.lab;
/** 3 stars holed first try, 2 in two or three, 1 in more, 0 when shown. */
const stars = (r?: Rec) => !r?.done || !r.holed ? 0 : r.tries === 1 ? 3 : r.tries <= 3 ? 2 : 1;
const starStr = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
const tick = () => new Promise(r => setTimeout(r, 0));

export function startLesson(i: number) {
  ST.i = (i + LESSONS.length) % LESSONS.length; ST.p = { ...LESSONS[ST.i].p };
  PS.cache.clear(); PS.log = []; PS.lab = false;
  S.ctx = 'lesson'; S.test = null; S.lic = null; S.mode = 'strike'; S.read = 'none'; S.noise = 0; S.phase = 'idle';
  S.allowed = { dots: true, heat: true, contours: true, relief: true, grid: true, tint: true };
  S.aids = { dots: false, heat: false, contours: false, grid: false, tint: false };
  enterGame(); $('practice').classList.add('hidden'); $('practiceToggle').classList.add('hidden'); $('info').classList.add('hidden'); $('progress').classList.add('hidden');
  $('lessonPanel').classList.remove('hidden'); $('bottom').classList.add('hidden');
  $('hudTitle').textContent = `Lesson ${ST.i + 1} · ${lesson().title}`;
  lessonHook.done = onPuttDone;
  goStep(0);
}
export function leaveLesson() {
  clearLab(); PS.token++;
  if (!$('lessonPanel').classList.contains('hidden')) $('bottom').classList.remove('hidden');
  $('lessonPanel').classList.add('hidden'); ball.visible = true; cupGroup.visible = true; U.uHole.value.z = 1;
}
function clearLab() {
  ST.busy++; for (const m of [...ST.balls, ...ST.holes]) scene.remove(m); ST.balls = []; ST.holes = [];
  for (const l of ST.labels) l.remove(); ST.labels = []; ST.roll = null; ST.setup = null;
}
function stopRoll() { if (S.phase === 'rolling') { S.anim = null; S.phase = 'idle'; } putter.visible = false; }

function goStep(k: number) {
  const L = lesson(); stopRoll(); PS.token++;
  PS.step = clamp(k, 0, L.steps.length);
  PS.aim = 0; PS.spot = null; PS.tries = 0; PS.done = false; PS.pick = -1; PS.msg = ''; PS.showing = false; PS.lab = false;
  const r = PS.log[PS.step]; if (r?.done) { PS.done = true; PS.tries = r.tries; }
  $('hudSub').textContent = atEnd() ? 'Results' : `Putt ${PS.step + 1} of ${L.steps.length} · ${L.steps[PS.step].tag}`;
  if (atEnd()) { clearLab(); renderSummary(); return; }
  clearLab(); setupStep();
}
function openLab(on: boolean) {
  PS.lab = on; $('hudSub').textContent = on ? 'Experiment' : 'Results';
  if (on) { aimMarker.visible = false; putter.visible = false; clearLines(); rebuild(true); }
  else renderSummary(); // the side-by-side putts stay on the green behind the results
}
function saveProgress() {
  const L = lesson(), s = store(), e = (s[L.id] ||= {}), n1 = PS.log.filter(r => r?.holed && r.tries === 1).length;
  e.done = true; e.of = L.steps.length; e.first = Math.max(e.first ?? 0, n1);
  e.stars = Math.max(e.stars ?? 0, PS.log.reduce((a, r) => a + stars(r), 0)); persist();
}

// ---------- putt steps ----------
/** The step's green: just its lane's surface, moved so the putt is centred. Cached per lesson. */
function solveStep(k: number): Solved {
  const hit = PS.cache.get(k); if (hit) return hit;
  const L = lesson(), st = L.steps[k], p = L.p, su = (st.own ?? L.drills ?? L.build)(p), shape = (R: number) => ({ rx: R, rz: R, rot: 0, harm: [] as number[][] });
  const def = (h: (x: number, z: number) => number, R: number, stimp: number): GreenDef => ({ name: `Lesson ${L.id} ${k}`, style: 'Test green', grass: L.id === 'grain' ? 'Bermuda' : 'Bentgrass', stimp, falloff: 0.15, stripe: 0.4, shape: shape(R), bunkers: [], h, pins: {} });
  let out: Solved;
  if (st.spot) {
    const d = p.ft * FT, T = makeTerrain(def(su.h, d + 5, p.stimp)), g = T.grad(0, 0), gl = Math.hypot(g[0], g[1]) || 1;
    out = { T, stimp: p.stimp, ball: { x: 0, z: d }, hole: { x: 0, z: 0 }, id: null, d, down: { x: -g[0] / gl, z: -g[1] / gl }, maxIn: 0 };
  } else {
    const lane = su.lanes[st.lane], hl = su.laneH ? su.laneH[st.lane] : su.h, ox = su.laneH ? lane.hole.x : 0, h0 = hl(ox, 0);
    const ball = { x: lane.ball.x - ox, z: lane.ball.z }, hole = { x: lane.hole.x - ox, z: lane.hole.z }, d = Math.hypot(ball.x - hole.x, ball.z - hole.z);
    const R = su.laneH ? d / 2 + 5 : su.R, T = makeTerrain(def((x, z) => hl(x + ox, z) - h0, R, lane.stimp));
    if (lane.grain) T.grain = lane.grain;
    const id = solveIdeal(T, lane.stimp, ball, hole, lane.past ?? IDEAL_PAST);
    out = { T, stimp: lane.stimp, ball, hole, id, d, maxIn: Math.round(clamp(d / FT * 2.6, 24, 96)) };
  }
  PS.cache.set(k, out); return out;
}
const aimIn = (k: number) => { const s = solveStep(k); return s.id ? s.id.aimOffset / IN : 0; };
/** Index of the right answer to a step's prediction, from the real solved lines. */
function askOk(st: Step, k: number) {
  const r = Math.abs(aimIn(k)) / Math.max(0.1, Math.abs(aimIn(st.ask.ref)));
  return st.ask.x2 ? (r < 1.8 ? 0 : r <= 2.2 ? 1 : 2) : (r > 1.12 ? 0 : r < 0.89 ? 2 : 1);
}
const ASK_CMP = ['More break', 'About the same', 'Less break'], ASK_X2 = ['Less than double', 'About double', 'More than double'];

async function setupStep() {
  const L = lesson(), k = PS.step, st = L.steps[k], token = PS.token;
  renderStep();
  await tick(); if (token !== PS.token) return;
  const s = solveStep(k);
  if (!st.spot && st.ask) { await tick(); if (token !== PS.token) return; solveStep(st.ask.ref); }
  useTerrain('lesson', s.T); S.stimp = s.stimp; setHole(s.hole);
  cupGroup.visible = true; U.uHole.value.z = 1; flag.visible = S.flagIn && !st.spot; putter.visible = false;
  S.aids.dots = !!st.spot; applyAids();
  S.ball = { ...s.ball }; S.aimAngle = Math.atan2(s.hole.z - s.ball.z, s.hole.x - s.ball.x);
  U.uGridO.value.set(s.ball.x, s.ball.z, S.aimAngle, s.T.h(s.hole.x, s.hole.z));
  clearLines();
  if (st.spot) {
    ball.visible = false; aimMarker.visible = false;
    const ring = []; for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.04) ring.push([s.hole.x + Math.cos(a) * s.d, s.hole.z + Math.sin(a) * s.d]);
    setLine('ring', ribSurf(ring, 0.01, 0xffffff, 0.45));
    if (PS.done) { placeSpot(Math.atan2(s.down.z, s.down.x)); frame(revealStep()); }
    else overheadFrame([{ x: -s.d, z: -s.d }, { x: s.d, z: s.d }, { x: -s.d, z: s.d }, { x: s.d, z: -s.d }], s.ball, 0.1);
  } else {
    setBall(s.ball);
    if (L.ticks) ticks(s);
    ghost(st, s);
    if (PS.done) { setAim(PS.log[k] && !Number.isNaN(PS.log[k].first) ? PS.log[k].first : 0); frame(revealStep()); } else { setAim(0); viewPreset('crouch'); }
  }
  renderStep();
}
function ticks(s: Solved) {
  const d = { x: s.hole.x - s.ball.x, z: s.hole.z - s.ball.z }, n = Math.hypot(d.x, d.z);
  [1 / 3, 2 / 3].forEach((f, j) => { const c = { x: s.ball.x + d.x * f, z: s.ball.z + d.z * f }, px = -d.z / n * 0.9, pz = d.x / n * 0.9; setLine('lt' + j, ribSurf([[c.x - px, c.z - pz], [c.x + px, c.z + pz]], 0.012, 0xffffff, 0.7)); });
}
/** The true line of the putt this one is compared with, faint, once that putt is done. */
function ghost(st: Step, s: Solved) {
  const ref = st.ask?.ref; if (ref == null || !PS.log[ref]?.done) return;
  const P = refPath(st, s); if (P) setLine('ghost', ribSim(P, 0.008, 0xffffff, 0.3));
}
/** The compared putt's true line, moved so its hole sits on this one's. Only when both putts run the same way. */
function refPath(st: Step, s: Solved) {
  const ref = st.ask?.ref; if (ref == null) return null;
  const r = solveStep(ref); if (!r.id || !s.id) return null;
  const a = Math.atan2(s.hole.z - s.ball.z, s.hole.x - s.ball.x), b = Math.atan2(r.hole.z - r.ball.z, r.hole.x - r.ball.x);
  if (Math.cos(a - b) < 0.9999) return null;
  const dx = s.hole.x - r.hole.x, dz = s.hole.z - r.hole.z;
  return r.id.path.path.map(q => [q[0], q[1] + dx, q[2] - r.T.h(q[1], q[3]) + s.T.h(q[1] + dx, q[3] + dz), q[3] + dz]);
}
const COMPARE = 0xffffff, COMPARE_CSS = '#fff';
function readText(inches: number) { const a = Math.abs(inches); return a < 0.25 ? 'center of the hole' : `${a.toFixed(1)}″ ${inches > 0 ? 'right' : 'left'}${a >= CUP ? ` · ${(a / CUP).toFixed(1)} cups` : ''}`; }
const cur = () => PS.cache.get(PS.step);
const curStep = () => lesson().steps[PS.step];
const locked = () => { const st = curStep(); return !st || (!st.spot && !!st.ask && PS.pick < 0); };

/** Aim point `inches` right (+) or left (−) of the hole, at the hole's distance. */
function setAim(inches: number, moveBall = true) {
  const s = cur(); if (!s || curStep().spot) return;
  PS.aim = clamp(Math.round(inches * 2) / 2, -s.maxIn, s.maxIn);
  if (moveBall && S.phase !== 'rolling') setBall(s.ball);
  const d = dirTo(s.ball, s.hole), off = PS.aim * IN, ap = { x: s.hole.x - d.z * off, z: s.hole.z + d.x * off };
  aimMarker.position.set(ap.x, VH(S.T, ap.x, ap.z) + lift, ap.z); aimMarker.visible = true;
  const pts = [], L2 = Math.hypot(ap.x - s.ball.x, ap.z - s.ball.z); for (let t = 0.05; t <= L2; t += 0.05) pts.push([s.ball.x + (ap.x - s.ball.x) * t / L2, s.ball.z + (ap.z - s.ball.z) * t / L2]);
  setLine('aim', ribSurf(pts, 0.006, 0xffd34d, 0.8));
  const sl = document.getElementById('lpAim') as HTMLInputElement | null; if (sl) sl.value = String(PS.aim);
  const v = document.getElementById('lpAimV'); if (v) v.textContent = readText(PS.aim);
}
/** Fall-line step: put the ball on the circle at angle `a` round the hole. */
function placeSpot(a: number, moveBall = true) {
  const s = cur(); if (!s) return;
  PS.spot = { x: s.hole.x + Math.cos(a) * s.d, z: s.hole.z + Math.sin(a) * s.d };
  if (moveBall && S.phase !== 'rolling') { S.ball = { ...PS.spot }; setBall(PS.spot); }
  const pts = []; for (let t = 0.05; t <= s.d; t += 0.05) pts.push([PS.spot.x + (s.hole.x - PS.spot.x) * t / s.d, PS.spot.z + (s.hole.z - PS.spot.z) * t / s.d]);
  setLine('aim', ribSurf(pts, 0.006, 0xffd34d, 0.8));
  const b = document.querySelector<HTMLButtonElement>('#lessonPanel [data-l="putt"]'); if (b && !PS.done) b.disabled = false;
}
const spotDeg = (s: Solved, p: Pt) => { const l = Math.hypot(p.x - s.hole.x, p.z - s.hole.z) || 1, dot = ((p.x - s.hole.x) * s.down.x + (p.z - s.hole.z) * s.down.z) / l; return Math.acos(clamp(Math.abs(dot), 0, 1)) * 180 / Math.PI; };

function putt(show = false) {
  const st = curStep(), s = cur(); if (!st || !s || S.phase === 'rolling') return;
  if (!show && (locked() || (st.spot && !PS.spot))) return;
  let from: Pt, ang: number, v0: number;
  if (st.spot) {
    if (show) placeSpot(Math.atan2(s.down.z, s.down.x));
    from = PS.spot; ang = Math.atan2(s.hole.z - from.z, s.hole.x - from.x);
    v0 = speedForLength(S.T, S.stimp, from, ang, s.d + IDEAL_PAST);
  } else {
    if (show) setAim(s.id.aimOffset / IN);
    from = s.ball; ang = show ? s.id.angle : Math.atan2(s.hole.z - from.z, s.hole.x - from.x) + Math.atan2(PS.aim * IN, s.d); v0 = s.id.v0;
  }
  PS.showing = show; PS.msg = '';
  S.ball = { ...from }; setBall(from); S.aimAngle = ang;
  putter.position.set(from.x, VH(S.T, from.x, from.z), from.z); putter.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
  S.last = { kind: 'lesson', from: { ...from } };
  shoot(ang, v0); renderStep();
}
/** Called by the shot animation when a lesson putt stops. Returns true when it framed the camera itself. */
function onPuttDone(): boolean {
  const st = curStep(), s = cur(), sim: SimResult = S.last.sim; if (!st || !s) return false;
  S.phase = 'idle'; S.ball = { ...S.last.from };
  const holed = sim.outcome === 'holed', k = PS.step, end = { x: sim.end.x, z: sim.end.z };
  const keep = () => { if (st.spot) placeSpot(Math.atan2(PS.spot.z - s.hole.z, PS.spot.x - s.hole.x), false); else setAim(PS.aim, false); };
  if (PS.showing) {
    PS.showing = false; keep();
    if (!PS.done) { finish(false); renderStep(); frame([...revealStep(), end]); return true; }
    renderStep(); return false;
  }
  if (!PS.done) {
    PS.tries++;
    if (PS.tries === 1) PS.log[k] = { first: st.spot ? spotDeg(s, PS.spot) : PS.aim, tries: 0, done: false, holed: false };
  }
  let framed = false;
  if (holed) { PS.good = true; if (!PS.done) { finish(true); framed = true; } else PS.msg = 'Holed again!'; }
  else { PS.good = false; PS.msg = st.spot ? spotMiss(s, sim) : missText(s, sim); }
  keep(); renderStep();
  if (framed) frame([...revealStep(), end]);
  return framed;
}
function finish(holed: boolean) {
  const st = curStep(), k = PS.step, r = (PS.log[k] ||= { first: NaN, tries: 0, done: false, holed: false });
  PS.done = true; r.done = true; r.holed = holed; r.tries = PS.tries;
  if (!st.spot && st.ask) r.pickOk = PS.pick === askOk(st, k);
  if (holed) PS.msg = '';
  if (PS.log.filter(x => x?.done).length === lesson().steps.length) saveProgress();
}
/** Show the answer: overhead for the fall line, from raised behind the ball for a putt. */
function frame(pts: Pt[]) { const s = cur(); if (!s) return; if (curStep().spot) overheadFrame([s.ball, s.hole, ...pts], s.ball, 0.35); else viewPreset('reveal', false, s.ball); }
/** The answer on the green: the true line coloured by ball speed, and the compared putt's line beside it (or the fall
 *  line). Returns points worth keeping in view. */
function revealStep(): Pt[] {
  const st = curStep(), s = cur(); if (!s) return [];
  if (st.spot) {
    const e = s.d + 0.6, pts = []; for (let t = -e; t <= e; t += 0.05) pts.push([s.hole.x + s.down.x * t, s.hole.z + s.down.z * t]); setLine('ideal', ribSurf(pts, 0.012, 0x4fd2ff, 0.9));
    return [{ x: s.hole.x - s.d, z: s.hole.z - s.d }, { x: s.hole.x + s.d, z: s.hole.z + s.d }];
  }
  if (!s.id) return [];
  setLine('trail', null); // the roll that went in sits on the true line and would hide its colours
  setLine('ideal', ribSimSpeed(s.id.path.path, 0.016, 0.95));
  const out = s.id.path.path.map(q => ({ x: q[1], z: q[3] })), P = refPath(st, s);
  if (P) { setLine('ghost', ribSim(P, 0.011, COMPARE, 0.85)); out.push(...P.map(q => ({ x: q[1], z: q[3] }))); }
  return out;
}
/** Where the putt passed the hole: inches right (+) or left (−) of it, across the line from the ball. */
function passLat(s: Solved, from: Pt, sim: SimResult) {
  const d = dirTo(from, s.hole); let best = Infinity, lat = 0;
  for (const q of sim.path) { const ex = q[1] - s.hole.x, ez = q[3] - s.hole.z, dd = Math.hypot(ex, ez); if (dd < best) { best = dd; lat = ex * -d.z + ez * d.x; } }
  return lat / IN;
}
function missText(s: Solved, sim: SimResult) {
  const lat = passLat(s, s.ball, sim), ideal = s.id.aimOffset / IN, lip = sim.minD < R_HOLE, amt = `${Math.abs(lat).toFixed(1)}″`;
  const tryN = PS.done ? '' : `Try ${PS.tries}: `;
  if (Math.abs(ideal) < 1) return `${tryN}${lip ? 'Lipped out' : `Missed ${amt}`} ${lat > 0 ? 'right' : 'left'}. This one barely breaks: start it a touch further ${lat > 0 ? 'left' : 'right'}.`;
  const high = lat * Math.sign(ideal) > 0;
  return `${tryN}${lip ? 'Lipped out' : `Missed ${amt}`} on the ${high ? 'high' : 'low'} side. ${high ? 'You played too much break: start it closer to the hole.' : 'It needs more break: start it further out.'}`;
}
function spotMiss(s: Solved, sim: SimResult) {
  const lat = passLat(s, PS.spot, sim), deg = spotDeg(s, PS.spot), tryN = PS.done ? '' : `Try ${PS.tries}: `;
  // nearest straight spot (below or above the hole); + angle is clockwise seen from above, like →
  const a = Math.atan2(PS.spot.z - s.hole.z, PS.spot.x - s.hole.x), wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v)), dn = Math.atan2(s.down.z, s.down.x);
  const da = [dn, dn + Math.PI].map(t => wrap(t - a)).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
  return `${tryN}It curved off and missed ${Math.abs(lat).toFixed(1)}″ ${lat > 0 ? 'right' : 'left'}. That spot is ${deg.toFixed(0)}° off a straight putt: move the ball ${da > 0 ? 'clockwise' : 'anticlockwise'} round the circle${TOUCH ? '' : ` (${da > 0 ? '→' : '←'})`}.${deg > 50 ? ' The flow dots run along the straight line.' : ''}`;
}

// ---------- the "Why" lab: every lane side by side ----------
async function rebuild(frame: boolean) {
  const L = lesson(), p = ST.p, token = ++ST.busy;
  const su = L.build(p); ST.setup = su; ST.res = []; ST.roll = null;
  const def: GreenDef = { name: `Lesson green ${L.id} ${p.side}/${p.ft}/${p.stimp}`, style: 'Test green', grass: 'Bentgrass', stimp: p.stimp, falloff: 0.15, stripe: 0.4, shape: { rx: su.R, rz: su.R, rot: 0, harm: [] }, bunkers: [], h: su.h, pins: {} };
  const T: Terrain = makeTerrain(def); if (su.grainAt) T.grainAt = su.grainAt;
  S.stimp = p.stimp; useTerrain('lesson', T);
  const mid = su.lanes[Math.floor((su.lanes.length - 1) / 2)];
  S.ball = { ...mid.ball }; S.hole = { ...mid.hole }; S.aimAngle = Math.atan2(S.hole.z - S.ball.z, S.hole.x - S.ball.x);
  U.uGridO.value.set(S.ball.x, S.ball.z, S.aimAngle, T.h(S.hole.x, S.hole.z)); U.uHole.value.z = 0;
  S.aids.dots = false;
  ball.visible = false; cupGroup.visible = false; flag.visible = false; putter.visible = false; aimMarker.visible = false; applyAids();
  clearLines(); placeProps(su);
  renderLab(true);
  if (frame) overheadFrame(su.lanes.flatMap(l => [l.ball, l.hole]), { x: S.ball.x, z: S.ball.z }, 0.1);
  for (const [k, lane] of su.lanes.entries()) {
    await tick(); if (token !== ST.busy) return;
    // solve on the lane's own surface: identical along its path, and the solver's wide scans can't wander into a neighbour's slope
    let LT = T;
    if (su.laneH && su.lanes.length > 1) { LT = makeTerrain({ ...def, name: `${def.name} lane ${k}`, h: su.laneH[k] }); const g = lane.grain ?? null; if (g) LT.grain = g; }
    const id = solveIdeal(LT, lane.stimp, lane.ball, lane.hole, lane.past ?? IDEAL_PAST);
    const r: Result = { lane, id, aimIn: id.aimOffset / IN, breakIn: maxDev(id, lane) / IN };
    if (su.thirds) r.thirds = thirds(id, lane);
    ST.res[k] = r; drawLane(k, r);
    renderLab(false);
  }
  if (su.thirds) { // aim added by each third's slope alone: the same surface masked to one third at a time
    const l = su.lanes[0], zb = l.ball.z, zh = l.hole.z, cut = (a: number, b: number) => (z: number) => { const u = (zb - z) / (zb - zh); return smooth(u - a) * smooth(b - u); };
    const out: number[] = [];
    for (const [a, b] of [[-1, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2]]) {
      await tick(); if (token !== ST.busy) return;
      const m = cut(a, b), dm: GreenDef = { ...def, name: `${def.name} third ${a}`, h: (x, z) => su.h(x, z) * m(z) };
      out.push(Math.abs(solveIdeal(makeTerrain(dm), l.stimp, l.ball, l.hole, IDEAL_PAST).aimOffset / IN));
    }
    if (ST.res[0]) { ST.res[0].aimThirds = out; renderLab(false); }
  }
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
  su.lanes.forEach(l => {
    const b = new THREE.Mesh(ball.geometry, ball.material); b.castShadow = true; b.scale.setScalar(BS); b.position.set(l.ball.x, VH(T, l.ball.x, l.ball.z) + R_BALL * BS, l.ball.z); scene.add(b); ST.balls.push(b);
    const key = `${l.hole.x.toFixed(2)},${l.hole.z.toFixed(2)}`;
    if (!seen.has(key)) {
      seen.add(key); const g = new THREE.Group(), y = VH(T, l.hole.x, l.hole.z) + 0.006;
      const disc = new THREE.Mesh(holeGeo, holeMat), rim = new THREE.Mesh(rimGeo, rimMat); disc.rotation.x = rim.rotation.x = -Math.PI / 2;
      g.add(disc, rim); g.position.set(l.hole.x, y, l.hole.z); scene.add(g); ST.holes.push(g);
    }
    const el = document.createElement('div'); el.className = 'llabel'; el.style.setProperty('--c', l.color); el.textContent = l.label; $('lessonLabels').appendChild(el); ST.labels.push(el);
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

/** True while the lab's balls are rolling (the frame loop keeps rendering). */
export const lessonRolling = () => !!ST.roll;
/** Per frame: the lab's rolling balls and floating lane labels. */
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
function labRoll() {
  if (!ST.setup || ST.res.length < ST.setup.lanes.length) return;
  ST.setup.lanes.forEach((l, k) => ST.balls[k]?.position.set(l.ball.x, VH(S.T, l.ball.x, l.ball.z) + R_BALL * BS, l.ball.z));
  ST.roll = { t: -0.3 };
}

// ---------- panel ----------
function head() {
  const L = lesson(), n = L.steps.length;
  const pills = L.steps.map((st, j) => { const r = PS.log[j]; return `<button data-step="${j}" class="${j === PS.step ? 'on' : ''} ${st.test ? 'test' : ''}">${r?.done ? (r.holed ? '<i class="ok">✓</i>' : '<i>•</i>') : `<i>${j + 1}</i>`}${st.tag}</button>`; }).join('');
  return `<div class="lphead"><span>Lesson ${ST.i + 1} of ${LESSONS.length}</span><button data-l="all" class="x">All lessons</button></div>
    <h3>${L.title}</h3>
    <div class="lsteps">${pills}<button data-step="${n}" class="${atEnd() ? 'on' : ''}"><i>★</i>Results</button><button data-l="all" class="lall">All lessons</button></div>`;
}
function renderStep() {
  const L = lesson(), k = PS.step, st = L.steps[k], s = PS.cache.get(k), el = $('lessonPanel'), r = PS.log[k];
  if (!s) { el.innerHTML = `${head()}<p class="lbody">${st.say}</p><p class="lwait">Setting up the green…</p>`; return; }
  const rolling = S.phase === 'rolling', lk = locked(), ask = !st.spot ? st.ask : null;
  let askH = '';
  if (ask) {
    const opts = ask.x2 ? ASK_X2 : ASK_CMP, ok = PS.done ? askOk(st, k) : -1;
    askH = `<div class="lask"><p><b>Predict</b> ${ask.q}</p><div class="lqa">${opts.map((a, j) => `<button data-qa="${j}" class="${ok === j ? 'ok' : ok >= 0 && PS.pick === j ? 'bad' : PS.pick === j ? 'on' : ''}" ${PS.pick >= 0 ? 'disabled' : ''}>${a}</button>`).join('')}</div>
      ${PS.pick < 0 ? '<p class="lhint">Make your call, then putt it to find out.</p>' : !PS.done ? '<p class="lhint">Now putt it and see.</p>' : ''}</div>`;
  }
  const ctrl = st.spot
    ? `<p class="lhint">${TOUCH ? 'Tap' : 'Click'} the white circle to place the ball${TOUCH ? '' : ', or <kbd>←</kbd><kbd>→</kbd> to move it round'}. You putt straight at the middle of the cup, at a good pace.</p>`
    : `<div class="laim ${lk ? 'off' : ''}"><span>◀</span><input type="range" id="lpAim" min="${-s.maxIn}" max="${s.maxIn}" step="0.5" value="${PS.aim}" ${lk ? 'disabled' : ''} aria-label="Aim point, inches left or right of the hole"><span>▶</span></div>
       <div class="lav"><span>Start line: <b id="lpAimV">${readText(PS.aim)}</b></span><span class="small dim">${TOUCH ? 'Tap the green to aim' : 'Click the green or <kbd>←</kbd><kbd>→</kbd> (<kbd>Shift</kbd> fine)'}</span></div>
       ${k === 0 && !PS.tries && !PS.done ? '<p class="lhint">The ball is struck at the right pace for you. You just pick the start line: the gold line shows where it starts.</p>' : ''}`;
  let res = '';
  if (PS.done) {
    const n = r?.tries ?? 0, sc = stars(r), cmp = !st.spot && ask ? refPath(st, s) : null;
    const title = r?.holed ? (n === 1 ? 'Holed first try!' : `Holed in ${n}`) : 'Here’s the line';
    const call = ask && PS.pick >= 0 ? (r?.pickOk ? '<b class="ok">✓ Good call.</b> ' : '<b class="bad">✕ Not quite.</b> ') : '';
    const why = st.then ?? (st.spot ? '' : st.test ? 'Lesson complete.' : 'The line turns red where the ball slows: that’s where it curves most.');
    res = `<div class="lres ${r?.holed ? 'good' : ''}"><div class="lrt"><span class="lstars">${[0, 1, 2].map(j => `<i class="${j < sc ? 'on' : ''}" style="--d:${j * 0.12}s">★</i>`).join('')}</span>${title}</div>
      ${call || why ? `<p>${call}${why}</p>` : ''}
      <div class="legend">${st.spot ? '<span style="--c:#4fd2ff">Fall line</span>' : `<span class="lgrad" style="--g:${SPEED_CSS}">True line: fast → slow</span>`}${cmp ? `<span style="--c:${COMPARE_CSS}">${L.steps[ask.ref].tag} putt</span>` : ''}</div></div>`;
  }
  const msg = PS.msg ? `<p class="lfeed ${PS.good ? 'good' : 'bad'}">${PS.msg}</p>` : '';
  const showOk = PS.tries >= (st.test ? 2 : 1) && !rolling;
  const btns = PS.done
    ? `<button class="primary" data-l="nstep">${k + 1 < L.steps.length ? 'Next putt ▶' : 'Finish ▶'} <kbd class="keysOnly">Enter</kbd></button><button data-l="putt" ${rolling || (st.spot && !PS.spot) ? 'disabled' : ''}>Putt again</button>`
    : `<button class="primary" data-l="putt" ${lk || rolling || (st.spot && !PS.spot) ? 'disabled' : ''}>Putt <kbd class="keysOnly">Enter</kbd></button>${showOk ? '<button data-l="show">Show me</button>' : ''}`;
  const pills = el.querySelector('.lsteps')?.scrollLeft ?? 0;
  el.innerHTML = `${head()}${st.test && !PS.done ? '<p class="ltest">Final test · no hints</p>' : ''}<p class="lbody">${st.say}</p>${askH}${ctrl}${msg}${res}<div class="lbtns">${btns}</div>`;
  // Phones: the panel is a short sheet, so keep the step pills where they were and bring new feedback into view.
  const row = el.querySelector('.lsteps'); if (row) row.scrollLeft = pills;
  const key = `${k}:${PS.tries}:${PS.done}:${PS.msg}`, f = el.querySelector('.lres, .lfeed') as HTMLElement | null;
  if (key !== lastShown) { lastShown = key; if (f && el.scrollHeight > el.clientHeight) el.scrollTop = Math.max(0, f.offsetTop - 12); else el.scrollTop = 0; }
}
let lastShown = '';
/** End of the lesson: stars, the one thing to remember, and where to go next. */
function renderSummary() {
  const L = lesson(), n = L.steps.length, got = PS.log.reduce((a, r) => a + stars(r), 0), left = L.steps.filter((_, j) => !PS.log[j]?.done).length, nx = LESSONS[(ST.i + 1) % LESSONS.length];
  const rows = L.steps.map((st, j) => { const r = PS.log[j]; return `<button data-step="${j}"><span>${st.tag}</span><span class="lstars">${r?.done ? [0, 1, 2].map(i => `<i class="${i < stars(r) ? 'on' : ''}">★</i>`).join('') : '<em>Not played</em>'}</span></button>`; }).join('');
  $('lessonPanel').innerHTML = `${head()}
    <div class="lsum"><b>${got}</b><span>of ${n * 3} ★</span><p>${left ? `${left} putt${left > 1 ? 's' : ''} still to play.` : got === n * 3 ? 'Perfect: every putt holed first try.' : 'Replay any putt to earn more stars.'}</p></div>
    <div class="ltake"><b>Remember</b> ${L.takeaway}</div>
    <div class="lsrows">${rows}</div>
    <div class="lbtns"><button class="primary" data-l="next">Next: ${nx.title} ▶ <kbd class="keysOnly">Enter</kbd></button><button data-l="lab">Experiment</button></div>`;
  $('lessonPanel').scrollTop = 0; lastShown = '';
}

const CTRL = { side: { label: 'Side slope', min: 0.5, max: 4, step: 0.25, fmt: (v: number) => `${v}%` }, ft: { label: 'Length', min: 4, max: 35, step: 1, fmt: (v: number) => `${v} ft` }, stimp: { label: 'Stimp', min: 7, max: 14, step: 0.5, fmt: (v: number) => `${v}` } };
function renderLab(full: boolean) {
  const L = lesson(), p = ST.p, el = $('lessonPanel');
  const rows = (ST.setup?.lanes || []).map((l, k) => { const r = ST.res[k];
    return `<tr><td><i style="background:${l.color}"></i>${l.label}</td><td>${r ? (Math.abs(r.aimIn) < 0.3 ? 'Straight' : `${Math.abs(r.aimIn).toFixed(1)}″ ${r.aimIn > 0 ? 'R' : 'L'}`) : '…'}</td><td>${r ? `${r.id.path.t.toFixed(1)}s` : ''}</td><td>${r ? fmtFI(r.id.playsLike) : ''}</td></tr>`; }).join('');
  const table = `<table class="ltable"><tr><th>Putt</th><th>Aim</th><th>Roll time</th><th>Plays like</th></tr>${rows}</table>${L.note && ST.res.filter(Boolean).length === ST.setup?.lanes.length ? `<p class="lnote">${L.note(ST.res, p)}</p>` : ''}`;
  if (!full) { const t = document.getElementById('lpTable'); if (t) t.innerHTML = table; return; }
  el.innerHTML = `${head()}
    <p class="lhint">Every putt from this lesson side by side, solved with the real physics. Drag the sliders and roll them.</p>
    <div class="lctrls">${L.controls.map(c => `<label>${CTRL[c].label}<input type="range" data-c="${c}" min="${CTRL[c].min}" max="${CTRL[c].max}" step="${CTRL[c].step}" value="${p[c]}"><b>${CTRL[c].fmt(p[c])}</b></label>`).join('')}</div>
    <div id="lpTable">${table}</div>
    <div class="lbtns"><button class="primary" data-l="roll">Roll them <kbd class="keysOnly">Enter</kbd></button><button data-l="reset">Reset sliders</button><button data-l="unlab">◀ Results</button></div>
    <details class="lmore"><summary>How it works</summary><p>${L.body}</p></details>`;
  el.scrollTop = 0; lastShown = '';
}

$('lessonPanel').addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'lpAim') { setAim(+t.value); return; }
  const c = t.dataset.c as keyof Params; if (!c) return; ST.p[c] = +t.value; (t.nextElementSibling as HTMLElement).textContent = CTRL[c].fmt(+t.value);
});
$('lessonPanel').addEventListener('change', e => { const t = e.target as HTMLInputElement; t.blur(); if (t.dataset.c) rebuild(false); });
$('lessonPanel').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return; (b as HTMLElement).blur();
  const a = b.dataset.l;
  if (b.dataset.step != null) { goStep(+b.dataset.step); return; }
  if (b.dataset.qa != null) { if (PS.pick < 0) { PS.pick = +b.dataset.qa; renderStep(); } return; }
  if (a === 'putt') putt();
  else if (a === 'show') putt(true);
  else if (a === 'nstep') goStep(PS.step + 1);
  else if (a === 'roll') labRoll();
  else if (a === 'lab' || a === 'unlab') openLab(a === 'lab');
  else if (a === 'reset') { ST.p = { ...lesson().p }; renderLab(true); rebuild(false); }
  else if (a === 'next' || a === 'prev') { leaveLesson(); startLesson(ST.i + (a === 'next' ? 1 : -1)); }
  else if (a === 'all') openReadLab('lessons');
});

/** A click or tap on the green during a lesson putt. */
export function lessonClick(g: Pt) {
  if (atEnd() || S.phase === 'rolling' || !cur()) return;
  const st = curStep(), s = cur();
  if (st.spot) { placeSpot(Math.atan2(g.z - s.hole.z, g.x - s.hole.x)); return; }
  if (locked()) return;
  const d = dirTo(s.ball, s.hole), lat = (g.x - s.hole.x) * -d.z + (g.z - s.hole.z) * d.x; // project onto the line across the hole
  setAim(lat / IN);
}
export function lessonKey(e: KeyboardEvent) {
  const k = e.key;
  if (S.phase === 'rolling') return false; // Space fast-forwards
  if (inLab()) { if (k === 'Enter' || k === 'r' || k === 'R') { labRoll(); return true; } return false; }
  if (atEnd()) { if (k === 'Enter') { leaveLesson(); startLesson(ST.i + 1); return true; } return false; }
  if (!cur()) return false;
  if (k === 'Enter' || k === ' ') { if (PS.done && k === 'Enter') goStep(PS.step + 1); else putt(); return true; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') {
    const dir = k === 'ArrowLeft' ? -1 : 1, st = curStep(), s = cur();
    if (st.spot) { const a0 = PS.spot ? Math.atan2(PS.spot.z - s.hole.z, PS.spot.x - s.hole.x) : Math.atan2(s.ball.z - s.hole.z, s.ball.x - s.hole.x); placeSpot(a0 + dir * (e.shiftKey ? 1 : 5) * Math.PI / 180); }
    else if (!locked()) setAim(PS.aim + dir * (e.shiftKey ? 0.5 : 2));
    return true;
  }
  return false;
}
