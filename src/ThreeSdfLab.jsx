import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  grammarStateToSdfInput,
  sdfParamsToShaderControls,
  translate2DGrammarToSdfParams,
} from './lib/sdf-grammar.js'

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

const float MAX_DISTANCE = 10.0;
const float EPSILON = 0.001;
const int MAX_STEPS = 100;

// ── Tunable material constants ────────────────────────────────────────────────
// BUMP_STRENGTH  : 0.0 = smooth, 0.4 = strong micro-relief
// ROUGHNESS_BASE : 0.0 = glossy, 1.0 = fully matte
// TEXTURE_SCALE  : macro FBM frequency (larger = finer grain)
// MICRO_SCALE    : micro FBM frequency
// AO_STRENGTH    : 0.0 = no AO, 1.0 = strong cavity darkening
const float BUMP_STRENGTH  = 0.30;
const float ROUGHNESS_BASE = 0.86;
const float TEXTURE_SCALE  = 2.6;
const float MICRO_SCALE    = 10.5;
const float AO_STRENGTH    = 0.70;

// ── Helpers ───────────────────────────────────────────────────────────────────
float saturate(float v) { return clamp(v, 0.0, 1.0); }
float smooth01(float e0, float e1, float x) { return smoothstep(e0, e1, x); }
mat2 rot2(float a) { float s=sin(a),c=cos(a); return mat2(c,-s,s,c); }
mat3 rotX(float a) { float s=sin(a),c=cos(a); return mat3(1,0,0,0,c,-s,0,s,c); }
mat3 rotY(float a) { float s=sin(a),c=cos(a); return mat3(c,0,s,0,1,0,-s,0,c); }
float smax(float a,float b,float k) {
  float h=saturate(0.5-0.5*(b-a)/k); return mix(b,a,h)+k*h*(1.0-h);
}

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
  for(int i=0;i<4;i++){v+=a*valueNoise(p); p=p*2.2+vec3(1.7,9.2,3.4); a*=0.5;}
  return v;
}

// ── SDF ───────────────────────────────────────────────────────────────────────
float profileByY(float y) {
  float r=mix(0.55,0.75,smoothstep(-0.48,-0.32,y));
  r=mix(r,0.35,smoothstep(-0.08,0.08,y));
  return mix(r,1.05,smoothstep(0.32,0.48,y));
}
vec3 deform(vec3 p) {
  float t=saturate((p.y+1.28)/2.72);
  float base=1.0-smooth01(0.05,0.34,t);
  p.xz*=1.0+uTaper*0.08;
  p.xz=rot2(uTwist*0.58*smooth01(0.08,1.0,t))*p.xz;
  p.x+=uBend*t*(1.0-t)*2.72;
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
float sdf(vec3 p) {
  vec3 q=deform(p); float d=superellipsoid(q);
  d=max(d,-(p.y+1.17));
  vec3 c1=vec3(0.34, 0.53+uCavityY*0.22, 0.34);
  vec3 c2=vec3(-0.34,-0.08-uCavityY*0.12,-0.30);
  vec3 c3=vec3(0.08,0.98,-0.36);
  d=smax(d,-ellipsoidSdf(q,c1,vec3(uCavityRadius*0.95,uCavityRadius*1.35,uCavityRadius*0.62)),uBlend*0.72);
  d=smax(d,-ellipsoidSdf(q,c2,vec3(uCavityRadius*0.78,uCavityRadius*1.05,uCavityRadius*0.58)),uBlend*0.62);
  d=smax(d,-sphereSdf(q,c3,uCavityRadius*0.48),uBlend*0.55);
  return d;
}
vec3 estimateNormal(vec3 p) {
  vec2 e=vec2(EPSILON,0.0);
  return normalize(vec3(
    sdf(p+e.xyy)-sdf(p-e.xyy),
    sdf(p+e.yxy)-sdf(p-e.yxy),
    sdf(p+e.yyx)-sdf(p-e.yyx)));
}
bool raymarch(vec3 ro,vec3 rd,out vec3 hit,out float travel){
  float t=0.0;
  for(int i=0;i<MAX_STEPS;i++){
    vec3 p=ro+rd*t; float d=sdf(p);
    if(d<EPSILON){hit=p;travel=t;return true;}
    t+=clamp(d*0.55,EPSILON,0.045);
    if(t>MAX_DISTANCE)break;
  }
  hit=ro+rd*t; travel=t; return false;
}

// ── Geometric AO (3 SDF samples along normal) ─────────────────────────────────
float calcAO(vec3 p, vec3 n) {
  float ao=0.0, sca=1.0;
  for(int i=1;i<=3;i++){
    float h=0.05*float(i);
    ao+=max(h-sdf(p+n*h),0.0)*sca;
    sca*=0.85;
  }
  return saturate(1.0-AO_STRENGTH*ao*6.0);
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

void main() {
  vec2 uv=vUv*2.0-1.0;
  uv.x*=uResolution.x/uResolution.y;
  vec3 ro=vec3(0.0,0.0,3.0);
  vec3 rd=normalize(vec3(uv,-1.8));
  mat3 viewRot=rotY(uRotY)*rotX(uRotX);
  ro=viewRot*ro; rd=viewRot*rd;

  vec3 hit; float travel;
  bool ok=raymarch(ro,rd,hit,travel);

  // Warm light studio background
  vec3 bgTop=vec3(0.98,0.97,0.95);
  vec3 bgBot=vec3(0.93,0.90,0.86);
  vec3 color=mix(bgBot,bgTop,vUv.y);

  if(ok){
    vec3 geomN=estimateNormal(hit);
    vec3 V=-rd;

    // ── Procedural surface texture ───────────────────────────────────────────
    float fMacro=fbm(hit*TEXTURE_SCALE);
    // Forward-difference gradient of macro FBM → bump
    float eps2=0.024;
    vec3 bumpGrad=vec3(
      fbm(hit*TEXTURE_SCALE+vec3(eps2,0.0,0.0))-fMacro,
      fbm(hit*TEXTURE_SCALE+vec3(0.0,eps2,0.0))-fMacro,
      fbm(hit*TEXTURE_SCALE+vec3(0.0,0.0,eps2))-fMacro
    )*(1.0/eps2);
    float fMicro=fbm(hit*MICRO_SCALE+vec3(4.3,2.1,7.8));

    // Perturbed normal
    vec3 N=normalize(geomN+bumpGrad*BUMP_STRENGTH);

    // ── Terracotta albedo with tonal variation ───────────────────────────────
    // Adjustable: change these three vec3 values to shift the clay palette
    vec3 cDark =vec3(0.50,0.24,0.12);   // deep clay / shadow pockets
    vec3 cBase =vec3(0.75,0.41,0.25);   // warm terracotta base
    vec3 cLight=vec3(0.87,0.60,0.42);   // sun-dried highlight
    vec3 albedo=mix(cDark, cBase, smoothstep(0.28,0.68,fMacro));
    albedo=mix(albedo, cLight, smoothstep(0.60,0.85,fMacro*0.55+fMicro*0.45)*0.52);
    // Height gradient: base rim slightly darker
    float yNorm=saturate((hit.y+1.17)/2.61);
    albedo*=mix(0.78,1.0,smoothstep(0.0,0.28,yNorm));

    // ── Roughness ────────────────────────────────────────────────────────────
    float roughness=ROUGHNESS_BASE-fMicro*0.16;

    // ── Studio lights ────────────────────────────────────────────────────────
    // Key: warm, upper-left
    vec3 keyD=normalize(vec3(-1.3,1.5,0.9));
    vec3 keyC=vec3(1.00,0.90,0.76)*0.95;
    // Fill: cool, right side, very dim
    vec3 filD=normalize(vec3(1.2,0.2,-0.7));
    vec3 filC=vec3(0.62,0.68,0.76)*0.16;
    // Rim: warm top-back
    vec3 rimD=normalize(vec3(0.2,1.0,-1.2));
    vec3 rimC=vec3(0.95,0.72,0.48)*0.22;
    // Ambient: warm, very low
    vec3 ambC=vec3(0.90,0.84,0.76)*0.22;

    float keyDiff=orenNayar(keyD,V,N,roughness);
    float filDiff=orenNayar(filD,V,N,roughness);
    float rimDiff=orenNayar(rimD,V,N,roughness);

    // Ceramic micro-specular (very low intensity — matte but not dead)
    vec3 H=normalize(keyD+V);
    float spec=pow(max(dot(N,H),0.0),22.0)*0.03;

    // Geometric ambient occlusion
    float ao=calcAO(hit,geomN);

    color  = albedo*keyC*keyDiff;
    color += albedo*filC*filDiff;
    color += albedo*rimC*rimDiff;
    color += albedo*ambC;
    color += vec3(1.0,0.86,0.64)*spec;
    color *= ao;
  }

  float vignette=smoothstep(1.32,0.34,length(uv));
  color*=0.86+0.14*vignette;
  gl_FragColor=vec4(color,1.0);
}
`

// ─── Params ───────────────────────────────────────────────────────────────────
const initialParams = {
  n: 2.5, m: 1.8, taper: 0.24, twist: 1.18, bend: 0.24,
  cavityY: 0.24, cavityRadius: 0.35, blend: 0.56,
  baseRadius: 0.42, bodyRadius: 0.80, neckRadius: 0.24, headRadius: 1.00,
  shoulderY: -0.08, neckY: 0.18, headY: 0.52, cavityDepth: 0.34,
}

function buildParamsFromGrammar(grammar) {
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
  const morphology =
    regime === 'radial' ? 'bell-idol' :
    regime === 'banded' ? 'columnar' :
    regime === 'clustered' ? 'totemic' :
    grammar?.symmetry === 'bilateral' ? 'axial-idol' :
    'totemic'

  const familyProfile =
    morphology === 'bell-idol' ? {
      baseRadius: 0.40, bodyRadius: 0.86, neckRadius: 0.22, headRadius: 1.08,
      shoulderY: -0.02, neckY: 0.24, headY: 0.56, cavityDepth: 0.40,
    } :
    morphology === 'columnar' ? {
      baseRadius: 0.56, bodyRadius: 0.72, neckRadius: 0.34, headRadius: 0.86,
      shoulderY: -0.16, neckY: 0.16, headY: 0.48, cavityDepth: 0.26,
    } :
    morphology === 'axial-idol' ? {
      baseRadius: 0.42, bodyRadius: 0.80, neckRadius: 0.24, headRadius: 1.00,
      shoulderY: -0.08, neckY: 0.18, headY: 0.52, cavityDepth: 0.34,
    } : {
      baseRadius: 0.36, bodyRadius: 0.70, neckRadius: 0.28, headRadius: 0.94,
      shoulderY: -0.12, neckY: 0.14, headY: 0.46, cavityDepth: 0.28,
    }

  const regimeShape =
    regime === 'radial' ? { n: 3.85, m: 1.65 } :
    regime === 'banded' ? { n: 2.15, m: 2.65 } :
    regime === 'clustered' ? { n: 3.35, m: 2.05 } :
    { n: 2.55, m: 2.30 }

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
      regimeShape.n
      + compactness * 0.65
      + symmetry * 0.35
      - bodyExpansion * 0.45
      + (exceptionOffset.n ?? 0)
    )),
    m: Math.max(1.2, Math.min(3.2,
      regimeShape.m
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
    bend: Math.max(-0.65, Math.min(0.65,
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
    cavityRadius: Math.max(0.18, Math.min(0.58,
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
    baseRadius: Math.max(0.28, Math.min(0.72,
      familyProfile.baseRadius
      + baseMass * 0.12
      - hierarchy * 0.06
    )),
    bodyRadius: Math.max(0.52, Math.min(1.05,
      familyProfile.bodyRadius
      + compactness * 0.06
      + bodyExpansion * 0.16
      + action * 0.04
    )),
    neckRadius: Math.max(0.18, Math.min(0.42,
      familyProfile.neckRadius
      - compactness * 0.05
      - headExpansion * 0.03
      + baseMass * 0.02
    )),
    headRadius: Math.max(0.74, Math.min(1.18,
      familyProfile.headRadius
      + hierarchy * 0.10
      + cranial * 0.16
      + headExpansion * 0.12
    )),
    shoulderY: Math.max(-0.22, Math.min(0.02,
      familyProfile.shoulderY
      - baseMass * 0.05
      + compactness * 0.03
    )),
    neckY: Math.max(0.02, Math.min(0.32,
      familyProfile.neckY
      + hierarchy * 0.04
      - baseMass * 0.02
    )),
    headY: Math.max(0.34, Math.min(0.72,
      familyProfile.headY
      + cranial * 0.05
      + hierarchy * 0.03
    )),
    cavityDepth: Math.max(0.18, Math.min(0.52,
      familyProfile.cavityDepth
      + action * 0.06
      + headExpansion * 0.04
    )),
  }
}

// ─── Presets ──────────────────────────────────────────────────────────────────
const BUILTIN_PRESETS = [
  { id: 'axial',    name: 'Ritual axial',      params: { n:2.2, m:2.2, taper:0.10, twist:0.00, bend:0.00, cavityY:0.22, cavityRadius:0.25, blend:0.42 } },
  { id: 'corona',   name: 'Corona abierta',    params: { n:1.6, m:1.4, taper:0.00, twist:0.22, bend:0.10, cavityY:0.50, cavityRadius:0.45, blend:0.65 } },
  { id: 'nucleo',   name: 'Núcleo comprimido', params: { n:3.8, m:3.0, taper:0.48, twist:0.00, bend:0.00, cavityY:0.08, cavityRadius:0.20, blend:0.30 } },
  { id: 'torsion',  name: 'Torsión ceremonial',params: { n:2.5, m:1.8, taper:0.18, twist:1.18, bend:0.20, cavityY:0.28, cavityRadius:0.32, blend:0.50 } },
  { id: 'denso',    name: 'Perfil denso',      params: { n:4.0, m:2.4, taper:0.35, twist:0.45, bend:0.08, cavityY:0.12, cavityRadius:0.38, blend:0.58 } },
  { id: 'cavidad',  name: 'Cavidad lateral',   params: { n:2.8, m:2.0, taper:0.22, twist:0.65, bend:0.38, cavityY:0.58, cavityRadius:0.52, blend:0.78 } },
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
function SectionHeader({ num, title }) {
  return (
    <div style={{marginBottom:12}}>
      <div style={{display:'flex', alignItems:'center', gap:7, marginBottom:7}}>
        <span style={{
          fontSize:7, letterSpacing:'0.22em', color:'var(--text-dim)',
          fontFamily:"'Space Mono', monospace", fontWeight:700,
        }}>{num}</span>
        <span style={{
          fontFamily:"'Space Mono', monospace", fontSize:8, fontWeight:400,
          letterSpacing:'0.14em', textTransform:'uppercase', color:'var(--text-mid)',
        }}>{title}</span>
      </div>
      <div style={{height:'1px', background:'var(--border)'}}/>
    </div>
  )
}

// ─── Slider row ───────────────────────────────────────────────────────────────
function SliderRow({ label, value, min, max, step=0.01, onChange, format=v=>v.toFixed(2) }) {
  return (
    <div style={{display:'flex', flexDirection:'column', gap:5}}>
      <div style={{display:'flex', justifyContent:'space-between', alignItems:'baseline'}}>
        <span style={{
          fontSize:9, letterSpacing:'0.10em', textTransform:'uppercase',
          color:'var(--text-mid)', fontFamily:"'Space Mono', monospace",
        }}>{label}</span>
        <span style={{
          fontSize:11, color:'var(--text)', fontFamily:"'Space Mono', monospace",
          fontVariantNumeric:'tabular-nums', fontWeight:400,
        }}>{format(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{width:'100%', margin:0}}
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
      width:'100%', padding:'8px 10px', cursor:'pointer',
      fontFamily:"'Space Mono', monospace", fontSize:9, letterSpacing:'0.12em',
      textTransform:'uppercase', transition:'opacity 120ms',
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

// ─── Main component ───────────────────────────────────────────────────────────
export default function ThreeSdfLab({ onBack, grammar }) {
  const mountRef    = useRef(null)
  const materialRef = useRef(null)
  const rendererRef = useRef(null)
  const draggingRef = useRef(null)

  const [params, setParams]         = useState(() => buildParamsFromGrammar(grammar))
  const [rotation, setRotation]     = useState({ x: -0.18, y: 0.52 })
  const [zoomLevel, setZoomLevel]   = useState(100)
  const [activePreset, setActive]   = useState(null)
  const [savedPresets, setSaved]    = useState(() => {
    try { return JSON.parse(localStorage.getItem('af-sdf-presets') || '[]') } catch { return [] }
  })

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
  }), [])

  // Three.js setup
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,  // required for export
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block'
    mount.appendChild(renderer.domElement)
    rendererRef.current = renderer

    const scene    = new THREE.Scene()
    const camera   = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const geometry = new THREE.PlaneGeometry(2, 2)
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms })
    materialRef.current = material
    scene.add(new THREE.Mesh(geometry, material))

    const resize = () => {
      const { width: w, height: h } = mount.getBoundingClientRect()
      renderer.setSize(Math.max(1, w), Math.max(1, h), false)
      uniforms.uResolution.value.set(
        Math.max(1, w) * renderer.getPixelRatio(),
        Math.max(1, h) * renderer.getPixelRatio(),
      )
    }

    const clock = new THREE.Clock()
    renderer.setAnimationLoop(() => {
      uniforms.uTime.value = clock.getElapsedTime()
      renderer.render(scene, camera)
    })

    resize()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      renderer.setAnimationLoop(null)
      geometry.dispose(); material.dispose(); renderer.dispose()
      renderer.domElement.remove()
      materialRef.current = null; rendererRef.current = null
    }
  }, [uniforms])

  // Sync uniforms
  useEffect(() => {
    const m = materialRef.current; if (!m) return
    m.uniforms.uN.value            = params.n
    m.uniforms.uM.value            = params.m
    m.uniforms.uTaper.value        = params.taper
    m.uniforms.uTwist.value        = params.twist
    m.uniforms.uBend.value         = params.bend
    m.uniforms.uCavityY.value      = params.cavityY
    m.uniforms.uCavityRadius.value = params.cavityRadius
    m.uniforms.uBlend.value        = params.blend
  }, [params])

  useEffect(() => {
    setParams(buildParamsFromGrammar(grammar)); setActive(null)
  }, [grammar])

  useEffect(() => {
    const m = materialRef.current; if (!m) return
    m.uniforms.uRotX.value = rotation.x
    m.uniforms.uRotY.value = rotation.y
  }, [rotation])

  // Handlers
  const patch = useCallback(key => value => {
    setParams(prev => ({ ...prev, [key]: value })); setActive(null)
  }, [])

  const applyPreset = useCallback(preset => {
    setParams({ ...initialParams, ...preset.params }); setActive(preset.id)
  }, [])

  const handleSave = useCallback(() => {
    const name = window.prompt('Nombre del preset:', `Variante ${savedPresets.length + 1}`)
    if (!name?.trim()) return
    const p = { id: `s-${Date.now()}`, name: name.trim(), params: { ...params } }
    const next = [...savedPresets, p]
    setSaved(next); setActive(p.id)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
  }, [params, savedPresets])

  const handleDuplicate = useCallback(() => {
    const src = activePreset
      ? (BUILTIN_PRESETS.find(p => p.id === activePreset) ?? savedPresets.find(p => p.id === activePreset))
      : null
    const baseName = src ? src.name : 'Variante'
    const p = { id: `d-${Date.now()}`, name: `${baseName} copia`, params: { ...params } }
    const next = [...savedPresets, p]
    setSaved(next); setActive(p.id)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
  }, [params, savedPresets, activePreset])

  const handleDelete = useCallback(id => {
    const next = savedPresets.filter(p => p.id !== id)
    setSaved(next)
    localStorage.setItem('af-sdf-presets', JSON.stringify(next))
    if (activePreset === id) setActive(null)
  }, [savedPresets, activePreset])

  const handleExport = useCallback(() => {
    const r = rendererRef.current; if (!r) return
    try {
      const a = document.createElement('a')
      a.href = r.domElement.toDataURL('image/png')
      a.download = `ancestral-flux-${Date.now()}.png`
      document.body.appendChild(a); a.click(); document.body.removeChild(a)
    } catch (e) { console.error('export error', e) }
  }, [])

  const onPointerDown = e => {
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = { x: e.clientX, y: e.clientY, rx: rotation.x, ry: rotation.y }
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
  }

  const resetView = useCallback(() => {
    setRotation({ x: -0.18, y: 0.52 })
    setZoomLevel(100)
  }, [])

  const activeLabel = activePreset
    ? (BUILTIN_PRESETS.find(p => p.id === activePreset) ?? savedPresets.find(p => p.id === activePreset))?.name
    : null

  return (
    <div style={{
      height:'100vh', display:'grid', gridTemplateColumns:'1fr 412px',
      background:'#f1ece5', fontFamily:"'Space Mono', monospace", overflow:'hidden',
      '--bg':'#f1ece5',
      '--surface':'rgba(255,255,255,0.82)',
      '--surface-raised':'rgba(255,255,255,0.92)',
      '--border':'#eadfd2',
      '--border-strong':'#d6c7b7',
      '--text':'#2d241d',
      '--text-mid':'#8d7461',
      '--text-dim':'#baa692',
      '--accent':'#c87840',
    }}>
      <main
        onPointerDown={onPointerDown} onPointerMove={onPointerMove}
        onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        style={{
          position:'relative',
          minWidth:0,
          cursor:'grab',
          background:'radial-gradient(circle at 50% 36%, rgba(255,255,255,0.96), rgba(244,239,233,0.88) 42%, rgba(234,225,214,0.92) 100%)',
        }}
      >
        <div ref={mountRef} style={{position:'absolute', inset:0}}/>
        <div style={{
          position:'absolute', inset:0, pointerEvents:'none',
          background:'radial-gradient(circle at 50% 40%, rgba(255,255,255,0) 0%, rgba(255,255,255,0) 48%, rgba(218,206,192,0.18) 72%, rgba(228,218,206,0.42) 100%)',
        }}/>
        <div style={{
          position:'absolute', left:'50%', top:'50%', transform:'translate(-50%, -50%)',
          width:760, height:760, borderRadius:'50%', border:'1px dashed rgba(190, 170, 150, 0.28)', pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', left:'50%', top:'50%', transform:'translate(-50%, -50%)',
          width:620, height:620, borderRadius:'50%', border:'1px dashed rgba(190, 170, 150, 0.18)', pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', left:'50%', bottom:118, transform:'translateX(-50%)',
          width:380, height:52, borderRadius:'50%', filter:'blur(20px)',
          background:'radial-gradient(circle, rgba(120, 88, 58, 0.28), rgba(120, 88, 58, 0.06) 58%, rgba(120, 88, 58, 0) 76%)',
          pointerEvents:'none',
        }}/>
        <div style={{
          position:'absolute', top:28, left:32, right:28, display:'flex', alignItems:'center', justifyContent:'space-between', gap:16,
        }}>
          <div style={{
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
          <button onClick={onBack} style={{
            padding:'14px 18px', borderRadius:16, border:'1px solid var(--border)',
            background:'rgba(255,255,255,0.74)', backdropFilter:'blur(20px)', boxShadow:'0 12px 28px rgba(136, 112, 88, 0.10)',
            color:'var(--text-mid)', fontSize:10, letterSpacing:'0.14em', textTransform:'uppercase', cursor:'pointer',
            fontFamily:"'Space Mono', monospace",
          }}>← Volver</button>
        </div>
        <div style={{position:'absolute', left:36, top:150, display:'flex', flexDirection:'column', gap:12}}>
          <ViewTool label="Girar" onClick={resetView}/>
          <ViewTool label="Mover" onClick={resetView}/>
          <ViewTool label="Zoom" onClick={resetView}/>
        </div>
        <div style={{
          position:'absolute', left:38, bottom:54, display:'flex', flexDirection:'column', gap:16, width:260,
        }}>
          <div style={{
            border:'1px solid var(--border)', borderRadius:18, background:'rgba(255,255,255,0.76)',
            boxShadow:'0 14px 34px rgba(120, 96, 72, 0.10)', backdropFilter:'blur(18px)', padding:'16px 18px',
          }}>
            <div style={{fontSize:9, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--text-dim)', marginBottom:12}}>Consejo</div>
            <p style={{fontSize:12, lineHeight:1.7, color:'var(--text-mid)'}}>Usa clic y arrastre para rotar la pieza. Esta vista clara mejora la lectura del volumen y los relieves.</p>
          </div>
        </div>
        <div style={{
          position:'absolute', left:32, right:28, bottom:20, display:'flex', alignItems:'center', justifyContent:'space-between',
          fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase', color:'rgba(141, 116, 97, 0.86)',
        }}>
          <span>SDF · base → cuerpo → cuello → corona · twist · bend · cavidades</span>
          <div style={{
            display:'flex', alignItems:'center', gap:0,
            border:'1px solid var(--border)', borderRadius:14, overflow:'hidden',
            background:'rgba(255,255,255,0.74)', boxShadow:'0 12px 28px rgba(136, 112, 88, 0.10)',
          }}>
            <button onClick={() => setZoomLevel(z => Math.max(60, z - 10))} style={zoomBtnStyle}>−</button>
            <span style={{padding:'12px 16px', color:'var(--text-mid)'}}>{zoomLevel}%</span>
            <button onClick={() => setZoomLevel(z => Math.min(160, z + 10))} style={zoomBtnStyle}>+</button>
          </div>
        </div>
      </main>

      <aside style={{
        borderLeft:'1px solid var(--border)', background:'linear-gradient(180deg, #f7f2ec, #f2ece5)',
        display:'flex', flexDirection:'column', overflow:'hidden', color:'var(--text)', padding:'18px 18px 20px',
      }}>
        <header style={{
          padding:'16px 18px', border:'1px solid var(--border)', borderRadius:22,
          display:'flex', alignItems:'flex-start', justifyContent:'space-between', flexShrink:0,
          background:'rgba(255,255,255,0.78)', boxShadow:'0 14px 34px rgba(120, 96, 72, 0.10)', backdropFilter:'blur(20px)',
        }}>
          <div>
            <div style={{fontFamily:"'Syne', sans-serif", fontSize:15, fontWeight:700, letterSpacing:'0.04em', color:'var(--text)'}}>
              Ancestral Flux
            </div>
            <div style={{
              fontSize:8, letterSpacing:'0.16em', textTransform:'uppercase',
              color: activeLabel ? 'var(--accent)' : 'var(--text-dim)', marginTop:3,
              fontFamily:"'Space Mono', monospace",
            }}>
              {activeLabel ?? 'volumen · exploración libre'}
            </div>
          </div>
          <button onClick={onBack} style={{
            background:'#2a1f18', border:'1px solid rgba(42,31,24,0.12)', color:'#f7efe7', fontSize:8,
            letterSpacing:'0.14em', textTransform:'uppercase', cursor:'pointer',
            fontFamily:"'Space Mono', monospace", padding:'10px 12px', borderRadius:12,
          }}>← volver</button>
        </header>

        <div style={{flex:1, overflowY:'auto', padding:'14px 2px 0', display:'flex', flexDirection:'column', gap:14}}>

          <section style={panelCardStyle}>
            <SectionHeader num="01" title="Masa primaria"/>
            <div style={{display:'flex', flexDirection:'column', gap:14}}>
              <SliderRow label="forma xz" value={params.n} min={2} max={4.2} onChange={patch('n')}/>
              <SliderRow label="masa vertical" value={params.m} min={1.2} max={3.2} onChange={patch('m')}/>
            </div>
          </section>

          <section style={panelCardStyle}>
            <SectionHeader num="02" title="Cuello y transición"/>
            <SliderRow label="compacidad" value={params.taper} min={-0.18} max={0.55} onChange={patch('taper')}/>
          </section>

          <section style={panelCardStyle}>
            <SectionHeader num="03" title="Corona y apertura"/>
            <div style={{display:'flex', gap:12, alignItems:'flex-start'}}>
              <ProfileDiagram/>
              <div style={{paddingTop:2, display:'flex', flexDirection:'column', gap:10}}>
                <div style={{display:'flex', flexDirection:'column', gap:4}}>
                  {[
                    { label:'corona', col:'#C87840', val:'1.05' },
                    { label:'cuello', col:'#A05E28', val:'0.35' },
                    { label:'cuerpo', col:'#6B5E52', val:'0.75' },
                    { label:'base',   col:'#A89880', val:'0.55' },
                  ].map(({ label, col, val }) => (
                    <div key={label} style={{display:'flex', alignItems:'center', justifyContent:'space-between', gap:8}}>
                      <div style={{display:'flex', alignItems:'center', gap:5}}>
                        <div style={{width:10, height:1, background:col, flexShrink:0}}/>
                        <span style={{fontSize:8, letterSpacing:'0.08em', color:col}}>{label}</span>
                      </div>
                      <span style={{fontSize:8, color:'var(--text-dim)', fontVariantNumeric:'tabular-nums'}}>{val}</span>
                    </div>
                  ))}
                </div>
                <div style={{fontSize:7, color:'var(--text-dim)', letterSpacing:'0.08em', lineHeight:1.6}}>
                  perfil activo<br/>en profileByY
                </div>
              </div>
            </div>
          </section>

          <section style={panelCardStyle}>
            <SectionHeader num="04" title="Tensión estructural"/>
            <div style={{display:'flex', flexDirection:'column', gap:14}}>
              <SliderRow label="torsión" value={params.twist} min={0} max={1.57} onChange={patch('twist')}
                format={v => `${v.toFixed(2)} rad`}/>
              <SliderRow label="curvatura" value={params.bend} min={-0.65} max={0.65} onChange={patch('bend')}/>
            </div>
          </section>

          <section style={panelCardStyle}>
            <SectionHeader num="05" title="Cavidades e incisiones"/>
            <div style={{display:'flex', flexDirection:'column', gap:14}}>
              <SliderRow label="eje vertical" value={params.cavityY} min={-0.56} max={0.68} onChange={patch('cavityY')}/>
              <SliderRow label="radio" value={params.cavityRadius} min={0.18} max={0.58} onChange={patch('cavityRadius')}/>
              <SliderRow label="suavidad k" value={params.blend} min={0.18} max={0.92} onChange={patch('blend')}/>
            </div>
          </section>

          <section style={panelCardStyle}>
            <SectionHeader num="06" title="Presets"/>
            <div style={{display:'flex', flexDirection:'column', gap:4}}>
              {BUILTIN_PRESETS.map(p => (
                <PresetChip key={p.id} name={p.name} active={activePreset === p.id} onClick={() => applyPreset(p)}/>
              ))}
              {savedPresets.length > 0 && <>
                <div style={{height:1, background:'var(--border)', margin:'5px 0'}}/>
                {savedPresets.map(p => (
                  <PresetChip key={p.id} name={p.name} active={activePreset === p.id}
                    onClick={() => applyPreset(p)} onDelete={() => handleDelete(p.id)}/>
                ))}
              </>}
            </div>
          </section>

        </div>

        <footer style={{
          padding:'14px 2px 0', display:'flex', flexDirection:'column', gap:8, flexShrink:0,
        }}>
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
        </footer>

      </aside>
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
  borderRadius:22,
  background:'rgba(255,255,255,0.78)',
  boxShadow:'0 14px 34px rgba(120, 96, 72, 0.10)',
  backdropFilter:'blur(20px)',
  padding:'18px 18px 16px',
}
