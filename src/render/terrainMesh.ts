// Terrain shader (zones, stripes, reading aids, hill-shading) and terrain meshes.
import * as THREE from 'three';
import { R_HOLE } from '../core';
import { VH, scene, sunDir, view } from './engine';
import { TEX } from './textures';
// ---------- terrain shader ----------
export const U = {
  uHole: { value: new THREE.Vector3(0, 0, 1) }, uShape: { value: new THREE.Vector4(10, 10, 0, 0) },
  uHarm: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
  uZone: { value: TEX.noise as THREE.Texture }, uZoneB: { value: new THREE.Vector4(0, 0, 1, 0) },
  uBk: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(999, 999, 1, 1)) }, uBkR: { value: [0, 0, 0, 0] }, uBkN: { value: 0 },
  uDetail: { value: TEX.detail }, uNoise: { value: TEX.noise }, uContour: { value: 0 }, uHeat: { value: 0 }, uStripe: { value: 0.3 }, uVX: { value: view.vx }, uShadeK: { value: 10 }, uTint: { value: 0 }, uGrid: { value: 0 }, uGridO: { value: new THREE.Vector4() }, uSunDir: { value: sunDir.clone() }, uShadeL: { value: new THREE.Vector2(1, 0) },
  // photo textures (photo.ts fills these in; uPhoto switches the shader over once all are loaded)
  uPhoto: { value: 0 }, uProcN: { value: TEX.normal as THREE.Texture },
  uGrassC: { value: TEX.detail as THREE.Texture }, uGrassN: { value: TEX.detail as THREE.Texture }, uGrassM: { value: new THREE.Vector3(1, 1, 1) },
  uRoughC: { value: TEX.detail as THREE.Texture }, uRoughN: { value: TEX.detail as THREE.Texture }, uRoughM: { value: new THREE.Vector3(1, 1, 1) },
  uSandC: { value: TEX.detail as THREE.Texture }, uSandN: { value: TEX.detail as THREE.Texture }, uSandM: { value: new THREE.Vector3(1, 1, 1) },
};
export const FRAG_HEAD = /* glsl */`
varying vec3 vWPos; varying vec3 vWN;
uniform vec3 uHole; uniform vec4 uShape; uniform sampler2D uZone; uniform vec4 uZoneB; uniform vec3 uHarm[3]; uniform vec4 uBk[4]; uniform float uBkR[4]; uniform int uBkN;
uniform sampler2D uDetail; uniform sampler2D uNoise; uniform float uContour; uniform float uHeat; uniform float uStripe; uniform float uVX; uniform float uShadeK; uniform vec3 uSunDir; uniform vec2 uShadeL; uniform float uGrid; uniform vec4 uGridO; uniform float uTint;
uniform float uPhoto; uniform sampler2D uProcN; uniform sampler2D uGrassC; uniform sampler2D uGrassN; uniform vec3 uGrassM; uniform sampler2D uRoughC; uniform sampler2D uRoughN; uniform vec3 uRoughM; uniform sampler2D uSandC; uniform sampler2D uSandN; uniform vec3 uSandM;
// real greens: distance fields in a texture (r = signed distance to the green edge in m, g = bunker q)
vec2 zoneUV(vec2 p){ return (p-uZoneB.xy)/uZoneB.z; }
float greenEdge(vec2 p){ if(uZoneB.w>0.5){ vec2 uv=zoneUV(p), c=clamp(uv,0.0,1.0); return textureLod(uZone,c,0.0).r+length((uv-c)*uZoneB.z); } float c=cos(uShape.z), s=sin(uShape.z); vec2 l=vec2(p.x*c+p.y*s, -p.x*s+p.y*c);
  float th=atan(l.y,l.x); float a=uShape.y*cos(th), b=uShape.x*sin(th); float re=uShape.x*uShape.y/sqrt(a*a+b*b);
  float m=1.0; for(int i=0;i<3;i++) m+=uHarm[i].y*cos(uHarm[i].x*th+uHarm[i].z); return length(l)-re*m; }
float bunkerQ(vec2 p){ if(uZoneB.w>0.5){ vec2 uv=zoneUV(p), c=clamp(uv,0.0,1.0); return uv==c ? textureLod(uZone,c,0.0).g : 99.0; } float q=99.0; for(int i=0;i<4;i++){ if(i>=uBkN) break; vec4 b=uBk[i]; float c=cos(uBkR[i]), s=sin(uBkR[i]); vec2 d=p-b.xy;
  float a=d.x*c+d.y*s, t=-d.x*s+d.y*c; q=min(q,length(vec2(a/b.z,t/b.w))); } return q; }
// Explicit-gradient lookup: safe inside the per-zone branches (implicit derivatives are undefined there).
vec4 tg(sampler2D t, mat2 M, float s, vec2 o, vec2 p, vec2 dx, vec2 dy){ return textureGrad(t, M*p*s+o, M*dx*s, M*dy*s); }
vec3 heatCol(float s){ vec3 c0=vec3(.02,.10,.89), c1=vec3(.01,.70,.13), c2=vec3(1.,.79,.02), c3=vec3(1.,.10,.01), c4=vec3(.70,.01,.17);
  if(s<1.0) return mix(c0,c1,s); if(s<2.0) return mix(c1,c2,s-1.0); if(s<3.0) return mix(c2,c3,s-2.0); return mix(c3,c4,clamp(s-3.0,0.0,1.0)); }
`;
export const MAP_FRAG = /* glsl */`
vec2 wp=vWPos.xz;
float e=greenEdge(wp);
float bq=bunkerQ(wp);
float mac=texture2D(uNoise, wp*0.031).r;
float mac2=texture2D(uNoise, wp*0.13+0.5).r;
vec2 sd=vec2(cos(uStripe),sin(uStripe));
float band=smoothstep(0.46,0.54,abs(fract(dot(wp,sd)/1.12)-0.5)*2.0);
float xband=smoothstep(0.46,0.54,abs(fract(dot(wp,vec2(-sd.y,sd.x))/1.12)-0.5)*2.0);
// zone weights (also used by the normal-map blend below)
float wF=smoothstep(-0.03,0.03,e), wR=smoothstep(0.82,1.05,e), wS=1.0-smoothstep(0.93,0.99,bq);
// detail: photo textures (relative to their mean colour, so the tuned zone colours stay) or the procedural fallback
mat2 r1=mat2(0.8,-0.6,0.6,0.8), I2=mat2(1.0);
vec2 wdx=dFdx(wp), wdy=dFdy(wp);
// Each zone's textures are only sampled where that zone is visible (zones are large, so the branches are coherent).
bool needG=wF<1.0 && wR<1.0 && wS<1.0, needF=wF>0.0 && wR<1.0 && wS<1.0, needR=wR>0.0 && wS<1.0, needS=wS>0.0;
vec3 pG=vec3(1.0), pF=vec3(1.0), pR=vec3(1.0), pS=vec3(1.0);
if(uPhoto>0.5){
  if(needG){ vec3 ga=tg(uGrassC, I2, 2.6, vec2(0.0), wp, wdx, wdy).rgb/uGrassM, gb=tg(uGrassC, r1, 0.61, vec2(0.31), wp, wdx, wdy).rgb/uGrassM;
    pG=mix(vec3(1.0), ga*mix(vec3(1.0),gb,0.45), 0.8); }
  if(needF) pF=tg(uGrassC, r1, 1.15, vec2(0.13), wp, wdx, wdy).rgb/uGrassM;
  if(needR){ vec3 ra=tg(uRoughC, I2, 0.8, vec2(0.0), wp, wdx, wdy).rgb/uRoughM, rb=tg(uRoughC, r1, 0.23, vec2(0.7), wp, wdx, wdy).rgb/uRoughM;
    pR=ra*mix(vec3(1.0),rb,0.5); }
  if(needS) pS=tg(uSandC, I2, 0.55, vec2(0.0), wp, wdx, wdy).rgb/uSandM*mix(vec3(1.0),tg(uSandC, r1, 0.13, vec2(0.4), wp, wdx, wdy).rgb/uSandM,0.4);
} else {
  float det=tg(uDetail, I2, 1.7, vec2(0.0), wp, wdx, wdy).r, det2=tg(uDetail, I2, 0.29, vec2(0.37), wp, wdx, wdy).r;
  pG=vec3(mix(0.88,1.12,det)*mix(0.95,1.05,det2)); pF=vec3(mix(0.78,1.2,det)); pR=vec3(mix(0.62,1.3,det)*mix(0.82,1.12,det2)); pS=vec3(mix(0.9,1.08,det2));
}
vec3 gcol=vec3(0.072,0.205,0.030)*(0.95+0.09*band)*(0.985+0.03*xband);
gcol*=0.82+0.36*mac; gcol*=pG;
gcol*=mix(1.0,0.93,smoothstep(-0.8,-0.65,e));                    // clean-up pass
float fb=step(0.5,fract(e/0.9+0.5));
vec3 fcol=vec3(0.066,0.19,0.026)*(0.86+0.28*mac)*pF*(0.94+0.12*fb);
vec3 rcol=vec3(0.040,0.118,0.016)*(0.72+0.5*mac2)*pR;
vec3 scol=vec3(0.62,0.50,0.31)*(0.88+0.18*mac2)*pS;
vec3 col=mix(gcol,fcol,wF);
col=mix(col,rcol,wR);
float zoneRough=mix(0.97,1.0,smoothstep(-0.03,0.03,e));
col=mix(col,scol,wS);
if(uHole.z>0.5){ float dh=length(wp-uHole.xy); col*=mix(0.45,1.0,smoothstep(${R_HOLE.toFixed(5)},${(R_HOLE + 0.01).toFixed(5)},dh)); }
if(uHeat>0.5 && e<0.05){ float ny=clamp(normalize(vWN).y,0.2,1.0); float s=sqrt(1.0-ny*ny)/ny*100.0/uVX; col=mix(col,heatCol(s)*0.55,0.62); }
if(uContour>0.5 && e<0.9){ float hh=vWPos.y/(0.0254*uVX); float f=abs(fract(hh+0.5)-0.5); float w=fwidth(hh);
  float ln=1.0-smoothstep(0.0,w*1.3,f); float major=1.0-step(0.5,abs(mod(floor(hh+0.5),4.0)));
  col=mix(col,vec3(0.9,0.95,1.0),ln*mix(0.45,0.8,major)); }
{ // hillshade — symmetric light/dark proportional to the TRUE slope facing toward/away from the sun
  vec3 nn=normalize(vWN); vec2 gt=nn.xz/max(nn.y,0.15)/uVX;       // −∇h (true, independent of relief)
  vec2 Lh=uShadeL;                                                  // reading light: fixed relative to the camera (behind-left), so slopes read in every direction, even into the sun
  float t=dot(gt,Lh)*uShadeK;                                        // 1% slope ≈ uShadeK % brightness
  float k=e<0.9?1.0:0.6;
  col*=1.0+clamp(t,-0.45,0.45)*k;
}
if(uTint>0.5 && e<0.9){ // topographic tint: blue below the hole, orange above (±6 in to full colour)
  float relT=clamp((vWPos.y/uVX-uGridO.w)/0.15,-1.0,1.0);
  vec3 tc=relT<0.0?vec3(0.05,0.22,0.75):vec3(0.95,0.42,0.06);
  col=mix(col,tc*0.55,abs(relT)*0.42*smoothstep(0.9,0.0,e));
}
if(uGrid>0.5 && e<0.4){ // draped putting grid aligned to the putt line, tinted by height vs. the hole
  float c=cos(uGridO.z), s=sin(uGridO.z); vec2 d=wp-uGridO.xy; vec2 g=vec2(d.x*c+d.y*s, -d.x*s+d.y*c)/0.6096;
  vec2 f=abs(fract(g+0.5)-0.5)/max(fwidth(g),vec2(1e-4)); float ln=1.0-min(min(f.x,f.y)/1.4,1.0);
  float rel=clamp((vWPos.y/uVX-uGridO.w)/0.1,-1.0,1.0);       // ±4 in relative to the hole
  vec3 gc=rel<0.0?mix(vec3(0.95),vec3(0.25,0.6,1.0),-rel):mix(vec3(0.95),vec3(1.0,0.55,0.15),rel);
  col=mix(col,gc,ln*0.75*smoothstep(0.4,0.0,e));
}
diffuseColor.rgb=col;
`;
// Normal detail: per-zone normal maps sampled in world space. The tangent frame is the world x / −z axes in view
// space (the green is nearly flat), which avoids the derivative-based tangent frame of a regular normal map.
export const NORMAL_FRAG = /* glsl */`
{
  vec2 tp=vec2(wp.x,-wp.y), tdx=vec2(wdx.x,-wdx.y), tdy=vec2(wdy.x,-wdy.y);
  vec3 up=vec3(0.0,0.0,1.0), mapN;
  if(uPhoto>0.5){
    vec3 nG=up, nF=up, nR=up, nS=up;
    if(needG){ nG=tg(uGrassN, I2, 2.6, vec2(0.0), tp, tdx, tdy).xyz*2.0-1.0; nG.xy*=0.35; }
    if(needF){ nF=tg(uGrassN, I2, 1.15, vec2(0.13), tp, tdx, tdy).xyz*2.0-1.0; nF.xy*=0.6; }
    if(needR){ nR=tg(uRoughN, I2, 0.8, vec2(0.0), tp, tdx, tdy).xyz*2.0-1.0; nR.xy*=0.9; }
    if(needS){ nS=tg(uSandN, I2, 0.55, vec2(0.0), tp, tdx, tdy).xyz*2.0-1.0; nS.xy*=0.7; }
    mapN=mix(mix(mix(nG,nF,wF),nR,wR),nS,wS);
  } else { mapN=texture2D(uProcN, tp*1.82).xyz*2.0-1.0; mapN.xy*=0.5; }
  vec3 Tv=normalize(mat3(viewMatrix)*vec3(1.0,0.0,0.0)), Bv=normalize(mat3(viewMatrix)*vec3(0.0,0.0,-1.0));
  normal=normalize(Tv*mapN.x+Bv*mapN.y+normal*mapN.z);
}
`;
export function makeTerrainMaterial(withHole: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0, envMapIntensity: 0.8 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vWPos;\nvarying vec3 vWN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz;\nvWN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = FRAG_HEAD + sh.fragmentShader
      .replace('void main() {', withHole ? `void main() {\nif(uHole.z>0.5 && length(vWPos.xz-uHole.xy)<${R_HOLE.toFixed(6)}) discard;` : 'void main() {')
      .replace('#include <map_fragment>', MAP_FRAG)
      .replace('#include <normal_fragment_maps>', NORMAL_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*zoneRough,0.0,1.0);');
  };
  return m;
}
export const innerMat = makeTerrainMaterial(true), outerMat = makeTerrainMaterial(false); // the cup is always on the inner mesh
export let innerMesh = null, outerMesh = null;

export function buildTerrainMeshes(T) {
  for (const m of [innerMesh, outerMesh]) if (m) { scene.remove(m); m.geometry.dispose(); }
  const R = Math.ceil(T.bound + 14), step = 0.16, seg = Math.round(2 * R / step), dx = 2 * R / seg;
  const g = new THREE.PlaneGeometry(2 * R, 2 * R, seg, seg); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, nrm = g.attributes.normal, n1 = seg + 1;
  const hs = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) { hs[i] = VH(T, pos.getX(i), pos.getZ(i)); pos.setY(i, hs[i]); }
  for (let j = 0; j < n1; j++) for (let i = 0; i < n1; i++) {
    const k = j * n1 + i;
    const hx = (hs[j * n1 + Math.min(i + 1, seg)] - hs[j * n1 + Math.max(i - 1, 0)]) / (dx * (i > 0 && i < seg ? 2 : 1));
    const hz = (hs[Math.min(j + 1, seg) * n1 + i] - hs[Math.max(j - 1, 0) * n1 + i]) / (dx * (j > 0 && j < seg ? 2 : 1));
    const l = Math.hypot(hx, 1, hz); nrm.setXYZ(k, -hx / l, 1 / l, -hz / l);
  }
  g.computeBoundingSphere();
  innerMesh = new THREE.Mesh(g, innerMat); innerMesh.receiveShadow = true; scene.add(innerMesh);

  const OR = 700, oseg = 175, og = new THREE.PlaneGeometry(2 * OR, 2 * OR, oseg, oseg); og.rotateX(-Math.PI / 2);
  const op = og.attributes.position;
  for (let i = 0; i < op.count; i++) {
    const x = op.getX(i), z = op.getZ(i), inside = Math.abs(x) < R - 6 && Math.abs(z) < R - 6;
    op.setY(i, inside ? VH(T, x, z) - 3 : VH(T, x, z) - 0.03);
  }
  og.computeVertexNormals();
  { // drop the quads that sit entirely under the inner mesh: they were shaded and then hidden every frame
    const idx = og.index.array, keep = [], inside = (v: number) => Math.abs(op.getX(v)) < R - 6 && Math.abs(op.getZ(v)) < R - 6;
    for (let q = 0; q < idx.length; q += 6) {
      const tri = [idx[q], idx[q + 1], idx[q + 2], idx[q + 3], idx[q + 4], idx[q + 5]];
      if (!tri.every(inside)) keep.push(...tri);
    }
    og.setIndex(keep);
  }
  outerMesh = new THREE.Mesh(og, outerMat); outerMesh.receiveShadow = true; scene.add(outerMesh);

  // shader uniforms
  const sh = T.def.shape;
  U.uShape.value.set(sh.rx, sh.rz, sh.rot, 0);
  for (let i = 0; i < 3; i++) { const q = sh.harm[i] || [1, 0, 0]; U.uHarm.value[i].set(q[0], q[1], q[2]); }
  U.uBkN.value = Math.min(4, T.bunkers.length);
  for (let i = 0; i < 4; i++) { const b = T.bunkers[i]; if (b) { U.uBk.value[i].set(b.x, b.z, b.rl, b.rw); U.uBkR.value[i] = b.rot; } }
  U.uStripe.value = T.def.stripe || 0;
  if (U.uZone.value !== TEX.noise) U.uZone.value.dispose();
  const Z = T.zoneGrid;
  if (Z) { // half floats filter linearly everywhere WebGL2 runs
    const d = new Uint16Array(Z.n * Z.n * 4);
    for (let k = 0; k < Z.n * Z.n; k++) { d[k * 4] = THREE.DataUtils.toHalfFloat(Z.edge[k]); d[k * 4 + 1] = THREE.DataUtils.toHalfFloat(Math.min(Z.bq[k], 60)); }
    const tex = new THREE.DataTexture(d, Z.n, Z.n, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
    const st = Z.size / (Z.n - 1); // texel centres sit on the grid points
    U.uZone.value = tex; U.uZoneB.value.set(Z.x0 - st / 2, Z.x0 - st / 2, Z.n * st, 1);
  } else { U.uZone.value = TEX.noise; U.uZoneB.value.set(0, 0, 1, 0); }
}
export const hasTerrainMesh = () => !!innerMesh;
