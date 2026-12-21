// Entry point: wires modules together and runs the frame loop.
import './style.css';
import './device';
import { clamp, simulate, solveIdeal, GREENS, LICENSES } from './core';
import { initInput } from './game/input';
import { menuScene } from './game/sessions';
import { renderMenu } from './game/menu';
import { loadRealIndex } from './game/realGreens';
import { loadGreen } from './game/world';
import { $ } from './game/ui';
import { perfInfo, render, setPostFX, trackFrame } from './render/post';
import { cam, updateCam } from './game/camera';
import { updateMeter } from './game/meter';
import { updateDrawHandles } from './game/drawLine';
import { initMinimap, updateMinimap } from './game/minimap';
import { updateAnim } from './game/shot';
import { updateViewOffset } from './game/viewOffset';
import { updateLesson } from './game/lessons';
import { S, SAVE } from './game/state';
import { updateDots } from './render/dots';
import { SC, VH, camera, controls, sun, sunDir } from './render/engine';
import { updateBlob, updateFlag } from './render/props';
import { U } from './render/terrainMesh';
import { loadPhotoTextures, loadSky } from './render/photo';
let last = performance.now(), menuAng = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  trackFrame(now - last);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.screen !== 'game' && S.T) { // slow fly-around in menus
    menuAng += dt * 0.05; const R = S.T.bound * 1.25;
    camera.position.set(Math.sin(menuAng) * R, 4.5 + Math.sin(menuAng * 0.7), Math.cos(menuAng) * R); controls.target.set(0, 0, 0); cam.tween = null;
  }
  updateCam(dt); updateMeter(now); updateAnim(dt); updateLesson(dt); updateDots(dt); updateFlag(now); updateBlob();
  controls.update();
  if (S.T) { const gy = VH(S.T, camera.position.x, camera.position.z) + 0.1; if (camera.position.y < gy) camera.position.y = gy; }
  const tgt = controls.target;
  { let fx = tgt.x - camera.position.x, fz = tgt.z - camera.position.z; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; U.uShadeL.value.set(-fx * 0.6 + fz * 0.8, -fz * 0.6 - fx * 0.8).normalize(); }
  sun.target.position.copy(tgt); sun.position.copy(tgt).addScaledVector(sunDir, 60);
  const span = clamp(camera.position.distanceTo(tgt) * 0.8, 3, 26); if (SC.right !== span) { SC.left = SC.bottom = -span; SC.right = SC.top = span; SC.updateProjectionMatrix(); }
  updateViewOffset(); render(); updateDrawHandles(); updateMinimap();
}

initInput(); initMinimap();
setPostFX(SAVE.settings.gfx !== 'standard');
loadGreen('practice'); menuScene(); renderMenu(); loadRealIndex().then(() => { if (S.screen === 'menu') renderMenu(); });
$('loading').textContent = 'Ready · progress saves in this browser';
requestAnimationFrame(frame);
// Photo textures and the HDRI sky stream in after the first frame; procedural fallbacks stay if they fail.
loadPhotoTextures().catch(e => console.warn('photo textures unavailable', e));
loadSky().catch(e => console.warn('HDRI sky unavailable', e));
(window as any).__TR = { S, simulate, solveIdeal, GREENS, LICENSES, perfInfo, camera, controls }; // debugging hook
