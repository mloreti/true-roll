// Synthesised strike and cup sounds (WebAudio).
import { clamp } from '../core';
import { SAVE } from './state';

// ---------- sound ----------
export let AC = null;
export function ac() { if (!AC) { try { AC = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch (e) { } } if (AC && AC.state === 'suspended') AC.resume(); return AC; }
export function noiseBuf(a, dur, decay) { const b = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, decay); return b; }
export function sndStrike(v) {
  const a = ac(); if (!a || !SAVE.settings.sound) return; const t = a.currentTime;
  const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.06);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(clamp(0.08 + v * 0.06, 0.05, 0.35), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.12);
  const ns = a.createBufferSource(); ns.buffer = noiseBuf(a, 0.03, 5); const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 1.4; const g2 = a.createGain(); g2.gain.value = clamp(0.2 + v * 0.15, 0.1, 0.7);
  ns.connect(bp).connect(g2).connect(a.destination); ns.start(t);
}
export function sndCup() {
  const a = ac(); if (!a || !SAVE.settings.sound) return; const t = a.currentTime;
  [0, 0.11, 0.19].forEach((d, i) => {
    const ns = a.createBufferSource(); ns.buffer = noiseBuf(a, 0.07, 3); const lp = a.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 900 - i * 150; lp.Q.value = 2; const g = a.createGain(); g.gain.value = 0.55 / (i + 1);
    ns.connect(lp).connect(g).connect(a.destination); ns.start(t + d);
  });
  const o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.25); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.32);
}
