// Real greens: lidar elevation + OpenStreetMap outlines, built offline by tools/greens into public/greens.
// The index is fetched at startup; each green's height grid is fetched the first time it's played.
import { GREENS, makeRealGreen, type RealGreenFile } from '../core';

export interface RealCourse { key: string; name: string; place: string; source: string; greens: { id: string; hole: number; area: number }[] }
export const REAL = { courses: [] as RealCourse[], attribution: '' };
const BASE = new URL('greens/', document.baseURI);
let index: Promise<void> | null = null;
export function loadRealIndex() {
  return (index ||= fetch(new URL('index.json', BASE)).then(r => r.json()).then(j => { REAL.courses = j.courses || []; REAL.attribution = j.attribution || ''; }).catch(() => { }));
}
const pending: Record<string, Promise<void>> = {};
/** Make GREENS[key] available, downloading the real green if needed. */
export function ensureGreen(key: string): Promise<void> {
  if (GREENS[key]) return Promise.resolve();
  return (pending[key] ||= fetch(new URL(key + '.json', BASE))
    .then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })
    .then((f: RealGreenFile) => { GREENS[key] = makeRealGreen(f); })
    .catch(e => { delete pending[key]; throw e; }));
}
