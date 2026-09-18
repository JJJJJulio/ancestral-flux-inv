import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import JamaCoaqueFigureModel from './components/JamaCoaqueFigureModel.jsx'
import {
  grammarStateToSdfInput,
  sdfParamsToShaderControls,
  translate2DGrammarToSdfParams,
} from './lib/sdf-grammar.js'
import { corpusTo3DProfile } from './lib/corpus-to-3d-profile.js'
import { morphologyToFamilyParams, FAMILY_INDEX, FORMAL_FAMILY_INDEX } from './lib/corpus-to-morphology.js'
import { getPieceGeometry } from './lib/corpus-piece-geometry.js'
import { getCorpus3DModel, getModeledCorpusEntries } from './lib/corpus-3d-models.js'

const RENDER_PIXEL_RATIO = 0.85

// ─── Shaders (unchanged) ─────────────────────────────────────────────────────
const vertexShader = `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const fragmentShader = `
precision highp float;

varying vec2 vUv;

uniform vec2 uResolution;
uniform float uTime;
uniform float uN;
uniform float uM;
uniform float uTaper;
uniform float uTwist;
uniform float uBend;
uniform float uCavityY;
uniform float uCavityRadius;
uniform float uBlend;
uniform float uRotX;
uniform float uRotY;
uniform float uZoom;
uniform float uBaseRadius;
uniform float uBodyRadius;
uniform float uNeckRadius;
uniform float uHeadRadius;
uniform float uNeckY;
uniform float uHeadY;
uniform float uFlatness;
uniform float uFamilyType;
uniform float uReliefGradient;
uniform float uModuleCount;
uniform float uModuleScale;
uniform float uGrooveDepth;

// ── Material uniforms ─────────────────────────────────────────────────────────
uniform vec3  uMatBaseColor;
uniform vec3  uMatDeepColor;
uniform vec3  uMatHotColor;
uniform float uMatRoughness;
uniform float uMatGrain;
uniform float uMatPorosity;
uniform float uMatPatina;
uniform float uMatCavityDirt;
uniform float uMatEdgeWear;
uniform float uMatRelief;
uniform float uMatScratches;
uniform float uMatColorVar;
uniform float uMatSheen;
uniform float uMatSssStr;
uniform vec3  uMatSssColor;

const float MAX_DISTANCE = 10.0;
const float EPSILON = 0.0008;
const int MAX_STEPS = 160;

// ── Tunable material constants ────────────────────────────────────────────────
const float BUMP_STRENGTH  = 0.20;   // reduced: grain-scale normal tilt ~28° avg (was ~54° at 0.30)
const float ROUGHNESS_BASE = 0.84;   // drier ceramic baseline
const float TEXTURE_SCALE  = 4.0;    // larger grain, less cloudy
const float MICRO_SCALE    = 12.0;
const float PORE_SCALE     = 17.0;
const float AO_STRENGTH    = 0.70;   // stronger junction/cavity shadow
const float NORMAL_EPS     = 0.003;

// ── Helpers ───────────────────────────────────────────────────────────────────
float saturate(float v) { return clamp(v, 0.0, 1.0); }
float smooth01(float e0, float e1, float x) { return smoothstep(e0, e1, x); }
mat2 rot2(float a) { float s=sin(a),c=cos(a); return mat2(c,-s,s,c); }
mat3 rotX(float a) { float s=sin(a),c=cos(a); return mat3(1,0,0,0,c,-s,0,s,c); }
mat3 rotY(float a) { float s=sin(a),c=cos(a); return mat3(c,0,s,0,1,0,-s,0,c); }
float smax(float a,float b,float k) {
  float h=saturate(0.5-0.5*(b-a)/k); return mix(b,a,h)+k*h*(1.0-h);
}
float smin(float a,float b,float k){float h=saturate(0.5+0.5*(b-a)/k);return mix(b,a,h)-k*h*(1.0-h);}

// ── Value noise + FBM ─────────────────────────────────────────────────────────
float hash(float n) { return fract(sin(n)*43758.5453); }
float valueNoise(vec3 p) {
  vec3 i=floor(p); vec3 f=fract(p);
  f=f*f*(3.0-2.0*f);
  float n=i.x+i.y*157.0+i.z*113.0;
  return mix(
    mix(mix(hash(n),    hash(n+1.0),  f.x), mix(hash(n+157.0),hash(n+158.0),f.x), f.y),
    mix(mix(hash(n+113.0),hash(n+114.0),f.x), mix(hash(n+270.0),hash(n+271.0),f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  float v=0.0, a=0.5;
  for(int i=0;i<3;i++){v+=a*valueNoise(p); p=p*2.2+vec3(1.7,9.2,3.4); a*=0.5;}
  return v;
}
// Anisotropic FBM — y-axis squished 55%: horizontal grain character
float fbmAniso(vec3 p) {
  return fbm(vec3(p.x, p.y*0.55, p.z));
}
// Ceramic surface character — diagonal/spiral hand-building marks
// Uses normalize(p.xz) instead of atan() to avoid the ±π seam on the vessel back.
// cos/sin of the angular coord are smooth and continuous everywhere.
float ceramicMarks(vec3 p) {
  vec2  axz  = normalize(p.xz+vec2(0.001));   // (cos θ, sin θ) — no atan seam
  float warpA=fbm(p*vec3(2.0,0.28,2.0))*9.0;
  // broad: dot products give smooth angular phase in [-0.8, 0.8]
  float broad=sin(p.y*3.2+(axz.x*0.58+axz.y*0.40)+warpA)*0.5+0.5;
  float warpB=fbm(p*vec3(4.0,0.22,4.0))*5.5;
  float fine =sin(p.y*11.0+(axz.x*1.02-axz.y*0.74)+warpB)*0.5+0.5;
  return broad*0.50+fine*0.50;
}
// 4-octave FBM — finer ceramic grain than the 3-octave base fbm
float fbm4(vec3 p){
  float v=0.0,a=0.50;
  for(int i=0;i<4;i++){v+=a*valueNoise(p);p=p*2.1+vec3(1.7,9.2,3.4);a*=0.47;}
  return v;
}
// Triplanar projection — stains wrap around the volume instead of projecting flat
// Each face samples a distinct 2D slice; w driven by abs(normal) for smooth blending.
float triplanar(vec3 p,float scale,vec3 n){
  vec3 w=abs(n); w=w*w*w; w/=(w.x+w.y+w.z+0.001);
  return fbm(vec3(p.y,p.z,p.x)*scale)*w.x
        +fbm(vec3(p.x,p.z,p.y)*scale)*w.y
        +fbm(vec3(p.x,p.y,p.z)*scale)*w.z;
}

// ── SDF ───────────────────────────────────────────────────────────────────────
float profileByY(float y) {
  float r=mix(uBaseRadius,uBodyRadius,smoothstep(-0.50,-0.26,y));
  r=mix(r,uNeckRadius,smoothstep(-uNeckY,uNeckY,y));
  return mix(r,uHeadRadius,smoothstep(uHeadY,uHeadY+0.32,y));
}
vec3 deform(vec3 p) {
  float mEff=(uFamilyType>=1.5&&uFamilyType<2.5)?max(uM,1.80):uM;
  p.y*=1.8/max(mEff,0.01);
  float t=saturate((p.y+1.28)/2.72);
  float base=1.0-smooth01(0.05,0.34,t);
  // Forma XZ: neutral at corpus baseline n=2.5, gentle ±15% across full range
  p.xz*=1.0+(2.5-uN)*0.09;
  p.xz*=1.0+uTaper*0.35;
  p.xz=rot2(uTwist*0.58*smooth01(0.08,1.0,t))*p.xz;
  p.x+=uBend*t*(1.0-t)*1.80;
  p.x+=0.12*smooth01(0.40,0.95,t)-0.06*base;
  p.z+=0.08*sin(t*3.14159265)*smooth01(0.18,0.82,t);
  return p;
}
float superellipsoid(vec3 p) {
  float pr=profileByY(p.y);
  vec3 r=vec3(0.72*pr,1.34,0.58*pr);
  return (pow(pow(abs(p.x/r.x),uN)+pow(abs(p.z/r.z),uN),uM/uN)+pow(abs(p.y/r.y),uM)-1.0)*0.5;
}
float sphereSdf(vec3 p,vec3 c,float radius){return length(p-c)-radius;}
float ellipsoidSdf(vec3 p,vec3 c,vec3 r){vec3 q=(p-c)/r;return(length(q)-1.0)*min(min(r.x,r.y),r.z);}

// ── Organic domain warp (SDF hot-path — zero valueNoise, pure trig) ───────────
// Called every raymarch step: MUST be cheap. Uses sin/cos only.
// Creates crown ondulation + height-varying lateral asymmetry.
vec3 organicWarp(vec3 p){
  float ht=smoothstep(-1.10,-0.55,p.y)*smoothstep(1.05,0.22,p.y);
  // Height-varying multi-frequency lateral displacement (no noise — trig only)
  float nx=sin(p.y*2.73+0.81)*0.040*ht+cos(p.y*1.61+2.14)*0.022*ht;
  float nz=cos(p.y*3.17+1.29)*0.032*ht+sin(p.y*2.05+0.47)*0.018*ht;
  // Corona: 3-lobe angular ondulation — breaks the perfect circular edge
  float crown=smoothstep(0.24,0.52,p.y);
  float ang=atan(p.z,p.x);
  // Fade crown displacement near y-axis: prevents Jacobian blow-up when |p.xz|→0
  float axFade=smoothstep(0.0,0.25,length(p.xz));
  nx+=sin(ang*3.0+0.7)*0.016*crown*axFade;
  nz+=cos(ang*3.0+1.4)*0.016*crown*axFade;
  // Uneven rim — handmade lip irregularity, Y-offset only at crown
  float yWobble=sin(ang*3.0+1.5)*0.010*crown*axFade+cos(ang*2.0+0.8)*0.006*crown*axFade;
  return p+vec3(nx,yWobble,nz);
}

// ── Groove bump (fragment only — called once per hit pixel, not per step) ──────
// Two decoration registers, both geometric (Jama-Coaque incised motif):
//   Body: 3 horizontal bands + 10-fold chevron weave
//   Crown: 2 accent rings + 12-fold angular notch register
float grooveBump(vec3 p){
  // Untwist angular coordinate so groove patterns conform to the deformed body surface
  float tDef=saturate((p.y+1.28)/2.72);
  float tAng=uTwist*0.58*smoothstep(0.08,1.0,tDef);
  vec2 pxzDe=rot2(-tAng)*p.xz;
  float ang=atan(pxzDe.y,pxzDe.x);
  float u=fract(ang/6.2832+0.5);
  float cA=cos(ang);
  float result=0.0;
  // depthVar and yWobb removed: angular fbm variation caused asymmetric worm artifact
  float depthVar=1.0;
  float yWobb=0.0;

  // ── Collar rings — carved at head/neck junction ─────────────────────────────
  float maskC=smoothstep(0.22,0.30,p.y)*smoothstep(0.46,0.38,p.y);
  if(maskC>0.01){
    float cr1=1.0-smoothstep(0.0,0.015,abs(p.y-0.27+yWobb));
    float cr2=1.0-smoothstep(0.0,0.015,abs(p.y-0.35+yWobb));
    float cr3=1.0-smoothstep(0.0,0.015,abs(p.y-0.43+yWobb));
    result=max(result,max(cr1,max(cr2,cr3))*0.92*maskC);
  }

  // ── Body band zone ───────────────────────────────────────────────────────────
  float maskB=smoothstep(-0.68,-0.52,p.y)*smoothstep(0.04,-0.08,p.y);
  if(maskB>0.01){
    float yw=p.y+yWobb;
    float bW=0.018;
    float h1=1.0-smoothstep(0.0,bW,abs(yw+0.50));
    float h2=1.0-smoothstep(0.0,bW,abs(yw+0.28));
    float h3=1.0-smoothstep(0.0,bW,abs(yw+0.06));
    float hB=max(h1,max(h2,h3));
    // fract(u*10) is seam-safe: u*10 jumps by integer 10 at ±π, fract(x+10)=fract(x)
    float cv1=fract(u*10.0+p.y*3.0);
    float cv2=fract(u*10.0-p.y*3.0);
    float chev=max(1.0-smoothstep(0.0,0.13,abs(cv1-0.5)*2.0),
                   1.0-smoothstep(0.0,0.13,abs(cv2-0.5)*2.0));
    result=(hB*0.94+chev*(1.0-hB)*0.74)*maskB*depthVar;
  }

  // ── Crown accent zone ────────────────────────────────────────────────────────
  float maskH=smoothstep(0.50,0.60,p.y)*smoothstep(0.86,0.76,p.y);
  if(maskH>0.01){
    float hr1=1.0-smoothstep(0.0,0.015,abs(p.y-0.60+yWobb));
    float hr2=1.0-smoothstep(0.0,0.015,abs(p.y-0.74+yWobb));
    // fract(u*12) is seam-safe: jump of 12 at seam, fract(x+12)=fract(x)
    float notch=fract(u*12.0);
    float notchG=1.0-smoothstep(0.0,0.10,abs(notch-0.5)*2.0);
    result=max(result,(max(hr1,hr2)*0.84+notchG*0.44)*maskH*depthVar);
  }

  // Height gradient: corona max, base min (uReliefGradient=0 → uniform)
  float yNorm=saturate((p.y+1.17)/2.61);
  result*=mix(1.0,yNorm,uReliefGradient);
  return saturate(result);
}

// ── Appendage helpers ─────────────────────────────────────────────────────────
// appE: smooth gate 0→1 as uModuleScale rises above 0.01
// Lowered threshold so corpus pieces with moduleScale≥0.07 get full appendages.
// When disabled (appE=0): mix(1e6, sdf, 0) = 1e6 → smin leaves body unchanged
float appGate(){ return smoothstep(0.01,0.07,uModuleScale); }
// Shorthand: bilateral min — returns closer of symmetric left/right appendages
float bilateral(vec3 p,vec3 posR,vec3 semiAxes){
  float L=ellipsoidSdf(p, posR,semiAxes);
  float R=ellipsoidSdf(p,vec3(-posR.x,posR.y,posR.z),semiAxes);
  return min(L,R);
}

// ── Real groove rings — SDF displacement at all decoration heights ────────────
// Positive offset → surface retreats inward → carved ring visible on silhouette.
// Three zones: body bands (primary), collar rings (shoulder), crown accents (neck).
float grooveSdfTerm(vec3 q){
  if(uGrooveDepth<0.001) return 0.0;
  if(uFamilyType<0.5) return 0.0;
  if(uFamilyType>=2.5) return 0.0;
  float result=0.0;
  // Body bands — wider SDF envelope provides compound slope+bump-detail carving
  float maskB=smoothstep(-0.70,-0.52,q.y)*smoothstep(0.06,-0.10,q.y);
  // Body bands: width 0.096 → SDF gradient max = 1.5*gD/0.096 ≤ 1 for gD≤uGrooveDepth*0.064
  float h1=1.0-smoothstep(0.0,0.096,abs(q.y+0.50));
  float h2=1.0-smoothstep(0.0,0.096,abs(q.y+0.28));
  float h3=1.0-smoothstep(0.0,0.096,abs(q.y+0.06));
  result=max(result,max(h1,max(h2,h3))*maskB);
  // Collar rings — wider smoothstep keeps SDF Euclidean
  float maskC=smoothstep(0.20,0.28,q.y)*smoothstep(0.48,0.40,q.y);
  float cr1=1.0-smoothstep(0.0,0.060,abs(q.y-0.27));
  float cr2=1.0-smoothstep(0.0,0.060,abs(q.y-0.35));
  float cr3=1.0-smoothstep(0.0,0.060,abs(q.y-0.43));
  result=max(result,max(cr1,max(cr2,cr3))*maskC*0.56);
  // Crown accent rings
  float maskH=smoothstep(0.48,0.56,q.y)*smoothstep(0.86,0.78,q.y);
  float hr1=1.0-smoothstep(0.0,0.048,abs(q.y-0.60));
  float hr2=1.0-smoothstep(0.0,0.048,abs(q.y-0.74));
  result=max(result,max(hr1,hr2)*maskH*0.44);
  return result*uGrooveDepth;
}

// ── 4 corpus primitives — fully parameterised via existing uniforms ────────────
// Semantic mapping per family:
//   MÁSCARA  uFlatness=plate depth · uBodyRadius=upper width · uBaseRadius=lower width
//            uHeadRadius=height scale · uNeckRadius=eye-slit width
//   VASIJA   uBodyRadius=belly · uNeckRadius=neck opening · uBlend=wall thickness
//            uBaseRadius=foot · uHeadRadius=rim scale
//   FIGURA   uHeadRadius=head scale · uBodyRadius=torso · uBaseRadius=base
//            uNeckRadius=neck-blend k
//   MÓDULOS  uN=band count · uBodyRadius=max radius · uBaseRadius=min radius
//            uNeckRadius=band half-height

// ─── MÁSCARA ─────────────────────────────────────────────────────────────────
// Flat frontal plate: upper face + lower jaw + brow ridge + nose + chin.
// Eye slits and mouth are carved out. Bilateral orejeras if uModuleScale > 0.
float sdfMaskFrontality(vec3 p){
  float dz=max(uFlatness*0.22,0.06);

  // Face plate — two overlapping ellipsoids give trapezoidal silhouette
  float upper=ellipsoidSdf(p,vec3(0.0, 0.28,0.0),vec3(uBodyRadius,uHeadRadius*0.72,dz));
  float lower=ellipsoidSdf(p,vec3(0.0,-0.28,0.0),vec3(uBaseRadius,uHeadRadius*0.65,dz*0.90));
  float plate=smin(upper,lower,0.18);

  // Brow ridge — dominant horizontal shelf across forehead
  float brow=ellipsoidSdf(p,vec3(0.0,uHeadRadius*0.30,dz*0.82),
    vec3(uBodyRadius*0.80,0.11,0.09));
  plate=smin(plate,brow,0.07);

  // Nose — central columnar protrusion
  float nose=ellipsoidSdf(p,vec3(0.0,-0.02,dz+0.02),
    vec3(0.08,uHeadRadius*0.27,0.07));
  plate=smin(plate,nose,0.05);

  // Chin — lower facial mass
  float chin=ellipsoidSdf(p,vec3(0.0,-uHeadRadius*0.50,dz*0.84),
    vec3(0.13,0.10,0.07));
  plate=smin(plate,chin,0.04);

  // Eye cavities — carved elliptical slits
  float slitW=max(uNeckRadius*1.4,0.05);
  float eyeL=ellipsoidSdf(p,vec3( 0.29,uHeadRadius*0.22,dz*0.88),vec3(slitW,0.068,dz*0.52));
  float eyeR=ellipsoidSdf(p,vec3(-0.29,uHeadRadius*0.22,dz*0.88),vec3(slitW,0.068,dz*0.52));
  plate=smax(plate,-min(eyeL,eyeR),0.04);

  // Mouth opening — horizontal slit below nose
  float mW=max(uNeckRadius*1.3,0.07);
  float mouth=ellipsoidSdf(p,vec3(0.0,-uHeadRadius*0.27,dz*0.88),vec3(mW,0.052,dz*0.50));
  plate=smax(plate,-mouth,0.03);

  // Orejeras — bilateral ear discs: Jama-Coaque signature form
  float ae=appGate();
  float discRad=max(uModuleScale*0.24,0.001);
  float discX=uBodyRadius+discRad*0.50;
  float orejeras=bilateral(p,vec3(discX,0.10,0.0),vec3(discRad*0.22,discRad,discRad*0.30));
  plate=smin(plate,mix(1e6,orejeras,ae),0.06);

  return plate;
}

// ─── VASIJA ─────────────────────────────────────────────────────────────────
// Belly → neck constriction → rim ring → foot ring.
// Interior hollowed to show ceramic shell. Optional lateral handles.
float sdfCeremonialVessel(vec3 p){
  float zF=mix(0.62,1.0,uFlatness);

  // Belly — dominant rounded mass
  float belly=ellipsoidSdf(p,vec3(0.0,-0.20,0.0),
    vec3(uBodyRadius,uBodyRadius*1.02,uBodyRadius*0.90*zF));

  // Neck — short narrow ellipsoid: clear constriction between belly and rim
  float neckR=max(uNeckRadius,0.10);
  float neck=ellipsoidSdf(p,vec3(0.0,0.52,0.0),vec3(neckR,0.18,neckR*zF));

  // Rim ring — torus-like disc at the mouth
  vec2 rimQ=vec2(length(p.xz)-max(neckR*1.20,0.12),p.y-0.78);
  float rim=length(rimQ)-0.068;

  // Foot ring — grounded base disc
  float footY=-uBodyRadius*0.98-0.06;
  vec2 footQ=vec2(length(p.xz)-uBaseRadius*0.64,p.y-footY);
  float foot=length(footQ)-0.090;

  // Outer form
  float outer=smin(belly,neck,0.20);
  outer=smin(outer,rim,0.07);
  outer=smin(outer,foot,0.09);

  // Hollow interior — ceramic shell
  float wallT=max(uBlend*0.28,0.09);
  float inner=ellipsoidSdf(p,vec3(0.0,0.10,0.0),
    vec3(uBodyRadius-wallT,uBodyRadius*0.88,max(uBodyRadius-wallT,0.10)*0.86*zF));
  float shell=smax(outer,-inner,0.02);
  float openShell=max(shell,p.y-0.78); // open at rim level

  // Handles — lateral lug appendages at belly equator
  float ae=appGate();
  float hRad=max(uModuleScale*0.18,0.001);
  float hX=uBodyRadius+hRad*0.65;
  float handles=bilateral(p,vec3(hX,-0.08,0.0),vec3(hRad*0.50,hRad*2.0,hRad*0.50*zF));
  openShell=smin(openShell,mix(1e6,handles,ae),0.06);

  return openShell;
}

// ─── FIGURA ─────────────────────────────────────────────────────────────────
// Frontal anthropomorphic ceramic body derived from Jama-Coaque corpus logic.
//
// STRUCTURAL PRINCIPLE:
//   The figure is ONE continuous volume, not a stack of modules.
//   Lower register (seat + hip mass) flows directly into the torso via a
//   large smin k=0.22, eliminating the visual hip gap that caused the stacked
//   reading. Arms are merged into the bare torso BEFORE collar or neck are
//   added, so they emerge from the torso silhouette cleanly rather than from
//   a collar-augmented shape.
//
// Body plan (bottom→top):
//   seat pedestal → hip mass → torso+arms unit → collar disc → neck → head → tocado
//
float sdfAnthropomorphicAxis(vec3 p){
  float zF=mix(0.62,1.0,uFlatness);

  // ── LOWER REGISTER: seat + hip mass ──────────────────────────────────────
  // Two volumes with a LARGE smin k=0.20 so they read as one continuous
  // lower body, not a detached base with lumps on top.
  //
  // Seat: flat-bottomed rounded-box revolution — stable ceramic pedestal
  float bsH=uBaseRadius*0.22;
  vec2 bsQ=vec2(length(p.xz)-uBaseRadius,abs(p.y+0.74)-bsH);
  float seat=length(max(bsQ,0.0))+min(max(bsQ.x,bsQ.y),0.0)-0.058;
  // Hip mass: wide ellipsoid — the seated body below the waist
  // Positioned so its top (Y≈0) overlaps the torso bottom — no visible gap
  float hipR=uBodyRadius*0.82;
  float hipMass=ellipsoidSdf(p,vec3(0.0,-0.28,0.0),
    vec3(hipR,hipR*0.70,hipR*0.80*zF));
  // Large k: seat and hip mass merge into one continuous lower volume
  float lower=smin(seat,hipMass,0.20);

  // ── TORSO ─────────────────────────────────────────────────────────────────
  float torsoR=uBodyRadius*0.64;
  float torso=ellipsoidSdf(p,vec3(0.0,0.18,0.0),
    vec3(torsoR,torsoR*0.82,torsoR*0.80*zF));

  // ── ARMS — horizontal members from shoulder level ────────────────────────
  // CORPUS FINDING: Jama-Coaque arms are never vertical columns. The long axis
  // is X (lateral). Each arm emerges from the shoulder (top of torso) and
  // projects outward, creating the T-silhouette and negative space that makes
  // the body read as human rather than as a totem.
  //
  // Axis change:  BEFORE vec3(armW, armH=3.4×armW, ...)  → vertical column
  //               AFTER  vec3(armLen, armThick, ...)      → horizontal member
  //
  // armCtrX places the arm center so its inner edge (armCtrX−armLen) sits
  // inside the torso shoulder — the smin blend reads as a natural joint.
  // The outer tip (armCtrX+armLen) extends well past the torso, producing a
  // figure 2.3× wider at shoulder level than at the torso center.
  float armThick=max(uBodyRadius*0.14,0.050);  // arm cross-section in Y and Z
  float armLen=torsoR*0.88;                    // horizontal reach in X
  float armCtrX=torsoR+armLen*0.50;            // center: root inside, tip outside
  float armCtrY=0.30;                          // shoulder height = top of torso
  float arms=bilateral(p,vec3(armCtrX,armCtrY,0.0),
    vec3(armLen,armThick,armThick*0.78*zF));

  // ── TORSO-ARM UNIT ──────────────────────────────────────────────────────────
  // k=0.10: smooth shoulder joint — arm root blends into torso shoulder zone
  float bodyCore=smin(torso,arms,0.10);

  // ── COLLAR / PECTORAL DISC ────────────────────────────────────────────────
  // Added AFTER arms so collar reads as ornament over an already-armed torso.
  // Sits above the arm center, below the neck — reads as ceremonial pectoral.
  float colR=torsoR*1.18;
  float collar=ellipsoidSdf(p,vec3(0.0,0.40,0.0),
    vec3(colR,0.050,colR*0.56*zF));
  bodyCore=smin(bodyCore,collar,0.066);

  // ── LOWER BODY INTO CORE: large k eliminates waist gap ───────────────────
  // k=0.22 so the hip mass flows directly into the torso — no visible hip joint.
  // The figure reads as one ceramic body from seat to collar.
  float body=smin(lower,bodyCore,0.22);

  // ── NECK ──────────────────────────────────────────────────────────────────
  // The ONLY visible constriction in the silhouette — gives the figure its
  // anthropomorphic reading without adding joints lower in the body.
  float neckR=max(uNeckRadius*0.44,0.055);
  float neck=ellipsoidSdf(p,vec3(0.0,0.60,0.0),
    vec3(neckR,0.12,neckR*zF));
  body=smin(body,neck,0.046);

  // ── HEAD ──────────────────────────────────────────────────────────────────
  float headSz=uHeadRadius*0.29;
  float head=ellipsoidSdf(p,vec3(0.0,0.82,0.0),
    vec3(headSz,headSz*1.10,headSz*0.88*zF));
  body=smin(body,head,0.060);

  // ── TOCADO BRIM — ceremonial headdress ───────────────────────────────────
  float tocR=headSz*1.54+uHeadRadius*0.024;
  float tocY=0.82+headSz*0.78;
  float tocado=ellipsoidSdf(p,vec3(0.0,tocY,0.0),
    vec3(tocR,0.048,tocR*0.66*zF));
  body=smin(body,tocado,0.040);

  // ── FACIAL GRAMMAR — brow · nose · eyes · mouth ──────────────────────────
  // All features are expressed in headSz-relative coordinates so they scale
  // with uHeadRadius. nFwd is the approximate head front surface depth (Z+).
  // Additive features use smin; carved features use smax with negated SDF.
  float nFwd=headSz*0.88*zF;

  // Brow ridge — wide horizontal shelf, center placed exactly at nFwd so it
  // protrudes ~0.026 beyond the face plane and casts shadow over the eyes
  float brow=ellipsoidSdf(p,vec3(0.0,0.82+headSz*0.19,nFwd),
    vec3(headSz*0.60,headSz*0.038,headSz*0.060));
  body=smin(body,brow,0.020);

  // Nose — columnar projection between eyes and mouth
  float nose=ellipsoidSdf(p,vec3(0.0,0.80,nFwd*0.88),
    vec3(headSz*0.14,headSz*0.19,headSz*0.28));
  body=smin(body,nose,0.026);

  // Almond eye sockets — bilateral, X:Y aspect 2.3:1
  // Socket center at nFwd*0.86 (inside face surface) → depression depth ≈0.061
  // smax with negated ellipsoid carves the socket into the head volume
  float eyeX=headSz*0.30;
  float eyeY=0.82+headSz*0.13;
  float eyeL=ellipsoidSdf(p,vec3(-eyeX,eyeY,nFwd*0.86),
    vec3(headSz*0.155,headSz*0.068,headSz*0.094));
  float eyeR=ellipsoidSdf(p,vec3(+eyeX,eyeY,nFwd*0.86),
    vec3(headSz*0.155,headSz*0.068,headSz*0.094));
  body=smax(body,-min(eyeL,eyeR),0.012);

  // Mouth — small horizontal slot below nose, depth ≈0.051
  // Hieratic, contained: not a smile, not a grimace
  float mthY=0.82-headSz*0.22;
  float mouth=ellipsoidSdf(p,vec3(0.0,mthY,nFwd*0.92),
    vec3(headSz*0.115,headSz*0.044,headSz*0.088));
  body=smax(body,-mouth,0.010);

  // ── OREJERAS ──────────────────────────────────────────────────────────────
  float ae=appGate();
  float earRad=max(uModuleScale*0.20,0.001);
  float earX=headSz+earRad*0.52;
  float ears=bilateral(p,vec3(earX,0.82,0.0),
    vec3(earRad*0.58,earRad,earRad*0.22*zF));
  body=smin(body,mix(1e6,ears,ae),0.042);

  // ── SHOULDER ORNAMENTS (moduleCount >= 3) ─────────────────────────────────
  float n3=step(2.5,uModuleCount);
  float shRad=max(uModuleScale*0.22,0.001);
  float shX=torsoR+shRad*0.46;
  float shoulders=bilateral(p,vec3(shX,0.36,0.0),
    vec3(shRad*0.48,shRad*0.86,shRad*0.46*zF));
  body=smin(body,mix(1e6,shoulders,ae*n3),0.058);

  return body;
}

float sdfModularPatternVolume(vec3 p){
  // ── Continuous ceramic body — profile-varying rounded cylinder ─────────────
  // Wider at mid-body, tapers toward top and base: single thrown mass, not assembled discs.
  float bodyT=1.0-saturate(abs(p.y)/0.83);
  float bodyR=mix(uBaseRadius*0.60,uBodyRadius,bodyT*bodyT);
  vec2 bQ=vec2(length(p.xz)-bodyR,abs(p.y)-0.80);
  float body=length(max(bQ,0.0))+min(max(bQ.x,bQ.y),0.0)-0.055;

  // ── Carved horizontal groove incisions — zone separations ─────────────────
  // uN zones → uN-1 groove lines. uNeckRadius drives groove width+depth.
  // uGrooveDepth additionally deepens the incisions (shared slider semantics).
  float n=max(floor(uN+0.5),2.0);
  float gW=max(uNeckRadius*0.52,0.025);
  float gD=mix(0.014,0.068,saturate(uNeckRadius/0.20))+uGrooveDepth*0.25;
  // Widen smoothstep so SDF gradient ≤ 1 (Euclidean): need gWide ≥ gD*1.5
  float gWide=max(gW,gD*1.6);
  for(int i=0;i<7;i++){
    if(float(i)>=n-1.0) break;
    float t=(float(i)+1.0)/n;
    float yi=mix(-0.75,0.75,t);
    body+=(1.0-smoothstep(0.0,gWide,abs(p.y-yi)))*gD;
  }

  // ── Zone convexity — each ceramic band bulges gently outward ─────────────
  // Creates the hand-formed rounded lobe quality of Jama-Coaque belt zones.
  for(int i=0;i<8;i++){
    if(float(i)>=n) break;
    float yc=mix(-0.75,0.75,(float(i)+0.5)/n);
    body-=(1.0-smoothstep(0.0,0.52/max(n,1.0),abs(p.y-yc)))*0.009;
  }

  // ── Base pedestal — wider stable foot ─────────────────────────────────────
  vec2 pedQ=vec2(length(p.xz)-uBaseRadius*0.76,p.y+0.86);
  body=smin(body,length(max(pedQ,0.0))+min(max(pedQ.x,pedQ.y),0.0)-0.05,0.09);

  return body;
}

float sdf(vec3 p){
  vec3 q=deform(p);
  float d;
  if(uFamilyType<0.5) d=sdfMaskFrontality(q);
  else if(uFamilyType<1.5) d=sdfCeremonialVessel(q);
  else if(uFamilyType<2.5) d=sdfAnthropomorphicAxis(q);
  else d=sdfModularPatternVolume(q);
  // Groove rings: adds positive offset (already gated inside grooveSdfTerm for non-mask)
  d+=grooveSdfTerm(q);
  // Cavities: mask skipped (eye slits in sdfMaskFrontality are sufficient)
  // cx/cz scale with bodyRadius so cavity always sits inside the body surface
  float isMask   = step(uFamilyType,0.5);
  float isVessel = (1.0-isMask)*step(uFamilyType,1.5);
  float cx   = (1.0-isMask)*uBodyRadius*0.52;
  float cz   = (1.0-isMask)*uBodyRadius*0.44;
  float by1  = isVessel*(-0.10) + (1.0-isMask-isVessel)*0.10;
  float by2  = isVessel*(-0.46) + (1.0-isMask-isVessel)*(-0.25);
  vec3 c1=vec3( cx, by1+uCavityY*0.22, cz);
  vec3 c2=vec3(-cx, by2-uCavityY*0.12, cz*0.88);
  // Cap cavity radius so it can't punch through the surface for small bodies
  float cavR=(1.0-isMask)*min(uCavityRadius,uBodyRadius*0.38)+0.001;
  d=smax(d,-ellipsoidSdf(q,c1,vec3(cavR*0.88,cavR*1.26,cavR*0.52)),uBlend*0.18);
  d=smax(d,-ellipsoidSdf(q,c2,vec3(cavR*0.72,cavR*0.94,cavR*0.48)),uBlend*0.14);
  return d;
}
vec3 estimateNormal(vec3 p) {
  vec2 k=vec2(1.0,-1.0);
  return normalize(
    k.xyy*sdf(p+k.xyy*NORMAL_EPS)+
    k.yyx*sdf(p+k.yyx*NORMAL_EPS)+
    k.yxy*sdf(p+k.yxy*NORMAL_EPS)+
    k.xxx*sdf(p+k.xxx*NORMAL_EPS));
}
bool raymarch(vec3 ro,vec3 rd,out vec3 hit,out float travel){
  float t=0.0;
  for(int i=0;i<MAX_STEPS;i++){
    vec3 p=ro+rd*t; float d=sdf(p);
    if(d<EPSILON){hit=p;travel=t;return true;}
    t+=clamp(d*0.28,EPSILON,0.036);
    if(t>MAX_DISTANCE)break;
  }
  hit=ro+rd*t; travel=t; return false;
}

// ── Geometric AO (5 SDF samples — captures neck underside + incision depth) ───
float calcAO(vec3 p, vec3 n) {
  float ao=0.0, sca=1.0;
  for(int i=1;i<=5;i++){
    float h=0.036*float(i);
    ao+=max(h-sdf(p+n*h),0.0)*sca;
    sca*=0.76;
  }
  return saturate(1.0-AO_STRENGTH*ao*9.0);
}

// ── Oren-Nayar (qualitative, numerically stable) ──────────────────────────────
float orenNayar(vec3 L, vec3 V, vec3 N, float sigma) {
  float NL=max(dot(N,L),0.0); float NV=max(dot(N,V),0.001);
  float r2=sigma*sigma;
  float A=1.0-0.5*r2/(r2+0.57);
  float B=0.45*r2/(r2+0.09);
  float s=dot(L,V)-NL*NV;
  float t=mix(1.0,max(NL,NV),step(0.0,s));
  return NL*(A+B*s/t);
}

// GGX NDF: D(h) = α² / (π·((N·H)²·(α²−1)+1)²)
float D_GGX(float NdH, float alpha) {
  float a2=alpha*alpha;
  float d=NdH*NdH*(a2-1.0)+1.0;
  return a2/(3.14159265*d*d+1e-7);
}

// Smith visibility (height-correlated approx): V(l,v) combined term
float G_Smith(float NdV, float NdL, float alpha) {
  float a2=alpha*alpha;
  float gv=NdL*sqrt(NdV*NdV*(1.0-a2)+a2);
  float gl=NdV*sqrt(NdL*NdL*(1.0-a2)+a2);
  return 0.5/(gv+gl+1e-7);
}

// ACES filmic tone mapping (Academy Color Encoding System)
vec3 acesFilm(vec3 x){
  return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);
}

void main() {
  vec2 uv=vUv*2.0-1.0;
  uv.x*=uResolution.x/uResolution.y;
  uv/=max(uZoom,0.1);
  vec3 ro=vec3(0.0,0.0,3.0);
  vec3 rd=normalize(vec3(uv,-1.8));
  mat3 viewRot=rotY(uRotY)*rotX(uRotX);
  ro=viewRot*ro; rd=viewRot*rd;

  vec3 hit; float travel;
  bool ok=raymarch(ro,rd,hit,travel);
  float edgeDist=ok?0.0:sdf(hit);

  // Parchment background — warm neutral
  vec3 bgTop=vec3(0.97,0.96,0.93);
  vec3 bgBot=vec3(0.91,0.88,0.84);
  vec3 color=mix(bgBot,bgTop,vUv.y);

  // Silhouette penumbra: smooths jagged edges and adds soft contact shadow
  if(!ok){
    float penumbra=smoothstep(0.0,0.16,edgeDist);
    color*=mix(0.60,1.0,penumbra);
  }

  if(ok){
    vec3 geomN=estimateNormal(hit);
    vec3 V=-rd;

    // ── Ceramic surface — 7-scale triplanar material ─────────────────────────
    // Scale 1 — broad firing zones: triplanar wraps stains (2.6 → ~38% vessel-height blob)
    float fFire=triplanar(hit,2.6,geomN);
    // Scale 2 — clay patina: medium anisotropic (horizontal throwing character)
    float fGrain=fbmAniso(hit*3.5);
    // Scale 3 — ceramic grain: fine 4-octave for micro-texture
    float fMicro=fbm4(hit*13.0+vec3(4.3,2.1,7.8));
    // Scale 4 — clay pores: fine scattered pits (~6-7mm on a 20cm vessel)
    float fPore=fbm(hit*30.0+vec3(1.7,5.3,9.1));
    // Scale 5 — clay body composition: medium variation for mineral veining
    float fVein=fbm(hit*3.80+vec3(3.1,1.7,5.3));
    // Scale 6 — meso roughness: medium-fine clay surface heterogeneity (~8mm)
    float fMeso=fbm(hit*22.0+vec3(8.1,4.2,6.7));
    // Scale 7 — nano surface: high-freq crystalline grain → specular sparkle (~3mm)
    float fNano=fbm(hit*54.0+vec3(5.5,3.2,8.9));
    // Tool marks — throwing/hand-building traces
    float fTool=ceramicMarks(hit);

    // ── Bump normals ──────────────────────────────────────────────────────────
    float eps2=0.022;
    vec3 bumpGrad=vec3(
      fbmAniso((hit+vec3(eps2,0.0,0.0))*3.5)-fGrain,
      fbmAniso((hit+vec3(0.0,eps2,0.0))*3.5)-fGrain,
      fbmAniso((hit+vec3(0.0,0.0,eps2))*3.5)-fGrain
    )*(1.0/eps2);
    float em=0.009;
    vec3 microGrad=vec3(
      fbm4((hit+vec3(em,0.0,0.0))*13.0+vec3(4.3,2.1,7.8))-fMicro,
      fbm4((hit+vec3(0.0,em,0.0))*13.0+vec3(4.3,2.1,7.8))-fMicro,
      fbm4((hit+vec3(0.0,0.0,em))*13.0+vec3(4.3,2.1,7.8))-fMicro
    )*(1.0/em);
    // Nano gradient — sub-pore crystal grain; creates high-freq sparkle inside specular highlight
    float en=0.005;
    vec3 nanoGrad=vec3(
      fbm((hit+vec3(en,0.0,0.0))*54.0+vec3(5.5,3.2,8.9))-fNano,
      fbm((hit+vec3(0.0,en,0.0))*54.0+vec3(5.5,3.2,8.9))-fNano,
      fbm((hit+vec3(0.0,0.0,en))*54.0+vec3(5.5,3.2,8.9))-fNano
    )*(1.0/en);
    // ── Band-limiting — suppress high-freq fields approaching Nyquist ────────────
    // fwidth(hit) = screen-space footprint (world units/px); alias when footprint×scale > 0.5
    float _pw=length(fwidth(hit));
    float nanoFade=1.0-smoothstep(0.012,0.028,_pw*54.0);  // scale-54: suppress when aliasing
    float mesoFade=1.0-smoothstep(0.015,0.038,_pw*22.0);  // scale-22: fade earlier
    float g0=grooveBump(hit);
    float eg=0.020;
    vec3 grooveGrad=vec3(
      grooveBump(hit+vec3(eg,0.0,0.0))-g0,
      grooveBump(hit+vec3(0.0,eg,0.0))-g0,
      grooveBump(hit+vec3(0.0,0.0,eg))-g0
    )*(1.0/eg);
    // Cap magnitude: grooveBump gradients at band/chevron edges can be ~70/unit;
    // without cap, weight×gradient tilts normal 60°+ → bright groove walls
    float _gGM=max(length(grooveGrad),1e-4);
    grooveGrad*=min(1.0,2.5/_gGM);
    // Pre-compute groove metrics here so all albedo passes can reference them
    float gDepth=smoothstep(0.0,0.72,g0);
    float gLip=gDepth*(1.0-gDepth)*4.2;
    // ridgeExp: uses fGrain value (high = ridge top, low = valley) + groove lip detection via grooveGrad
    // Old length(bumpGrad) approach saturated to 1.0 everywhere — grain valleys never darkened
    float ridgeExp=saturate((fGrain-0.44)*2.8+length(grooveGrad)*0.040);
    float grazing=pow(max(dot(geomN,V),0.0),0.5);
    // Grain bump suppressed inside grooves: carved interior reads as smooth scooped clay, not bumpy grain
    float grainSup=1.0-gDepth*0.72;
    // Clay body activity: denser mineral areas get stronger grain relief — links color variation to normal
    float grainAct=0.72+fVein*0.28;
    vec3 N=normalize(geomN
      +bumpGrad*(BUMP_STRENGTH*grazing*uMatRelief*grainSup*grainAct)
      +microGrad*(0.055*grazing*uMatRelief)
      +nanoGrad*(0.010*grazing*uMatRelief*nanoFade)
      +grooveGrad*((0.016+uMatCavityDirt*0.016)*grazing*uMatRelief));

    // ── Material albedo ───────────────────────────────────────────────────────
    vec3 cBase=uMatBaseColor;
    vec3 cDeep=uMatDeepColor;
    vec3 cHot =uMatHotColor;

    // Broad firing stains — triplanar prevents projective stretching on oval forms
    // Swing reduced 0.68→0.48 and base raised 0.18→0.30: surface reads as one clay body, not patchwork
    float fireBlend=smoothstep(0.32,0.68,mix(0.50,fFire,uMatColorVar*0.56));
    vec3 albedo=mix(cDeep,cBase,0.30+fireBlend*0.28);

    // Medium clay hot-spots — raised threshold so only top 15% of fGrain creates warm zones
    albedo=mix(albedo,cHot,smoothstep(0.62,0.82,fGrain)*0.20*uMatGrain);

    // Fine ceramic grain — swing reduced: less high-contrast bright/dark micro-speckle
    albedo*=1.0+(fMicro-0.50)*0.16*uMatGrain;

    // Warm gray / muted brown from clay body composition — cooler mineral-dense zones
    vec3 cStone=mix(cBase,vec3(0.52,0.46,0.40),0.45);
    albedo=mix(albedo,cStone,(1.0-fVein)*smoothstep(0.54,0.24,fFire)*0.18*uMatColorVar);

    // Clay pore pits — sparse scatter (~15-20% coverage): activates only in low fPore tail
    // Old poreEdge=0.66 covered ~60% of surface (fbm centers at 0.5) — looked like a dark veil, not pores
    float poreQuiet=mix(0.52,0.44,max(0.0,0.5-fVein)*2.0*uMatPorosity);
    float poreEdge=mix(poreQuiet,0.42,gLip*1.6);
    float poreMask=smoothstep(poreEdge,poreEdge-0.12,fPore);
    // Fewer pores → each can be darker (0.34 vs 0.26) without creating a global tint
    albedo*=1.0-poreMask*0.34*uMatPorosity;
    // Pore concavity — sparse depressions read in specular, not as color drawing
    N=normalize(N-geomN*poreMask*0.18*uMatPorosity);

    // Scratches — rough material: dark clay disturbance; polished: bright reflective lines
    // polishBlend based on preset roughness so scratch character is material-driven
    float polishBlend=pow(max(0.0,1.0-uMatRoughness),0.7);
    vec3 scratchTone=mix(
      albedo*0.82+cDeep*0.18,                   // rough: dark surface mark
      albedo*1.55+vec3(0.07,0.06,0.04),          // polished: bright linear reflection
      polishBlend);
    albedo=mix(albedo,scratchTone,fTool*uMatScratches*0.58);

    // Edge wear — grain ridge tops and groove lips share the same worn-clay appearance
    float wearBlend=ridgeExp*uMatEdgeWear;
    vec3 wornColor=mix(cBase*1.10+vec3(0.02,0.01,0.01),cHot*1.06+vec3(0.02,0.02,0.01),uMatEdgeWear*0.55);
    albedo=mix(albedo,wornColor,max(wearBlend,gLip*uMatEdgeWear*0.80)*0.36);

    // Valley darkening — reduced factor: large-scale grain valleys were creating 28% dark patches
    float valleyFactor=max(1.0-ridgeExp, gDepth*0.80);
    albedo*=1.0-valleyFactor*0.16*uMatRelief;

    // Mineral patina — fine bright speckles (scale 5.4: ~3.7cm clusters on 20cm vessel)
    float dustFbm=fbm(hit*5.4+vec3(7.3,1.4,5.8));
    vec3 mineralTone=cBase*1.14+vec3(0.04,0.03,0.01);
    albedo=mix(albedo,mineralTone,smoothstep(0.50,0.72,dustFbm)*0.08*uMatPorosity);

    // Soot / burial deposit — broken patches (scale 7.2: ~2.8cm → less monolithic)
    float sootFbm=fbm(hit*7.2+vec3(2.2,6.7,0.9));
    vec3 sootColor=mix(cDeep*0.36,vec3(0.12,0.07,0.03),0.68);
    albedo=mix(albedo,sootColor,smoothstep(0.62,0.80,sootFbm)*0.15*uMatPatina);

    // Oxidation / burial chemistry — mineral hue shift (scale 5.0: ~4cm zones)
    float oxidFbm=fbm(hit*5.0+vec3(9.1,3.7,6.4));
    vec3 oxidColor=mix(
      cDeep*0.68+vec3(0.04,0.06,0.03),   // cool oxide (buried anoxic chemistry)
      cBase*1.20+vec3(0.06,0.05,0.01),   // warm calcite (surface deposit)
      saturate(fFire*1.3));
    albedo=mix(albedo,oxidColor,smoothstep(0.56,0.78,oxidFbm)*0.14*uMatPatina*uMatColorVar);

    // Groove floor unconditional darkening — carved interior always recedes regardless of dirt preset
    albedo*=1.0-gDepth*0.46;
    // Groove/incision dirt — non-uniform: deep pockets hold thick deposit, walls show fresh clay
    float gNoise=fbm(hit*8.2+vec3(5.53,2.31,8.14));
    vec3 cGroove=mix(cDeep*mix(0.52,0.38,uMatCavityDirt),vec3(0.20,0.13,0.06),uMatCavityDirt*0.50);
    float dirtPocket=smoothstep(0.28,0.76,gNoise);
    albedo=mix(albedo,cGroove,gDepth*mix(0.44,0.70,dirtPocket)*uMatCavityDirt);
    // Fresh-broken clay in low-deposit zones — same material as surface, just cut open
    albedo=mix(albedo,cDeep*0.96+vec3(0.03,0.02,0.01),gDepth*(1.0-dirtPocket)*0.28);
    // Groove lips: directional — lit wall subtly lighter (carved wall), shadow wall darker.
    // Lip brightening kept low so incisions read as carved shadow, not white painted lines.
    float gGradLen=max(length(grooveGrad),0.001);
    float grooveFacing=dot(grooveGrad,vec3(-1.60,1.20,0.50))/(gGradLen*2.06);
    albedo=mix(albedo,cHot*1.04, gLip*max(0.0, grooveFacing)*0.04*uMatGrain);
    albedo=mix(albedo,cDeep*0.72, gLip*max(0.0,-grooveFacing)*0.42);

    // Vertical gradient — clay firing variation bottom-to-top
    float yNorm=saturate((hit.y+1.17)/2.61);
    albedo*=mix(0.84,1.00,pow(yNorm,0.42));

    // ── Roughness ─────────────────────────────────────────────────────────────
    // clayRough links clay body composition to roughness: mineral-rich (high fVein) reads smoother,
    // quiet clay (low fVein) reads slightly rougher — same field driving color and normal variation
    float clayRough=(0.50-fVein)*0.05;
    // fMeso: medium-fine roughness bands (cluster scale ~8mm); fNano: micro crystalline sparkle
    // Increased amplitudes: with BUMP_STRENGTH reduced, roughness variation carries more of the tactile read
    float mesoRough=(fMeso-0.50)*0.14*mesoFade;
    float nanoRough=(fNano-0.50)*0.052*nanoFade;
    float roughness=clamp(uMatRoughness-fMicro*0.08+clayRough+mesoRough+nanoRough,uMatRoughness-0.09,uMatRoughness+0.07);
    // Worn ridges are smoother/more polished
    roughness=mix(roughness,roughness*0.70,wearBlend*0.62);
    // Pore pits are rougher
    roughness+=poreMask*0.06*uMatPorosity;
    // Groove floor: rougher (fractured clay surface); groove lip: slightly smoother (polished by use)
    roughness+=gDepth*(1.0-gLip*0.55)*0.14*uMatCavityDirt;
    roughness-=gLip*0.06*uMatEdgeWear;

    // ── Studio lighting — four-point ceramic setup, world-space ─────────────
    // Key: lateral-upper cross-light at ~35° elevation (lower than before → more
    // grazing → catches incised relief and surface texture more directly).
    // Camera sits upper-right; key from upper-left reads volume onto the shadow side.
    vec3 keyD=normalize(vec3(-1.60, 1.20, 0.50));
    vec3 keyC=vec3(0.97,0.93,0.88)*1.12;
    // Fill: frontal-right at soft angle — NOT opposite key so shadow contrast is preserved
    vec3 filD=normalize(vec3( 0.80, 0.35, 0.90));
    vec3 filC=vec3(0.76,0.82,0.94)*0.13;
    // Rim: behind-above, thin separation line — reduced from theatrical to hairline
    vec3 rimD=normalize(vec3( 0.10, 0.60,-1.80));
    vec3 rimC=vec3(0.95,0.90,0.84)*0.06;
    // Grazing: very low-angle front-right — specifically reveals incision walls and micro-texture
    vec3 grzD=normalize(vec3( 1.10, 0.22,-0.50));
    vec3 grzC=vec3(0.84,0.74,0.62)*0.05;
    // Under-bounce: earthen floor warm bounce
    vec3 botD=normalize(vec3( 0.10,-1.00, 0.20));
    vec3 botC=vec3(0.74,0.60,0.46)*0.04;
    // IBL gradient — slightly reduced to preserve shadow depth
    vec3 skyTop=vec3(0.88,0.84,0.80)*0.10;
    vec3 skyBot=vec3(0.60,0.56,0.52)*0.04;
    vec3 ambC=mix(skyBot,skyTop,N.y*0.5+0.5);
    vec3 gndC=vec3(0.78,0.58,0.40)*0.03*max(-N.y,0.0);

    float keyDiff=orenNayar(keyD,V,N,roughness);
    float filDiff=orenNayar(filD,V,N,roughness);
    float rimDiff=orenNayar(rimD,V,N,roughness);
    float grzDiff=orenNayar(grzD,V,N,roughness);
    float botDiff=orenNayar(botD,V,N,roughness);

    // GGX microfacet specular — key light + rim light
    // alpha = roughness², giving physically correct lobe width vs. roughness
    float NdV=max(dot(N,V),0.001);
    float alpha=roughness*roughness;

    vec3 H=normalize(keyD+V);
    float NdH=max(dot(N,H),0.0);
    float NdLkey=max(dot(N,keyD),0.0);
    float specDGGX=D_GGX(NdH,alpha)*G_Smith(NdV,NdLkey,alpha);
    // F0: dry clay ~0.04, polished slip ~0.08; Schlick Fresnel
    float F0=mix(0.038,0.082,uMatSheen);
    float Fkey=F0+(1.0-F0)*pow(1.0-max(dot(H,V),0.0),5.0);
    float specular=specDGGX*Fkey*(0.18+uMatSheen*0.82)*(1.0-gDepth*0.94);

    // Rim specular — same GGX, wider lobe (alpha * 1.30 softens grazing highlight)
    vec3 Hrim=normalize(rimD+V);
    float NdHrim=max(dot(N,Hrim),0.0);
    float NdLrim=max(dot(N,rimD),0.0);
    float alphaRim=alpha*1.30;
    float specRimDGGX=D_GGX(NdHrim,alphaRim)*G_Smith(NdV,NdLrim,alphaRim);
    float Frim=F0+(1.0-F0)*pow(1.0-max(dot(Hrim,V),0.0),5.0);
    float specRim=specRimDGGX*Frim*(0.10+uMatSheen*0.44)*(1.0-gDepth*0.90);

    // Broad ceramic satin — even rough clay has diffuse surface gloss
    float satinK=pow(NdH,20.0)*0.0028*uMatSheen*(1.0-gDepth*0.82);
    float satinR=pow(NdHrim,18.0)*0.0018*uMatSheen*(1.0-gDepth*0.80);
    float satin=satinK+satinR;

    // Geometric AO — deepens incisions, neck shadow, cavity interiors
    float ao=calcAO(hit,geomN);

    // SSS — back-lit transmission + shadow-zone warm diffusion
    // sssDiff: fired clay / polished material glow in unlit shadow zones
    float sssBack=max(dot(-geomN,keyD),0.0)*uMatSssStr;
    float sssDiff=max(0.0,0.5-keyDiff)*uMatSssStr*0.60;
    float sss=sssBack+sssDiff;

    color  = albedo*keyC*keyDiff;
    color += albedo*filC*filDiff;
    color += albedo*rimC*rimDiff;
    color += albedo*grzC*grzDiff;
    color += albedo*botC*botDiff;
    color += albedo*ambC;
    color += gndC;
    // AO shadow: warm for earthy clay, cooler/neutral for polished material (sheen-driven)
    // pow 0.80 (was 0.75): tighter AO shadow curve → incisions read deeper
    vec3 aoShadowBase=mix(vec3(0.28,0.19,0.11),vec3(0.16,0.09,0.04),uMatCavityDirt);
    vec3 aoShadow=mix(aoShadowBase,cDeep*mix(0.52,0.30,uMatCavityDirt),uMatSheen*0.60);
    vec3 aoTint=mix(aoShadow,vec3(1.0),pow(ao,0.80));
    color *= aoTint;
    // Groove compound darkening: always-active base shadow + dirt-enhanced layer
    float grooveDirShadow=gDepth*(0.28+max(0.0,-grooveFacing)*0.40);
    color *= 1.0-grooveDirShadow*mix(0.55,1.0,uMatCavityDirt);
    // Post-lighting groove compression: all lighting contributions (diffuse+specular+AO)
    // compressed down inside incisions so they read as carved dark recesses, not lit surfaces
    color *= 1.0-gDepth*0.45;
    // Roughness-driven specular (key+rim) + ceramic satin
    color += vec3(0.97,0.94,0.88)*(specular+specRim+satin);
    color += albedo*uMatSssColor*sss;
    // Cavity interior: warm ochre sub-surface glow
    float cavInterior=max(0.0,-dot(geomN,V))*max(0.0,-dot(N,keyD));
    float cavScale=1.0-step(2.5,uFamilyType)*0.65;
    color+=albedo*vec3(0.38,0.24,0.14)*cavInterior*0.09*cavScale;
    // Fresnel rim — polished materials show grazing-angle brightening
    float fresnelE=pow(1.0-max(dot(geomN,V),0.0),4.0);
    float fresnelStr=mix(0.006,0.055,max(0.0,1.0-roughness*1.6))*uMatSheen;
    color+=mix(vec3(0.95,0.92,0.88),cHot*1.3,uMatSheen*0.30)*fresnelE*fresnelStr*(1.0-gDepth);
  }

  // Vignette
  float vignette=smoothstep(1.38,0.38,length(uv));
  color*=0.90+0.10*vignette;

  // ACES filmic — 1.04 expose: slight lift recovers depth without burning highlights
  color=acesFilm(color*1.04);

  // Gamma correction: linear → sRGB
  color=pow(max(color,0.0),vec3(1.0/2.2));

  gl_FragColor=vec4(color,1.0);
}
`

// ─── Params ───────────────────────────────────────────────────────────────────
const initialParams = {
  n: 2.5, m: 1.8, taper: 0.24, twist: 1.18, bend: 0.16,
  cavityY: 0.24, cavityRadius: 0.22, blend: 0.56,
  baseRadius: 0.54, bodyRadius: 0.76, neckRadius: 0.34, headRadius: 1.02,
  shoulderY: -0.08, neckY: 0.09, headY: 0.18, cavityDepth: 0.34,
  flatness: 1.0,
  reliefGradient: 0.0,
  moduleCount: 6.0,
  moduleScale: 0.0,
  grooveDepth: 0.0,
}

// ─── GLB controls (Figura antropomorfa only) ─────────────────────────────────
const GLB_CONTROLS_DEFAULT = {
  scale:        1.00,  // uniform scale
  scaleX:       1.00,  // width multiplier
  scaleY:       1.00,  // height multiplier
  scaleZ:       1.00,  // depth multiplier
  rotY:         0.00,  // extra yaw (rad)
  tiltX:        0.00,  // extra pitch (rad)
  roughness:    0.68,
  sheen:        0.025,
  colorVar:     0.78,
  texIntensity: 0.50,
}

// formalFamily → canonical familyHint override for morphologyToFamilyParams
const FF_TO_HINT = {
  mask_frontality:        'máscara',
  compressed_core:        'máscara',
  ceremonial_vessel:      'vasija',
  modular_pattern_volume: 'módulos',
}

function buildParamsFromGrammar(grammar) {
  const morpho3d    = grammar?.morphology3d
  const sourceId    = grammar?.sourceEntryId
  const clampP      = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

  if (morpho3d) {
    // ── Piece-geometry path: corpus entry with known ID ──────────────────────
    // Uses per-piece fingerprint from PIECE_GEOMETRY instead of generic family
    // archetypes — each generated form inherits proportions, segmentation, and
    // ornamental character from the specific source corpus piece.
    const pieceGeo = sourceId ? getPieceGeometry(sourceId) : null
    if (pieceGeo) {
      const ff          = grammar?.formalFamily
      const hintOverride = FF_TO_HINT[ff]
      const familyHint  = hintOverride ?? 'figura'
      const taper =
        familyHint === 'figura' ? clampP(morpho3d.axiality * 0.20, 0, 0.22) :
        familyHint === 'vasija' ? 0.04 : 0

      return {
        ...initialParams,
        n:              pieceGeo.nBase,
        m:              pieceGeo.mBase,
        flatness:       pieceGeo.flatness,
        bodyRadius:     pieceGeo.bodyRadius,
        baseRadius:     pieceGeo.baseRadius,
        neckRadius:     pieceGeo.neckRadius,
        headRadius:     pieceGeo.headRadius,
        neckY:          pieceGeo.neckY,
        headY:          pieceGeo.headY,
        grooveDepth:    pieceGeo.grooveDepth,
        reliefGradient: pieceGeo.reliefGradient,
        moduleCount:    pieceGeo.moduleCount,
        cavityY:        pieceGeo.cavityY,
        cavityRadius:   pieceGeo.cavityRadius,
        taper, twist: 0, bend: 0, blend: 0.32,
        moduleScale: pieceGeo.moduleScale ?? 0,
      }
    }

    // ── Morphology path: corpus entry without known piece ID ─────────────────
    // Falls back to morphologyToFamilyParams when sourceEntryId is absent
    // (external profiles, AI-generated profiles, hybrid profiles).
    const ff = grammar?.formalFamily
    const hintOverride = FF_TO_HINT[ff]
    const fp = morphologyToFamilyParams(hintOverride ? { ...morpho3d, familyHint: hintOverride } : morpho3d)
    const hint = fp.family === 0 ? 'máscara' : fp.family === 1 ? 'vasija' : fp.family === 3 ? 'módulos' : 'figura'

    const grooveDepth =
      hint === 'máscara' ? clampP(morpho3d.incisionDensity * 0.14, 0, 0.11) :
      hint === 'módulos' ? clampP(0.05 + morpho3d.incisionDensity * 0.16, 0.05, 0.20) :
      hint === 'vasija'  ? clampP(morpho3d.incisionDensity * 0.07, 0, 0.07) :
      clampP(morpho3d.incisionDensity * 0.08, 0, 0.09)
    const reliefGradient = clampP(morpho3d.incisionDensity * 0.82, 0, 0.85)
    const cavityY =
      morpho3d.apertureType === 'top'    ? 0.30 :
      morpho3d.apertureType === 'face'   ? 0.12 :
      morpho3d.apertureType === 'cavity' ? 0.18 : 0.24
    const cavityRadius = clampP(morpho3d.cavityPresence * 0.28, 0.12, 0.28)
    const taper =
      hint === 'figura' ? clampP(morpho3d.axiality * 0.20, 0, 0.22) :
      hint === 'vasija' ? 0.04 : 0
    const moduleCount = hint === 'módulos' ? Math.max(3, Math.round(fp.n ?? 5)) : 6

    return {
      ...initialParams,
      n:          fp.n          ?? initialParams.n,
      m:          fp.m          ?? initialParams.m,
      blend:      fp.blend      ?? initialParams.blend,
      flatness:   fp.flatness   ?? initialParams.flatness,
      bodyRadius: fp.bodyRadius ?? initialParams.bodyRadius,
      baseRadius: fp.baseRadius ?? initialParams.baseRadius,
      neckRadius: fp.neckRadius ?? initialParams.neckRadius,
      headRadius: fp.headRadius ?? initialParams.headRadius,
      neckY:      fp.neckY      ?? initialParams.neckY,
      headY:      fp.headY      ?? initialParams.headY,
      taper, twist: 0, bend: 0,
      cavityY, cavityRadius,
      grooveDepth, reliefGradient, moduleCount,
      moduleScale: 0,
    }
  }

  const sdfInput = grammarStateToSdfInput(grammar)
  const sdfParams = translate2DGrammarToSdfParams(sdfInput)
  const shaderControls = sdfParamsToShaderControls(sdfParams)
  const regime = grammar?.compositionRegime ?? 'axial'
  const compactness = Math.max(0, Math.min(1, grammar?.compactness ?? 0.35))
  const verticalBias = Math.max(-1, Math.min(1, grammar?.verticalBias ?? 0))
  const hierarchy = Math.max(0, Math.min(1, grammar?.upperHierarchy ?? 0))
  const cranial = Math.max(0, Math.min(1, grammar?.cranialExpansion ?? 0))
  const action = Math.max(0, Math.min(1, grammar?.centralAction ?? 0))
  const baseMass = Math.max(0, Math.min(1, grammar?.baseMass ?? 0))
  const symmetry = Math.max(0, Math.min(1, grammar?.symmetryStrength ?? 0))
  const centerBias = Math.max(0, Math.min(1, ((grammar?.centerBias ?? 1.0) - 0.3) / 2.2))
  const headExpansion = Math.max(0, Math.min(1, grammar?.zoneProfile?.head?.expansion ?? 0))
  const bodyExpansion = Math.max(0, Math.min(1, grammar?.zoneProfile?.body?.expansion ?? 0))
  const baseStability = Math.max(0, Math.min(1, grammar?.zoneProfile?.base?.stability ?? 0))
  const sharpness = Math.max(0, Math.min(1, grammar?.zoneProfile?.transitions?.sharpness ?? 0))
  const exception = grammar?.exception ?? 'none'
  const behavior = grammar?.outputBehavior ?? 'light_structure'
  const profile3D = corpusTo3DProfile(grammar)

  const behaviorBoost =
    behavior === 'dense_ceremonial' ? { cavity: 0.08, blend: 0.08, m: 0.15 } :
    behavior === 'dispersed_constellation' ? { cavity: 0.02, blend: -0.04, m: -0.08 } :
    { cavity: 0.00, blend: 0.00, m: 0.00 }

  const exceptionOffset =
    exception === 'ruptura' ? { twist: 0.34, bend: 0.16, blend: -0.05 } :
    exception === 'erosion' ? { cavity: 0.10, blend: -0.08 } :
    exception === 'inversion' ? { bend: -0.24, taper: -0.10 } :
    exception === 'mutación' ? { n: 0.35, m: -0.20, twist: 0.20 } :
    {}

  return {
    ...initialParams,
    ...shaderControls,
    n: Math.max(1.35, Math.min(4.2,
      profile3D.nBase
      + compactness * 0.65
      + symmetry * 0.35
      - bodyExpansion * 0.45
      + (exceptionOffset.n ?? 0)
    )),
    m: Math.max(1.2, Math.min(3.2,
      profile3D.mBase
      + hierarchy * 0.45
      + baseMass * 0.55
      + sharpness * 0.18
      + behaviorBoost.m
      + (exceptionOffset.m ?? 0)
    )),
    taper: Math.max(-0.18, Math.min(0.55,
      shaderControls.taper
      + compactness * 0.24
      - headExpansion * 0.18
      + bodyExpansion * 0.10
      + (regime === 'radial' ? -0.10 : 0)
      + (exceptionOffset.taper ?? 0)
    )),
    twist: Math.max(0, Math.min(1.57,
      shaderControls.twist
      + action * 0.26
      + (regime === 'clustered' ? 0.18 : 0)
      + (regime === 'banded' ? 0.08 : 0)
      + (exceptionOffset.twist ?? 0)
    )),
    bend: Math.max(-0.38, Math.min(0.38,
      shaderControls.bend
      + verticalBias * 0.34
      + (baseMass - hierarchy) * 0.18
      + (regime === 'radial' ? -0.10 : 0)
      + (exceptionOffset.bend ?? 0)
    )),
    cavityY: Math.max(-0.56, Math.min(0.68,
      shaderControls.cavityY
      - hierarchy * 0.18
      - cranial * 0.16
      + baseMass * 0.12
      + verticalBias * 0.08
    )),
    cavityRadius: Math.max(0.10, Math.min(0.28,
      shaderControls.cavityRadius
      + headExpansion * 0.12
      + action * 0.04
      + behaviorBoost.cavity
      + (exceptionOffset.cavity ?? 0)
    )),
    blend: Math.max(0.18, Math.min(0.92,
      shaderControls.blend
      + baseStability * 0.08
      + centerBias * 0.06
      + behaviorBoost.blend
      + (exceptionOffset.blend ?? 0)
    )),
    baseRadius: profile3D.baseRadius,
    bodyRadius: profile3D.bodyRadius,
    neckRadius: profile3D.neckRadius,
    headRadius: profile3D.headRadius,
    shoulderY: -0.08,
    neckY: profile3D.neckY,
    headY: profile3D.headY,
    flatness: profile3D.flatness,
    cavityDepth: Math.max(0.18, Math.min(0.52,
      0.34
      + action * 0.06
      + headExpansion * 0.04
    )),
  }
}

// ─── Arquetipos Jama-Coaque ────────────────────────────────────────────────────
// Cada entrada define forma, familia SDF y material completo.
const JC_PRESETS = [
  {
    id: 'mascara', tag: 'JC–01', name: 'Máscara ceremonial',
    desc: 'Placa frontal con incisiones rituales',
    familyType: 0,
    params: {
      n:2.4, m:1.8, taper:0.05, twist:0.00, bend:0.00,
      cavityY:0.22, cavityRadius:0.24, blend:0.32,
      baseRadius:0.72, bodyRadius:0.86, neckRadius:0.22, headRadius:1.30,
      neckY:0.10, headY:0.12, flatness:0.38,
      reliefGradient:0.65, moduleCount:2, moduleScale:0.42, grooveDepth:0.07,
    },
    materialId: 'escultorica',
    mat: {
      baseColor:[0.55,0.32,0.18], deepColor:[0.34,0.17,0.07], hotColor:[0.72,0.46,0.26],
      sssColor:[0.68,0.36,0.20],
      roughness:0.88, grain:0.82, porosity:0.55, patina:0.92,
      cavityDirt:0.96, edgeWear:0.62, relief:1.00, scratches:0.18,
      colorVar:0.82, sheen:0.06, sssStr:0.08,
    },
  },
  {
    id: 'vaso', tag: 'JC–02', name: 'Vaso ritual',
    desc: 'Contenedor globular de uso ceremonial',
    familyType: 1,
    params: {
      n:2.0, m:1.6, taper:0.08, twist:0.00, bend:0.00,
      cavityY:0.55, cavityRadius:0.20, blend:0.18,
      baseRadius:0.58, bodyRadius:1.10, neckRadius:0.28, headRadius:0.52,
      neckY:0.05, headY:0.28, flatness:0.92,
      reliefGradient:0.28, moduleCount:2, moduleScale:0.35, grooveDepth:0.08,
    },
    materialId: 'terrosa',
    mat: {
      baseColor:[0.44,0.28,0.16], deepColor:[0.32,0.17,0.08], hotColor:[0.60,0.38,0.22],
      sssColor:[0.55,0.30,0.18],
      roughness:0.90, grain:0.85, porosity:0.60, patina:0.55,
      cavityDirt:0.88, edgeWear:0.42, relief:0.72, scratches:0.22,
      colorVar:0.65, sheen:0.025, sssStr:0.03,
    },
  },
  {
    id: 'figura', tag: 'JC–03', name: 'Figura antropomorfa',
    desc: 'Figura frontal ceremonial: cabeza, torso, brazos y soporte',
    familyType: 2,
    params: {
      n:2.5, m:2.2, taper:0.08, twist:0.00, bend:0.00,
      cavityY:0.22, cavityRadius:0.20, blend:0.36,
      baseRadius:0.70, bodyRadius:0.58, neckRadius:0.18, headRadius:1.24,
      neckY:0.07, headY:0.16, flatness:1.0,
      reliefGradient:0.55, moduleCount:5, moduleScale:0.30, grooveDepth:0.06,
    },
    materialId: 'escultorica',
    mat: {
      baseColor:[0.55,0.32,0.18], deepColor:[0.34,0.17,0.07], hotColor:[0.72,0.46,0.26],
      sssColor:[0.68,0.36,0.20],
      roughness:0.92, grain:0.80, porosity:0.60, patina:0.85,
      cavityDirt:0.96, edgeWear:0.70, relief:0.90, scratches:0.22,
      colorVar:0.78, sheen:0.025, sssStr:0.07,
    },
  },
  {
    id: 'fragmento', tag: 'JC–04', name: 'Fragmento erosionado',
    desc: 'Pieza parcial con desgaste superficial intenso',
    familyType: 0,
    params: {
      n:3.6, m:2.8, taper:0.38, twist:0.32, bend:0.12,
      cavityY:0.15, cavityRadius:0.22, blend:0.62,
      baseRadius:0.52, bodyRadius:0.72, neckRadius:0.36, headRadius:0.90,
      neckY:0.12, headY:0.26, flatness:0.55,
      reliefGradient:0.18, moduleCount:5, moduleScale:0.04, grooveDepth:0.00,
    },
    materialId: 'erosionada',
    mat: {
      baseColor:[0.72,0.68,0.62], deepColor:[0.58,0.54,0.48], hotColor:[0.84,0.80,0.74],
      sssColor:[0.78,0.74,0.68],
      roughness:0.98, grain:0.55, porosity:0.98, patina:0.80,
      cavityDirt:0.72, edgeWear:1.00, relief:0.42, scratches:0.72,
      colorVar:0.38, sheen:0.01, sssStr:0.02,
    },
  },
  {
    id: 'escultorico', tag: 'JC–05', name: 'Módulos ornamentales',
    desc: 'Volumen escultórico con bandas y motivos incisos',
    familyType: 3,
    params: {
      n:3.8, m:2.6, taper:0.18, twist:0.55, bend:0.00,
      cavityY:0.38, cavityRadius:0.26, blend:0.50,
      baseRadius:0.40, bodyRadius:0.96, neckRadius:0.18, headRadius:0.72,
      neckY:0.07, headY:0.20, flatness:1.0,
      reliefGradient:0.82, moduleCount:6, moduleScale:0.00, grooveDepth:0.09,
    },
    materialId: 'escultorica',
    mat: {
      baseColor:[0.55,0.32,0.18], deepColor:[0.30,0.14,0.05], hotColor:[0.72,0.46,0.26],
      sssColor:[0.68,0.36,0.20],
      roughness:0.86, grain:0.92, porosity:0.58, patina:0.78,
      cavityDirt:1.00, edgeWear:0.58, relief:1.00, scratches:0.35,
      colorVar:0.88, sheen:0.035, sssStr:0.05,
    },
  },
  {
    id: 'excavada', tag: 'JC–06', name: 'Pieza excavada',
    desc: 'Artefacto con pátina de contexto funerario',
    familyType: 2,
    params: {
      n:2.3, m:2.0, taper:0.20, twist:0.00, bend:-0.08,
      cavityY:0.18, cavityRadius:0.24, blend:0.48,
      baseRadius:0.66, bodyRadius:0.62, neckRadius:0.28, headRadius:0.92,
      neckY:0.08, headY:0.18, flatness:1.0,
      reliefGradient:0.22, moduleCount:3, moduleScale:0.18, grooveDepth:0.04,
    },
    materialId: 'terrosa',
    mat: {
      baseColor:[0.36,0.22,0.12], deepColor:[0.22,0.12,0.05], hotColor:[0.50,0.30,0.16],
      sssColor:[0.44,0.25,0.14],
      roughness:0.96, grain:0.95, porosity:0.82, patina:1.00,
      cavityDirt:1.00, edgeWear:0.48, relief:0.65, scratches:0.40,
      colorVar:0.55, sheen:0.01, sssStr:0.025,
    },
  },
]

// ─── Material presets ─────────────────────────────────────────────────────────
// Each preset calibrated for a distinct substance identity.
// Key differentiators:
//   SET 01 — dry dark incised terracotta: max cavityDirt+relief, low sheen
//   SET 02 — pale porous eroded: max porosity+edgeWear, near-zero grain+sheen
//   SET 03 — warm modeled fired clay: max grain+patina, warm sss
//   SET 04 — aged polished ivory: low roughness+grain, high sheen+sss
const MATERIAL_PRESETS = [
  {
    id: 'terrosa', label: 'Cerámica terrosa', tag: 'SET 01',
    baseColor: [0.42, 0.26, 0.14], deepColor: [0.27, 0.13, 0.05], hotColor: [0.58, 0.36, 0.20],
    sssColor: [0.50, 0.27, 0.15],
    roughness: 0.93, grain: 0.88, porosity: 0.72, patina: 0.68,
    cavityDirt: 0.96, edgeWear: 0.48, relief: 1.00, scratches: 0.38,
    colorVar: 0.74, sheen: 0.015, sssStr: 0.025,
  },
  {
    id: 'erosionada', label: 'Cerámica erosionada', tag: 'SET 02',
    baseColor: [0.75, 0.71, 0.65], deepColor: [0.58, 0.54, 0.48], hotColor: [0.88, 0.84, 0.78],
    sssColor: [0.82, 0.78, 0.72],
    roughness: 0.97, grain: 0.44, porosity: 1.00, patina: 0.78,
    cavityDirt: 0.68, edgeWear: 1.00, relief: 0.34, scratches: 0.86,
    colorVar: 0.40, sheen: 0.005, sssStr: 0.01,
  },
  {
    id: 'escultorica', label: 'Terracota escultórica', tag: 'SET 03',
    baseColor: [0.54, 0.31, 0.17], deepColor: [0.31, 0.14, 0.05], hotColor: [0.72, 0.46, 0.26],
    sssColor: [0.65, 0.33, 0.17],
    roughness: 0.89, grain: 0.96, porosity: 0.66, patina: 0.96,
    cavityDirt: 0.98, edgeWear: 0.76, relief: 0.96, scratches: 0.20,
    colorVar: 0.86, sheen: 0.025, sssStr: 0.09,
  },
  {
    id: 'blanco_pulido', label: 'Material blanco pulido', tag: 'SET 04',
    baseColor: [0.88, 0.84, 0.78], deepColor: [0.70, 0.62, 0.50], hotColor: [0.95, 0.92, 0.87],
    sssColor: [0.92, 0.88, 0.82],
    roughness: 0.66, grain: 0.22, porosity: 0.20, patina: 0.42,
    cavityDirt: 0.88, edgeWear: 0.40, relief: 0.26, scratches: 0.52,
    colorVar: 0.18, sheen: 0.18, sssStr: 0.13,
  },
]

// ─── Profile diagram ──────────────────────────────────────────────────────────
// Derived from profileByY shader: rBase=0.55 · rBody=0.75 · rNeck=0.35 · rHead=1.05
// Zone boundaries mapped to SVG y-coords (form spans world y: -1.17 → +1.44)
function ProfileDiagram() {
  const W = 58, H = 90, CX = 29
  // Right-side silhouette from top to bottom, then mirrored for left
  // x values = pixel offset from center axis; derived from r * (24/1.05)
  const right = [
    [0,  0 ],  // apex
    [24, 2 ],  // head top         (r=1.05)
    [24, 33],  // head→neck start  (y_world≈0.48)
    [8,  47],  // neck center      (r=0.35)
    [8,  39],  // neck top         (y_world≈0.32) — going back up to close the shape
  ]
  // Polygon: apex → head right → neck right → body right → base right → center bottom
  //          → base left → body left → neck left → head left → apex
  const rPts = [
    [0,  0 ],
    [24, 2 ],
    [24, 33],  // head zone ends
    [8,  47],  // neck zone
    [17, 61],  // body zone        (r=0.75 → 17px)
    [13, 66],  // base zone start  (r=0.55 → 13px)
    [13, 90],  // base bottom
  ]
  const lPts = [...rPts].slice(1, -1).reverse().map(([x, y]) => [-x, y])
  const allPts = [...rPts, [0, 90], ...lPts].map(([x, y]) => `${CX + x},${y}`).join(' ')

  const dividers = [33, 47, 61]  // zone boundaries in svg-y
  const labels = [
    { y: 17, text: 'corona', col: '#C87840' },
    { y: 43, text: 'cuello',  col: '#A05E28' },
    { y: 54, text: 'cuerpo',  col: '#6B5E52' },
    { y: 78, text: 'base',    col: '#A89880' },
  ]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{flexShrink:0, display:'block'}}>
      <polygon points={allPts} fill="rgba(232, 224, 214, 0.08)" stroke="rgba(232, 224, 214, 0.22)" strokeWidth="0.7"/>
      {dividers.map((y, i) => (
        <line key={i} x1={4} y1={y} x2={W-4} y2={y}
          stroke="rgba(232, 224, 214, 0.16)" strokeWidth="0.5" strokeDasharray="2,3"/>
      ))}
      {labels.map(({y, text, col}) => (
        <text key={text} x={CX} y={y} textAnchor="middle"
          fontSize="4.8" fill={col} fontFamily="'Space Mono', monospace"
          letterSpacing="0.3">{text}</text>
      ))}
      <line x1={CX} y1={2} x2={CX} y2={88} stroke="rgba(232, 224, 214, 0.2)" strokeWidth="0.4" strokeDasharray="1,4"/>
    </svg>
  )
}

// ─── Section header ───────────────────────────────────────────────────────────
function SectionHeader({ num, title, eyebrow }) {
  return (
    <div style={{marginBottom:14}}>
      <div style={{display:'flex', alignItems:'baseline', gap:8, marginBottom:8}}>
        <span style={{
          fontSize:7, letterSpacing:'0.22em', color:'var(--text-dim)',
          fontFamily:"'Space Mono', monospace", fontWeight:700,
        }}>{num}</span>
        <span style={{
          fontFamily:"'Space Mono', monospace", fontSize:10, fontWeight:600,
          letterSpacing:'0.10em', textTransform:'uppercase', color:'var(--text)',
        }}>{title}</span>
        {eyebrow && (
          <span style={{
            marginLeft:'auto', fontSize:7, letterSpacing:'0.14em',
            textTransform:'uppercase', color:'var(--text-dim)',
            fontFamily:"'Space Mono', monospace",
          }}>{eyebrow}</span>
        )}
      </div>
      <div style={{height:'1px', background:'var(--border)'}}/>
    </div>
  )
}

// ─── Sub-group label ──────────────────────────────────────────────────────────
function SubGroup({ label }) {
  return (
    <div style={{display:'flex', alignItems:'center', gap:7, marginTop:4, marginBottom:-2}}>
      <span style={{
        fontSize:7, letterSpacing:'0.18em', textTransform:'uppercase',
        color:'var(--text-dim)', fontFamily:"'Space Mono', monospace", flexShrink:0,
      }}>{label}</span>
      <div style={{flex:1, height:'1px', background:'var(--border)', opacity:0.7}}/>
    </div>
  )
}

// ─── Slider row ───────────────────────────────────────────────────────────────
function SliderRow({ label, value, min, max, step=0.01, onChange, format=v=>v.toFixed(2) }) {
  return (
    <div style={{display:'flex', flexDirection:'column', gap:5, minWidth:0}}>
      <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline', gap:10, minWidth:0}}>
        <span style={{
          fontSize:9, letterSpacing:'0.10em', textTransform:'uppercase',
          color:'var(--text-mid)', fontFamily:"'Space Mono', monospace",
          minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
        }}>{label}</span>
        <span style={{
          fontSize:11, color:'var(--text)', fontFamily:"'Space Mono', monospace",
          fontVariantNumeric:'tabular-nums', fontWeight:400, flexShrink:0,
        }}>{format(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{minWidth:0, boxSizing:'border-box'}}
      />
    </div>
  )
}

// ─── Preset chip ─────────────────────────────────────────────────────────────
function PresetChip({ name, active, onClick, onDelete }) {
  return (
    <div style={{display:'flex'}}>
      <button onClick={onClick} style={{
        flex:1, padding:'6px 10px', textAlign:'left', cursor:'pointer',
        fontFamily:"'Space Mono', monospace", fontSize:9, letterSpacing:'0.08em',
        border:`1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        borderRight: onDelete ? 'none' : undefined,
        background: active ? 'rgba(200, 120, 64, 0.12)' : 'transparent',
        color: active ? 'var(--text)' : 'var(--text-mid)',
        borderRadius: onDelete ? '2px 0 0 2px' : '2px',
        transition:'all 100ms',
      }}>{name}</button>
      {onDelete && (
        <button onClick={onDelete} style={{
          padding:'6px 8px', cursor:'pointer', border:'1px solid var(--border)',
          borderLeft:'none', background:'transparent', color:'var(--text-dim)',
          fontSize:11, lineHeight:1, fontFamily:'monospace',
          borderRadius:'0 2px 2px 0',
        }}>×</button>
      )}
    </div>
  )
}

// ─── Action button ────────────────────────────────────────────────────────────
function ActionBtn({ children, onClick, primary }) {
  return (
    <button onClick={onClick} style={{
      width:'100%', minWidth:0, boxSizing:'border-box', padding:'9px 8px', cursor:'pointer',
      fontFamily:"'Space Mono', monospace", fontSize:8, letterSpacing:'0.08em',
      textTransform:'uppercase', transition:'opacity 120ms',
      whiteSpace:'normal', overflowWrap:'anywhere', lineHeight:1.35,
      ...(primary
        ? { background:'var(--accent)', color:'#f4eadc', border:'1px solid rgba(200, 120, 64, 0.45)' }
        : { background:'transparent', color:'var(--text-mid)', border:'1px solid var(--border)' }
      ),
    }}>{children}</button>
  )
}

function ViewTool({ label, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width:84,
        minHeight:76,
        border:'1px solid var(--border)',
        borderRadius:14,
        background:'rgba(255,255,255,0.72)',
        boxShadow:'0 14px 30px rgba(120, 96, 72, 0.10)',
        display:'flex',
        flexDirection:'column',
        alignItems:'center',
        justifyContent:'center',
        gap:8,
        cursor:'pointer',
        color:'var(--text-mid)',
        fontFamily:"'Space Mono', monospace",
        fontSize:9,
        letterSpacing:'0.10em',
        textTransform:'uppercase',
        backdropFilter:'blur(18px)',
      }}
    >
      <span style={{fontSize:22, lineHeight:1, color:'var(--accent)'}}>◌</span>
      <span>{label}</span>
    </button>
  )
}

function ModelRepositoryPicker({ entries, activeId, onSelect, onClose }) {
  return (
    <div
      data-no-drag
      role="dialog"
      aria-modal="true"
      aria-label="Modelos 3D del repositorio"
      style={{position:'fixed', inset:0, zIndex:80, display:'grid', placeItems:'center', padding:24}}
    >
      <button
        aria-label="Cerrar repositorio"
        onClick={onClose}
        style={{position:'absolute', inset:0, border:0, background:'rgba(45,36,29,0.34)', backdropFilter:'blur(8px)', cursor:'default'}}
      />
      <div style={{
        position:'relative', width:'min(680px, 92vw)', maxHeight:'min(720px, 88vh)', overflow:'hidden',
        background:'#f7f2ec', border:'1px solid var(--border-strong)', boxShadow:'0 24px 70px rgba(64,44,28,0.22)',
        display:'flex', flexDirection:'column',
      }}>
        <header style={{padding:'18px 20px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:18}}>
          <div>
            <div style={{fontFamily:"'Syne',sans-serif", fontWeight:700, fontSize:16, color:'var(--text)'}}>Repositorio 3D</div>
            <div style={{fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--text-dim)', marginTop:4}}>
              {entries.length} modelados disponibles
            </div>
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{width:30, height:30, border:'1px solid var(--border)', background:'transparent', color:'var(--text-mid)', cursor:'pointer', fontSize:16}}>×</button>
        </header>
        <div style={{padding:20, overflowY:'auto', display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(210px, 1fr))', gap:10}}>
          {entries.map(entry => {
            const active = entry.id === activeId
            return (
              <button key={entry.id} onClick={() => onSelect(entry)} style={{
                display:'grid', gridTemplateColumns:'92px minmax(0, 1fr)', minHeight:92, padding:0, overflow:'hidden',
                border:`1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                background:active ? 'rgba(200,120,64,0.08)' : 'rgba(255,255,255,0.62)',
                color:'var(--text)', cursor:'pointer', textAlign:'left',
              }}>
                <img src={`/${entry.imagen_fuente.ruta}`} alt={entry.tipologia} style={{width:92, height:'100%', objectFit:'cover', display:'block'}}/>
                <span style={{padding:'12px 10px', minWidth:0, display:'flex', flexDirection:'column', gap:6, justifyContent:'center'}}>
                  <span style={{fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase', color:active ? 'var(--accent)' : 'var(--text-dim)'}}>{entry.id}</span>
                  <span style={{fontSize:9, lineHeight:1.5, color:'var(--text-mid)'}}>{entry.tipologia}</span>
                  <span style={{fontSize:7, letterSpacing:'0.12em', textTransform:'uppercase', color:'var(--accent)'}}>Ver en volumen 3D</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function ThreeSdfLab({ onBack, onLibrary, grammar, entries = [], activeEntry, onSelectEntry }) {
  const mountRef    = useRef(null)
  const materialRef = useRef(null)
  const rendererRef = useRef(null)
  const draggingRef = useRef(null)
  const renderSceneRef = useRef(null)
  const frameRef = useRef(null)
  const idleTimerRef = useRef(null)
  const renderMsElRef = useRef(null)
  const animRafRef = useRef(null)
  // Target values for smooth uniform lerp — initialized to match uniform useMemo defaults
  const lerpTargets = useRef({
    uN:initialParams.n, uM:initialParams.m,
    uTaper:initialParams.taper, uTwist:initialParams.twist, uBend:initialParams.bend,
    uCavityY:initialParams.cavityY, uCavityRadius:initialParams.cavityRadius,
    uBlend:initialParams.blend,
    uBaseRadius:initialParams.baseRadius, uBodyRadius:initialParams.bodyRadius,
    uNeckRadius:initialParams.neckRadius, uHeadRadius:initialParams.headRadius,
    uNeckY:initialParams.neckY, uHeadY:initialParams.headY,
    uFlatness:initialParams.flatness,
    uReliefGradient:0.0, uModuleCount:6.0, uModuleScale:0.0, uGrooveDepth:0.0,
    uMatBaseColor:[0.44,0.28,0.16], uMatDeepColor:[0.32,0.17,0.08],
    uMatHotColor:[0.60,0.38,0.22], uMatSssColor:[0.55,0.30,0.18],
    uMatRoughness:0.90, uMatGrain:0.90, uMatPorosity:0.65, uMatPatina:0.60,
    uMatCavityDirt:0.92, uMatEdgeWear:0.52, uMatRelief:1.00, uMatScratches:0.30,
    uMatColorVar:0.70, uMatSheen:0.05, uMatSssStr:0.04,
  })

  const [params, setParams]         = useState(() => buildParamsFromGrammar(grammar))
  const [rotation, setRotation]     = useState({ x: -0.18, y: 0.52 })
  const [zoomLevel, setZoomLevel]   = useState(50)
  const [activePreset, setActive]   = useState(null)
  const [glbFiguraActive, setGlbFiguraActive] = useState(false)
  // Keeps the selected GLB mounted while switching temporarily to another preset.
  // Changing the corpus model intentionally remounts the renderer with the new URL.
  const [glbEverActivated, setGlbEverActivated] = useState(false)
  const [glbControls, setGlbControls] = useState(GLB_CONTROLS_DEFAULT)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [activeFamilyType, setActiveFamilyType] = useState(0)
  const [savedPresets, setSaved]    = useState(() => {
    try { return JSON.parse(localStorage.getItem('af-sdf-presets') || '[]') } catch { return [] }
  })
  const [activeMaterial, setActiveMaterial] = useState('terrosa')
  const [matParams, setMatParams] = useState(() => ({ ...MATERIAL_PRESETS[0] }))
  const modeledEntries = useMemo(() => getModeledCorpusEntries(entries), [entries])
  const sourceEntry = useMemo(
    () => entries.find(entry => entry.id === grammar?.sourceEntryId) ?? activeEntry ?? null,
    [activeEntry, entries, grammar?.sourceEntryId],
  )
  const activeModel = useMemo(() => getCorpus3DModel(sourceEntry?.id), [sourceEntry?.id])

  const uniforms = useMemo(() => ({
    uResolution:   { value: new THREE.Vector2(1, 1) },
    uTime:         { value: 0 },
    uN:            { value: initialParams.n },
    uM:            { value: initialParams.m },
    uTaper:        { value: initialParams.taper },
    uTwist:        { value: initialParams.twist },
    uBend:         { value: initialParams.bend },
    uCavityY:      { value: initialParams.cavityY },
    uCavityRadius: { value: initialParams.cavityRadius },
    uBlend:        { value: initialParams.blend },
    uRotX:         { value: -0.18 },
    uRotY:         { value: 0.52 },
    uZoom:         { value: 0.50 },
    uFamilyType:   { value: 0.0 },
    uBaseRadius:   { value: initialParams.baseRadius },
    uBodyRadius:   { value: initialParams.bodyRadius },
    uNeckRadius:   { value: initialParams.neckRadius },
    uHeadRadius:   { value: initialParams.headRadius },
    uNeckY:        { value: initialParams.neckY },
    uHeadY:        { value: initialParams.headY },
    uFlatness:       { value: initialParams.flatness },
    uReliefGradient: { value: 0.0 },
    uModuleCount:    { value: 6.0 },
    uModuleScale:    { value: 0.0 },
    uGrooveDepth:    { value: 0.0 },
    uMatBaseColor:  { value: new THREE.Vector3(0.44, 0.28, 0.16) },
    uMatDeepColor:  { value: new THREE.Vector3(0.32, 0.17, 0.08) },
    uMatHotColor:   { value: new THREE.Vector3(0.60, 0.38, 0.22) },
    uMatSssColor:   { value: new THREE.Vector3(0.55, 0.30, 0.18) },
    uMatRoughness:  { value: 0.90 },
    uMatGrain:      { value: 0.90 },
    uMatPorosity:   { value: 0.65 },
    uMatPatina:     { value: 0.60 },
    uMatCavityDirt: { value: 0.92 },
    uMatEdgeWear:   { value: 0.52 },
    uMatRelief:     { value: 1.00 },
    uMatScratches:  { value: 0.30 },
    uMatColorVar:   { value: 0.70 },
    uMatSheen:      { value: 0.05 },
    uMatSssStr:     { value: 0.04 },
  }), [])

  const requestRender = useCallback(() => {
    if (frameRef.current !== null) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      renderSceneRef.current?.()
    })
  }, [])

  // Self-terminating lerp loop — runs only while targets differ from current uniforms
  const startLerp = useCallback(() => {
    if (animRafRef.current !== null) return
    const tick = () => {
      const m = materialRef.current
      if (!m) { animRafRef.current = null; return }
      let alive = false
      for (const [key, target] of Object.entries(lerpTargets.current)) {
        const u = m.uniforms[key]; if (!u) continue
        const alpha = key.startsWith('uMat') ? 0.15 : 0.11
        if (Array.isArray(target)) {
          const v = u.value
          const dx=target[0]-v.x, dy=target[1]-v.y, dz=target[2]-v.z
          if (dx*dx+dy*dy+dz*dz > 1e-7) {
            v.x+=dx*alpha; v.y+=dy*alpha; v.z+=dz*alpha; alive=true
          }
        } else {
          const d = target - u.value
          if (Math.abs(d) > 3e-4) { u.value += d*alpha; alive=true }
        }
      }
      renderSceneRef.current?.()
      animRafRef.current = alive ? requestAnimationFrame(tick) : null
    }
    animRafRef.current = requestAnimationFrame(tick)
  }, [])

  // Three.js setup
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: true,  // required for export
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, RENDER_PIXEL_RATIO))
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
    mount.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const scene    = new THREE.Scene()
    const camera   = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const geometry = new THREE.PlaneGeometry(2, 2)
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms })
    materialRef.current = material
    scene.add(new THREE.Mesh(geometry, material))
    renderSceneRef.current = () => {
      const t0 = performance.now()
      renderer.render(scene, camera)
      if (renderMsElRef.current) renderMsElRef.current.textContent = `${(performance.now()-t0).toFixed(1)}ms`
    }

    const resize = () => {
      const { width: w, height: h } = mount.getBoundingClientRect()
      renderer.setSize(Math.max(1, w), Math.max(1, h), false)
      uniforms.uResolution.value.set(
        Math.max(1, w) * renderer.getPixelRatio(),
        Math.max(1, h) * renderer.getPixelRatio(),
      )
      requestRender()
    }

    resize()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current); frameRef.current = null
      }
      if (animRafRef.current !== null) {
        cancelAnimationFrame(animRafRef.current); animRafRef.current = null
      }
      geometry.dispose(); material.dispose(); renderer.dispose()
      renderer.domElement.remove()
      materialRef.current = null; rendererRef.current = null
      renderSceneRef.current = null
    }
  }, [requestRender, uniforms])

  // Sync shape uniforms via lerp targets (smooth transitions on preset changes)
  useEffect(() => {
    const t = lerpTargets.current
    t.uN=params.n; t.uM=params.m; t.uTaper=params.taper
    t.uTwist=params.twist; t.uBend=params.bend
    t.uCavityY=params.cavityY; t.uCavityRadius=params.cavityRadius
    t.uBlend=params.blend
    t.uBaseRadius=params.baseRadius; t.uBodyRadius=params.bodyRadius
    t.uNeckRadius=params.neckRadius; t.uHeadRadius=params.headRadius
    t.uNeckY=params.neckY; t.uHeadY=params.headY
    t.uFlatness=params.flatness; t.uReliefGradient=params.reliefGradient
    t.uModuleCount=params.moduleCount; t.uModuleScale=params.moduleScale
    t.uGrooveDepth=params.grooveDepth
    startLerp()
  }, [params, startLerp])

  useEffect(() => {
    const builtParams = buildParamsFromGrammar(grammar)
    setParams(builtParams); setActive(null); setGlbFiguraActive(false)
    const ff    = grammar?.formalFamily
    const m3    = grammar?.morphology3d
    const ffIdx = ff ? (FORMAL_FAMILY_INDEX[ff] ?? 2) : 2
    const m3Idx = m3 ? (FAMILY_INDEX[m3.familyHint] ?? 2) : 2
    // Prefer any non-figura (non-default) classification from either source.
    // formalFamily has richer 6-family taxonomy; morpho3d catches tipo-level hints
    // that formalFamily misses (e.g. motivo palmar in tipo → máscara).
    setActiveFamilyType(ffIdx !== 2 ? ffIdx : m3Idx)
    const pid = grammar?.sourceEntryId
    const geo = pid ? getPieceGeometry(pid) : null
    const familyNames = ['máscara', 'vasija', 'figura', 'módulos']
    const resolvedFamily = familyNames[ffIdx !== 2 ? ffIdx : m3Idx] ?? 'figura'
    console.log('[AF3D] morfología activa →', resolvedFamily, {
      fuente: pid ?? 'genérica',
      cluster: geo?.cluster ?? m3?.familyHint ?? '—',
      headRadius: builtParams.headRadius?.toFixed(3),
      bodyRadius: builtParams.bodyRadius?.toFixed(3),
      neckRadius: builtParams.neckRadius?.toFixed(3),
      moduleScale: builtParams.moduleScale?.toFixed(3),
      tocado: builtParams.headRadius > 0 ? `brim@${(0.82 + builtParams.headRadius * 0.30 * 0.72).toFixed(2)}` : '—',
      collar: `colR=${(builtParams.bodyRadius * 0.82 * 1.22).toFixed(3)}`,
      orejeras: builtParams.moduleScale > 0.01 ? `earRad=${(builtParams.moduleScale * 0.20).toFixed(3)}` : 'off',
    })
  }, [grammar])

  useEffect(() => {
    const m = materialRef.current; if (!m) return
    m.uniforms.uRotX.value = +rotation.x
    m.uniforms.uRotY.value = +rotation.y
    requestRender()
  }, [requestRender, rotation])

  useEffect(() => {
    const m = materialRef.current; if (!m) return
    m.uniforms.uZoom.value = zoomLevel / 100
    requestRender()
  }, [requestRender, zoomLevel])

  useEffect(() => {
    const m = materialRef.current; if (!m) return
    m.uniforms.uFamilyType.value = activeFamilyType
    requestRender()
  }, [activeFamilyType, requestRender])

  // Sync material uniforms via lerp targets (smooth preset/slider transitions)
  useEffect(() => {
    const t = lerpTargets.current
    t.uMatBaseColor=[...matParams.baseColor]; t.uMatDeepColor=[...matParams.deepColor]
    t.uMatHotColor=[...matParams.hotColor];  t.uMatSssColor=[...matParams.sssColor]
    t.uMatRoughness=matParams.roughness; t.uMatGrain=matParams.grain
    t.uMatPorosity=matParams.porosity; t.uMatPatina=matParams.patina
    t.uMatCavityDirt=matParams.cavityDirt; t.uMatEdgeWear=matParams.edgeWear
    t.uMatRelief=matParams.relief; t.uMatScratches=matParams.scratches
    t.uMatColorVar=matParams.colorVar; t.uMatSheen=matParams.sheen
    t.uMatSssStr=matParams.sssStr
    startLerp()
  }, [matParams, startLerp])

  // Handlers
  const patch = useCallback(key => value => {
    setParams(prev => ({ ...prev, [key]: value })); setActive(null)
  }, [])

  const patchGlb = useCallback(key => value => {
    setGlbControls(prev => ({ ...prev, [key]: value }))
  }, [])

  const resetGlbTransform = useCallback(() => {
    setGlbControls(prev => ({ ...prev, scale:1, scaleX:1, scaleY:1, scaleZ:1, rotY:0, tiltX:0 }))
  }, [])

  const patchMat = useCallback(key => value => {
    setMatParams(prev => ({ ...prev, [key]: value }))
  }, [])

  const applyMaterial = useCallback(preset => {
    setActiveMaterial(preset.id); setMatParams({ ...preset })
  }, [])

  const applyJCPreset = useCallback(preset => {
    const hasSelectedModel = Boolean(activeModel)
    const activatesGlb = preset.id === 'figura' && hasSelectedModel
    setParams({ ...initialParams, ...preset.params })
    setActive(preset.id)
    setGlbFiguraActive(activatesGlb)
    if (preset.id === 'figura') {
      if (hasSelectedModel) setGlbEverActivated(true)
      else setModelPickerOpen(true)
      setGlbControls(GLB_CONTROLS_DEFAULT)
    }
    setActiveFamilyType(preset.familyType)
    setActiveMaterial(preset.materialId)
    setMatParams({ ...preset.mat })
  }, [activeModel])

  useEffect(() => {
    if (!activeModel) return
    const figurePreset = JC_PRESETS.find(preset => preset.id === activeModel.presetId)
    if (figurePreset) applyJCPreset(figurePreset)
  }, [activeModel, applyJCPreset])

  const selectModeledEntry = useCallback(entry => {
    onSelectEntry?.(entry)
    setModelPickerOpen(false)
  }, [onSelectEntry])

  const applyPreset = useCallback(preset => {
    setParams({ ...initialParams, ...preset.params }); setActive(preset.id)
    setGlbFiguraActive(false)
    if (Number.isFinite(preset.familyType)) setActiveFamilyType(preset.familyType)
    if (preset.materialId && preset.mat) {
      setActiveMaterial(preset.materialId)
      setMatParams({ ...preset.mat })
    }
  }, [])

  const handleSave = useCallback(() => {
    const name = window.prompt('Nombre del preset:', `Variante ${savedPresets.length + 1}`)
    if (!name?.trim()) return
    const p = {
      id: `s-${Date.now()}`,
      name: name.trim(),
      params: { ...params },
      familyType: activeFamilyType,
      materialId: activeMaterial,
      mat: { ...matParams },
    }
    const next = [...savedPresets, p]
    setSaved(next); setActive(p.id)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
  }, [activeFamilyType, activeMaterial, matParams, params, savedPresets])

  const handleDuplicate = useCallback(() => {
    const src = activePreset
      ? (JC_PRESETS.find(p => p.id === activePreset) ?? savedPresets.find(p => p.id === activePreset))
      : null
    const baseName = src ? src.name : 'Variante'
    const p = {
      id: `d-${Date.now()}`,
      name: `${baseName} copia`,
      params: { ...params },
      familyType: activeFamilyType,
      materialId: activeMaterial,
      mat: { ...matParams },
    }
    const next = [...savedPresets, p]
    setSaved(next); setActive(p.id)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
  }, [activeFamilyType, activeMaterial, matParams, params, savedPresets, activePreset])

  const handleDelete = useCallback(id => {
    const next = savedPresets.filter(p => p.id !== id)
    setSaved(next)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
    if (activePreset === id) setActive(null)
  }, [savedPresets, activePreset])

  const handleExport = useCallback(() => {
    const r = rendererRef.current; if (!r) return
    try {
      renderSceneRef.current?.()
      const a = document.createElement('a')
      a.href = r.domElement.toDataURL('image/png')
      a.download = `ancestral-flux-${Date.now()}.png`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
    } catch (e) { console.error('export error', e) }
  }, [])

  const onPointerDown = e => {
    if (e.target.closest?.('button, input, [data-no-drag]')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = { x: e.clientX, y: e.clientY, rx: rotation.x, ry: rotation.y }
    if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null }
    const r = rendererRef.current; const m = mountRef.current
    if (r && m) {
      const { width: w, height: h } = m.getBoundingClientRect()
      r.setPixelRatio(RENDER_PIXEL_RATIO)
      r.setSize(Math.max(1, w), Math.max(1, h), false)
      uniforms.uResolution.value.set(Math.max(1, w) * RENDER_PIXEL_RATIO, Math.max(1, h) * RENDER_PIXEL_RATIO)
    }
  }
  const onPointerMove = e => {
    const d = draggingRef.current; if (!d) return
    setRotation({
      x: Math.max(-1.2, Math.min(1.2, d.rx + (e.clientY - d.y) * 0.006)),
      y: d.ry + (e.clientX - d.x) * 0.006,
    })
  }
  const onPointerUp = e => {
    draggingRef.current = null; e.currentTarget.releasePointerCapture?.(e.pointerId)
    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null
      const r = rendererRef.current; const m = mountRef.current; if (!r || !m) return
      // Cap at RENDER_PIXEL_RATIO (was 2.0) — avoids jarring res jump on Retina displays
      const ratio = Math.min(window.devicePixelRatio, RENDER_PIXEL_RATIO)
      const { width: w, height: h } = m.getBoundingClientRect()
      r.setPixelRatio(ratio)
      r.setSize(Math.max(1, w), Math.max(1, h), false)
      uniforms.uResolution.value.set(Math.max(1, w) * ratio, Math.max(1, h) * ratio)
      requestRender()
    }, 150)
  }

  const resetView = useCallback(() => {
    setRotation({ x: -0.18, y: 0.52 })
    setZoomLevel(50)
  }, [])

  const activeLabel = glbFiguraActive && sourceEntry
    ? `${sourceEntry.id} · ${sourceEntry.tipologia}`
    : activePreset
      ? (JC_PRESETS.find(p => p.id === activePreset) ?? savedPresets.find(p => p.id === activePreset))?.name
      : null

  return (
    <div className="af-volume-shell" style={{
      height:'100vh', width:'100vw', display:'grid', gridTemplateColumns:'minmax(0, 1fr) minmax(340px, 412px)',
      background:'#F3F0E9', fontFamily:"'Space Mono', monospace", overflow:'hidden',
      '--bg':'#F3F0E9',
      '--surface':'#FBFAF7',
      '--surface-raised':'#EFEAE2',
      '--border':'#D7D2C9',
      '--border-strong':'#B8B0A4',
      '--text':'#171614',
      '--text-mid':'#55524D',
      '--text-dim':'#8B867E',
      '--accent':'#A85E35',
    }}>
      <main className="af-volume-stage"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        style={{
          position:'relative',
          minWidth:0,
          overflow:'hidden',
          cursor:'grab',
          background:'radial-gradient(circle at 50% 36%, rgba(255,255,255,0.96), rgba(244,239,233,0.88) 42%, rgba(234,225,214,0.92) 100%)',
        }}
      >
        <div ref={mountRef} style={{position:'absolute', inset:0}}/>
        {/* GLB model overlay — mounted once on first figura activation, never unmounted.
            Visibility CSS shows/hides it without destroying the renderer or reloading the GLB.
            The SDF canvas renders behind it at all times; the GLB's opaque background covers it. */}
        {glbEverActivated && activeModel && (
          <div style={{
            position: 'absolute', inset: 0,
            visibility: glbFiguraActive ? 'visible' : 'hidden',
            pointerEvents: glbFiguraActive ? 'auto' : 'none',
          }}>
            <JamaCoaqueFigureModel
              key={activeModel.id}
              modelUrl={activeModel.url}
              rotation={rotation}
              zoom={zoomLevel}
              glbControls={glbControls}
            />
          </div>
        )}
        <div className="af-volume-topbar" style={{
          position:'absolute', inset:0, pointerEvents:'none',
          background:'radial-gradient(circle at 50% 40%, rgba(255,255,255,0) 0%, rgba(255,255,255,0) 48%, rgba(218,206,192,0.18) 72%, rgba(228,218,206,0.42) 100%)',
        }}/>
        <div style={{
          position:'absolute', left:'50%', top:'50%', transform:'translate(-50%, -50%)',
          width:'min(760px, 72vw)', aspectRatio:'1 / 1', borderRadius:'50%', border:'1px dashed rgba(190, 170, 150, 0.28)', pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', left:'50%', top:'50%', transform:'translate(-50%, -50%)',
          width:'min(620px, 58vw)', aspectRatio:'1 / 1', borderRadius:'50%', border:'1px dashed rgba(190, 170, 150, 0.18)', pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', left:'50%', bottom:118, transform:'translateX(-50%)',
          width:480, height:64, borderRadius:'50%', filter:'blur(28px)',
          background:'radial-gradient(circle, rgba(100, 68, 38, 0.46), rgba(100, 68, 38, 0.10) 54%, rgba(100, 68, 38, 0) 74%)',
          pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', top:28, left:32, right:28, display:'flex', alignItems:'center', justifyContent:'space-between', gap:16,
          minWidth:0,
        }}>
          <div className="af-volume-identity" style={{
            display:'flex', alignItems:'center', gap:14,
            padding:'14px 18px', borderRadius:18, border:'1px solid var(--border)',
            background:'rgba(255,255,255,0.74)', backdropFilter:'blur(20px)', boxShadow:'0 12px 28px rgba(136, 112, 88, 0.10)',
          }}>
            <div style={{display:'flex', alignItems:'center', gap:12}}>
              <span style={{width:10,height:10,borderRadius:'50%',background:'var(--accent)',display:'inline-block',boxShadow:'0 0 0 6px rgba(200,120,64,0.10)'}}/>
              <div>
                <div style={{fontFamily:"'Syne', sans-serif", fontSize:14, fontWeight:700, color:'var(--text)', letterSpacing:'0.02em'}}>Ancestral Flux</div>
                <div style={{fontSize:9, color:'var(--text-dim)', letterSpacing:'0.16em', textTransform:'uppercase'}}>Laboratorio · 3D</div>
              </div>
            </div>
          </div>
          <button className="af-volume-back" onClick={onBack} style={{
            padding:'14px 18px', borderRadius:16, border:'1px solid var(--border)', flexShrink:0,
            background:'rgba(255,255,255,0.74)', backdropFilter:'blur(20px)', boxShadow:'0 12px 28px rgba(136, 112, 88, 0.10)',
            color:'var(--text-mid)', fontSize:10, letterSpacing:'0.14em', textTransform:'uppercase', cursor:'pointer',
            fontFamily:"'Space Mono', monospace",
          }}>← Volver</button>
        </div>

        {/* ── Tipología Jama-Coaque selector ────────────────────────────── */}
        <div className="af-volume-typology" data-no-drag style={{
          position:'absolute', bottom:30, left:'50%', transform:'translateX(-50%)',
          display:'flex', alignItems:'center', gap:6, padding:'8px 12px', borderRadius:12,
          background:'rgba(18,12,8,0.78)', backdropFilter:'blur(14px)',
          border:'1px solid rgba(255,255,255,0.10)', zIndex:10, userSelect:'none',
        }}>
          <span style={{fontSize:7, letterSpacing:'0.22em', color:'rgba(190,155,115,0.60)', fontFamily:"'Space Mono',monospace", textTransform:'uppercase', marginRight:6}}>Tipología</span>
          {[
            { presetId:'mascara', label:'Máscara ceremonial' },
            { presetId:'vaso', label:'Vaso ritual' },
            { presetId:'figura', label:'Figura antropomorfa' },
            { presetId:'escultorico', label:'Módulos ornamentales' },
          ].map(({ presetId, label }) => {
            const preset = JC_PRESETS.find(p => p.id === presetId)
            const active = activePreset === presetId
            return (
            <button key={presetId} onClick={() => preset && applyJCPreset(preset)} style={{
              padding:'6px 13px', borderRadius:7, cursor:'pointer',
              fontFamily:"'Space Mono',monospace", fontSize:8, letterSpacing:'0.12em',
              transition:'all 100ms',
              border: active ? '1px solid rgba(190,155,115,0.75)' : '1px solid rgba(255,255,255,0.14)',
              background: active ? 'rgba(190,155,115,0.16)' : 'transparent',
              color: active ? '#c49b72' : 'rgba(255,255,255,0.45)',
            }}>{label}</button>
            )
          })}
        </div>

        <div style={{position:'absolute', left:36, top:150, display:'flex', flexDirection:'column', gap:12}}>
          <ViewTool label="Centrar" onClick={resetView}/>
          <ViewTool label="Alejar" onClick={() => setZoomLevel(z => Math.max(35, z - 15))}/>
          <ViewTool label="Acercar" onClick={() => setZoomLevel(z => Math.min(160, z + 15))}/>
        </div>
        <div style={{
          position:'absolute', left:38, bottom:54, display:'flex', flexDirection:'column', gap:16, width:260,
        }}>
          <div className="af-volume-help" style={{
            border:'1px solid var(--border)', borderRadius:18, background:'rgba(255,255,255,0.76)',
            boxShadow:'0 14px 34px rgba(120, 96, 72, 0.10)', backdropFilter:'blur(18px)', padding:'16px 18px',
          }}>
            <div style={{fontSize:9, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--text-dim)', marginBottom:12}}>Consejo</div>
            <p style={{fontSize:12, lineHeight:1.7, color:'var(--text-mid)'}}>Usa clic y arrastre para rotar la pieza. Esta vista clara mejora la lectura del volumen y los relieves.</p>
          </div>
        </div>
        <div style={{
          position:'absolute', left:32, right:28, bottom:20, display:'flex', alignItems:'center', justifyContent:'space-between',
          gap:14, minWidth:0, fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase', color:'rgba(141, 116, 97, 0.86)',
        }}>
          <span style={{minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>SDF · base → cuerpo → cuello → corona · twist · bend · cavidades</span>
          <span ref={renderMsElRef} style={{flexShrink:0, color:'rgba(141,116,97,0.55)', fontVariantNumeric:'tabular-nums'}}>—</span>
          <div className="af-volume-zoom"
            onPointerDown={e => e.stopPropagation()}
            style={{
              display:'flex', alignItems:'center', gap:0,
              border:'1px solid var(--border)', borderRadius:14, overflow:'hidden',
              background:'rgba(255,255,255,0.74)', boxShadow:'0 12px 28px rgba(136, 112, 88, 0.10)', flexShrink:0,
            }}
          >
            <button onClick={() => setZoomLevel(z => Math.max(35, z - 10))} style={zoomBtnStyle}>−</button>
            <span style={{padding:'12px 16px', color:'var(--text-mid)'}}>{zoomLevel}%</span>
            <button onClick={() => setZoomLevel(z => Math.min(160, z + 10))} style={zoomBtnStyle}>+</button>
          </div>
        </div>
      </main>

      <aside className="af-volume-panel" style={{
        borderLeft:'1px solid var(--border)', background:'linear-gradient(180deg, #f7f2ec, #f2ece5)',
        display:'flex', flexDirection:'column', overflow:'hidden', color:'var(--text)', padding:'18px 18px 0',
        minWidth:0, boxSizing:'border-box',
      }}>
        <header className="af-volume-header" style={{
          padding:'16px 18px', border:'1px solid var(--border)', borderRadius:22,
          display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexShrink:0,
          background:'rgba(255,255,255,0.78)', boxShadow:'0 14px 34px rgba(120, 96, 72, 0.10)', backdropFilter:'blur(20px)',
          minWidth:0, overflow:'hidden',
        }}>
          <div style={{minWidth:0}}>
            <div style={{fontFamily:"'Syne', sans-serif", fontSize:15, fontWeight:700, letterSpacing:'0.04em', color:'var(--text)'}}>
              Ancestral Flux
            </div>
            <div style={{
              fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase',
              color: activeLabel ? 'var(--accent)' : 'var(--text-dim)', marginTop:3,
              fontFamily:"'Space Mono', monospace", overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
            }}>
              {activeLabel ?? 'volumen · exploración libre'}
            </div>
          </div>
          {onLibrary && <button onClick={onLibrary} style={{padding:'8px 12px',border:'1px solid var(--border)',background:'white',cursor:'pointer'}}>Biblioteca</button>}
        </header>

        <div style={{flex:1, minHeight:0, overflowY:'auto', overflowX:'hidden', padding:'14px 2px 28px', display:'flex', flexDirection:'column', gap:14, minWidth:0}}>

          {glbFiguraActive ? (
            // ── Panel GLB — Figura antropomorfa ──────────────────────────────
            <>
              <section style={panelCardStyle}>
                <SectionHeader num="01" title="Pieza del repositorio" eyebrow="modelo 3D"/>
                <div style={{display:'grid', gridTemplateColumns:'72px minmax(0, 1fr)', gap:12, alignItems:'center', marginBottom:12}}>
                  <img
                    src={`/${sourceEntry.imagen_fuente.ruta}`}
                    alt={sourceEntry.tipologia}
                    style={{width:72, height:72, objectFit:'cover', display:'block', border:'1px solid var(--border)'}}
                  />
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--accent)', marginBottom:5}}>{sourceEntry.id}</div>
                    <div style={{fontSize:8, lineHeight:1.55, color:'var(--text-mid)'}}>{sourceEntry.tipologia}</div>
                  </div>
                </div>
                <ActionBtn onClick={() => setModelPickerOpen(true)}>escoger otra pieza</ActionBtn>
                {activeModel?.representation && (
                  <p style={{fontSize:10, lineHeight:1.6, color:'var(--text-mid)', marginTop:10}}>
                    {activeModel.representation}. Modelo interpretativo a partir de una imagen; no es un escaneo del objeto original.
                  </p>
                )}
                {activeModel?.attributionNote && (
                  <p style={{fontSize:10, lineHeight:1.6, color:'var(--text-mid)', marginTop:8}}>{activeModel.attributionNote}</p>
                )}
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="02" title="Forma global" eyebrow="escala"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="escala general" value={glbControls.scale}  min={0.4} max={2.0} onChange={patchGlb('scale')}/>
                  <SliderRow label="ancho X"        value={glbControls.scaleX} min={0.4} max={2.0} onChange={patchGlb('scaleX')}/>
                  <SliderRow label="altura Y"       value={glbControls.scaleY} min={0.4} max={2.0} onChange={patchGlb('scaleY')}/>
                  <SliderRow label="profundidad Z"  value={glbControls.scaleZ} min={0.4} max={2.0} onChange={patchGlb('scaleZ')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="03" title="Orientación" eyebrow="gesto"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="rotación Y"   value={glbControls.rotY}  min={-3.14} max={3.14}
                    onChange={patchGlb('rotY')} format={v => `${v.toFixed(2)} rad`}/>
                  <SliderRow label="inclinación X" value={glbControls.tiltX} min={-0.65} max={0.65}
                    onChange={patchGlb('tiltX')}/>
                  <ActionBtn onClick={resetGlbTransform}>centrar modelo</ActionBtn>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="04" title="Superficie" eyebrow="material GLB"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="rugosidad"          value={glbControls.roughness}    min={0.1} max={1.0} onChange={patchGlb('roughness')}/>
                  <SliderRow label="brillo superficial" value={glbControls.sheen}        min={0}   max={1.0} onChange={patchGlb('sheen')}/>
                  <SliderRow label="variación cromática"value={glbControls.colorVar}     min={0}   max={1.0} onChange={patchGlb('colorVar')}/>
                  <SliderRow label="intensidad textura" value={glbControls.texIntensity} min={0}   max={1.0} onChange={patchGlb('texIntensity')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="05" title="Arquetipos" eyebrow="jama-coaque"/>
                <div style={{display:'flex', flexDirection:'column', gap:5}}>
                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:5}}>
                    {JC_PRESETS.map(p => {
                      const active = activePreset === p.id
                      return (
                        <button key={p.id} onClick={() => applyJCPreset(p)} style={{
                          padding:'9px 8px', cursor:'pointer', borderRadius:6, textAlign:'left',
                          fontFamily:"'Space Mono', monospace", lineHeight:1.45,
                          border:`1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                          background: active ? 'rgba(200,120,64,0.10)' : 'rgba(255,255,255,0.55)',
                          color: active ? 'var(--text)' : 'var(--text-mid)',
                          transition:'all 100ms',
                        }}>
                          <div style={{fontSize:7, letterSpacing:'0.18em', color: active ? 'var(--accent)' : 'var(--text-dim)', marginBottom:3}}>{p.tag}</div>
                          <div style={{fontSize:8, fontWeight:600, letterSpacing:'0.06em', marginBottom:3}}>{p.name}</div>
                          <div style={{fontSize:7, letterSpacing:'0.05em', color:'var(--text-dim)', lineHeight:1.4}}>{p.desc}</div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="06" title="Vista" eyebrow="escena"/>
                <div style={{display:'flex', flexDirection:'column', gap:10}}>
                  <SliderRow label="zoom" value={zoomLevel} min={35} max={160} step={1}
                    onChange={v => setZoomLevel(v)} format={v => `${v}%`}/>
                  <ActionBtn onClick={resetView}>centrar vista</ActionBtn>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="07" title="Exportación" eyebrow="salida"/>
                <div style={{display:'flex', flexDirection:'column', gap:8}}>
                  <ActionBtn primary onClick={handleExport}>exportar imagen</ActionBtn>
                </div>
              </section>
            </>
          ) : (
            // ── Panel SDF — todos los demás modos ────────────────────────────
            <>
              <section style={panelCardStyle}>
                <SectionHeader num="01" title="Registro corporal" eyebrow="volumen · eje"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="forma xz"      value={params.n}      min={2}     max={4.2}  onChange={patch('n')}/>
                  <SliderRow label="masa vertical"  value={params.m}      min={1.2}   max={3.2}  onChange={patch('m')}/>
                  <SliderRow label="compacidad"     value={params.taper}  min={-0.18} max={0.55} onChange={patch('taper')}/>
                  <SliderRow label="planitud"       value={params.flatness} min={0.0} max={1.0}  onChange={patch('flatness')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="02" title="Zonas" eyebrow="articulación · silueta"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="corona" value={params.headRadius} min={0.1} max={2.0} onChange={patch('headRadius')}/>
                  <SliderRow label="cuerpo" value={params.bodyRadius} min={0.1} max={2.0} onChange={patch('bodyRadius')}/>
                  <SliderRow label="cuello" value={params.neckRadius} min={0.1} max={1.5} onChange={patch('neckRadius')}/>
                  <SliderRow label="base"   value={params.baseRadius} min={0.1} max={1.5} onChange={patch('baseRadius')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="03" title="Gesto" eyebrow="plano · tensión"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="torsión"   value={params.twist} min={0}     max={1.57} onChange={patch('twist')}
                    format={v => `${v.toFixed(2)} rad`}/>
                  <SliderRow label="curvatura" value={params.bend}  min={-0.65} max={0.65} onChange={patch('bend')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="04" title="Gramática ornamental" eyebrow="relieve · módulos"/>
                <div style={{display:'flex', flexDirection:'column', gap:14}}>
                  <SliderRow label="gradiente relieve"  value={params.reliefGradient} min={0}   max={1}    onChange={patch('reliefGradient')}/>
                  <SliderRow label="módulos"            value={params.moduleCount}    min={1}   max={12}   step={1} onChange={patch('moduleCount')} format={v=>v.toFixed(0)}/>
                  <SliderRow label="escala módulo"      value={params.moduleScale}    min={0}   max={0.3}  onChange={patch('moduleScale')}/>
                  <SliderRow label="profundidad surco"  value={params.grooveDepth}    min={0}   max={0.12} onChange={patch('grooveDepth')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="05" title="Materialidad cerámica" eyebrow="superficie · huella"/>
                <div style={{display:'flex', flexDirection:'column', gap:12}}>
                  <SubGroup label="textura"/>
                  <SliderRow label="rugosidad"           value={matParams.roughness}  min={0.4} max={1.0} onChange={patchMat('roughness')}/>
                  <SliderRow label="brillo superficial"  value={matParams.sheen}      min={0}   max={1.0} onChange={patchMat('sheen')}/>
                  <SliderRow label="grano"               value={matParams.grain}      min={0}   max={1.0} onChange={patchMat('grain')}/>
                  <SliderRow label="porosidad"           value={matParams.porosity}   min={0}   max={1.0} onChange={patchMat('porosity')}/>
                  <SubGroup label="envejecimiento"/>
                  <SliderRow label="pátina"              value={matParams.patina}     min={0}   max={1.0} onChange={patchMat('patina')}/>
                  <SliderRow label="suciedad cavidades"  value={matParams.cavityDirt} min={0}   max={1.0} onChange={patchMat('cavityDirt')}/>
                  <SliderRow label="desgaste bordes"     value={matParams.edgeWear}   min={0}   max={1.0} onChange={patchMat('edgeWear')}/>
                  <SubGroup label="relieve"/>
                  <SliderRow label="relieve superficial" value={matParams.relief}     min={0}   max={1.0} onChange={patchMat('relief')}/>
                  <SliderRow label="rasguños"            value={matParams.scratches}  min={0}   max={1.0} onChange={patchMat('scratches')}/>
                  <SliderRow label="variación cromática" value={matParams.colorVar}   min={0}   max={1.0} onChange={patchMat('colorVar')}/>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="06" title="Arquetipos" eyebrow="jama-coaque"/>
                <div style={{display:'flex', flexDirection:'column', gap:5}}>
                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:5}}>
                    {JC_PRESETS.map(p => {
                      const active = activePreset === p.id
                      return (
                        <button key={p.id} onClick={() => applyJCPreset(p)} style={{
                          padding:'9px 8px', cursor:'pointer', borderRadius:6, textAlign:'left',
                          fontFamily:"'Space Mono', monospace", lineHeight:1.45,
                          border:`1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                          background: active ? 'rgba(200,120,64,0.10)' : 'rgba(255,255,255,0.55)',
                          color: active ? 'var(--text)' : 'var(--text-mid)',
                          transition:'all 100ms',
                        }}>
                          <div style={{fontSize:7, letterSpacing:'0.18em', color: active ? 'var(--accent)' : 'var(--text-dim)', marginBottom:3}}>{p.tag}</div>
                          <div style={{fontSize:8, fontWeight:600, letterSpacing:'0.06em', marginBottom:3}}>{p.name}</div>
                          <div style={{fontSize:7, letterSpacing:'0.05em', color:'var(--text-dim)', lineHeight:1.4}}>{p.desc}</div>
                        </button>
                      )
                    })}
                  </div>
                  {savedPresets.length > 0 && <>
                    <div style={{height:1, background:'var(--border)', margin:'4px 0'}}/>
                    <div style={{fontSize:7, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--text-dim)', fontFamily:"'Space Mono', monospace", marginBottom:2}}>guardados</div>
                    {savedPresets.map(p => (
                      <PresetChip key={p.id} name={p.name} active={activePreset === p.id}
                        onClick={() => applyPreset(p)} onDelete={() => handleDelete(p.id)}/>
                    ))}
                  </>}
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="07" title="Acabado" eyebrow="cocción · material"/>
                <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:4}}>
                  {MATERIAL_PRESETS.map(p => (
                    <button key={p.id} onClick={() => applyMaterial(p)} style={{
                      padding:'8px 7px', cursor:'pointer', borderRadius:6, textAlign:'left',
                      fontFamily:"'Space Mono', monospace", fontSize:8, letterSpacing:'0.05em',
                      lineHeight:1.4,
                      border:`1px solid ${activeMaterial === p.id ? 'var(--accent)' : 'var(--border)'}`,
                      background: activeMaterial === p.id ? 'rgba(200,120,64,0.10)' : 'rgba(255,255,255,0.55)',
                      color: activeMaterial === p.id ? 'var(--text)' : 'var(--text-mid)',
                      transition:'all 100ms',
                    }}>
                      <div style={{fontSize:7, letterSpacing:'0.14em', marginBottom:3, color: activeMaterial === p.id ? 'var(--accent)' : 'var(--text-dim)'}}>{p.tag}</div>
                      {p.label}
                    </button>
                  ))}
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="08" title="Vista" eyebrow="escena"/>
                <div style={{display:'flex', flexDirection:'column', gap:10}}>
                  <SliderRow label="zoom" value={zoomLevel} min={35} max={160} step={1}
                    onChange={v => setZoomLevel(v)} format={v => `${v}%`}/>
                  <ActionBtn onClick={resetView}>centrar vista</ActionBtn>
                </div>
              </section>

              <section style={panelCardStyle}>
                <SectionHeader num="09" title="Exportación" eyebrow="salida"/>
                <div style={{display:'flex', flexDirection:'column', gap:8}}>
                  <ActionBtn primary onClick={handleExport}>exportar imagen</ActionBtn>
                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:6}}>
                    <ActionBtn onClick={handleSave}>guardar preset</ActionBtn>
                    <ActionBtn onClick={handleDuplicate}>duplicar</ActionBtn>
                  </div>
                  <button
                    onClick={() => { setParams(buildParamsFromGrammar(grammar)); setActive(null) }}
                    style={{
                      background:'none', border:'none', color:'var(--text-dim)', fontSize:8,
                      letterSpacing:'0.12em', textTransform:'uppercase', cursor:'pointer',
                      fontFamily:"'Space Mono', monospace", padding:'3px',
                    }}
                  >reset sistema</button>
                </div>
              </section>
            </>
          )}

        </div>
      </aside>
      {modelPickerOpen && (
        <ModelRepositoryPicker
          entries={modeledEntries}
          activeId={sourceEntry?.id}
          onSelect={selectModeledEntry}
          onClose={() => setModelPickerOpen(false)}
        />
      )}
    </div>
  )
}

const zoomBtnStyle = {
  width:42,
  height:42,
  border:'none',
  borderRight:'1px solid var(--border)',
  background:'transparent',
  color:'var(--text-mid)',
  cursor:'pointer',
  fontSize:22,
  lineHeight:1,
}

const panelCardStyle = {
  border:'1px solid var(--border)',
  borderRadius:2,
  background:'var(--surface)',
  boxShadow:'none',
  padding:'18px 18px 16px',
  minWidth:0,
  boxSizing:'border-box',
  flexShrink:0,
}
