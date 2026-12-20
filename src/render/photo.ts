// Photo textures (CC0, ambientCG + Poly Haven) and the HDRI sky. Both load after the first frame;
// until then the procedural textures and analytic sky stay in place.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { SUN_AZ, maxAniso, renderer, scene, skyMesh } from './engine';
import { U } from './terrainMesh';

const BASE = import.meta.env.BASE_URL;
const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Mean linear colour of an image, so the shader can use the photo as detail around the tuned zone colours. */
function meanLinear(img: HTMLImageElement | ImageBitmap) {
  const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, m = [0, 0, 0];
  for (let i = 0; i < n * n; i++) for (let k = 0; k < 3; k++) m[k] += srgbToLin(d[i * 4 + k] / 255);
  return new THREE.Vector3(m[0] / (n * n), m[1] / (n * n), m[2] / (n * n));
}

function loadTex(name: string, srgb: boolean) {
  return new THREE.TextureLoader().loadAsync(`${BASE}textures/${name}.jpg`).then(t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = maxAniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  });
}

export async function loadPhotoTextures() {
  const names = ['green_col', 'green_nor', 'rough_col', 'rough_nor', 'sand_col', 'sand_nor'];
  const [gc, gn, rc, rn, sc, sn] = await Promise.all(names.map(n => loadTex(n, n.endsWith('_col'))));
  for (const t of [gc, gn, rc, rn, sc, sn]) renderer.initTexture(t); // upload now, not on first draw
  U.uGrassC.value = gc; U.uGrassN.value = gn; U.uGrassM.value.copy(meanLinear(gc.image));
  U.uRoughC.value = rc; U.uRoughN.value = rn; U.uRoughM.value.copy(meanLinear(rc.image));
  U.uSandC.value = sc; U.uSandN.value = sn; U.uSandM.value.copy(meanLinear(sc.image));
  U.uPhoto.value = 1;
}

// golf_course_sunrise: sun at azimuth 59.15° (atan2(x, z)), elevation 6.2°. Rotate it onto the game's sun.
const HDR_SUN_AZ = 59.15;
export const SKY = { intensity: 0.55, envIntensity: 0.5 };

export async function loadSky() {
  const tex = await new RGBELoader().loadAsync(`${BASE}sky/golf_course_sunrise_2k.hdr`);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const rot = THREE.MathUtils.degToRad(SUN_AZ - HDR_SUN_AZ);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(tex).texture; pm.dispose();
  scene.environment = env; scene.environmentIntensity = SKY.envIntensity;
  scene.background = tex; scene.backgroundIntensity = SKY.intensity;
  scene.backgroundRotation.y = rot; scene.environmentRotation.y = rot;
  skyMesh.visible = false;
  // Fog takes the average colour of the sky just above the horizon, so distant ground melts into it.
  const { data, width: W, height: H } = tex.image as unknown as { data: Uint16Array | Float32Array; width: number; height: number };
  const get = data instanceof Uint16Array ? (i: number) => THREE.DataUtils.fromHalfFloat(data[i]) : (i: number) => data[i];
  const c = [0, 0, 0]; let n = 0;
  for (let y = Math.floor(H * 0.47); y < Math.floor(H * 0.5); y++) for (let x = 0; x < W; x += 4) {
    const i = (y * W + x) * 4; for (let k = 0; k < 3; k++) c[k] += get(i + k); n++;
  }
  (scene.fog as THREE.Fog).color.setRGB(c[0] / n * SKY.intensity, c[1] / n * SKY.intensity, c[2] / n * SKY.intensity, THREE.LinearSRGBColorSpace);
}
