// Main menu: a tabbed hub of cards (Play / Train / Career) with sub-pages, in place of one long list of buttons.
import { DRAW_CHALLENGE, GREENS, LICENSES, TEMPLATE_KEYS } from '../core';
import { dailyHistoryHTML, dailySummary, dayNumber, fmtSG, openDaily, roundFor, showDailyResults } from './daily';
import { LESSON_LIST, lessonState, startLesson } from './lessons';
import { readLabSummary, readStatsHTML, startReadLab } from './readLab';
import { REAL, ensureGreen, loadRealIndex } from './realGreens';
import { briefTest, cardEarned, fmtMetric, licUnlocked, medalTargets, showLicenses, startPractice } from './sessions';
import { S, SAVE, terrainFor } from './state';
import { fullGreenFrame, greenImage } from './briefMap';
import { mountTips, tipsHTML } from './tips';
import { openSurvival, survivalSummary } from './survival';
import { $, toast } from './ui';

type Tab = 'play' | 'train' | 'career';
const M = { tab: 'play' as Tab, sub: '' };
const TABS: Tab[] = ['play', 'train', 'career'];

// Simple line icons drawn large and faint behind each card.
const ICON = {
  daily: '<svg viewBox="0 0 64 64"><rect x="8" y="12" width="48" height="44" rx="6"/><path d="M8 24h48M20 6v12M44 6v12"/><path d="M20 36h6M30 36h6M40 36h6M20 46h6M30 46h6"/></svg>',
  practice: '<svg viewBox="0 0 64 64"><path d="M30 50V8l20 8-20 8"/><ellipse cx="30" cy="52" rx="18" ry="5"/></svg>',
  read: '<svg viewBox="0 0 64 64"><path d="M10 56C14 36 40 40 44 14" stroke-dasharray="4 5"/><circle cx="10" cy="56" r="3"/><ellipse cx="46" cy="12" rx="7" ry="3"/></svg>',
  lessons: '<svg viewBox="0 0 64 64"><path d="M8 14c8-4 16-4 24 2v38c-8-6-16-6-24-2zM56 14c-8-4-16-4-24 2v38c8-6 16-6 24-2z"/></svg>',
  target: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="14"/><circle cx="32" cy="32" r="4"/></svg>',
  compass: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24"/><path d="M32 14l6 18-6 18-6-18z"/></svg>',
  card: '<svg viewBox="0 0 64 64"><rect x="10" y="8" width="44" height="50" rx="6"/><circle cx="32" cy="28" r="9"/><path d="M20 46h24"/></svg>',
  tip: '<svg viewBox="0 0 64 64"><path d="M8 50h48M14 50V38M26 50V30M38 50V22M50 50V12"/><path d="M10 30C24 26 38 18 52 6"/></svg>',
  pen: '<svg viewBox="0 0 64 64"><path d="M10 54c6-18 22-14 26-30s14-16 18-18"/><path d="M44 6l12 12-26 26-14 2 2-14z"/></svg>',
  ladder: '<svg viewBox="0 0 64 64"><path d="M8 56h12V44h12V32h12V20h12V8"/><circle cx="52" cy="8" r="0"/><path d="M50 4l6 4-6 4"/></svg>',
  medal: '<svg viewBox="0 0 64 64"><path d="M22 6l10 18 10-18"/><circle cx="32" cy="40" r="16"/><path d="M32 32l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z"/></svg>',
};
const card = (o: { go: string; c: string; icon: string; kicker: string; title: string; desc?: string; body?: string; cta?: string; cls?: string }) =>
  `<button class="mcard ${o.cls || ''}" style="--c:${o.c}" data-go="${o.go}"><span class="mic">${o.icon}</span>
    <span class="mk">${o.kicker}</span><b class="mt">${o.title}</b>${o.desc ? `<span class="md">${o.desc}</span>` : ''}${o.body || ''}${o.cta ? `<span class="mcta">${o.cta}</span>` : ''}</button>`;
const sub = (title: string, body: string) => `<div class="msub"><button data-go="back" aria-label="Back">←</button><h2>${title}</h2><span class="small keysOnly">Esc to go back</span></div>${body}`;

function playTab() {
  const d = dailySummary();
  const status = d.state === 'done' ? `<span class="msq">${d.squares}</span><span class="mbig">✓ ${fmtSG(d.sg)} <small>strokes gained</small></span>`
    : d.state === 'progress' ? `<span class="msq">${d.squares}</span><span class="mbig">Hole ${d.hole} of ${d.holes} <small>${fmtSG(d.sg)} so far</small></span>`
      : '<span class="mbig">Not played yet <small>One attempt a day</small></span>';
  const R = roundFor(dayNumber()), holes = `<span class="mholerow">${R.holes.map((h, i) => `<span class="${i < d.hole - 1 || d.state === 'done' ? 'done' : ''}"><i>${i + 1}</i>${Math.round(h.ft)}′</span>`).join('')}</span>`;
  const tiles = `<span class="mtiles"><span><b>${d.played}</b>Played</span><span><b>${d.streak}</b>Streak</span><span><b>${d.best == null ? '—' : fmtSG(d.best)}</b>Best</span></span>`;
  const courses = REAL.courses.length, greens = REAL.courses.reduce((a, c) => a + c.greens.length, 0);
  return `<div class="mgrid g-play">
    ${card({ go: 'daily', c: '#4fd2ff', icon: ICON.daily, kicker: `Daily Round · #${d.day}${d.played ? '<span class="mlink" data-go="dailyhist">History ›</span>' : ''}`, title: 'Today’s nine', desc: `${d.date}. The same nine putts for every player, scored against the PGA Tour.`, body: holes + status + tiles, cta: d.state === 'done' ? 'See results' : d.state === 'progress' ? 'Resume ▶' : 'Play ▶', cls: 'hero' })}
    ${card({ go: 'practice', c: '#86d971', icon: ICON.practice, kicker: 'Free play', title: 'Practice Green', desc: `Any green, any pin, every aid. ${TEMPLATE_KEYS.length} designed greens${courses ? `, plus ${greens} real greens scanned by lidar at ${REAL.courses.map(c => c.name).join(', ')}` : ' and real greens scanned by lidar'}.`, body: `<span class="mthumbs">${TEMPLATE_KEYS.slice(0, 3).map(k => `<img data-thumb="${k}" alt=""${thumbs[k] ? ` src="${thumbs[k]}"` : ''}>`).join('')}</span>`, cta: 'Choose a green ▶' })}
    ${survivalCard()}
  </div>`;
}
function survivalCard() {
  const v = survivalSummary();
  return card({ go: 'survival', c: '#ff7a6b', icon: ICON.ladder, kicker: 'Arcade', title: 'Survival', desc: 'Hole it and step back 2 ft. One miss ends the run.',
    body: v.runs ? `<span class="mtiles"><span><b>${v.bestMakes}</b>Best run</span><span><b>${v.best} ft</b>Longest</span></span>` : '', cta: 'Play ▶' });
}
function trainTab() {
  const r = readLabSummary(), done = LESSON_LIST.filter(l => lessonState(l.id).of).length;
  return `<div class="mgrid g-train">
    ${card({ go: 'stats', c: '#c792ff', icon: ICON.read, kicker: 'Read Lab', title: 'Reading handicap', body: `<span class="mhcp">${r.hcp ?? '—'}</span><span class="md">${r.band}</span><span class="mlvl">${r.level}<i>${r.levelInfo}</i></span>`, cta: 'Your stats ▶', cls: 'hero' })}
    ${card({ go: 'lessons', c: '#6be1c4', icon: ICON.lessons, kicker: `${LESSON_LIST.length} lessons`, title: 'How putts break', desc: 'Predict the break, putt it, see why. Uphill, pace, green speed, grain…', body: `<span class="mprog"><i style="width:${100 * done / LESSON_LIST.length}%"></i></span><span class="md">${done} of ${LESSON_LIST.length} lessons done</span>`, cta: 'Open lessons ▶', cls: 'wide' })}
    ${card({ go: 'tips', c: '#e9c64a', icon: ICON.tip, kicker: 'Break chart', title: 'Reading tips', desc: 'How much break to play for any length and slope, and how to read greens on the course.', cta: 'Open tips ▶' })}
    ${card({ go: 'drill:break', c: '#ff9f43', icon: ICON.target, kicker: 'Drill · 10 reads', title: 'Break call', desc: 'Pick your aim point, then see the true line.', body: `<span class="mstat">${r.breakLine}</span>`, cta: 'Start ▶' })}
    ${drawCard()}
    ${card({ go: 'drill:fall', c: '#5bc0eb', icon: ICON.compass, kicker: 'Drill · 10 reads', title: 'Fall line', desc: 'Find the one straight putt to the hole.', body: `<span class="mstat">${r.fallLine}</span>`, cta: 'Start ▶' })}
  </div>`;
}
function drawCard() {
  const T = DRAW_CHALLENGE.tests, got = T.filter(t => SAVE.medals[t.id]).length;
  return card({ go: 'draw', c: DRAW_CHALLENGE.color, icon: ICON.pen, kicker: `Challenge · ${T.length} greens`, title: 'Draw the Break', desc: 'Draw where the ball will roll, then watch the real one.', body: `<span class="msegs">${T.map(t => `<i class="${SAVE.medals[t.id] || ''}"></i>`).join('')}</span><span class="md">${got} of ${T.length} medals</span>`, cta: got ? 'Continue ▶' : 'Start ▶' });
}
/** The challenge's greens, easiest first, each with its medal and best score. */
function drawPage() {
  const L = DRAW_CHALLENGE;
  return sub('Draw the Break', `<p class="msubp">${L.blurb} Later greens are faster and give you fewer reading aids.</p><div class="mlist">${L.tests.map((t, i) => { const m = SAVE.medals[t.id], b = SAVE.best[t.id];
    return card({ go: `dtest:${i}`, c: L.color, icon: '', kicker: `Read ${i + 1}${m ? ` · <span class="medal ${m}">${m[0].toUpperCase()}</span>` : ''}`, title: t.name, desc: t.desc, body: `<span class="mstat">${b != null ? `Best ${fmtMetric('read', b, t)} · ` : ''}${medalTargets(t)}</span>`, cls: 'mini' }); }).join('')}</div>`);
}
function careerInfo() {
  const cnt = { gold: 0, silver: 0, bronze: 0 }; let total = 0, earned = 0, next = -1;
  LICENSES.forEach((L, i) => { L.tests.forEach(t => { total++; const m = SAVE.medals[t.id]; if (m) cnt[m]++; }); if (cardEarned(L)) earned++; else if (next < 0 && licUnlocked(i)) next = i; });
  return { cnt, total, earned, next };
}
function careerTab() {
  const c = careerInfo(), L = c.next >= 0 ? LICENSES[c.next] : LICENSES[LICENSES.length - 1], t = L.tests.find(x => !SAVE.medals[x.id]);
  const segs = L.tests.map(x => `<i class="${SAVE.medals[x.id] || ''}"></i>`).join(''), passed = c.cnt.gold + c.cnt.silver + c.cnt.bronze;
  return `<div class="mgrid g-career">
    ${card({ go: 'cards', c: L.color, icon: ICON.card, kicker: c.next >= 0 ? 'Current tour card' : 'All cards earned', title: `<span class="mbadge">${L.id}</span>${L.name}`, desc: L.blurb, body: `<span class="msegs">${segs}</span><span class="md">${L.tests.filter(x => SAVE.medals[x.id]).length} of ${L.tests.length} tests · Stimp ${L.stimp}</span><span class="mtests">${L.tests.map(x => { const m = SAVE.medals[x.id]; return `<span><i class="medal ${m || 'none'}">${m ? m[0].toUpperCase() : ''}</i>${x.id} · ${x.name}</span>`; }).join('')}</span>`, cta: 'All tour cards ▶', cls: 'hero' })}
    ${t ? card({ go: `test:${LICENSES.indexOf(L)}:${t.id}`, c: L.color, icon: ICON.target, kicker: `Next test · ${t.id}`, title: t.name, desc: t.desc, cta: 'Start test ▶' }) : ''}
    ${card({ go: 'cards', c: '#e9c64a', icon: ICON.medal, kicker: 'Progress', title: `${c.earned} / ${LICENSES.length} cards`, body: `<span class="mmedals"><span class="medal gold">G</span>${c.cnt.gold}<span class="medal silver">S</span>${c.cnt.silver}<span class="medal bronze">B</span>${c.cnt.bronze}</span><span class="mprog"><i style="width:${100 * passed / c.total}%"></i></span><span class="md">${passed} of ${c.total} tests passed</span>` })}
  </div>`;
}
function lessonsPage() {
  return sub('Lessons', `<div class="mlist">${LESSON_LIST.map((l, i) => { const s = lessonState(l.id);
    return card({ go: `lesson:${i}`, c: '#6be1c4', icon: '', kicker: `Lesson ${i + 1}`, title: l.title, desc: l.blurb, body: `<span class="mstat">${s.stars != null ? `★ ${s.stars} of ${s.of * 3}` : s.of ? `✓ ${s.first ?? 0}/${s.of} holed first try` : 'New'}</span>`, cls: 'mini' }); }).join('')}</div>`);
}
function tipsPage() { return sub('Reading tips', tipsHTML());
}
function statsPage() {
  const earn = `<div class="rearn"><p>Your handicap comes from your last 50 reads in these two drills. Each session is 10 reads.</p>
    <div><button data-go="drill:break"><b>Break call</b><span>Pick the aim point</span></button><button data-go="drill:fall"><b>Fall line</b><span>Find the straight putt</span></button></div></div>`;
  return sub('Your reading', `<div class="mpanel readlab">${readStatsHTML(earn)}</div>`);
}
// Practice Green picker: designed greens with a map of each, or one real course at a time.
const P = { tab: 'tpl' as 'tpl' | 'real', course: 0 };
const thumbs: Record<string, string> = {};
function practicePage() {
  const tabs = `<div class="ttabs"><button data-go="ptab:tpl" class="${P.tab === 'tpl' ? 'on' : ''}">Designed greens</button><button data-go="ptab:real" class="${P.tab === 'real' ? 'on' : ''}">Real courses</button></div>`;
  let body: string;
  if (P.tab === 'tpl') body = `<div class="mgreens">${TEMPLATE_KEYS.map(k => { const g = GREENS[k];
    return `<button class="mgreen" data-go="green:${k}"><img data-thumb="${k}" alt=""${thumbs[k] ? ` src="${thumbs[k]}"` : ''}><b>${g.name}</b><span>${g.style.replace(/^Template: [^—]+— /, '')}</span><i>Stimp ${g.stimp}${g.grass && g.grass !== 'Bentgrass' ? ` · ${g.grass.replace(/ \(.*\)/, '')}` : ''}</i></button>`; }).join('')}</div>`;
  else if (!REAL.courses.length) body = '<p class="small">Loading courses…</p>';
  else {
    const c = REAL.courses[Math.min(P.course, REAL.courses.length - 1)];
    body = `<div class="mcourses">${REAL.courses.map((x, i) => `<button data-go="pcourse:${i}" class="${x === c ? 'on' : ''}"><b>${x.name}</b><span>${x.place}</span></button>`).join('')}</div>
      <p class="mcsub">${c.greens.length} greens · pick a hole</p>
      <div class="mholes">${c.greens.map(g => `<button data-go="green:${g.id}" title="${c.name} · hole ${g.hole}">${g.hole}</button>`).join('')}</div>
      <p class="small msrc">${REAL.attribution}</p>`;
  }
  return sub('Practice Green', `<div class="mpick">${tabs}<div class="mpanel">${body}</div></div>`);
}
/** Draw each designed green's map once, a few per frame, and reuse them. */
function fillThumbs() {
  const imgs = [...document.querySelectorAll<HTMLImageElement>('img[data-thumb]')].filter(im => !im.src);
  const next = () => { const im = imgs.shift(); if (!im || !im.isConnected) return; const k = im.dataset.thumb;
    if (!thumbs[k]) { const T = terrainFor(k), f = fullGreenFrame(T); thumbs[k] = greenImage(T, f.cx, f.cz, f.R, 120, true).toDataURL(); }
    im.src = thumbs[k]; setTimeout(next, 0); };
  setTimeout(next, 0);
}

export function renderMenu() {
  const body = $('menuBody'); if (!body) return;
  document.querySelectorAll<HTMLElement>('#mTabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === M.tab));
  body.innerHTML = M.sub === 'draw' ? drawPage() : M.sub === 'dailyhist' ? sub('Daily history', dailyHistoryHTML()) : M.sub === 'lessons' ? lessonsPage() : M.sub === 'stats' ? statsPage() : M.sub === 'tips' ? tipsPage() : M.sub === 'practice' ? practicePage()
    : M.tab === 'play' ? playTab() : M.tab === 'train' ? trainTab() : careerTab();
  body.scrollTop = 0;
  if (M.sub === 'practice' || (!M.sub && M.tab === 'play')) fillThumbs();
  if (M.sub === 'tips') mountTips();
}
export function menuGo(tab: Tab, subPage = '') { M.tab = tab; M.sub = subPage; renderMenu(); }

async function playGreen(key: string) {
  if (!GREENS[key]) { toast('Loading green…'); try { await ensureGreen(key); } catch { toast('Could not load that green'); return; } }
  startPractice(key);
}
function go(a: string) {
  const [k, x, y] = a.split(':');
  if (k === 'back') menuGo(M.tab);
  else if (k === 'daily') openDaily();
  else if (k === 'survival') openSurvival();
  else if (k === 'dailyhist') menuGo('play', 'dailyhist');
  else if (k === 'dayres') showDailyResults(+x);
  else if (k === 'practice') { menuGo('play', 'practice'); loadRealIndex().then(() => { if (M.sub === 'practice' && S.screen === 'menu') renderMenu(); }); }
  else if (k === 'ptab') { P.tab = x as 'tpl' | 'real'; renderMenu(); }
  else if (k === 'pcourse') { P.course = +x; renderMenu(); }
  else if (k === 'green') playGreen(a.slice(6));
  else if (k === 'stats' || k === 'lessons' || k === 'tips' || k === 'draw') menuGo('train', k);
  else if (k === 'dtest') briefTest(DRAW_CHALLENGE, DRAW_CHALLENGE.tests[+x]);
  else if (k === 'lesson') startLesson(+x);
  else if (k === 'drill') startReadLab(x as 'break' | 'fall');
  else if (k === 'cards') showLicenses();
  else if (k === 'test') { const L = LICENSES[+x]; briefTest(L, L.tests.find(t => t.id === y)); }
}
$('menuBody').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-go]'); if (b) { b.blur(); go(b.dataset.go); } });
$('mTabs').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]'); if (b) { b.blur(); menuGo(b.dataset.tab as Tab); } });
window.addEventListener('keydown', e => {
  if (S.screen !== 'menu' || !$('modal').classList.contains('hidden')) return;
  const tg = (e.target as HTMLElement).tagName; if (tg === 'INPUT' || tg === 'SELECT') return;
  const i = TABS.indexOf(M.tab);
  if (e.key === 'q' || e.key === 'Q') menuGo(TABS[(i + 2) % 3]);
  else if (e.key === 'e' || e.key === 'E') menuGo(TABS[(i + 1) % 3]);
  else if (e.key === 'Escape' && M.sub) menuGo(M.tab);
});
