// Frame rendering: scene straight to the canvas (native MSAA, in-shader tone mapping) plus an optional
// ground-truth ambient occlusion (GTAO) overlay, and dynamic resolution.
//
// Why no EffectComposer: on Apple GPUs (Chrome → ANGLE → Metal) every pass into a multisampled half-float
// target pays a full load/store of that target — scene + AO blend cost ~4× a direct render on an M1.
// Here AO is computed first (half resolution, from its own normal/depth pass), the scene is drawn to the
// canvas, and the AO is multiplied over it in the same canvas pass.
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { renderer, scene, camera } from './engine';
import { LOW_POWER } from '../device';

// Resolution scale: starts at 1.5× on Retina screens (1.25× on phones/tablets), then adapts to the frame rate (see trackFrame).
const PR_MAX = Math.min(devicePixelRatio, LOW_POWER ? 1.75 : 2), PR_MIN = Math.min(LOW_POWER ? 0.75 : 1, PR_MAX), PR_STEP = 0.25;
let pr = Math.min(PR_MAX, LOW_POWER ? 1.25 : 1.5);
renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight);

const gtao = new GTAOPass(scene, camera, innerWidth, innerHeight) as any;
// AO is soft and low-frequency: compute it at half resolution; the blend upsamples it.
{ const base = gtao.setSize.bind(gtao); gtao.setSize = (W: number, H: number) => base(Math.max(1, Math.round(W / 2)), Math.max(1, Math.round(H / 2))); }
const sizeAO = () => gtao.setSize(innerWidth * pr, innerHeight * pr);
sizeAO();
gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 8, distanceFallOff: 1.0, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
gtao.output = GTAOPass.OUTPUT.Off; // we composite onto the canvas ourselves
const AO_INTENSITY = 0.75;          // applied after tone mapping, so a little lighter than the linear-space 0.9
// G-buffer pass: skip the sky and overlays (noAO / transparent), and reuse this frame's shadow map.
{
  const baseHide = gtao.overrideVisibility.bind(gtao), baseRestore = gtao.restoreVisibility.bind(gtao);
  let bg = null;
  gtao.overrideVisibility = () => {
    baseHide();
    scene.traverse((o: any) => {
      const m = o.material;
      if (o.userData.noAO || (m && !Array.isArray(m) && m.transparent)) o.visible = false;
    });
    bg = scene.background; scene.background = null; renderer.shadowMap.autoUpdate = false;
  };
  gtao.restoreVisibility = () => { baseRestore(); scene.background = bg; renderer.shadowMap.autoUpdate = true; };
}

let enabled = true, autoAOOff = false;
export function setPostFX(on: boolean) { enabled = on; autoAOOff = false; }
export function render() {
  const ao = enabled && !autoAOOff;
  if (ao) gtao.render(renderer, null, null);            // normal/depth → AO → denoise, into its own targets
  renderer.setRenderTarget(null);
  renderer.render(scene, camera);
  if (ao) {
    gtao.blendMaterial.uniforms.intensity.value = AO_INTENSITY;
    gtao.blendMaterial.uniforms.tDiffuse.value = gtao.pdRenderTarget.texture;
    gtao.renderPass(renderer, gtao.blendMaterial, null); // multiply onto the canvas
  }
}

function applyPR(p: number) { pr = p; renderer.setPixelRatio(p); renderer.setSize(innerWidth, innerHeight); sizeAO(); }
const perf = { ema: 16.7, slow: 0, good: 0, upWait: 1200, warmup: 150 }; // warm-up frames ignored: texture uploads + shader compiles stall
export const perfCtl = { auto: true, setPR: (p: number) => applyPR(p) };
/**
 * Dynamic resolution. Drops the render scale by a step after ~1 s of slow frames (>22 ms average); after a long
 * run of smooth frames (20 s, doubling after each failed attempt) it tries one step back up.
 */
export function trackFrame(dtMs: number) {
  if (!perfCtl.auto || dtMs > 250) return; // tab switch / stall
  if (perf.warmup > 0) { perf.warmup--; return; }
  perf.ema += (dtMs - perf.ema) * 0.05;
  if (perf.ema > 22) {
    perf.good = 0;
    if (++perf.slow > 60) {
      perf.slow = 0; perf.ema = 16.7;
      if (pr > PR_MIN) { applyPR(Math.max(PR_MIN, pr - PR_STEP)); perf.upWait = Math.min(perf.upWait * 2, 20000); }
      else if (enabled && !autoAOOff) autoAOOff = true; // last resort on slow GPUs: skip AO this session
    }
  } else {
    perf.slow = 0;
    if (perf.ema < 17.5 && pr < PR_MAX && ++perf.good > perf.upWait) { perf.good = 0; applyPR(Math.min(PR_MAX, pr + PR_STEP)); }
  }
}
export const perfInfo = () => ({ pixelRatio: pr, frameMs: +perf.ema.toFixed(1), ao: enabled && !autoAOOff });

addEventListener('resize', sizeAO);
