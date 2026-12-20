// Renderer, scene, camera, sky and lights. Also the display-only vertical exaggeration (relief).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { type Terrain } from '../core';
import { LOW_POWER } from '../device';

export const canvas = document.getElementById('c') as HTMLCanvasElement;
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const maxAniso = renderer.capabilities.getMaxAnisotropy();

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.03, 3000);
camera.position.set(0, 6, 22);
export const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.maxPolarAngle = Math.PI * 0.497; controls.minDistance = 0.25; controls.maxDistance = 90;
controls.zoomSpeed = 0.9;

// Sky + sun
export const SUN_ELEV = 14, SUN_AZ = 235; // low evening sun: grazing light shows slopes
export const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - SUN_ELEV), THREE.MathUtils.degToRad(SUN_AZ));
export function makeSky() {
  const s = new Sky(); s.scale.setScalar(2500); s.userData.noAO = true;
  const u = s.material.uniforms; u.turbidity.value = 6; u.rayleigh.value = 2.2; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.86; u.sunPosition.value.copy(sunDir);
  return s;
}
/** Analytic sky: shown until the HDRI loads (and if it fails). */
export const skyMesh = makeSky();
scene.add(skyMesh);
{
  const pm = new THREE.PMREMGenerator(renderer);
  const es = new THREE.Scene(); es.add(makeSky());
  scene.environment = pm.fromScene(es, 0.02).texture;
  scene.environmentIntensity = 0.38;
}
scene.fog = new THREE.Fog(0xd8c9b0, 140, 520);
export const sun = new THREE.DirectionalLight(0xffd6a6, 3.6);
sun.castShadow = true; sun.shadow.mapSize.setScalar(LOW_POWER ? 1024 : 2048);
export const SC = sun.shadow.camera; SC.left = -7; SC.right = 7; SC.top = 7; SC.bottom = -7; SC.near = 1; SC.far = 120;
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x3b5a2a, 0.38));

/** Display state shared by every renderer module. Physics always uses true heights. */
export const RELIEF_DEFAULT = 2;
export const view = { vx: RELIEF_DEFAULT };
/** Visual height of the terrain at (x, z), including the relief exaggeration. */
export const VH = (T: Terrain, x: number, z: number) => T.h(x, z) * view.vx;
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
