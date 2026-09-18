import { Suspense, lazy, useState, useMemo, useEffect, useRef, useCallback } from 'react'
import entriesData from '../corpus/entries.json'
import { siteView, navigateSite } from './lib/site-navigation.js'
import { translateEntry as translateCorpusEntry } from './lib/corpus-translate.js'
import PalmarModularSystem from './components/PalmarModularSystem.jsx'
import {
  grammarStateToSdfInput,
  sdfParamsToShaderControls,
  translate2DGrammarToSdfParams,
} from './lib/sdf-grammar.js'

const ArchiveApp = lazy(() => import('./ArchiveApp.jsx'))

const ThreeSdfLab = lazy(() => import('./ThreeSdfLab.jsx'))

// ─── Palettes ──────────────────────────────────────────────────────────────────
const PALETAS = {
  tierra: {
    label: 'Tierra',
    swatch: ['#c87840', '#744020', '#3a2010'],
    bg: '#0d0b08', surface: '#141008',
    dim: '#3a2010', mid: '#744020',
    dot: '#c87840', bright: '#e8a050',
    echo: '#a05e28', grid: '#b87038',
  },
  obsidiana: {
    label: 'Obsidiana',
    swatch: ['#8484b4', '#484878', '#1e1e38'],
    bg: '#0a0a10', surface: '#0e0e18',
    dim: '#1e1e38', mid: '#484878',
    dot: '#8484b4', bright: '#a8a8d4',
    echo: '#5a5a90', grid: '#6868a0',
  },
  coral: {
    label: 'Coral',
    swatch: ['#c85f4a', '#884030', '#481810'],
    bg: '#100c0a', surface: '#160e0b',
    dim: '#481810', mid: '#884030',
    dot: '#c85f4a', bright: '#e87e64',
    echo: '#a04030', grid: '#b05040',
  },
  jade: {
    label: 'Jade',
    swatch: ['#569068', '#2d6038', '#102818'],
    bg: '#090e0b', surface: '#0d1510',
    dim: '#102818', mid: '#2d6038',
    dot: '#569068', bright: '#76b088',
    echo: '#386850', grid: '#447060',
  },
  monocromo: {
    label: 'Monocromo',
    swatch: ['#e8e3da', '#8a857d', '#24221f'],
    bg: '#11100f', surface: '#191816',
    dim: '#34312d', mid: '#77716a',
    dot: '#bcb5aa', bright: '#eee9df',
    echo: '#918a80', grid: '#aaa298',
  },
  inversion: {
    label: 'Inversión',
    swatch: ['#181612', '#9b704e', '#eee7da'],
    bg: '#eee7da', surface: '#d8cdbd',
    dim: '#bd9a78', mid: '#795238',
    dot: '#3a281e', bright: '#15120f',
    echo: '#5e4332', grid: '#6d5848',
  },
}

const MATERIALS = [
  {value:'mate',label:'Mate'}, {value:'ink',label:'Tinta / impresión'},
  {value:'paper',label:'Papel'}, {value:'ceramic',label:'Cerámica'},
  {value:'metal',label:'Metálico'}, {value:'translucent',label:'Translúcido'},
  {value:'granular',label:'Granular'}, {value:'wireframe',label:'Wireframe'},
]

const ENVIRONMENTS = [
  {value:'auto',label:'Según paleta'}, {value:'charcoal',label:'Carbón'},
  {value:'ivory',label:'Marfil'}, {value:'stone',label:'Piedra clara'},
  {value:'neutral',label:'Neutro medio'}, {value:'inverted',label:'Invertido'},
  {value:'gradient',label:'Gradiente sutil'},
]

function materialEnvironment(pal, environment) {
  const light = environment==='ivory'||environment==='stone'||environment==='inverted'||pal===PALETAS.inversion
  const backgrounds={charcoal:'#0a0908',ivory:'#f2ede3',stone:'#cbc3b5',neutral:'#77736d',inverted:pal.bright,gradient:pal.bg,auto:pal.bg}
  const bg=backgrounds[environment]??pal.bg
  if(!light) return {...pal,bg,environment,light:false}
  return {...pal,bg,environment,light:true,surface:pal.dim,dim:pal.mid,mid:pal.dot,dot:pal.echo,bright:'#171411',grid:'#3c352e'}
}

const FORMAS = ['Retícula', 'Radial', 'Orgánico', 'Espiral']

const DEFAULT_GRAMMAR = {
  compositionRegime: 'axial',
  centerBias: 1.0,
  verticalBias: 0,
  compactness: 0.35,
  symmetry: 'free',
  symmetryStrength: 0.1,
  upperHierarchy: 0,
  cranialExpansion: 0,
  centralAction: 0,
  baseMass: 0,
  ornamentDistribution: 'none',
  zoneProfile: null,
  exception: 'none',
  outputBehavior: 'light_structure',
  formalFamily: 'anthropomorphic_axis',
  morphology3d: null,
  sourceEntryId: null,
}

function normalizeLabTranslation(t) {
  const modo = t.modo_lab_sugerido ?? 'Retícula'
  const pal = (t.paleta_sugerida ?? 'Tierra').toLowerCase()
  return {
    forma: FORMAS.includes(modo) ? modo : 'Retícula',
    paleta: ['tierra','obsidiana','coral','jade'].includes(pal) ? pal : 'tierra',
    densidad: typeof t.densidad_sugerida === 'number' ? t.densidad_sugerida : 5,
    variacion: typeof t.variacion_sugerida === 'number' ? t.variacion_sugerida : 30,
    connectionStyle: t.connection_style ?? 'linear',
    moduleFamily: t.module_family ?? 'rect',
    grammar: {
      compositionRegime: t.composition_regime ?? DEFAULT_GRAMMAR.compositionRegime,
      centerBias: t.center_bias ?? DEFAULT_GRAMMAR.centerBias,
      verticalBias: t.vertical_bias ?? DEFAULT_GRAMMAR.verticalBias,
      compactness: t.compactness ?? DEFAULT_GRAMMAR.compactness,
      symmetry: t.symmetry ?? DEFAULT_GRAMMAR.symmetry,
      symmetryStrength: t.symmetry_strength ?? DEFAULT_GRAMMAR.symmetryStrength,
      upperHierarchy: t.upper_hierarchy ?? DEFAULT_GRAMMAR.upperHierarchy,
      cranialExpansion: t.cranial_expansion ?? DEFAULT_GRAMMAR.cranialExpansion,
      centralAction: t.central_action ?? DEFAULT_GRAMMAR.centralAction,
      baseMass: t.base_mass ?? DEFAULT_GRAMMAR.baseMass,
      ornamentDistribution: t.ornament_distribution ?? DEFAULT_GRAMMAR.ornamentDistribution,
      zoneProfile: t.zone_profile ?? DEFAULT_GRAMMAR.zoneProfile,
      exception: t.exception ?? DEFAULT_GRAMMAR.exception,
      outputBehavior: t.output_behavior ?? DEFAULT_GRAMMAR.outputBehavior,
      formalFamily: t.formal_family ?? DEFAULT_GRAMMAR.formalFamily,
      morphology3d: t.morphology3d ?? null,
      sourceEntryId: t.source_entry_id ?? null,
    },
  }
}

// ─── Forma icons ──────────────────────────────────────────────────────────────
const FORMA_ICONS = {
  'Retícula': (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style={{width:'100%',height:'100%'}}>
      {[8,16,24].map(x => <line key={`v${x}`} x1={x} y1={4} x2={x} y2={28} stroke="currentColor" strokeWidth="1" strokeOpacity="0.5"/>)}
      {[8,16,24].map(y => <line key={`h${y}`} x1={4} y1={y} x2={28} y2={y} stroke="currentColor" strokeWidth="1" strokeOpacity="0.5"/>)}
      {[[8,8],[16,8],[24,8],[8,16],[16,16],[24,16],[8,24],[16,24],[24,24]].map(([x,y],i) =>
        <rect key={i} x={x-2} y={y-2} width={4} height={4} rx={0.5} fill="currentColor" opacity={i===4?1:0.4}/>
      )}
    </svg>
  ),
  'Radial': (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style={{width:'100%',height:'100%'}}>
      {[6,11,16].map(r => <circle key={r} cx={16} cy={16} r={r} stroke="currentColor" strokeWidth="0.8" strokeOpacity="0.5"/>)}
      {Array.from({length:8},(_,i) => {const a=i/8*Math.PI*2; return <line key={i} x1={16+Math.cos(a)*6} y1={16+Math.sin(a)*6} x2={16+Math.cos(a)*15} y2={16+Math.sin(a)*15} stroke="currentColor" strokeWidth="0.8" strokeOpacity="0.35"/>})}
      <circle cx={16} cy={16} r={2.5} fill="currentColor"/>
    </svg>
  ),
  'Orgánico': (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style={{width:'100%',height:'100%'}}>
      {[[8,10],[16,7],[24,11],[10,18],[20,16],[14,25],[22,24]].map(([x,y],i) =>
        <polygon key={i} points={`${x},${y-3} ${x+3},${y+2} ${x-3},${y+2}`} fill="currentColor" opacity={i===0||i===4?0.9:0.35}/>
      )}
      {[[8,10,20,16],[16,7,10,18],[24,11,22,24]].map(([x1,y1,x2,y2],i) =>
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="0.7" strokeOpacity="0.3"/>
      )}
    </svg>
  ),
  'Espiral': (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" style={{width:'100%',height:'100%'}}>
      <path d="M16 16 Q20 12 22 16 Q24 22 16 24 Q8 24 7 16 Q6 8 16 7 Q25 6 26 16" stroke="currentColor" strokeWidth="1" fill="none" strokeOpacity="0.7"/>
      {Array.from({length:12},(_,i) => {const a=i/12*Math.PI*2*2; const r=1.5+i*0.8; return <circle key={i} cx={16+Math.cos(a)*r} cy={16+Math.sin(a)*r} r={0.8} fill="currentColor" opacity={0.3+i*0.06}/>})}
    </svg>
  ),
}

// ─── Canvas constants ─────────────────────────────────────────────────────────
const W = 600, H = 420, CX = W/2, CY = H/2
const MAX_R = Math.sqrt(CX*CX + CY*CY)
const REPULSE_R = 90, REPULSE_MAX = 20

function repulse(cx, cy, mouse) {
  if (!mouse) return {dx:0,dy:0,str:0}
  const dx = cx-mouse.x, dy = cy-mouse.y
  const d = Math.sqrt(dx*dx+dy*dy)
  if (d >= REPULSE_R) return {dx:0,dy:0,str:0}
  const str = (1-d/REPULSE_R)**2
  const norm = Math.max(d, 1)
  return {dx:(dx/norm)*str*REPULSE_MAX, dy:(dy/norm)*str*REPULSE_MAX, str}
}

const T_ACTIVE  = 'transform 90ms ease-out'
const T_RELEASE = 'transform 500ms cubic-bezier(0.25,0,0,1)'

// ─── SVG Layers ───────────────────────────────────────────────────────────────
function BackgroundLayer({pal}) {
  const els = []
  for (let x=0; x<=W; x+=50) els.push(<line key={`v${x}`} x1={x} y1={0} x2={x} y2={H} stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.055"/>)
  for (let y=0; y<=H; y+=50) els.push(<line key={`h${y}`} x1={0} y1={y} x2={W} y2={y} stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.055"/>)
  for (let r=60; r<MAX_R+50; r+=60) els.push(<circle key={`c${r}`} cx={CX} cy={CY} r={r} fill="none" stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.032"/>)
  els.push(
    <line key="chx" x1={CX-14} y1={CY} x2={CX+14} y2={CY} stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.22"/>,
    <line key="chy" x1={CX} y1={CY-14} x2={CX} y2={CY+14} stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.22"/>,
    <circle key="chc" cx={CX} cy={CY} r={3} fill="none" stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.28"/>
  )
  return <g>{els}</g>
}

function EchoLayer({points, pal, mouse}) {
  const step = points.length > 280 ? 4 : points.length > 180 ? 3 : points.length > 100 ? 2 : 1
  return <g>{points.map((p, i) => {
    if (i % step !== 0) return null
    const rep = repulse(p.cx, p.cy, mouse)
    const proximity = Math.max(0, 1-p.dist*1.6)
    return <circle key={p.index} cx={p.cx} cy={p.cy} r={p.size*(1.5+proximity*1.1)} fill={pal.echo} fillOpacity={0.016+proximity*0.044}
      style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}/>
  })}</g>
}

function CompositionDepthLayer({pal, grammar=DEFAULT_GRAMMAR, mouse, gradientId}) {
  const regime = grammar.compositionRegime ?? 'axial'
  const mx = mouse ? (mouse.x-CX)/CX : 0
  const my = mouse ? (mouse.y-CY)/CY : 0
  const opening = 1 + Math.abs(mx)*.07 + Math.abs(my)*.035
  const centers = regime === 'clustered'
    ? [[CX-W*.20,CY-H*.14,116,82],[CX+W*.18,CY+H*.12,132,92],[CX,CY+H*.05,78,60]]
    : [[CX,CY,regime === 'axial' ? 154 : 176,regime === 'axial' ? 178 : 136]]
  return <g style={{transform:`translate(${mx*9}px,${my*6}px) scale(${opening})`,transformOrigin:`${CX}px ${CY}px`,transition:mouse?T_ACTIVE:T_RELEASE}}>
    {centers.map(([x,y,rx,ry],i) => <ellipse key={`mass-${i}`} cx={x} cy={y} rx={rx} ry={ry} fill={`url(#${gradientId})`} opacity={i===0?.72:.48}/>) }
    {regime === 'axial' && <g stroke={pal.mid} fill="none">
      <line x1={CX} y1={54} x2={CX} y2={366} strokeWidth="1.15" strokeOpacity=".34"/>
      {[112,154,210,266,310].map((y,i) => <line key={y} x1={CX-(112-i*9)} y1={y} x2={CX+(112-i*9)} y2={y} strokeWidth={i===2?1:.5} strokeOpacity={i===2?.30:.14}/>) }
    </g>}
    {regime === 'radial' && <g fill="none" stroke={pal.mid}>
      {[66,110,156].map((r,i) => <ellipse key={r} cx={CX} cy={CY} rx={r*1.12} ry={r*.76} strokeWidth={i===1?1:.55} strokeOpacity={.18+i*.05}/>) }
      {Array.from({length:12},(_,i) => { const a=i/12*Math.PI*2; return <line key={i} x1={CX+Math.cos(a)*38} y1={CY+Math.sin(a)*28} x2={CX+Math.cos(a)*176} y2={CY+Math.sin(a)*132} strokeWidth=".45" strokeOpacity={i%3===0?.24:.10}/> })}
    </g>}
    {regime === 'banded' && <g>
      {[76,140,214,292].map((y,i) => <rect key={y} x={64+(i%2)*32} y={y} width={472-(i%2)*64} height={i%2?26:38} fill={pal.dim} fillOpacity={i%2?.13:.20}/>) }
    </g>}
    {regime === 'clustered' && <g fill="none" stroke={pal.mid}>
      {centers.map(([x,y,rx,ry],i) => <ellipse key={`cluster-${i}`} cx={x} cy={y} rx={rx*.78} ry={ry*.72} strokeWidth={i===1?1:.65} strokeOpacity={i===1?.30:.19}/>) }
    </g>}
  </g>
}

function SourceContourLayer({points, pal, mouse}) {
  const contours = useMemo(() => {
    const groups = new Map()
    points.forEach(p => {
      const key = p.levelIndex ?? 0
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(p)
    })
    return [...groups.values()]
      .map(group => group.sort((a,b) => (a.sequenceIndex ?? a.angle ?? 0) - (b.sequenceIndex ?? b.angle ?? 0)))
      .filter(group => group.length >= 5)
  }, [points])
  const mx = mouse ? (mouse.x-CX)/CX : 0
  const my = mouse ? (mouse.y-CY)/CY : 0
  return <g style={{transform:`translate(${mx*-5}px,${my*-4}px)`,transition:mouse?T_ACTIVE:T_RELEASE}}>
    {contours.map((group,i) => {
      let previous = null
      const d = group.map(p => {
        const connected = previous && Math.hypot(p.cx-previous.cx,p.cy-previous.cy) < 58
        previous = p
        return `${connected?'L':'M'}${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`
      }).join(' ')
      return <path key={`contour-${i}`} d={d} fill="none"
        stroke={i%3===0?pal.dot:pal.mid} strokeWidth={i%3===0?.9:.45} strokeOpacity={Math.max(.07,.22-i*.015)}/>
    })}
  </g>
}

const SOURCE_ANALYSIS_CACHE = new Map()

function percentile(values, ratio) {
  if (!values.length) return 0
  const sorted = [...values].sort((a,b) => a-b)
  return sorted[Math.min(sorted.length-1, Math.floor((sorted.length-1)*ratio))]
}

function otsuThreshold(values) {
  const histogram = new Uint32Array(256)
  values.forEach(value => histogram[Math.max(0, Math.min(255, Math.round(value))) ]++)
  let total=values.length, sum=0
  for (let i=0;i<256;i++) sum += i*histogram[i]
  let sumBackground=0, weightBackground=0, bestVariance=-1, threshold=28
  for (let i=0;i<256;i++) {
    weightBackground += histogram[i]
    if (!weightBackground) continue
    const weightForeground = total-weightBackground
    if (!weightForeground) break
    sumBackground += i*histogram[i]
    const meanBackground=sumBackground/weightBackground
    const meanForeground=(sum-sumBackground)/weightForeground
    const variance=weightBackground*weightForeground*(meanBackground-meanForeground)**2
    if (variance>bestVariance) { bestVariance=variance; threshold=i }
  }
  return threshold
}

function morphology(mask, width, height, mode) {
  const result = new Uint8Array(mask.length)
  for (let y=1;y<height-1;y++) for (let x=1;x<width-1;x++) {
    let count=0
    for (let oy=-1;oy<=1;oy++) for (let ox=-1;ox<=1;ox++) count += mask[(y+oy)*width+x+ox]
    result[y*width+x] = mode==='dilate' ? Number(count>1) : Number(count>5)
  }
  return result
}

function keepSubjectComponents(mask, width, height) {
  const seen = new Uint8Array(mask.length), components=[]
  const neighbours=[-1,1,-width,width,-width-1,-width+1,width-1,width+1]
  for (let start=0;start<mask.length;start++) {
    if (!mask[start] || seen[start]) continue
    const queue=[start], pixels=[]; seen[start]=1
    while (queue.length) {
      const p=queue.pop(); pixels.push(p)
      const x=p%width
      for (const offset of neighbours) {
        const next=p+offset
        if (next<0 || next>=mask.length || seen[next] || !mask[next]) continue
        const nx=next%width
        if (Math.abs(nx-x)>1) continue
        seen[next]=1; queue.push(next)
      }
    }
    components.push(pixels)
  }
  const meaningful=components.filter(part=>{
    let minX=width,minY=height,maxX=0,maxY=0
    part.forEach(p=>{const x=p%width,y=Math.floor(p/width);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)})
    const partWidth=maxX-minX+1,partHeight=maxY-minY+1,aspect=Math.max(partWidth/partHeight,partHeight/partWidth)
    return !(aspect>9 && Math.min(partWidth,partHeight)<18)
  })
  const ranked=(meaningful.length?meaningful:components).sort((a,b)=>b.length-a.length)
  const largest=ranked[0] ?? [], kept=new Uint8Array(mask.length)
  const minSize=Math.max(10,largest.length*.018)
  ranked.filter((part,i)=>i===0 || part.length>=minSize).slice(0,12).forEach(part=>part.forEach(p=>{kept[p]=1}))
  return kept
}

function fillEnclosedHoles(mask,width,height) {
  const outside=new Uint8Array(mask.length), queue=[]
  const add=index=>{if(index>=0&&index<mask.length&&!mask[index]&&!outside[index]){outside[index]=1;queue.push(index)}}
  for(let x=0;x<width;x++){add(x);add((height-1)*width+x)}
  for(let y=0;y<height;y++){add(y*width);add(y*width+width-1)}
  while(queue.length){const p=queue.pop(),x=p%width,y=Math.floor(p/width);if(x>0)add(p-1);if(x<width-1)add(p+1);if(y>0)add(p-width);if(y<height-1)add(p+width)}
  const filled=new Uint8Array(mask.length)
  for(let i=0;i<mask.length;i++) filled[i]=Number(mask[i]||!outside[i])
  return filled
}

function maskDataUrl(mask, width, height, alphaValues=null) {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height
  const ctx=canvas.getContext('2d'), image=ctx.createImageData(width,height)
  for (let i=0;i<mask.length;i++) if (mask[i]) {
    const alpha=alphaValues ? alphaValues[i] : 255
    image.data[i*4]=255; image.data[i*4+1]=255; image.data[i*4+2]=255; image.data[i*4+3]=alpha
  }
  ctx.putImageData(image,0,0)
  return canvas.toDataURL('image/png')
}

function analyzeSourceImage(sourceImage) {
  if (SOURCE_ANALYSIS_CACHE.has(sourceImage)) return SOURCE_ANALYSIS_CACHE.get(sourceImage)
  const task = new Promise((resolve,reject) => {
    const image=new Image()
    image.onload=() => {
      const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H
      const ctx=canvas.getContext('2d',{willReadFrequently:true})
      const marginX=38, marginY=20
      const scale=Math.min((W-marginX*2)/image.naturalWidth,(H-marginY*2)/image.naturalHeight)
      const drawWidth=image.naturalWidth*scale, drawHeight=image.naturalHeight*scale
      const drawX=(W-drawWidth)/2, drawY=(H-drawHeight)/2
      ctx.drawImage(image,drawX,drawY,drawWidth,drawHeight)
      const {data}=ctx.getImageData(0,0,W,H)
      const samples=[]
      const sx0=Math.floor(drawX), sy0=Math.floor(drawY), sx1=Math.ceil(drawX+drawWidth)-1, sy1=Math.ceil(drawY+drawHeight)-1
      for (let x=sx0;x<=sx1;x+=3) for (const y of [sy0,Math.min(sy1,sy0+2),Math.max(sy0,sy1-2),sy1]) samples.push([data[(y*W+x)*4],data[(y*W+x)*4+1],data[(y*W+x)*4+2]])
      for (let y=sy0;y<=sy1;y+=3) for (const x of [sx0,Math.min(sx1,sx0+2),Math.max(sx0,sx1-2),sx1]) samples.push([data[(y*W+x)*4],data[(y*W+x)*4+1],data[(y*W+x)*4+2]])
      const bg=[0,1,2].map(channel=>percentile(samples.map(sample=>sample[channel]),.5))
      const distances=[], distanceMap=new Float32Array(W*H), luminance=new Float32Array(W*H)
      for (let y=sy0;y<=sy1;y++) for (let x=sx0;x<=sx1;x++) {
        const i=y*W+x, p=i*4, dr=data[p]-bg[0], dg=data[p+1]-bg[1], db=data[p+2]-bg[2]
        const distance=Math.sqrt(dr*dr+dg*dg+db*db)/1.72
        distanceMap[i]=distance; luminance[i]=data[p]*.2126+data[p+1]*.7152+data[p+2]*.0722; distances.push(distance)
      }
      const threshold=Math.max(14,Math.min(76,otsuThreshold(distances)*.86))
      let subject=new Uint8Array(W*H)
      for (let y=sy0;y<=sy1;y++) for (let x=sx0;x<=sx1;x++) { const i=y*W+x; subject[i]=Number(distanceMap[i]>threshold) }
      subject=morphology(morphology(subject,W,H,'dilate'),W,H,'erode')
      subject=keepSubjectComponents(subject,W,H)
      let mass=subject
      for (let pass=0;pass<5;pass++) mass=morphology(mass,W,H,'dilate')
      for (let pass=0;pass<5;pass++) mass=morphology(mass,W,H,'erode')
      mass=keepSubjectComponents(mass,W,H)
      mass=fillEnclosedHoles(mass,W,H)
      const points=[]
      for (let i=0;i<mass.length;i++) if (mass[i]) points.push(i)
      if (!points.length) { reject(new Error('No se pudo separar la pieza')); return }
      let minX=W,minY=H,maxX=0,maxY=0,sumX=0,sumY=0
      points.forEach(i=>{const x=i%W,y=Math.floor(i/W);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);sumX+=x;sumY+=y})
      const centroid={x:sumX/points.length,y:sumY/points.length}
      const gradients=[]
      const gradientMap=new Float32Array(W*H), boundary=new Uint8Array(W*H)
      for (let y=1;y<H-1;y++) for (let x=1;x<W-1;x++) {
        const i=y*W+x
        if (!mass[i]) continue
        const gx=luminance[i+1]-luminance[i-1], gy=luminance[i+W]-luminance[i-W]
        const gradient=Math.hypot(gx,gy); gradientMap[i]=gradient; gradients.push(gradient)
        if (!mass[i-1] || !mass[i+1] || !mass[i-W] || !mass[i+W]) boundary[i]=1
      }
      const edgeThreshold=Math.max(10,percentile(gradients,.66)), detailThreshold=Math.max(18,percentile(gradients,.82))
      const edges=new Uint8Array(W*H), details=new Uint8Array(W*H), detailAlpha=new Uint8Array(W*H)
      for (let i=0;i<mass.length;i++) if (mass[i]) {
        edges[i]=Number(boundary[i] || gradientMap[i]>edgeThreshold)
        details[i]=Number(subject[i] && gradientMap[i]>detailThreshold)
        detailAlpha[i]=Math.round(120+135*Math.min(1,gradientMap[i]/Math.max(detailThreshold*2,1)))
      }
      const axis=[]
      for (let step=0;step<9;step++) {
        const y=Math.round(minY+(maxY-minY)*(step+.5)/9), band=Math.max(2,Math.round((maxY-minY)/45)); let totalX=0,count=0
        for (let yy=Math.max(minY,y-band);yy<=Math.min(maxY,y+band);yy++) for (let x=minX;x<=maxX;x++) if(mass[yy*W+x]) {totalX+=x;count++}
        if (count) axis.push({x:totalX/count,y})
      }
      const rowDensity=[]
      for (let y=minY;y<=maxY;y++) {let occupancy=0,detail=0;for(let x=minX;x<=maxX;x++){const i=y*W+x;occupancy+=mass[i];detail+=details[i]}rowDensity.push({y,score:occupancy+detail*2})}
      const zones=[.28,.55,.78].map(ratio=>{
        const target=minY+(maxY-minY)*ratio, window=Math.max(5,(maxY-minY)*.10)
        return rowDensity.filter(row=>Math.abs(row.y-target)<=window).sort((a,b)=>a.score-b.score)[0]?.y ?? target
      })
      let signature=2166136261
      for (let i=0;i<mass.length;i+=17) {signature^=mass[i]+Math.round(distanceMap[i]); signature=Math.imul(signature,16777619)}
      resolve({subjectUrl:maskDataUrl(mass,W,H),edgeUrl:maskDataUrl(edges,W,H),detailUrl:maskDataUrl(details,W,H,detailAlpha),bbox:{x:minX,y:minY,width:maxX-minX,height:maxY-minY},centroid,axis,zones,signature:signature>>>0})
    }
    image.onerror=()=>reject(new Error('No se pudo cargar la imagen fuente'))
    image.src=sourceImage
  })
  SOURCE_ANALYSIS_CACHE.set(sourceImage,task)
  return task
}

function SourceDrivenPieceLayer({sourceImage,pal,densidad,variacion,forma,moduleFamily,connectionStyle,mouse,idBase,material='mate',behavior='none'}) {
  const [analysis,setAnalysis]=useState(null), [analysisError,setAnalysisError]=useState(false)
  useEffect(()=>{
    let active=true; setAnalysis(null); setAnalysisError(false)
    analyzeSourceImage(sourceImage).then(result=>{if(active)setAnalysis(result)}).catch(()=>{if(active)setAnalysisError(true)})
    return()=>{active=false}
  },[sourceImage])
  if (analysisError) return <text x={CX} y={CY} textAnchor="middle" fill={pal.mid} fontSize="10">Error al interpretar la imagen fuente</text>
  if (!analysis) return <text x={CX} y={CY} textAnchor="middle" fill={pal.mid} fontSize="10">Analizando pieza…</text>
  const detail=clamp01(variacion/100), spacing=Math.max(7,27-densidad*1.75)
  const mx=mouse?(mouse.x-CX)/CX:0, my=mouse?(mouse.y-CY)/CY:0
  const subjectId=`${idBase}-source-subject`, edgeId=`${idBase}-source-edges`, detailId=`${idBase}-source-details`, patternId=`${idBase}-source-pattern`
  const {bbox,centroid,axis,zones,signature}=analysis
  const materialProfile={
    mate:{base:.78,pattern:.34,detail:.56,edge:.70,grain:0}, ink:{base:.18,pattern:.48,detail:.78,edge:.94,grain:.12},
    paper:{base:.64,pattern:.42,detail:.54,edge:.76,grain:.20}, ceramic:{base:.82,pattern:.28,detail:.48,edge:.72,grain:.16},
    metal:{base:.72,pattern:.24,detail:.62,edge:.94,grain:.08}, translucent:{base:.22,pattern:.30,detail:.42,edge:.78,grain:0},
    granular:{base:.34,pattern:.72,detail:.82,edge:.68,grain:.42}, wireframe:{base:.06,pattern:.16,detail:.46,edge:1,grain:0},
  }[material]??{base:.78,pattern:.34,detail:.56,edge:.70,grain:0}
  const angle=((signature%37)-18)+(forma==='Orgánico'?detail*16:forma==='Retícula'?-detail*10:detail*4)
  const axisPath=axis.map((point,index)=>`${index?'L':'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ')
  const effectiveModule=material==='granular'?'point':material==='ink'?'line':material==='paper'?'fragment':material==='wireframe'?'contour':moduleFamily
  const motif=effectiveModule==='point'
    ? <><circle cx={spacing*.28} cy={spacing*.34} r={Math.max(1,spacing*.10)} fill={pal.bright}/><circle cx={spacing*.72} cy={spacing*.68} r={Math.max(.7,spacing*.055)} fill={pal.dot}/></>
    : effectiveModule==='line'
      ? <path d={`M1 ${spacing*.25}L${spacing-1} ${spacing*.75}M${spacing*.18} ${spacing}L${spacing*.82} 0`} stroke={pal.bright} strokeWidth={.7+detail*.7}/>
      : effectiveModule==='fragment'
        ? <path d={`M1 2L${spacing*.72} 1L${spacing-2} ${spacing*.55}L${spacing*.38} ${spacing-1}L2 ${spacing*.68}Z`} fill="none" stroke={pal.bright} strokeWidth=".8"/>
        : effectiveModule==='contour'
          ? <path d={`M1 ${spacing*.2}H${spacing*.72}V${spacing*.82}H${spacing*.22}Z`} fill="none" stroke={pal.bright} strokeWidth=".65"/>
          : moduleFamily==='circle'
            ? <><circle cx={spacing/2} cy={spacing/2} r={2.2+detail*1.8} fill="none" stroke={pal.bright} strokeWidth="1"/><circle cx={spacing/2} cy={spacing/2} r="1" fill={pal.dot}/></>
    : forma==='Orgánico'
      ? <path d={`M1 ${spacing*.65}Q${spacing*.34} ${spacing*.12} ${spacing*.68} ${spacing*.62}T${spacing*1.35} ${spacing*.6}`} fill="none" stroke={pal.bright} strokeWidth="1.1"/>
      : forma==='Espiral'
        ? <path d={`M${spacing*.22} ${spacing*.64}c0-${spacing*.44} ${spacing*.62}-${spacing*.5} ${spacing*.62}-.08c0 ${spacing*.36}-${spacing*.46} ${spacing*.4}-${spacing*.46}.08c0-${spacing*.22} ${spacing*.28}-${spacing*.25} ${spacing*.28}-.04`} fill="none" stroke={pal.bright} strokeWidth="1"/>
        : <path d={`M1 ${spacing/2}H${spacing-1}M${spacing/2} 1V${spacing-1}`} fill="none" stroke={pal.bright} strokeWidth=".85"/>
  const radialCount=Math.max(3,Math.round(densidad*.7))
  const rowCount=Math.max(3,Math.min(8,3+Math.floor(densidad/2)))
  const columnCount=densidad>=7?2:1
  const regions=[]
  for(let row=0;row<rowCount;row++) {
    const y=bbox.y+bbox.height*row/rowCount, height=bbox.height/rowCount+.75
    const axisPoint=axis.reduce((closest,point)=>Math.abs(point.y-(y+height/2))<Math.abs(closest.y-(y+height/2))?point:closest,axis[0]??centroid)
    const split=Math.max(bbox.x+bbox.width*.30,Math.min(bbox.x+bbox.width*.70,axisPoint.x))
    const columns=columnCount===1
      ? [{x:bbox.x,width:bbox.width}]
      : [{x:bbox.x,width:split-bbox.x},{x:split,width:bbox.x+bbox.width-split}]
    columns.forEach((column,col)=>regions.push({x:column.x,y,width:column.width+.75,height,cx:column.x+column.width/2,cy:y+height/2,row,col,index:regions.length}))
  }
  const behaviorStrength=behavior==='mutación'?1.30:behavior==='ruptura'?1.18:behavior==='erosion'?1.10:.96
  const structuralAmount=detail*(.32+densidad*.055)*behaviorStrength
  const transformRegion=region=>{
    const seed=((((signature>>>((region.index%4)*8))&255)/255)-.5)
    const nx=(region.cx-centroid.x)/Math.max(1,bbox.width/2), ny=(region.cy-centroid.y)/Math.max(1,bbox.height/2)
    let dx=0,dy=0,rotation=0,scaleX=1,scaleY=1
    if(forma==='Retícula') {
      dx=(region.col?1:-1)*structuralAmount*(columnCount===2?4:0)
      dy=(region.row%2?1:-1)*structuralAmount*2.8
      scaleX=1+structuralAmount*(region.row%2?.035:-.025)
      scaleY=1+structuralAmount*(region.col?.025:-.018)
    } else if(forma==='Radial') {
      const length=Math.max(.001,Math.hypot(nx,ny)); dx=nx/length*structuralAmount*8;dy=ny/length*structuralAmount*8
      rotation=seed*structuralAmount*7; scaleX=scaleY=1+structuralAmount*(.025+Math.abs(seed)*.035)
    } else if(forma==='Orgánico') {
      dx=Math.sin((region.row+1)*1.43+seed)*structuralAmount*9
      dy=Math.cos((region.index+1)*1.17-seed)*structuralAmount*6
      rotation=seed*structuralAmount*11;scaleX=1+seed*structuralAmount*.08;scaleY=1-seed*structuralAmount*.055
    } else {
      const twist=(region.cy-centroid.y)/Math.max(1,bbox.height/2)
      rotation=twist*structuralAmount*10
      dx=-ny*structuralAmount*10;dy=nx*structuralAmount*7
      scaleX=1+Math.abs(twist)*structuralAmount*.04;scaleY=1-structuralAmount*.025
    }
    let proximity=0
    if(mouse){const vx=region.cx-mouse.x,vy=region.cy-mouse.y,distance=Math.max(1,Math.hypot(vx,vy));proximity=Math.max(0,1-distance/155);const direction=behavior==='inversion'?-1:1;const tangent=behavior==='mutación'?proximity*(region.index%2?1:-1)*10:0;dx+=direction*vx/distance*proximity*(7+detail*10)-vy/distance*tangent;dy+=direction*vy/distance*proximity*(7+detail*10)+vx/distance*tangent;rotation+=(vx>=0?1:-1)*proximity*(2+detail*4)*(behavior==='ruptura'?1.5:1);const compression=behavior==='erosion'?-.028:behavior==='inversion'?-.018:.018;scaleX+=proximity*(compression+detail*.035);scaleY+=proximity*(compression*.7+detail*.028)}
    if(behavior==='ruptura'){dx+=(region.index%2?1:-1)*detail*4;dy+=(region.row%2?1:-1)*detail*2}
    if(behavior==='mutación'){rotation+=(region.index%3-1)*detail*4;scaleX+=((region.index%2)*2-1)*detail*.035}
    return {dx,dy,rotation,scaleX,scaleY,proximity}
  }
  const echoCount=Math.min(3,Math.floor(densidad/4))
  const deformId=`${idBase}-source-deform`
  const renderSurface=(proximity=0)=> <g opacity={behavior==='erosion'?Math.max(.48,1-proximity*.34):1}>
    <g mask={`url(#${subjectId})`}>
      <rect x="0" y="0" width={W} height={H} fill={material==='metal'?`url(#${idBase}-material-metal)`:material==='paper'?`url(#${idBase}-material-paper)`:pal.surface} fillOpacity={materialProfile.base}/>
      <rect x={bbox.x} y={bbox.y} width={bbox.width} height={bbox.height} fill={pal.dim} fillOpacity={material==='wireframe'?.025:material==='ink'?.09:material==='translucent'?.12:Math.max(.08,.56-detail*.16)}/>
      <rect x={bbox.x} y={bbox.y} width={bbox.width} height={bbox.height} fill={`url(#${patternId})`} opacity={materialProfile.pattern*(.55+detail*.75)*(1+proximity*.35)}/>
      {forma==='Radial' && Array.from({length:radialCount},(_,i)=><ellipse key={i} cx={centroid.x} cy={centroid.y} rx={(i+1)*bbox.width/(radialCount*2)} ry={(i+1)*bbox.height/(radialCount*2)} fill="none" stroke={pal.dot} strokeWidth={i%2?1:.55} strokeOpacity={.28+detail*.28}/>) }
      {forma==='Retícula' && <g stroke={pal.mid} strokeOpacity={.22+detail*.20} strokeWidth=".7">
        {Array.from({length:Math.max(4,densidad)},(_,i)=><line key={`v-${i}`} x1={bbox.x+(i+1)*bbox.width/(densidad+1)} y1={bbox.y} x2={bbox.x+(i+1)*bbox.width/(densidad+1)} y2={bbox.y+bbox.height}/>) }
        {zones.map((y,i)=><line key={`z-${i}`} x1={bbox.x} y1={y} x2={bbox.x+bbox.width} y2={y} stroke={pal.bright} strokeWidth={i===1?1.4:.8}/>) }
      </g>}
      {forma==='Orgánico' && axis.map((point,i)=>i<axis.length-1?<path key={i} d={`M${bbox.x} ${point.y} Q${point.x} ${point.y+(i%2?spacing:-spacing)} ${bbox.x+bbox.width} ${point.y}`} fill="none" stroke={pal.dot} strokeOpacity={.18+detail*.32} strokeWidth="1"/>:null)}
      {forma==='Espiral' && zones.map((y,i)=><path key={i} d={`M${centroid.x} ${y}c${bbox.width*.18} ${-bbox.height*.08} ${bbox.width*.24} ${bbox.height*.10} ${bbox.width*.05} ${bbox.height*.13}c${-bbox.width*.17} ${bbox.height*.03} ${-bbox.width*.20} ${-bbox.height*.10} ${-bbox.width*.04} ${-bbox.height*.09}`} fill="none" stroke={pal.bright} strokeOpacity={.30+detail*.34} strokeWidth={1+i*.35}/>) }
      {connectionStyle!=='none' && axisPath && <path d={axisPath} fill="none" stroke={pal.bright} strokeWidth={connectionStyle==='curved'?1.5:.85} strokeOpacity={.30+detail*.30}/>}
    </g>
    {materialProfile.grain>0&&(
      <rect x="0" y="0" width={W} height={H} fill={`url(#${idBase}-grain-pattern)`} fillOpacity={materialProfile.grain*(.6+detail*.5)} mask={`url(#${subjectId})`}/>
    )}
    <rect x="0" y="0" width={W} height={H} fill={pal.dot} fillOpacity={materialProfile.detail*(.65+detail*.35)} mask={`url(#${detailId})`}/>
    {Array.from({length:echoCount},(_,i)=><rect key={`echo-${i}`} x="0" y="0" width={W} height={H} fill={pal.dot} fillOpacity={detail*(.12-i*.025)} mask={`url(#${edgeId})`} transform={`translate(${(i+1)*(signature%2?1:-1)*2.2} ${(i+1)*(signature%3-1)*1.4})`}/>) }
    <rect x="0" y="0" width={W} height={H} fill={pal.bright} fillOpacity={materialProfile.edge*(.72+detail*.28)} mask={`url(#${edgeId})`}/>
  </g>
  return <g>
    <defs>
      <mask id={subjectId} maskUnits="userSpaceOnUse"><image href={analysis.subjectUrl} x="0" y="0" width={W} height={H}/></mask>
      <mask id={edgeId} maskUnits="userSpaceOnUse"><image href={analysis.edgeUrl} x="0" y="0" width={W} height={H}/></mask>
      <mask id={detailId} maskUnits="userSpaceOnUse"><image href={analysis.detailUrl} x="0" y="0" width={W} height={H}/></mask>
      <pattern id={patternId} width={spacing} height={spacing*(1+(signature%5)/20)} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle} ${centroid.x} ${centroid.y})`}>{motif}</pattern>
      <linearGradient id={`${idBase}-material-metal`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={pal.dim}/><stop offset=".42" stopColor={pal.bright}/><stop offset=".55" stopColor={pal.mid}/><stop offset="1" stopColor={pal.surface}/></linearGradient>
      <linearGradient id={`${idBase}-material-paper`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={pal.bright} stopOpacity=".68"/><stop offset="1" stopColor={pal.dim} stopOpacity=".92"/></linearGradient>
      <pattern id={`${idBase}-grain-pattern`} width={Math.max(4,spacing*.55)} height={Math.max(4,spacing*.62)} patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r={.55+detail*.5} fill={pal.bright}/><circle cx={Math.max(3,spacing*.34)} cy={Math.max(3,spacing*.40)} r=".4" fill={pal.dot}/></pattern>
      <filter id={deformId} x="-12%" y="-12%" width="124%" height="124%">
        <feTurbulence type="fractalNoise" baseFrequency={forma==='Orgánico'?'.010 .018':forma==='Espiral'?'.008 .014':'.006 .011'} numOctaves="2" seed={signature%997}/>
        <feDisplacementMap in="SourceGraphic" scale={detail*(forma==='Orgánico'?12:forma==='Espiral'?10:forma==='Radial'?7:4)} xChannelSelector="R" yChannelSelector="B"/>
      </filter>
      {regions.map(region=><clipPath key={`clip-${region.index}`} id={`${idBase}-region-${region.index}`} clipPathUnits="userSpaceOnUse"><rect x={region.x-.5} y={region.y-.5} width={region.width+1} height={region.height+1}/></clipPath>)}
    </defs>
    <g style={{transform:`translate(${mx*2}px,${my*1.5}px)`,transformOrigin:`${centroid.x}px ${centroid.y}px`,transition:mouse?T_ACTIVE:T_RELEASE}}>
      {regions.map(region=>{const transform=transformRegion(region);return <g key={region.index} data-source-region={region.index} style={{transform:`translate(${transform.dx}px,${transform.dy}px) rotate(${transform.rotation}deg) scale(${transform.scaleX},${transform.scaleY})`,transformOrigin:`${region.cx}px ${region.cy}px`,transition:mouse?'transform 110ms cubic-bezier(.2,.7,.2,1)':T_RELEASE}}><g clipPath={`url(#${idBase}-region-${region.index})`} filter={`url(#${deformId})`}>{renderSurface(transform.proximity)}</g></g>})}
    </g>
  </g>
}

function MReticula({cx, cy, size, color, bright, dim, rotation, zone, mouse}) {
  const rep = repulse(cx, cy, mouse)
  const rot = rotation + rep.str*7*(rep.dx >= 0 ? 1 : -1)
  const focal = zone === 0, s = size*(focal?0.70:0.60), c = focal?bright:color, sw = focal?1.0:0.72
  const frame = <rect x={cx-s} y={cy-s} width={s*2} height={s*2} fill="none" stroke={dim} strokeWidth="0.5"/>
  let inner
  if (zone === 0) inner = <><line x1={cx-s*.84} y1={cy} x2={cx+s*.84} y2={cy} stroke={c} strokeWidth={sw}/><line x1={cx} y1={cy-s*.84} x2={cx} y2={cy+s*.84} stroke={c} strokeWidth={sw}/></>
  else if (zone === 1) { const is = s*.52; inner = <rect x={cx-is} y={cy-is} width={is*2} height={is*2} fill="none" stroke={c} strokeWidth={sw}/> }
  else inner = <><line x1={cx-s*.68} y1={cy-s*.68} x2={cx+s*.68} y2={cy+s*.68} stroke={c} strokeWidth={sw}/><line x1={cx+s*.68} y1={cy-s*.68} x2={cx-s*.68} y2={cy+s*.68} stroke={c} strokeWidth={sw}/></>
  const cs = s*.09
  const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([dx,dy],i) => {
    const mx = cx+dx*s*.80, my = cy+dy*s*.80
    return <rect key={i} x={mx-cs} y={my-cs} width={cs*2} height={cs*2} fill={focal?bright:dim+'cc'} transform={`rotate(45,${mx},${my})`}/>
  })
  return <g style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}>
    <g transform={`rotate(${rot},${cx},${cy})`}>{frame}{inner}<circle cx={cx} cy={cy} r={s*.11} fill={c}/>{corners}</g>
  </g>
}

function MCircle({cx, cy, size, color, bright, dim, rotation, zone, mouse}) {
  const rep = repulse(cx, cy, mouse)
  const rot = rotation + rep.str*7*(rep.dx >= 0 ? 1 : -1)
  const focal = zone === 0, s = size*(focal?0.70:0.60), c = focal?bright:color, sw = focal?1.0:0.72
  const frame = <circle cx={cx} cy={cy} r={s} fill="none" stroke={dim} strokeWidth="0.5"/>
  let inner
  if (zone === 0) inner = <><circle cx={cx} cy={cy} r={s*.52} fill="none" stroke={c} strokeWidth={sw}/><line x1={cx-s*.80} y1={cy} x2={cx+s*.80} y2={cy} stroke={c} strokeWidth={sw*.55} strokeOpacity="0.45"/><line x1={cx} y1={cy-s*.80} x2={cx} y2={cy+s*.80} stroke={c} strokeWidth={sw*.55} strokeOpacity="0.45"/></>
  else if (zone === 1) inner = <circle cx={cx} cy={cy} r={s*.52} fill="none" stroke={c} strokeWidth={sw}/>
  else inner = [0,1,2,3].map(i => { const a = (i/4)*Math.PI*2+Math.PI/4; return <line key={i} x1={cx+Math.cos(a)*s*.32} y1={cy+Math.sin(a)*s*.32} x2={cx+Math.cos(a)*s*.72} y2={cy+Math.sin(a)*s*.72} stroke={c} strokeWidth={sw}/> })
  return <g style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}>
    <g transform={`rotate(${rot},${cx},${cy})`}>{frame}{inner}<circle cx={cx} cy={cy} r={s*.11} fill={c}/></g>
  </g>
}

function RadialSystem({pal, densidad, variacion, mouse, grammar=DEFAULT_GRAMMAR}) {
  const g = {...DEFAULT_GRAMMAR, ...grammar}
  const rings = Math.max(2, Math.round(densidad*.65)), v = variacion/100
  const ecc = 0.55+v*.45-(g.verticalBias ?? 0)*0.08
  const centerScale = 1 + clamp01(g.centralAction) * 0.18
  const enclosure = clamp01(g.zoneProfile?.body?.expansion ?? 0)
  const els = []
  for (let ring=1; ring<=rings; ring++) {
    const regimeWeight = g.compositionRegime === 'radial' ? 1.08 : 1
    const rx = (ring/rings)*(W*.42)*regimeWeight*(1+enclosure*.08), ry = rx*ecc
    const n = Math.round(ring*5.8), off = v*(Math.PI/n)*ring*.8, majorEvery = Math.max(4, Math.round(n/6))
    els.push(<ellipse key={`re-${ring}`} cx={CX} cy={CY} rx={rx} ry={ry} fill="none" stroke={pal.dim} strokeWidth="0.55" strokeOpacity="0.85"/>)
    for (let i=0; i<n; i++) {
      const a = (i/n)*Math.PI*2+off, cos = Math.cos(a), sin = Math.sin(a), px = CX+cos*rx, py = CY+sin*ry
      const major = i%majorEvery === 0, tickLen = major ? 9 : 4.5
      const rep = repulse(px, py, mouse)
      els.push(<g key={`rt-${ring}-${i}`} style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}>
        <line x1={px} y1={py} x2={px+cos*tickLen} y2={py+sin*tickLen} stroke={major?pal.dot:pal.mid} strokeWidth={major?.85:.5}/>
        {major && <circle cx={px+cos*(tickLen+3.5)} cy={py+sin*(tickLen+3.5)} r={1.6} fill={pal.dot}/>}
      </g>)
    }
  }
  const a1=5.5, a2=13, a3=23, a4=34
  els.push(
    <circle key="ca4" cx={CX} cy={CY} r={a4*centerScale} fill="none" stroke={pal.dim} strokeWidth="0.4" strokeOpacity="0.65"/>,
    <circle key="ca3" cx={CX} cy={CY} r={a3*centerScale} fill="none" stroke={pal.mid} strokeWidth="0.55"/>,
    <circle key="ca2" cx={CX} cy={CY} r={a2*centerScale} fill="none" stroke={pal.dot} strokeWidth="0.75"/>,
    <line key="cah" x1={CX-a3} y1={CY} x2={CX+a3} y2={CY} stroke={pal.dim} strokeWidth="0.35" strokeOpacity="0.7"/>,
    <line key="cav" x1={CX} y1={CY-a3} x2={CX} y2={CY+a3} stroke={pal.dim} strokeWidth="0.35" strokeOpacity="0.7"/>,
    <circle key="ca1" cx={CX} cy={CY} r={a1} fill={pal.dim} stroke={pal.bright} strokeWidth="0.85"/>,
    <circle key="ca0" cx={CX} cy={CY} r={2.2} fill={pal.bright}/>
  )
  return <g>{els}</g>
}

function OrganicSystem({points, pal, variacion, mouse, connectionStyle='linear'}) {
  const connections = useMemo(() => {
    const conns = []
    const sequences = new Map()
    points.forEach((p, i) => {
      const key = `${p.levelIndex ?? 0}-${p.zone ?? 2}`
      if (!sequences.has(key)) sequences.set(key, [])
      sequences.get(key).push({p, i})
    })
    sequences.forEach((sequence, key) => {
      sequence.sort((a, b) => (a.p.sequenceIndex ?? a.p.angle ?? 0) - (b.p.sequenceIndex ?? b.p.angle ?? 0))
      sequence.forEach((current, order) => {
        const next = sequence[order + 1]
        if (!next || (order + Number(key.split('-')[0])) % 7 === 5) return
        const d = Math.hypot(next.p.cx-current.p.cx, next.p.cy-current.p.cy)
        if (d < 82) conns.push({i:current.i, j:next.i, avgDist:(current.p.dist+next.p.dist)/2})
      })
    })
    return conns
  }, [points])
  return <g>
    {connectionStyle !== 'none' && connections.map(({i, j, avgDist}) => {
      const p = points[i], q = points[j], rp = repulse(p.cx,p.cy,mouse), rq = repulse(q.cx,q.cy,mouse)
      const x1=p.cx+rp.dx, y1=p.cy+rp.dy, x2=q.cx+rq.dx, y2=q.cy+rq.dy
      const opacity = Math.max(0.08, 0.34-avgDist*.34), props = {stroke:pal.mid, strokeWidth:'0.55', strokeOpacity:opacity}
      if (connectionStyle === 'curved') { const mx=(x1+x2)/2+(y2-y1)*.28, my=(y1+y2)/2-(x2-x1)*.28; return <path key={`cn-${i}-${j}`} fill="none" d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`} {...props}/> }
      return <line key={`cn-${i}-${j}`} x1={x1} y1={y1} x2={x2} y2={y2} {...props}/>
    })}
    {points.map(p => {
      const focal = p.dist < .16, sides = focal ? 9 : (p.dist < .42 ? 7 : 6), base = p.size*(focal?.60:.50), c = focal?pal.bright:pal.dot
      const rep = repulse(p.cx, p.cy, mouse)
      const pts = Array.from({length:sides}, (_,i) => { const a=(i/sides)*Math.PI*2, r=base*(1+Math.sin(p.index*1.3+i*2.1)*variacion*.005); return `${p.cx+Math.cos(a)*r},${p.cy+Math.sin(a)*r}` }).join(' ')
      return <g key={p.index} style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}>
        <polygon points={pts} fill={focal?pal.dim+'80':pal.dim+'55'} stroke={c} strokeWidth={focal?.85:.6}/>
        <circle cx={p.cx} cy={p.cy} r={base*(focal?.17:.11)} fill={c} opacity="0.9"/>
      </g>
    })}
  </g>
}

function EspiralSystem({points, pal, mouse, connectionStyle='linear'}) {
  const ARM_STEP = 8
  const indexMap = useMemo(() => { const m = {}; points.forEach(p => { m[p.index] = p }); return m }, [points])
  return <g>
    {connectionStyle !== 'none' && points.map(p => {
      const prev = indexMap[p.index-ARM_STEP]; if (!prev) return null
      const rp = repulse(p.cx,p.cy,mouse), rq = repulse(prev.cx,prev.cy,mouse)
      const avgDist = (p.dist+prev.dist)/2, x1=p.cx+rp.dx, y1=p.cy+rp.dy, x2=prev.cx+rq.dx, y2=prev.cy+rq.dy
      const opacity = Math.max(0.06, 0.32-avgDist*.38), props = {stroke:pal.mid, strokeWidth:'0.38', strokeOpacity:opacity}
      if (connectionStyle === 'curved') { const mx=(x1+x2)/2+(y2-y1)*.28, my=(y1+y2)/2-(x2-x1)*.28; return <path key={`arm-${p.index}`} fill="none" d={`M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}`} {...props}/> }
      return <line key={`arm-${p.index}`} x1={x1} y1={y1} x2={x2} y2={y2} {...props}/>
    })}
    {points.map(p => {
      const focal = p.dist < .18, s = p.size*(.28+(1-p.dist)*.24), c = focal?pal.bright:pal.dot
      const angle = p.angle*180/Math.PI+45, rep = repulse(p.cx, p.cy, mouse)
      return <g key={p.index} style={{transform:`translate(${rep.dx}px,${rep.dy}px)`, transition:mouse?T_ACTIVE:T_RELEASE}}>
        <g transform={`rotate(${angle},${p.cx},${p.cy})`}>
          <rect x={p.cx-s} y={p.cy-s} width={s*2} height={s*2} fill={p.dist<.28?pal.dim+'95':pal.dim+'55'} stroke={c} strokeWidth={focal?.75:.55} transform={`rotate(45,${p.cx},${p.cy})`}/>
          {focal && <circle cx={p.cx} cy={p.cy} r={s*.32} fill={pal.bright} opacity="0.85"/>}
        </g>
      </g>
    })}
  </g>
}

function clamp01(v) { return Math.max(0, Math.min(1, v ?? 0)) }
function warpDist(dist, centerBias) { return Math.pow(Math.min(dist, .999), centerBias) }
function smoothStep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}
function rotate2(x, z, angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  return {x:x*c-z*s, z:x*s+z*c}
}
function smoothMax(a, b, k) {
  const h = clamp01(0.5 - 0.5 * (b - a) / k)
  return b * (1 - h) + a * h + k * h * (1 - h)
}

function buildSdfFieldFromGrammar(grammar) {
  const sdfInput = grammarStateToSdfInput(grammar)
  const sdfParams = translate2DGrammarToSdfParams(sdfInput)
  const controls = sdfParamsToShaderControls(sdfParams)
  const n = 2.5
  const m = 1.8

  function deform(p) {
    const t = clamp01((p.y + 1.05) / 2.1)
    const scale = 1 - controls.taper * smoothStep(0.2, 0.8, t)
    const rz = rotate2(p.x * scale, p.z * scale, controls.twist * smoothStep(0, 1, t))
    return {
      x: rz.x + controls.bend * t * (1 - t) * 2.1,
      y: p.y,
      z: rz.z,
    }
  }

  function superellipsoid(p) {
    const xz = Math.pow(Math.pow(Math.abs(p.x), n) + Math.pow(Math.abs(p.z), n), m / n)
    const y = Math.pow(Math.abs(p.y), m)
    return (xz + y - 1) * 0.5
  }

  function sphere(p, c, radius) {
    return Math.sqrt((p.x-c.x)**2 + (p.y-c.y)**2 + (p.z-c.z)**2) - radius
  }

  function sampleNorm(x, y) {
    const q = deform({x, y, z:0})
    let d = superellipsoid(q)
    const c1 = {x:0.48, y:controls.cavityY, z:0.47}
    const c2 = {x:-0.40, y:-controls.cavityY * 0.45, z:-0.42}
    const c3 = {x:0.07, y:0.50, z:-0.61}
    d = smoothMax(d, -sphere(q, c1, controls.cavityRadius), controls.blend)
    d = smoothMax(d, -sphere(q, c2, controls.cavityRadius * 0.74), controls.blend * 0.82)
    d = smoothMax(d, -sphere(q, c3, controls.cavityRadius * 0.52), controls.blend * 0.72)
    return d
  }

  function sampleScreen(cx, cy) {
    const scale = Math.min(W, H) * 0.40
    return sampleNorm((cx - CX) / scale, -(cy - CY) / scale)
  }

  function gradientScreen(cx, cy) {
    const e = 2.0
    const gx = sampleScreen(cx + e, cy) - sampleScreen(cx - e, cy)
    const gy = sampleScreen(cx, cy + e) - sampleScreen(cx, cy - e)
    const len = Math.max(0.0001, Math.sqrt(gx*gx + gy*gy))
    return {x:gx/len, y:gy/len}
  }

  function curvatureScreen(cx, cy) {
    const e = 3.0
    const c = sampleScreen(cx, cy)
    const lap = sampleScreen(cx + e, cy) + sampleScreen(cx - e, cy) + sampleScreen(cx, cy + e) + sampleScreen(cx, cy - e) - c * 4
    return Math.max(-1, Math.min(1, lap * 12))
  }

  return {sampleScreen, gradientScreen, curvatureScreen, controls, sdfParams}
}

function buildSdfIsoCurvePoints(densidad, variacion, grammar=DEFAULT_GRAMMAR) {
  const field = buildSdfFieldFromGrammar(grammar)
  const variation = clamp01(variacion / 100)
  const behavior = grammar.outputBehavior ?? 'light_structure'
  const dense = behavior === 'dense_ceremonial'
  const light = behavior === 'light_structure'
  const dispersed = behavior === 'dispersed_constellation'
  const cols = dense ? 54 : dispersed ? 38 : 46
  const rows = dense ? 38 : dispersed ? 28 : 32
  const pointBudget = dense ? 260 : dispersed ? 90 : 160
  const x0 = W * 0.08, x1 = W * 0.92
  const y0 = H * 0.08, y1 = H * 0.92
  const dx = (x1 - x0) / (cols - 1)
  const dy = (y1 - y0) / (rows - 1)
  const values = Array.from({length:rows}, (_, r) =>
    Array.from({length:cols}, (_, c) => field.sampleScreen(x0 + c*dx, y0 + r*dy))
  )
  const behaviorLevelBoost = dense ? 1.55 : dispersed ? 0.62 : 0.92
  const levelCount = Math.max(dispersed ? 3 : 4, Math.round(densidad * (0.52 + variation * 0.26) * behaviorLevelBoost))
  const levels = Array.from({length:levelCount}, (_, i) => {
    const t = levelCount === 1 ? 0 : i / (levelCount - 1)
    const wave = Math.sin(i * 1.73 + variation * 5.1) * 0.028 * variation
    const drift = (t - 0.5) * 0.10 * variation
    const span = dense ? 0.42 : dispersed ? 0.24 : 0.34
    const start = dense ? -0.27 : dispersed ? -0.12 : -0.22
    return start + t * span + wave + drift
  })
  const pts = []
  const behaviorSpacing = dense ? -9 : dispersed ? 18 : 3
  const minSpacing = Math.max(7, 31 - densidad * 1.35 - variation * 9 + behaviorSpacing)
  let idx = 0

  const edgePoint = (a, b, va, vb, level) => {
    const t = Math.abs(vb - va) < 0.00001 ? 0.5 : clamp01((level - va) / (vb - va))
    return {x:a.x + (b.x-a.x)*t, y:a.y + (b.y-a.y)*t}
  }

  for (let li=0; li<levels.length; li++) {
    if (pts.length >= pointBudget) break
    const level = levels[li]
    const levelPts = []
    for (let r=0; r<rows-1; r++) for (let c=0; c<cols-1; c++) {
      const p00 = {x:x0+c*dx, y:y0+r*dy}, p10 = {x:x0+(c+1)*dx, y:y0+r*dy}
      const p11 = {x:x0+(c+1)*dx, y:y0+(r+1)*dy}, p01 = {x:x0+c*dx, y:y0+(r+1)*dy}
      const v00 = values[r][c], v10 = values[r][c+1], v11 = values[r+1][c+1], v01 = values[r+1][c]
      const crosses = []
      if ((v00-level) * (v10-level) <= 0) crosses.push(edgePoint(p00, p10, v00, v10, level))
      if ((v10-level) * (v11-level) <= 0) crosses.push(edgePoint(p10, p11, v10, v11, level))
      if ((v11-level) * (v01-level) <= 0) crosses.push(edgePoint(p11, p01, v11, v01, level))
      if ((v01-level) * (v00-level) <= 0) crosses.push(edgePoint(p01, p00, v01, v00, level))
      if (crosses.length >= 2) {
        const a = crosses[0], b = crosses[1]
        levelPts.push({x:(a.x+b.x)*0.5, y:(a.y+b.y)*0.5})
      }
    }

    let last = null
    const phaseSkip = dense ? 0 : Math.max(0, Math.round((dispersed ? 7 : 4) - variation * 4))
    levelPts.sort((a, b) => Math.atan2(a.y-CY, a.x-CX) - Math.atan2(b.y-CY, b.x-CX))
    for (let pi=0; pi<levelPts.length; pi++) {
      if (pts.length >= pointBudget) break
      const p = levelPts[pi]
      if (phaseSkip > 0 && ((pi + li) % (phaseSkip + 5) === 0) && (variation > 0.35 || dispersed)) continue
      const localSpacing = minSpacing * (1 + Math.sin(pi * 0.71 + li * 1.9) * variation * 0.30)
      if (last && Math.sqrt((p.x-last.x)**2 + (p.y-last.y)**2) < localSpacing) continue
      const grad = field.gradientScreen(p.x, p.y)
      const curv = field.curvatureScreen(p.x, p.y)
      const curvatureWeight = clamp01(Math.abs(curv))
      const tangentAngle = Math.atan2(grad.y, grad.x) * 180 / Math.PI + 90
      const centerDist = Math.sqrt((p.x-CX)**2+(p.y-CY)**2)/MAX_R
      const structuralPulse = Math.sin(pi * 0.53 + li * 2.2) * variation
      const coreWeight = dense ? Math.max(0, 1 - centerDist * 2.2) * 8 : dispersed ? -centerDist * 1.5 : 0
      const behaviorSize = dense ? 2.5 : dispersed ? -1.8 : 0
      const size = 5.5 + behaviorSize + coreWeight + (1-centerDist)*9 + curvatureWeight*(5 + variation*8) + li*0.35 + structuralPulse*2.2
      const rupture = curv < (-0.08 + variation * 0.03)
      const radialRupture = dense && centerDist > 0.48 && ((pi + li) % 6 === 0)
      const constellationPush = dispersed ? 1 + centerDist * 0.22 : 1
      pts.push({
        cx: CX + (p.x + grad.x * structuralPulse * 4.5 - CX) * constellationPush,
        cy: CY + (p.y + grad.y * structuralPulse * 4.5 - CY) * constellationPush,
        size: (rupture || radialRupture) ? size * (1.18 + variation * 0.42) : size,
        rotation: tangentAngle + Math.sin(idx * 1.7 + li) * variacion * 0.22 + ((rupture || radialRupture) ? variation * 38 + 18 : 0),
        angle: tangentAngle * Math.PI / 180,
        dist: centerDist,
        zone: dense && centerDist < 0.24 ? 0 : curvatureWeight > 0.42 ? 0 : li < 2 ? 1 : 2,
        index: idx++,
        fieldSource: 'sdf-isocurve',
        outputBehavior: behavior,
        curvature: curv,
        levelIndex: li,
        sequenceIndex: pi,
      })
      last = p
    }
  }

  return pts.length > 0 ? pts : null
}

function applyStructuralGrammar(points, grammar=DEFAULT_GRAMMAR) {
  const g = {...DEFAULT_GRAMMAR, ...grammar}
  const regime    = g.compositionRegime
  const sym       = clamp01(g.symmetryStrength)
  const compact   = clamp01(g.compactness)
  const headBoost = clamp01(g.upperHierarchy)
  const cranial   = clamp01(g.cranialExpansion)
  const action    = clamp01(g.centralAction)
  const baseMass  = clamp01(g.baseMass)
  const exception = g.exception ?? 'none'
  const zp        = g.zoneProfile

  // Vertical gravity shift (axial only — radial/clustered ignore it)
  const shiftedCY = (regime === 'axial' || regime === 'banded')
    ? CY - (g.verticalBias ?? 0) * H * 0.22
    : CY

  // Cluster centers for 'clustered' regime — asymmetric by design
  const clA = { x: CX - W * 0.20, y: shiftedCY - H * 0.14 }
  const clB = { x: CX + W * 0.18, y: shiftedCY + H * 0.12 }
  const clC = { x: CX,             y: shiftedCY + H * 0.05 }

  return points.map(p => {
    const dx   = p.cx - CX
    const dy   = p.cy - shiftedCY
    const yNorm  = dy / (H * 0.5)
    const rawDist = Math.sqrt(dx*dx + dy*dy)
    const central = Math.max(0, 1 - rawDist / (Math.min(W,H) * 0.42))
    const head  = Math.max(0, -yNorm)
    const base  = Math.max(0, yNorm)
    const side  = Math.abs(dx) / CX

    let cx = p.cx
    let cy = p.cy
    let size = p.size
    let rotation = p.rotation ?? 0

    // ── Regime-specific structural logic ────────────────────────────────────
    if (regime === 'axial') {
      // Bilateral compaction toward vertical axis
      cx = CX + dx * (1 - compact * 0.22)
      cy = shiftedCY + dy * (1 - compact * 0.12)

      // True bilateral reflection: high sym → near-mirror discipline
      if (sym > 0.30) {
        const mirror = (sym - 0.30) / 0.70   // 0..1 as sym → 1
        cx = CX + Math.sign(dx) * Math.abs(cx - CX) * (1 - mirror * 0.45)
        rotation *= (1 - sym * 0.62)
      }

      // Head zone: size, upward pull, cranial spread
      if (head > 0) {
        const zoneSize = zp?.head?.size_boost ?? 0
        const cohesion = zp?.head?.coherence  ?? 0
        size *= 1 + head * (headBoost * 0.65 + zoneSize * 0.25)
        cx    = CX + (cx - CX) * (1 + head * cranial * 0.42)
        cy   -= head * (headBoost * 18 + zoneSize * 8)
        if (cohesion > 0.3) cx = CX + (cx - CX) * (1 - head * cohesion * 0.18)
      }

      // Base zone: mass pull downward, size growth
      if (base > 0) {
        const stability = zp?.base?.stability ?? 0
        const baseMult  = zp?.base?.mass      ?? 0
        size *= 1 + base * (baseMass * 0.50 + stability * 0.15 + baseMult * 0.12)
        cy   += base * baseMass * 12
      }

      // Mediation zone: central band activation
      const medAct = zp?.mediation?.activation ?? 0
      const medSz  = zp?.mediation?.size_boost ?? 0
      if (Math.abs(yNorm) < 0.28 && (medAct > 0.25 || action > 0.25)) {
        const proximity = 1 - Math.abs(yNorm) / 0.28
        size *= 1 + proximity * (medAct * 0.32 + action * 0.28 + medSz * 0.18)
      }

      // Ornament distribution
      if (g.ornamentDistribution === 'peripheral') {
        size *= 1 + Math.max(0, side - 0.48) * 0.55
      } else if (g.ornamentDistribution === 'central') {
        size *= 1 + central * 0.40
      } else if (g.ornamentDistribution === 'zonal') {
        size *= 1 + Math.max(0, 1 - Math.abs(yNorm * 2.4)) * 0.30
      }

    } else if (regime === 'radial') {
      // Pure concentric logic — no vertical bias, no bilateral symmetry
      const distNorm = rawDist / (Math.min(W,H) * 0.50)
      const enclosure = clamp01(zp?.body?.expansion ?? 0)

      // Pull toward center proportional to centerBias
      const pull = clamp01((g.centerBias ?? 1) * 0.30 - 0.15)
      cx = CX + dx * (1 - pull * 0.30)
      cy = CY + (p.cy - CY) * (1 - pull * 0.30)

      // Size: large at center, decays outward; action amplifies core
      size *= Math.max(0.22, 1 - distNorm * 0.55) * (1 + central * action * 0.50)

      // Protective enclosure: outer ring contracts inward
      if (distNorm > 0.65 && enclosure > 0.25) {
        cx = CX + dx * (1 - enclosure * 0.18)
        cy = CY + (cy - CY) * (1 - enclosure * 0.18)
        size *= 1 + enclosure * 0.22
      }

      // Cranial expansion: stretches upper half outward (if regime has head emphasis)
      if (headBoost > 0.3 && p.cy < CY) {
        size *= 1 + (1 - distNorm) * headBoost * 0.35
      }

    } else if (regime === 'banded') {
      // Horizontal stratification — points cluster to band centers
      cx = CX + dx * (1 - compact * 0.12)

      const bandCount  = Math.max(3, Math.round(3 + compact * 3))
      const yRaw       = Math.max(0, Math.min(1, p.cy / H))
      const bandIdx    = Math.floor(yRaw * bandCount)
      const bandCY     = ((bandIdx + 0.5) / bandCount) * H
      const sharpness  = clamp01(zp?.transitions?.sharpness ?? 0.3)

      // Pull cy toward band center — sharpness controls how tight bands are
      cy = bandCY + (p.cy - bandCY) * (1 - sharpness * 0.55)

      // Alternating bands: even = dominant, odd = subordinate
      const dominant    = bandIdx % 2 === 0
      const bandStrength = 0.25 + compact * 0.45

      if (dominant) {
        size *= 1 + bandStrength * 0.42
      } else {
        size *= 1 - bandStrength * 0.30
        // Subordinate bands: regularize x (column alignment)
        const colCount  = 8
        const xNorm     = p.cx / W
        const nearestX  = (Math.round(xNorm * colCount) + 0.5) / colCount * W
        cx = nearestX + dx * 0.10
      }

      // Mediation zone tension: rotation variance in central band
      const medTension = zp?.mediation?.tension ?? 0
      const medAct     = zp?.mediation?.activation ?? 0
      if (Math.abs(yNorm) < 0.22) {
        const proximity = 1 - Math.abs(yNorm) / 0.22
        size     *= 1 + proximity * medAct * 0.38
        rotation += medTension * Math.sin(p.index * 0.85) * 16
      }

      // Head zone still affects size in top bands
      if (head > 0) {
        size *= 1 + head * headBoost * 0.40
      }

    } else if (regime === 'clustered') {
      // Multiple gravitational centers — asymmetric masses
      const dA = Math.sqrt((p.cx - clA.x)**2 + (p.cy - clA.y)**2)
      const dB = Math.sqrt((p.cx - clB.x)**2 + (p.cy - clB.y)**2)
      const dC = Math.sqrt((p.cx - clC.x)**2 + (p.cy - clC.y)**2)

      // Weight toward nearest cluster (soft gravity)
      const inv = (d) => 1 / (1 + d * 0.012)
      const wA = inv(dA), wB = inv(dB), wC = inv(dC) * (0.3 + action * 0.7)
      const wTotal = wA + wB + wC
      const targX = (clA.x * wA + clB.x * wB + clC.x * wC) / wTotal
      const targY = (clA.y * wA + clB.y * wB + clC.y * wC) / wTotal

      const pull = compact * 0.32
      cx = p.cx + (targX - p.cx) * pull
      cy = p.cy + (targY - p.cy) * pull

      // Size: peak at cluster centers, minimal in between
      const nearestD = Math.min(dA, dB, dC)
      const clusterRadius = Math.min(W, H) * 0.26
      const clusterNorm = Math.min(1, nearestD / clusterRadius)
      size *= Math.max(0.22, 1 - clusterNorm * 0.62) * (1 + action * central * 0.40)

      // Body texture: rotation variance in inter-cluster gaps
      const texture = zp?.body?.texture ?? 0
      if (clusterNorm > 0.45 && texture > 0.25) {
        rotation += texture * Math.sin(p.index * 1.5) * 22
      }
    }

    // ── Exception rules — structural deviation applied last ──────────────────
    if (exception === 'ruptura') {
      // Mediation zone breaks the rule: oversized + rotated, creates a fault line
      if (Math.abs(yNorm) < 0.20) {
        const proximity = 1 - Math.abs(yNorm) / 0.20
        size     *= 1 + proximity * 0.90
        rotation += proximity * 45
      }
    } else if (exception === 'erosion') {
      // Peripheral and outer elements decay — structure fades at edges
      if (side > 0.58) size *= Math.max(0.20, 1 - (side - 0.58) * 1.40)
      if (base > 0.65)  size *= Math.max(0.20, 1 - (base - 0.65) * 1.20)
    } else if (exception === 'inversion') {
      // Periphery dominates, center recedes
      const distNorm = rawDist / MAX_R
      size *= 0.28 + distNorm * 1.30
    } else if (exception === 'mutación') {
      // ~20% of elements deviate: rotation + scale (genetic deviation)
      if (p.index % 5 === 0) {
        rotation += 90
        size     *= 1.35
        cx        = CX + (cx - CX) * 1.08
        cy        = shiftedCY + (cy - shiftedCY) * 1.08
      }
    }

    const dist = Math.sqrt((cx-CX)**2+(cy-CY)**2)/MAX_R
    return {...p, cx, cy, size, rotation, dist, yNorm}
  })
}

function buildPoints(forma, densidad, variacion, grammar=DEFAULT_GRAMMAR) {
  const pts = buildSdfIsoCurvePoints(densidad, variacion, grammar)
  return pts ? applyStructuralGrammar(pts, grammar) : []
}

function RenderForma({forma, points, pal, variacion, densidad, mouse, connectionStyle, moduleFamily='rect', grammar=DEFAULT_GRAMMAR}) {
  if (grammar?.sourceEntryId === 'jc_013' && forma === 'Espiral') {
    return (
      <PalmarModularSystem
        pal={pal}
        densidad={densidad}
        variacion={variacion}
        mouse={mouse}
        connectionStyle={connectionStyle}
        moduleFamily={moduleFamily}
        forma={forma}
        grammar={grammar}
      />
    )
  }
  if (!points.length) return null
  if (forma === 'Orgánico') return <OrganicSystem points={points} pal={pal} variacion={variacion} mouse={mouse} connectionStyle={connectionStyle}/>
  if (forma === 'Espiral') return <EspiralSystem points={points} pal={pal} mouse={mouse} connectionStyle={connectionStyle}/>
  const Modulo = (forma === 'Radial' || moduleFamily === 'circle') ? MCircle : MReticula
  const mx = mouse ? (mouse.x-CX)/CX : 0, my = mouse ? (mouse.y-CY)/CY : 0
  return <>{[2,1,0].map(zone => {
    const depth = 3-zone
    const scale = 1 + (mouse ? Math.hypot(mx,my)*depth*.018 : 0)
    return <g key={zone} style={{transform:`translate(${mx*depth*4}px,${my*depth*3}px) rotate(${mx*depth*1.3}deg) scale(${scale})`,transformOrigin:`${CX}px ${CY}px`,transition:mouse?T_ACTIVE:T_RELEASE}}>
      {points.filter(p => (p.zone??2)===zone).map(p => <Modulo key={p.index} cx={p.cx} cy={p.cy} size={p.size} color={pal.dot} bright={pal.bright} dim={pal.dim} rotation={p.rotation??0} zone={p.zone??2} mouse={mouse}/>)}
    </g>
  })}</>
}

// ─── SDF Debug Overlay ────────────────────────────────────────────────────────
// Toggle with D key. Shows: SDF heat map (surface = bright band) + tangent lines per point.
const SDF_DEBUG_HEAT_RES = 32
function SdfDebugLayer({points, grammar, pal}) {
  const field = useMemo(() => buildSdfFieldFromGrammar(grammar), [grammar])
  const heatCells = useMemo(() => {
    const out = []
    for (let r = 0; r < SDF_DEBUG_HEAT_RES; r++) {
      for (let c = 0; c < SDF_DEBUG_HEAT_RES; c++) {
        const x = (c + 0.5) / SDF_DEBUG_HEAT_RES * W
        const y = (r + 0.5) / SDF_DEBUG_HEAT_RES * H
        const d = field.sampleScreen(x, y)
        out.push({x, y, d, i: r * SDF_DEBUG_HEAT_RES + c})
      }
    }
    return out
  }, [field])
  const cw = W / SDF_DEBUG_HEAT_RES, ch = H / SDF_DEBUG_HEAT_RES
  return <g>
    {heatCells.map(({x, y, d, i}) => {
      const near = Math.abs(d) < 0.045
      const inside = d < 0 && !near
      const op = near ? 0.28 : inside ? 0.07 : 0
      if (op === 0) return null
      return <rect key={i} x={x - cw/2} y={y - ch/2} width={cw} height={ch}
        fill={near ? pal.bright : pal.echo} fillOpacity={op}/>
    })}
    {points.map(p => {
      const len = 5 + p.size * 0.28
      const rad = (p.rotation ?? 0) * Math.PI / 180
      const tx = Math.cos(rad) * len, ty = Math.sin(rad) * len
      const col = p.zone === 0 ? pal.bright : p.zone === 1 ? pal.dot : pal.mid
      return <g key={`dbg-${p.index}`}>
        <line x1={p.cx - tx * 0.45} y1={p.cy - ty * 0.45} x2={p.cx + tx} y2={p.cy + ty}
          stroke={col} strokeWidth="0.75" strokeOpacity="0.65"/>
        <circle cx={p.cx} cy={p.cy} r={1.8} fill={col} fillOpacity="0.9"/>
      </g>
    })}
  </g>
}

function GridPreview({forma, densidad, variacion, paleta, svgRef, connectionStyle='linear', moduleFamily='rect', grammar=DEFAULT_GRAMMAR, sourceImage=null, material='mate', environment='auto'}) {
  const pal = materialEnvironment(PALETAS[paleta],environment)
  const isJc013Palmar = grammar?.sourceEntryId === 'jc_013' && forma === 'Espiral'
  const [prevForma, setPrevForma] = useState(null)
  const prevFormaRef = useRef(forma)
  useEffect(() => {
    if (forma === prevFormaRef.current) return
    const old = prevFormaRef.current; prevFormaRef.current = forma; setPrevForma(old)
    const t = setTimeout(() => setPrevForma(null), 860); return () => clearTimeout(t)
  }, [forma])
  const [mousePos, setMousePos] = useState(null)
  const pendingMouseRef = useRef(null)
  const mouseRafRef = useRef(null)
  const lastMouseRef = useRef(null)
  const [debugSdf, setDebugSdf] = useState(false)
  useEffect(() => {
    const onKey = e => { if (e.key === 'd' || e.key === 'D') setDebugSdf(v => !v) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const handleMouseMove = useCallback(e => {
    const svg = svgRef.current; if (!svg) return
    const rect = svg.getBoundingClientRect()
    const next = {x:((e.clientX-rect.left)/rect.width)*W, y:((e.clientY-rect.top)/rect.height)*H}
    const last = lastMouseRef.current
    if (last && Math.abs(next.x-last.x) < 4 && Math.abs(next.y-last.y) < 4) return
    pendingMouseRef.current = next
    if (mouseRafRef.current) return
    mouseRafRef.current = requestAnimationFrame(() => {
      mouseRafRef.current = null
      lastMouseRef.current = pendingMouseRef.current
      setMousePos(pendingMouseRef.current)
    })
  }, [])
  const handleMouseLeave = useCallback(() => {
    if (mouseRafRef.current) cancelAnimationFrame(mouseRafRef.current)
    mouseRafRef.current = null
    pendingMouseRef.current = null
    lastMouseRef.current = null
    setMousePos(null)
  }, [])
  useEffect(() => () => {
    if (mouseRafRef.current) cancelAnimationFrame(mouseRafRef.current)
  }, [])
  const activePoints = useMemo(() => buildPoints(forma, densidad, variacion, grammar), [forma, densidad, variacion, grammar])
  const prevPoints = useMemo(() => prevForma ? buildPoints(prevForma, densidad, variacion, grammar) : [], [prevForma, densidad, variacion, grammar])
  const morphOrigin = `${CX}px ${CY}px`
  const depthGradientId = `af-depth-${paleta}`
  const figureIdBase = `af-figure-${paleta}-${grammar?.sourceEntryId ?? 'active'}`.replace(/[^a-z0-9_-]/gi, '-')
  return (
    <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{width:'100%',height:'100%',cursor:'crosshair',display:'block',background:pal.bg}}
      onMouseMove={handleMouseMove} onMouseLeave={handleMouseLeave}>
      <defs>
        <linearGradient id="environment-gradient" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={pal.bg}/><stop offset=".55" stopColor={pal.surface}/><stop offset="1" stopColor={pal.bg}/></linearGradient>
        <radialGradient id="vig" cx="50%" cy="50%" r="62%">
          <stop offset="25%" stopColor={pal.bg} stopOpacity="0"/>
          <stop offset="100%" stopColor={pal.bg} stopOpacity="0.74"/>
        </radialGradient>
        <radialGradient id={depthGradientId} cx="50%" cy="46%" r="58%">
          <stop offset="0%" stopColor={pal.echo} stopOpacity=".34"/>
          <stop offset="48%" stopColor={pal.dim} stopOpacity=".18"/>
          <stop offset="100%" stopColor={pal.bg} stopOpacity="0"/>
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={environment==='gradient'?'url(#environment-gradient)':pal.bg}/>
      <BackgroundLayer pal={pal}/>
      {sourceImage
        ? <SourceDrivenPieceLayer sourceImage={sourceImage} pal={pal} densidad={densidad} variacion={variacion} forma={forma} moduleFamily={moduleFamily} connectionStyle={connectionStyle} mouse={mousePos} idBase={figureIdBase} material={material} behavior={grammar?.exception??'none'}/>
        : <>
            <CompositionDepthLayer pal={pal} grammar={grammar} mouse={mousePos} gradientId={depthGradientId}/>
            {debugSdf && (
              <SdfDebugLayer points={activePoints} grammar={grammar} pal={pal}/>
            )}
            <g style={{animation:'breathe 14s ease-in-out infinite', transformOrigin:morphOrigin}}>
              {prevForma && !isJc013Palmar && <g key={`ep-${prevForma}`} style={{animation:'morphOut 860ms ease forwards', transformOrigin:morphOrigin}}><SourceContourLayer points={prevPoints} pal={pal} mouse={null}/></g>}
              {!isJc013Palmar && <g key={`ea-${forma}`} style={{animation:'morphIn 860ms ease forwards', transformOrigin:morphOrigin}}><SourceContourLayer points={activePoints} pal={pal} mouse={mousePos}/></g>}
              {prevForma && !isJc013Palmar && <g key={`mp-${prevForma}`} style={{animation:'morphOut 860ms ease forwards', transformOrigin:morphOrigin}}><RenderForma forma={prevForma} points={prevPoints} pal={pal} variacion={variacion} densidad={densidad} mouse={null} connectionStyle={connectionStyle} moduleFamily={moduleFamily} grammar={grammar}/></g>}
              <g key={`ma-${forma}`} style={{animation:'morphIn 860ms ease forwards', transformOrigin:morphOrigin}}><RenderForma forma={forma} points={activePoints} pal={pal} variacion={variacion} densidad={densidad} mouse={mousePos} connectionStyle={connectionStyle} moduleFamily={moduleFamily} grammar={grammar}/></g>
            </g>
          </>}
      <rect width={W} height={H} fill="url(#vig)"/>
    </svg>
  )
}

// ─── Workbench styles ─────────────────────────────────────────────────────────
const corpusImgSrc = e => e.imagen_fuente?.ruta ? `/${e.imagen_fuente.ruta}` : undefined

const Wb = {
  shell: {display:'flex',flexDirection:'column',height:'100vh',background:'var(--bg)',overflow:'hidden'},

  // Topbar
  topbar: {display:'flex',alignItems:'center',height:'48px',flexShrink:0,background:'var(--surface)',borderBottom:'1px solid var(--border)',paddingInline:'14px 16px'},
  topLeft: {display:'flex',alignItems:'center',gap:'10px',flexShrink:0},
  topCenter: {flex:1,display:'flex',alignItems:'center',justifyContent:'center',paddingInline:'16px',overflow:'hidden'},
  topRight: {display:'flex',alignItems:'center',gap:'6px',flexShrink:0},

  logoText: {fontFamily:"'Syne',sans-serif",fontSize:'15px',fontWeight:700,letterSpacing:'0.04em',color:'var(--text)',userSelect:'none'},
  logoDivider: {color:'var(--border-strong)',fontSize:'13px',paddingInline:'5px'},
  logoSub: {fontFamily:"'Space Mono',monospace",fontSize:'9px',letterSpacing:'0.14em',color:'var(--text-dim)',textTransform:'uppercase'},

  backBtn: {display:'flex',alignItems:'center',justifyContent:'center',width:'28px',height:'28px',background:'none',border:'1px solid var(--border)',borderRadius:'2px',cursor:'pointer',color:'var(--text-mid)',fontSize:'12px',flexShrink:0,lineHeight:1,transition:'all 150ms'},

  activePiecePill: {display:'inline-flex',alignItems:'center',gap:'8px',padding:'3px 10px 3px 3px',background:'var(--surface-raised)',border:'1px solid var(--border)',borderRadius:'2px',cursor:'pointer',maxWidth:'360px',overflow:'hidden',transition:'border-color 150ms'},
  activePieceThumb: {width:'30px',height:'30px',objectFit:'cover',flexShrink:0,display:'block'},
  activePieceMeta: {display:'flex',flexDirection:'column',gap:'1px',minWidth:0},
  activePieceId: {fontSize:'8px',letterSpacing:'0.14em',textTransform:'uppercase',color:'var(--accent)',fontFamily:"'Space Mono',monospace"},
  activePieceTip: {fontSize:'10px',color:'var(--text-mid)',fontFamily:"'Space Mono',monospace",overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},

  topBtn: {padding:'5px 11px',fontSize:'9px',letterSpacing:'0.1em',textTransform:'uppercase',fontFamily:"'Space Mono',monospace",cursor:'pointer',borderRadius:'2px',transition:'all 120ms',border:'1px solid var(--border)',background:'transparent',color:'var(--text-mid)'},
  topBtnPrimary: {padding:'5px 14px',fontSize:'9px',letterSpacing:'0.1em',textTransform:'uppercase',fontFamily:"'Space Mono',monospace",cursor:'pointer',borderRadius:'2px',transition:'all 120ms',border:'1px solid var(--border)',background:'var(--text)',color:'var(--surface)'},

  // Body
  body: {flex:1,display:'flex',overflow:'hidden'},

  // Sidebar
  sidebar: {width:'60px',flexShrink:0,background:'var(--surface)',borderRight:'1px solid var(--border)',display:'flex',flexDirection:'column',alignItems:'center',padding:'14px 0',gap:'2px'},
  stageBtn: (active) => ({
    width:'48px',display:'flex',flexDirection:'column',alignItems:'center',gap:'4px',padding:'10px 4px',
    border:'none',background: active ? 'var(--surface-raised)' : 'transparent',cursor:'pointer',borderRadius:'3px',
    transition:'background 150ms',
  }),
  stageNum: (active) => ({fontSize:'7px',letterSpacing:'0.16em',color: active ? 'var(--accent)' : 'var(--text-dim)',fontFamily:"'Space Mono',monospace",fontWeight:700}),
  stageLabel: (active) => ({fontSize:'7px',letterSpacing:'0.04em',textTransform:'uppercase',color: active ? 'var(--text)' : 'var(--text-dim)',fontFamily:"'Space Mono',monospace",textAlign:'center',lineHeight:1.4}),

  // Canvas area
  canvasArea: {flex:1,display:'flex',alignItems:'center',justifyContent:'center',padding:'24px',background:'var(--bg)',position:'relative',overflow:'hidden'},
  canvasFrame: {width:'100%',maxWidth:'700px',aspectRatio:'10/7',boxShadow:'0 2px 24px rgba(28,21,16,0.12), 0 1px 4px rgba(28,21,16,0.06)',overflow:'hidden',borderRadius:'2px'},
  corpusBadge: {position:'absolute',bottom:'18px',left:'18px',display:'flex',alignItems:'center',gap:'8px',padding:'6px 10px 6px 6px',background:'rgba(255,255,255,0.92)',backdropFilter:'blur(8px)',border:'1px solid var(--border)',borderRadius:'2px',zIndex:2,boxShadow:'0 1px 8px rgba(28,21,16,0.10)',pointerEvents:'none'},
  corpusBadgeThumb: {width:'24px',height:'24px',objectFit:'cover',flexShrink:0},
  corpusBadgeMeta: {display:'flex',flexDirection:'column',gap:'1px'},
  corpusBadgeId: {fontSize:'7px',letterSpacing:'0.16em',textTransform:'uppercase',color:'var(--accent)',fontFamily:"'Space Mono',monospace"},
  corpusBadgeTip: {fontSize:'8px',color:'var(--text-mid)',fontFamily:"'Space Mono',monospace"},

  // Panel
  panel: {width:'268px',flexShrink:0,background:'var(--surface)',borderLeft:'1px solid var(--border)',display:'flex',flexDirection:'column',overflow:'hidden'},
  panelInner: {flex:1,overflowY:'auto',padding:'18px 14px',display:'flex',flexDirection:'column',gap:'20px'},
  panelFooter: {padding:'10px 14px',borderTop:'1px solid var(--border)',display:'flex',gap:'6px',flexShrink:0},

  sectionHead: {display:'flex',alignItems:'center',gap:'7px',marginBottom:'10px'},
  sectionNum: {fontSize:'7px',letterSpacing:'0.14em',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",fontWeight:700},
  sectionTitle: {fontSize:'8px',letterSpacing:'0.14em',textTransform:'uppercase',color:'var(--text-mid)',fontFamily:"'Space Mono',monospace"},
  sectionLine: {flex:1,height:'1px',background:'var(--border)'},

  formaGrid: {display:'grid',gridTemplateColumns:'1fr 1fr',gap:'6px'},
  formaTile: (active, dotColor) => ({
    display:'flex',flexDirection:'column',alignItems:'center',gap:'6px',padding:'10px 6px 8px',
    border: active ? `1.5px solid ${dotColor}` : '1.5px solid var(--border)',
    borderRadius:'2px',cursor:'pointer',background: active ? 'var(--surface-raised)' : 'var(--surface)',
    transition:'all 140ms',
  }),
  formaTileIcon: (active, dotColor) => ({width:'30px',height:'30px',color: active ? dotColor : 'var(--text-dim)',transition:'color 140ms'}),
  formaTileLabel: (active) => ({fontSize:'8px',letterSpacing:'0.1em',textTransform:'uppercase',color: active ? 'var(--text)' : 'var(--text-dim)',fontFamily:"'Space Mono',monospace"}),

  paletteRow: {display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'5px'},
  paletteSwatch: (active, colors) => ({
    flex:1,height:'36px',borderRadius:'2px',cursor:'pointer',
    background:`linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 50%, ${colors[2]} 100%)`,
    border: active ? '2px solid var(--text)' : '2px solid transparent',
    boxShadow: active ? '0 0 0 1px var(--bg)' : 'none',
    transition:'all 140ms',position:'relative',overflow:'hidden',
  }),
  paletteLabel: {position:'absolute',bottom:3,left:0,right:0,textAlign:'center',fontSize:'6px',letterSpacing:'0.14em',textTransform:'uppercase',color:'rgba(255,255,255,0.72)',fontFamily:"'Space Mono',monospace"},

  sliderWrap: {display:'flex',flexDirection:'column',gap:'6px'},
  compactPair: {display:'grid',gridTemplateColumns:'1fr 1fr',gap:'6px'},
  selectLabel: {display:'flex',flexDirection:'column',gap:'5px',fontSize:'7px',letterSpacing:'.12em',textTransform:'uppercase',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace"},
  compactSelect: {width:'100%',minWidth:0,padding:'7px 6px',border:'1px solid var(--border)',borderRadius:'2px',background:'var(--surface-raised)',color:'var(--text)',fontSize:'8px',fontFamily:"'Space Mono',monospace",textTransform:'uppercase'},
  sliderHead: {display:'flex',justifyContent:'space-between',alignItems:'baseline'},
  sliderLabel: {fontSize:'10px',letterSpacing:'0.06em',color:'var(--text-mid)',fontFamily:"'Space Mono',monospace"},
  sliderValue: {fontSize:'10px',color:'var(--text)',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Mono',monospace"},

  segmented: {display:'flex',background:'var(--bg)',borderRadius:'2px',padding:'2px',gap:'2px'},
  segBtn: (active) => ({
    flex:1,padding:'5px 3px',fontSize:'8px',letterSpacing:'0.07em',textTransform:'uppercase',
    border:'none',cursor:'pointer',borderRadius:'1px',fontFamily:"'Space Mono',monospace",
    background: active ? 'var(--surface)' : 'transparent',
    color: active ? 'var(--text)' : 'var(--text-dim)',
    boxShadow: active ? '0 1px 2px rgba(28,21,16,0.08)' : 'none',
    transition:'all 100ms',
  }),

  exceptionBtn: (active, dotColor) => ({
    padding:'5px 2px',fontSize:'7px',letterSpacing:'0.06em',textTransform:'uppercase',
    border: active ? `1.5px solid ${dotColor}` : '1.5px solid var(--border)',
    borderRadius:'2px',cursor:'pointer',fontFamily:"'Space Mono',monospace",
    background: active ? 'var(--surface-raised)' : 'var(--surface)',
    color: active ? 'var(--text)' : 'var(--text-dim)',
    transition:'all 100ms',
  }),

  divider: {height:'1px',background:'var(--border)',margin:'2px -2px'},
  btnPrimary: {flex:1,padding:'8px 10px',fontSize:'9px',letterSpacing:'0.1em',textTransform:'uppercase',fontFamily:"'Space Mono',monospace",fontWeight:400,background:'var(--text)',color:'var(--surface)',border:'none',cursor:'pointer',borderRadius:'2px',transition:'opacity 150ms'},
  btnSecondary: {flex:1,padding:'8px 8px',fontSize:'9px',letterSpacing:'0.1em',textTransform:'uppercase',fontFamily:"'Space Mono',monospace",fontWeight:400,background:'transparent',color:'var(--text-mid)',border:'1px solid var(--border)',cursor:'pointer',borderRadius:'2px',transition:'all 150ms'},

  // Bottom strip
  strip: {height:'152px',flexShrink:0,background:'var(--surface)',borderTop:'1px solid var(--border)',display:'flex',overflowX:'auto',overflowY:'hidden'},
  stripCard: (w) => ({width:w??'auto',flexShrink:0,padding:'12px 14px',display:'flex',flexDirection:'column',borderRight:'1px solid var(--border)',overflow:'hidden'}),
  stripTitle: {fontSize:'7px',letterSpacing:'0.18em',textTransform:'uppercase',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",marginBottom:'8px',flexShrink:0},

  presetsWrap: {display:'flex',flexWrap:'wrap',gap:'4px',alignContent:'flex-start'},
  presetChip: {display:'inline-flex',alignItems:'center',gap:'4px',padding:'3px 8px 3px 5px',border:'1px solid var(--border)',borderRadius:'10px',cursor:'pointer',fontSize:'8px',color:'var(--text-mid)',letterSpacing:'0.03em',fontFamily:"'Space Mono',monospace",transition:'all 100ms',background:'transparent'},
  presetDot: (color) => ({width:'5px',height:'5px',borderRadius:'50%',background:color,flexShrink:0}),
  presetDelete: {marginLeft:'1px',fontSize:'10px',color:'var(--text-dim)',lineHeight:1,background:'none',border:'none',cursor:'pointer',padding:0},
}

// ─── Corpus Drawer ────────────────────────────────────────────────────────────
function CorpusDrawer({entries, activeId, onSelect, onClose}) {
  return (
    <div style={{position:'fixed',inset:0,zIndex:200,display:'flex'}}>
      <div onClick={onClose} style={{position:'absolute',inset:0,background:'rgba(28,21,16,0.32)',backdropFilter:'blur(3px)'}}/>
      <div style={{position:'relative',width:'380px',height:'100%',background:'var(--surface)',borderRight:'1px solid var(--border)',display:'flex',flexDirection:'column',zIndex:1,boxShadow:'4px 0 32px rgba(28,21,16,0.10)'}}>
        <div style={{padding:'20px 20px 14px',borderBottom:'1px solid var(--border)',display:'flex',alignItems:'center',justifyContent:'space-between',position:'sticky',top:0,background:'var(--surface)',zIndex:2,flexShrink:0}}>
          <div>
            <p style={{fontFamily:"'Syne',sans-serif",fontSize:'15px',color:'var(--text)',fontWeight:700,letterSpacing:'0.02em'}}>Corpus</p>
            <p style={{fontSize:'8px',letterSpacing:'0.18em',textTransform:'uppercase',color:'var(--text-dim)',marginTop:'3px',fontFamily:"'Space Mono',monospace"}}>{entries.length} piezas · Jama-Coaque</p>
          </div>
          <button onClick={onClose} style={{background:'none',border:'1px solid var(--border)',cursor:'pointer',color:'var(--text-dim)',fontSize:'14px',lineHeight:1,padding:'5px 9px',borderRadius:'2px',fontFamily:"'Space Mono',monospace"}}>×</button>
        </div>
        <div style={{overflowY:'auto',flex:1}}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'1px',padding:'1px',background:'var(--border)'}}>
            {entries.map(e => {
              const active = e.id === activeId
              return (
                <button key={e.id} onClick={() => onSelect(e)}
                  style={{background:'var(--surface)',border:'none',cursor:'pointer',padding:0,position:'relative',aspectRatio:'1',overflow:'hidden',outline: active ? '2px solid var(--accent)' : '2px solid transparent',outlineOffset:'-2px',transition:'outline 150ms'}}>
                  <img src={corpusImgSrc(e)} alt={e.id}
                    onError={ev => {ev.currentTarget.onerror=null; ev.currentTarget.style.opacity='0.2'}}
                    style={{width:'100%',height:'100%',objectFit:'cover',display:'block',filter: active ? 'none' : 'saturate(0.5) brightness(0.82)',transition:'filter 250ms'}}/>
                  <div style={{position:'absolute',bottom:0,left:0,right:0,padding:'5px 6px 5px',background:'linear-gradient(transparent,rgba(20,13,6,0.85))'}}>
                    <p style={{fontSize:'7px',letterSpacing:'0.14em',textTransform:'uppercase',color: active ? '#c87840' : '#a07850',fontFamily:"'Space Mono',monospace"}}>{e.id}</p>
                    <p style={{fontSize:'8px',color: active ? '#f0e4d0' : '#806040',fontFamily:"'Space Mono',monospace",overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',marginTop:'1px'}}>{e.tipologia}</p>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── UI primitives ────────────────────────────────────────────────────────────
function Slider({label, value, min, max, step=1, onChange, format=v=>v}) {
  return (
    <div style={Wb.sliderWrap}>
      <div style={Wb.sliderHead}>
        <span style={Wb.sliderLabel}>{label}</span>
        <span style={Wb.sliderValue}>{format(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}/>
    </div>
  )
}

function Segmented({options, value, onChange}) {
  return (
    <div style={Wb.segmented}>
      {options.map(o => (
        <button key={o.value} style={Wb.segBtn(value === o.value)} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  )
}

function Meter({label, value}) {
  const v = Math.round(clamp01(value) * 100)
  return (
    <div style={{display:'grid',gridTemplateColumns:'76px 1fr 26px',gap:'6px',alignItems:'center'}}>
      <span style={{fontSize:'8px',letterSpacing:'0.07em',textTransform:'uppercase',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace"}}>{label}</span>
      <div style={{height:'3px',background:'var(--bg)',borderRadius:'2px',overflow:'hidden'}}>
        <div style={{width:`${v}%`,height:'100%',background:'var(--accent)',opacity:0.7}}/>
      </div>
      <span style={{fontSize:'8px',color:'var(--text-mid)',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Mono',monospace",textAlign:'right'}}>{v}</span>
    </div>
  )
}

// ─── Home View ────────────────────────────────────────────────────────────────
const CORPUS_STRIP = [
  ['jc_001','png'],['jc_002','png'],['jc_003','jpg'],['jc_004','jpeg'],
  ['jc_005','jpeg'],['jc_006','jpeg'],['jc_007','jpeg'],['jc_008','jpeg'],
]

function HomeView({ onEnter, onLibrary }) {
  const NAV_LINKS = ['Laboratorio','Corpus','Explorar','Acerca','Biblioteca']
  const T = { // token shortcuts
    bg: '#F5F2EE', surface: '#FFFFFF', border: '#E2DAD2',
    text: '#1E1510', mid: '#6B5E52', dim: '#A89880',
    accent: '#C87840', accentDim: '#A05E28',
  }
  const mono = "'Space Mono', monospace"
  const syne = "'Syne', sans-serif"
  const homeSvgRef = useRef(null)
  const [homeStage, setHomeStage] = useState(0)
  const homeStages = [
    { label: 'Pieza fuente', forma: 'Retícula', densidad: 4, variacion: 10, note: 'La pieza patrimonial es el origen del sistema.' },
    { label: 'Lenguaje visual', forma: 'Radial', densidad: 7, variacion: 34, note: 'Sus relaciones se traducen en ritmo, módulo y densidad.' },
    { label: 'Transformación activa', forma: 'Orgánico', densidad: 10, variacion: 68, note: 'Los parámetros convierten esa lectura en una forma manipulable.' },
  ]
  const homeActiveStage = homeStages[homeStage]

  return (
    <div className="af-home" style={{minHeight:'100vh', background:T.bg, fontFamily:mono, display:'flex', flexDirection:'column'}}>

      {/* ── Navbar ─────────────────────────────────────────────────────────── */}
      <nav className="af-home-nav" style={{
        height:60, display:'flex', alignItems:'center', justifyContent:'space-between',
        padding:'0 48px', borderBottom:`1px solid ${T.border}`, background:T.surface,
        position:'sticky', top:0, zIndex:10, flexShrink:0,
      }}>
        {/* Logo */}
        <div style={{display:'flex', alignItems:'center', gap:10}}>
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
            <path d="M11 1L21 11L11 21L1 11Z" stroke={T.accent} strokeWidth="1.2" fill="none"/>
            <path d="M11 5L17 11L11 17L5 11Z" stroke={T.accent} strokeWidth="0.7" fill="none" opacity="0.5"/>
            <circle cx="11" cy="11" r="1.5" fill={T.accent}/>
          </svg>
          <span style={{fontFamily:syne, fontSize:13, fontWeight:700, letterSpacing:'0.08em', color:T.text, textTransform:'uppercase'}}>
            Ancestral Flux
          </span>
        </div>
        {/* Nav links */}
        <div style={{display:'flex', gap:36}}>
          {NAV_LINKS.map(l => (
            <button key={l} onClick={l==='Laboratorio' ? onEnter : l==='Biblioteca' ? onLibrary : undefined} style={{
              background:'none', border:'none', cursor:'pointer',
              fontFamily:mono, fontSize:10, letterSpacing:'0.14em', textTransform:'uppercase',
              color: l==='Laboratorio' ? T.accent : T.mid,
              padding:0, transition:'color 150ms',
            }}
              onMouseEnter={e=>e.currentTarget.style.color=T.text}
              onMouseLeave={e=>e.currentTarget.style.color= l==='Laboratorio' ? T.accent : T.mid}
            >{l}</button>
          ))}
        </div>
        {/* Auth */}
        <div style={{display:'flex', alignItems:'center', gap:16}}>
          <button style={{
            display:'flex', alignItems:'center', gap:7, background:'none', border:'none',
            cursor:'pointer', fontFamily:mono, fontSize:10, letterSpacing:'0.12em',
            textTransform:'uppercase', color:T.mid, padding:0,
          }}>
            Iniciar sesión
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="5" r="2.5" stroke={T.dim} strokeWidth="1"/>
              <path d="M2 12c0-2.76 2.24-5 5-5s5 2.24 5 5" stroke={T.dim} strokeWidth="1" strokeLinecap="round"/>
            </svg>
          </button>
          <button style={{background:'none',border:'none',cursor:'pointer',padding:0,color:T.dim}}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="2.5" stroke="currentColor" strokeWidth="1"/>
              <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.22 3.22l1.41 1.41M11.37 11.37l1.41 1.41M3.22 12.78l1.41-1.41M11.37 4.63l1.41-1.41" stroke="currentColor" strokeWidth="1" strokeLinecap="round"/>
            </svg>
          </button>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <div className="af-home-main" style={{flex:1, display:'grid', gridTemplateColumns:'1fr 1fr', minHeight:'calc(100vh - 60px - 48px)'}}>

        {/* Left — text */}
        <div className="af-home-copy" style={{
          padding:'72px 64px 0 72px', display:'flex', flexDirection:'column', justifyContent:'center',
        }}>
          <div>
            <p style={{fontSize:9, letterSpacing:'0.20em', textTransform:'uppercase', color:T.accent, marginBottom:10, fontWeight:400}}>
              Laboratorio Generativo
            </p>
            <div style={{width:28, height:1, background:T.accent, marginBottom:36}}/>
            <h1 className="af-home-title" style={{
              fontFamily:syne, fontWeight:800, lineHeight:0.9, textTransform:'uppercase',
              letterSpacing:'-0.02em', marginBottom:28,
              fontSize:'clamp(56px,7.5vw,112px)',
            }}>
              <span style={{color:T.text, display:'block'}}>Ancestral</span>
              <span style={{color:T.accent, display:'block'}}>Flux</span>
            </h1>
            <p style={{fontSize:11, color:T.mid, lineHeight:1.85, maxWidth:400, marginBottom:40, fontWeight:400}}>
              Traducciones formales de la cerámica Jama-Coaque
              hacia sistemas generativos visuales y volumétricos.
            </p>
            {/* CTAs */}
            <div style={{display:'flex', alignItems:'center', gap:28, marginBottom:56}}>
              <button onClick={onEnter} style={{
                display:'inline-flex', alignItems:'center', gap:10,
                fontFamily:mono, fontSize:10, letterSpacing:'0.16em', textTransform:'uppercase',
                color:'#F5EDE2', background:T.accent, border:`1px solid ${T.accent}`,
                padding:'13px 24px', cursor:'pointer', borderRadius:2,
                transition:'background 150ms, border-color 150ms',
              }}
                onMouseEnter={e=>{e.currentTarget.style.background=T.accentDim;e.currentTarget.style.borderColor=T.accentDim}}
                onMouseLeave={e=>{e.currentTarget.style.background=T.accent;e.currentTarget.style.borderColor=T.accent}}
              >
                Entrar al laboratorio
                <svg width="13" height="9" viewBox="0 0 13 9" fill="none">
                  <path d="M1 4.5h11M7.5 1l4 3.5-4 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
              <button onClick={onLibrary} style={{
                display:'inline-flex', alignItems:'center', gap:10,
                fontFamily:mono, fontSize:10, letterSpacing:'0.14em', textTransform:'uppercase',
                color:T.text, background:'none', border:'none', cursor:'pointer', padding:0,
                transition:'color 150ms',
              }}
                onMouseEnter={e=>e.currentTarget.style.color=T.accent}
                onMouseLeave={e=>e.currentTarget.style.color=T.text}
              >
                Explorar corpus
                <svg width="13" height="9" viewBox="0 0 13 9" fill="none">
                  <path d="M1 4.5h11M7.5 1l4 3.5-4 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>
            </div>
            {/* Stats */}
            <div style={{display:'flex', gap:0, borderTop:`1px solid ${T.border}`, paddingTop:24}}>
              {[
                {label:'Cultura', value:'Jama-Coaque'},
                {label:'Período', value:'350 A.C. – 1532 D.C.'},
                {label:'Región', value:'Ecuador'},
              ].map((s,i) => (
                <div key={s.label} style={{
                  paddingRight:32, marginRight:32,
                  borderRight: i<2 ? `1px solid ${T.border}` : 'none',
                }}>
                  <div style={{fontSize:8, letterSpacing:'0.18em', textTransform:'uppercase', color:T.dim, marginBottom:6}}>{s.label}</div>
                  <div style={{fontSize:11, fontWeight:700, color:T.text, letterSpacing:'0.04em', textTransform:'uppercase'}}>{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right — ceramic image */}
        <div className={`af-home-visual af-home-stage-${homeStage}`} style={{position:'relative', display:'flex', alignItems:'center', justifyContent:'center'}} aria-label="Demostración interactiva de transformación">
          <div className="af-home-pattern" aria-hidden="true">
            <GridPreview forma={homeActiveStage.forma} densidad={homeActiveStage.densidad} variacion={homeActiveStage.variacion} paleta="tierra" svgRef={homeSvgRef} grammar={DEFAULT_GRAMMAR} />
          </div>
          <div className="af-home-readout"><span>JC-001 / {homeActiveStage.label}</span><span>INTERACTIVO · MUEVE EL CURSOR</span></div>
          {/* Quote card */}
          <div className="af-home-quote" style={{
            position:'absolute', top:32, right:40, zIndex:2,
            background:T.surface, border:`1px solid ${T.border}`, borderRadius:2,
            padding:'14px 16px', width:160,
            boxShadow:'0 2px 16px rgba(28,21,16,0.07)',
          }}>
            <div style={{
              width:20, height:20, border:`1px solid ${T.border}`, borderRadius:2,
              display:'flex', alignItems:'center', justifyContent:'center',
              color:T.mid, fontSize:14, marginBottom:12, cursor:'pointer',
            }}>+</div>
            <p style={{fontSize:10, lineHeight:1.7, color:T.text, marginBottom:10, fontStyle:'italic'}}>
              "Lo ancestral no es pasado: es algoritmo."
            </p>
            <div style={{fontSize:8, letterSpacing:'0.14em', textTransform:'uppercase', color:T.dim}}>– AF Lab Notes</div>
            <div style={{width:20, height:1, background:T.accent, marginTop:8}}/>
          </div>

          <img
            className="af-home-object"
            src="/corpus/images/jc_001.png"
            alt="Cerámica Jama-Coaque"
            style={{
              maxHeight:'78vh', maxWidth:'90%',
              objectFit:'contain', display:'block',
              filter:'drop-shadow(0 24px 48px rgba(80,50,24,0.16))',
            }}
            onError={e=>{e.currentTarget.style.display='none'}}
          />
          <div className="af-home-stage-panel" aria-live="polite">
            <span>{String(homeStage + 1).padStart(2, '0')} / 03</span>
            <strong>{homeActiveStage.label}</strong>
            <p>{homeActiveStage.note}</p>
          </div>
          <div className="af-home-transform">
            <div className="af-home-stage-tabs" aria-label="Etapas de transformación">
              {homeStages.map((stage, index) => <button key={stage.label} className={index === homeStage ? 'is-active' : ''} onClick={() => setHomeStage(index)}>{String(index + 1).padStart(2, '0')} · {stage.label}</button>)}
            </div>
            <button className="af-home-transform-action" onClick={() => homeStage < 2 ? setHomeStage(homeStage + 1) : onEnter()}>{homeStage < 2 ? 'Activar transformación →' : 'Entrar al laboratorio →'}</button>
          </div>
        </div>
      </div>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <footer className="af-home-footer" style={{
        height:48, display:'flex', alignItems:'center', justifyContent:'space-between',
        padding:'0 48px', borderTop:`1px solid ${T.border}`,
        fontSize:9, letterSpacing:'0.12em', color:T.dim, flexShrink:0,
      }}>
        <span>© 2024 Ancestral Flux</span>
        <div style={{display:'flex', gap:28}}>
          {['Documentación','Glosario','Créditos','Contacto'].map(l => (
            <button key={l} style={{background:'none',border:'none',cursor:'pointer',fontFamily:mono,fontSize:9,letterSpacing:'0.12em',textTransform:'uppercase',color:T.dim,padding:0,transition:'color 150ms'}}
              onMouseEnter={e=>e.currentTarget.style.color=T.text}
              onMouseLeave={e=>e.currentTarget.style.color=T.dim}
            >{l}</button>
          ))}
        </div>
        <span style={{display:'flex',alignItems:'center',gap:6}}>
          v1.0.0
          <span style={{width:5,height:5,borderRadius:'50%',background:T.accent,display:'inline-block'}}/>
        </span>
      </footer>
    </div>
  )
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState(() => siteView(window.location))
  useEffect(() => {
    const update = () => setView(siteView(window.location))
    window.addEventListener('hashchange', update)
    window.addEventListener('popstate', update)
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update) }
  }, [])
  useEffect(() => {
    if (view !== 'archive') document.title = `Ancestral Flux — ${{home:'Inicio',lab:'Laboratorio',volume:'Volumen 3D'}[view]}`
  }, [view])
  const [volumeGrammar, setVolumeGrammar] = useState(DEFAULT_GRAMMAR)
  const [activeEntry, setActiveEntry] = useState(null)

  const selectEntryForVolume = useCallback(entry => {
    const translation = normalizeLabTranslation(translateCorpusEntry(entry))
    setActiveEntry(entry)
    setVolumeGrammar(translation.grammar)
  }, [])

  if (view === 'archive') return <Suspense fallback={<p role="status">Cargando biblioteca…</p>}><ArchiveApp onExperiment={entry => { selectEntryForVolume(entry); navigateSite('lab') }} /></Suspense>
  if (view === 'home') return <HomeView onEnter={() => navigateSite('lab')} onLibrary={() => navigateSite('archive')} />
  if (view === 'volume') return (
    <Suspense fallback={<div style={{height:'100vh',display:'grid',placeItems:'center',background:'#0b0806',color:'#ead6bc',fontFamily:"'Space Mono',monospace",letterSpacing:'0.14em',textTransform:'uppercase',fontSize:11}}>Cargando volumen</div>}>
      <ThreeSdfLab
        onBack={() => navigateSite('lab')}
        onLibrary={() => navigateSite('archive')}
        grammar={volumeGrammar}
        entries={entriesData}
        activeEntry={activeEntry}
        onSelectEntry={selectEntryForVolume}
      />
    </Suspense>
  )
  return (
    <LabView
      onBack={() => navigateSite('home')}
      onLibrary={() => navigateSite('archive')}
      onVolume={() => navigateSite('volume')}
      onGrammarChange={setVolumeGrammar}
      activeEntry={activeEntry}
      onActiveEntryChange={setActiveEntry}
    />
  )
}

function LabView({ onBack, onLibrary, onVolume, onGrammarChange, activeEntry, onActiveEntryChange }) {
  const initialTranslation = useMemo(
    () => activeEntry ? normalizeLabTranslation(translateCorpusEntry(activeEntry)) : null,
    [activeEntry],
  )
  const [forma, setForma] = useState(() => initialTranslation?.forma ?? 'Retícula')
  const [densidad, setDensidad] = useState(() => initialTranslation?.densidad ?? 5)
  const [variacion, setVariacion] = useState(() => initialTranslation?.variacion ?? 30)
  const [paleta, setPaleta] = useState(() => initialTranslation?.paleta ?? 'tierra')
  const [material, setMaterial] = useState('mate')
  const [environment, setEnvironment] = useState('auto')
  const [connectionStyle, setConnectionStyle] = useState(() => initialTranslation?.connectionStyle ?? 'linear')
  const [moduleFamily, setModuleFamily] = useState(() => initialTranslation?.moduleFamily ?? 'rect')
  const [grammar, setGrammar] = useState(() => initialTranslation?.grammar ?? DEFAULT_GRAMMAR)

  const pal = PALETAS[paleta]
  const svgRef = useRef(null)

  const [entries] = useState(() => entriesData)
  const [corpusOpen, setCorpusOpen] = useState(false)

  const applyEntry = useCallback(entry => {
    const t = normalizeLabTranslation(translateCorpusEntry(entry))
    setForma(t.forma); setPaleta(t.paleta)
    setDensidad(t.densidad); setVariacion(t.variacion)
    setConnectionStyle(t.connectionStyle); setModuleFamily(t.moduleFamily)
    setGrammar(t.grammar)
    onGrammarChange?.(t.grammar)
    onActiveEntryChange?.(entry); setCorpusOpen(false)
  }, [onActiveEntryChange, onGrammarChange])

  const STORAGE_KEY = 'af2-presets'
  const [presets, setPresets] = useState(() => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [] } catch { return [] } })
  const persistPresets = list => { setPresets(list); localStorage.setItem(STORAGE_KEY, JSON.stringify(list)) }

  const savePreset = () => {
    const name = `${forma.slice(0,3)} · ${PALETAS[paleta].label}`
    persistPresets([...presets, {id:Date.now(), name, forma, densidad, variacion, paleta, material, environment, connectionStyle, moduleFamily, grammar}])
  }
  const loadPreset = p => {
    setForma(p.forma); setDensidad(p.densidad); setVariacion(p.variacion); setPaleta(p.paleta)
    if (p.material) setMaterial(p.material)
    if (p.environment) setEnvironment(p.environment)
    if (p.connectionStyle) setConnectionStyle(p.connectionStyle)
    if (p.moduleFamily) setModuleFamily(p.moduleFamily)
    const nextGrammar = p.grammar ? {...DEFAULT_GRAMMAR, ...p.grammar} : DEFAULT_GRAMMAR
    setGrammar(nextGrammar); onGrammarChange?.(nextGrammar)
  }
  const deletePreset = id => persistPresets(presets.filter(p => p.id !== id))

  const buildSVGString = () => {
    const svg = svgRef.current; if (!svg) return null
    const clone = svg.cloneNode(true)
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(W)); clone.setAttribute('height', String(H))
    clone.querySelectorAll('[style]').forEach(el => { el.style.removeProperty('animation'); el.style.removeProperty('transition') })
    return new XMLSerializer().serializeToString(clone)
  }
  const exportSVG = () => {
    const str = buildSVGString(); if (!str) return
    const blob = new Blob([str], {type:'image/svg+xml'}), url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `ancestral-flux-${forma.toLowerCase()}-${paleta}.svg`; a.click(); URL.revokeObjectURL(url)
  }
  const exportPNG = () => {
    const str = buildSVGString(); if (!str) return
    const blob = new Blob([str], {type:'image/svg+xml'}), url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const scale=2, cvs=document.createElement('canvas')
      cvs.width=W*scale; cvs.height=H*scale
      const ctx=cvs.getContext('2d'); ctx.scale(scale,scale); ctx.drawImage(img,0,0,W,H)
      URL.revokeObjectURL(url)
      cvs.toBlob(pngBlob => {
        const pngUrl=URL.createObjectURL(pngBlob), a=document.createElement('a')
        a.href=pngUrl; a.download=`ancestral-flux-${forma.toLowerCase()}-${paleta}.png`; a.click(); URL.revokeObjectURL(pngUrl)
      }, 'image/png')
    }
    img.onerror = () => URL.revokeObjectURL(url); img.src = url
  }

  const sdfParams = useMemo(() => translate2DGrammarToSdfParams(grammarStateToSdfInput(grammar)), [grammar])

  const STAGES = [
    {id:'corpus',   label:'Corpus',  action: () => setCorpusOpen(true)},
    {id:'patron',   label:'Patrón',  action: null},
    {id:'volumen',  label:'Vol. 3D', action: onVolume},
  ]

  const EXCEPTIONS = [
    {label:'Libre',   value:'none'},
    {label:'Ruptura', value:'ruptura'},
    {label:'Erosión', value:'erosion'},
    {label:'Invers.', value:'inversion'},
    {label:'Mutac.',  value:'mutación'},
  ]

  return (
    <div className="af-lab-shell" style={Wb.shell}>

      {/* ── Topbar ── */}
      <header style={Wb.topbar}>
        <div style={Wb.topLeft}>
          <button style={Wb.backBtn} onClick={onBack} title="Inicio">←</button>
          <div style={{display:'flex',alignItems:'baseline'}}>
            <span style={Wb.logoText}>Ancestral Flux</span>
            <span style={Wb.logoDivider}>/</span>
            <span style={Wb.logoSub}>Laboratorio</span>
          </div>
        </div>

        <div style={Wb.topCenter}>
          {activeEntry
            ? (
              <div style={Wb.activePiecePill} onClick={() => setCorpusOpen(true)} title="Cambiar pieza">
                <img
                  src={corpusImgSrc(activeEntry)} alt={activeEntry.id}
                  onError={e => {e.currentTarget.onerror=null; e.currentTarget.style.opacity='0'}}
                  style={Wb.activePieceThumb}
                />
                <div style={Wb.activePieceMeta}>
                  <span style={Wb.activePieceId}>{activeEntry.id}</span>
                  <span style={Wb.activePieceTip}>{activeEntry.tipologia}</span>
                </div>
              </div>
            )
            : (
              <button
                style={{...Wb.topBtn,display:'flex',alignItems:'center',gap:'6px'}}
                onClick={() => setCorpusOpen(true)}
              >
                <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                  <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.2"/>
                  <circle cx="6" cy="6" r="1.5" fill="currentColor"/>
                </svg>
                Seleccionar pieza del corpus
              </button>
            )
          }
        </div>

        <div style={Wb.topRight}>
          <button style={Wb.topBtn} onClick={onLibrary}>Biblioteca</button>
          <button style={Wb.topBtn} onClick={exportSVG}>SVG</button>
          <button style={Wb.topBtn} onClick={exportPNG}>PNG</button>
          <button style={Wb.topBtnPrimary} onClick={savePreset}>Guardar</button>
        </div>
      </header>

      {/* ── Body ── */}
      <div style={Wb.body}>

        {/* ── Sidebar ── */}
        <nav style={Wb.sidebar}>
          {STAGES.map((stage, i) => {
            const active = stage.id === 'patron'
            return (
              <button
                key={stage.id}
                style={Wb.stageBtn(active)}
                onClick={stage.action ?? undefined}
                title={stage.label}
              >
                <span style={Wb.stageNum(active)}>{String(i + 1).padStart(2, '0')}</span>
                <span style={Wb.stageLabel(active)}>{stage.label}</span>
              </button>
            )
          })}
        </nav>

        {/* ── Canvas area ── */}
        <div className="af-lab-canvas" style={Wb.canvasArea}>
          <div className="af-process-readout"><b>{activeEntry ? activeEntry.id : 'ORIGEN'}</b><i/>LECTURA FORMAL<i/>GRAMÁTICA<i/>PATRÓN</div>
          {activeEntry && (
            <div style={Wb.corpusBadge}>
              <img
                src={corpusImgSrc(activeEntry)} alt={activeEntry.id}
                onError={e => {e.currentTarget.onerror=null; e.currentTarget.style.display='none'}}
                style={Wb.corpusBadgeThumb}
              />
              <div style={Wb.corpusBadgeMeta}>
                <span style={Wb.corpusBadgeId}>{activeEntry.id}</span>
                <span style={Wb.corpusBadgeTip}>{activeEntry.tipologia?.slice(0, 28)}</span>
              </div>
            </div>
          )}
          <div className="af-lab-frame" style={Wb.canvasFrame}>
            <GridPreview
              forma={forma} densidad={densidad} variacion={variacion} paleta={paleta}
              svgRef={svgRef} connectionStyle={connectionStyle} moduleFamily={moduleFamily} grammar={grammar}
              sourceImage={activeEntry ? corpusImgSrc(activeEntry) : null}
              material={material} environment={environment}
            />
          </div>
        </div>

        {/* ── Right panel ── */}
        <aside className="af-lab-panel" style={Wb.panel}>
          <div style={Wb.panelInner}>

            {/* 01 Forma */}
            <div>
              <div style={Wb.sectionHead}>
                <span style={Wb.sectionNum}>01</span>
                <span style={Wb.sectionTitle}>Forma</span>
                <div style={Wb.sectionLine}/>
              </div>
              <div style={Wb.formaGrid}>
                {FORMAS.map(f => (
                  <button key={f} style={Wb.formaTile(forma===f, pal.dot)} onClick={() => setForma(f)}>
                    <div style={Wb.formaTileIcon(forma===f, pal.dot)}>{FORMA_ICONS[f]}</div>
                    <span style={Wb.formaTileLabel(forma===f)}>{f}</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={Wb.divider}/>

            {/* 02 Material */}
            <div>
              <div style={Wb.sectionHead}>
                <span style={Wb.sectionNum}>02</span>
                <span style={Wb.sectionTitle}>Material</span>
                <div style={Wb.sectionLine}/>
              </div>
              <div style={Wb.compactPair}>
                <label style={Wb.selectLabel}>Tratamiento
                  <select aria-label="Material" value={material} onChange={e=>setMaterial(e.target.value)} style={Wb.compactSelect}>
                    {MATERIALS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <label style={Wb.selectLabel}>Entorno
                  <select aria-label="Entorno" value={environment} onChange={e=>setEnvironment(e.target.value)} style={Wb.compactSelect}>
                    {ENVIRONMENTS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
              </div>
            </div>

            <div style={Wb.divider}/>

            {/* 03 Paleta */}
            <div>
              <div style={Wb.sectionHead}>
                <span style={Wb.sectionNum}>03</span>
                <span style={Wb.sectionTitle}>Paleta</span>
                <div style={Wb.sectionLine}/>
              </div>
              <div style={Wb.paletteRow}>
                {Object.entries(PALETAS).map(([key, p]) => (
                  <div key={key} style={Wb.paletteSwatch(paleta===key, p.swatch)} onClick={() => setPaleta(key)} title={p.label}>
                    <span style={Wb.paletteLabel}>{p.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={Wb.divider}/>

            {/* 04 Parámetros */}
            <div>
              <div style={Wb.sectionHead}>
                <span style={Wb.sectionNum}>04</span>
                <span style={Wb.sectionTitle}>Parámetros</span>
                <div style={Wb.sectionLine}/>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:'16px'}}>
                <Slider label="Densidad" value={densidad} min={2} max={12} onChange={setDensidad}/>
                <Slider label="Variación" value={variacion} min={0} max={100} onChange={setVariacion} format={v => `${v}%`}/>
              </div>
            </div>

            <div style={Wb.divider}/>

            {/* 05 Comportamiento */}
            <div>
              <div style={Wb.sectionHead}>
                <span style={Wb.sectionNum}>05</span>
                <span style={Wb.sectionTitle}>Comportamiento</span>
                <div style={Wb.sectionLine}/>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:'4px'}}>
                {EXCEPTIONS.map(o => (
                  <button key={o.value}
                    style={Wb.exceptionBtn(grammar.exception === o.value, pal.dot)}
                    onClick={() => setGrammar(g => ({...g, exception: o.value}))}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

          </div>

          <div style={Wb.panelFooter}>
            <button style={Wb.btnSecondary} onClick={exportSVG}>SVG</button>
            <button style={Wb.btnSecondary} onClick={exportPNG}>PNG</button>
            <button style={Wb.btnPrimary} onClick={savePreset}>Guardar</button>
          </div>
        </aside>
      </div>

      {/* ── Bottom strip ── */}
      <div className="af-lab-strip" style={Wb.strip}>

        {/* Card: Referencia del corpus */}
        <div style={Wb.stripCard('248px')}>
          <p style={Wb.stripTitle}>Referencia del corpus</p>
          {activeEntry
            ? (
              <div style={{display:'flex',gap:'10px',height:'calc(100% - 22px)',overflow:'hidden'}}>
                <img
                  src={corpusImgSrc(activeEntry)} alt={activeEntry.id}
                  onError={e => {e.currentTarget.onerror=null; e.currentTarget.style.opacity='0.2'}}
                  style={{height:'100%',width:'auto',objectFit:'cover',flexShrink:0,maxWidth:'80px',display:'block',filter:'saturate(0.75)'}}
                />
                <div style={{display:'flex',flexDirection:'column',gap:'4px',minWidth:0,flex:1,overflow:'hidden'}}>
                  <span style={{fontSize:'9px',letterSpacing:'0.12em',textTransform:'uppercase',color:'var(--accent)',fontFamily:"'Space Mono',monospace"}}>{activeEntry.id}</span>
                  <span style={{fontSize:'10px',color:'var(--text)',fontFamily:"'Space Mono',monospace",lineHeight:1.4,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{activeEntry.tipologia}</span>
                  <span style={{fontSize:'8px',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",lineHeight:1.5,display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{activeEntry.composicion}</span>
                  <button onClick={() => setCorpusOpen(true)} style={{marginTop:'auto',fontSize:'8px',letterSpacing:'0.08em',color:'var(--text-mid)',background:'none',border:'none',cursor:'pointer',padding:0,fontFamily:"'Space Mono',monospace",textAlign:'left'}}>Cambiar →</button>
                </div>
              </div>
            )
            : (
              <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',height:'calc(100% - 22px)',gap:'8px'}}>
                <p style={{fontSize:'8px',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",textAlign:'center',lineHeight:1.6}}>Sin pieza activa</p>
                <button onClick={() => setCorpusOpen(true)} style={{fontSize:'8px',letterSpacing:'0.1em',textTransform:'uppercase',color:'var(--text-mid)',background:'none',border:'1px solid var(--border)',cursor:'pointer',padding:'4px 10px',borderRadius:'2px',fontFamily:"'Space Mono',monospace"}}>Abrir corpus</button>
              </div>
            )
          }
        </div>

        {/* Card: Gramática activa */}
        <div style={Wb.stripCard('212px')}>
          <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
            <p style={{...Wb.stripTitle,marginBottom:0}}>Gramática activa</p>
            <span style={{fontSize:'7px',letterSpacing:'0.1em',textTransform:'uppercase',color:'var(--accent)',fontFamily:"'Space Mono',monospace",background:'var(--surface-raised)',border:'1px solid var(--border)',padding:'2px 6px',borderRadius:'10px'}}>{grammar.compositionRegime}</span>
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:'5px'}}>
            <Meter label="centro"    value={(grammar.centerBias - 0.3) / 2.2}/>
            <Meter label="jerarquía" value={grammar.upperHierarchy}/>
            <Meter label="simetría"  value={grammar.symmetryStrength}/>
            <Meter label="acción"    value={grammar.centralAction}/>
            <Meter label="base"      value={grammar.baseMass}/>
          </div>
        </div>

        {/* Card: Presets guardados */}
        <div style={{...Wb.stripCard(),flex:1,minWidth:'200px'}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:'8px'}}>
            <p style={{...Wb.stripTitle,marginBottom:0}}>Variaciones guardadas</p>
            <button onClick={savePreset} style={{fontSize:'8px',letterSpacing:'0.1em',textTransform:'uppercase',background:'none',border:'none',cursor:'pointer',color:'var(--text-mid)',fontFamily:"'Space Mono',monospace",padding:0}}>+ Guardar</button>
          </div>
          <div style={Wb.presetsWrap}>
            {presets.length === 0
              ? <p style={{fontSize:'8px',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",lineHeight:1.6}}>Ninguna guardada aún. Ajusta los parámetros y guarda una variación.</p>
              : presets.map(p => (
                  <div key={p.id} style={Wb.presetChip} onClick={() => loadPreset(p)}>
                    <div style={Wb.presetDot(PALETAS[p.paleta]?.dot ?? '#888')}/>
                    <span>{p.name}</span>
                    <button style={Wb.presetDelete} onClick={e => {e.stopPropagation(); deletePreset(p.id)}}>×</button>
                  </div>
                ))
            }
          </div>
        </div>

        {/* Card: Mapeo al volumen */}
        <div style={Wb.stripCard('208px')}>
          <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
            <p style={{...Wb.stripTitle,marginBottom:0}}>Mapeo al volumen</p>
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:'5px'}}>
            {[
              {label:'masa core',  v: sdfParams.coreMass},
              {label:'compresión', v: sdfParams.radialCompression},
              {label:'torsión',    v: sdfParams.twistAmount},
              {label:'curvatura',  v: sdfParams.bendAmount},
              {label:'escala',     v: sdfParams.primaryVolumeScale},
            ].map(({label, v}) => (
              <div key={label} style={{display:'grid',gridTemplateColumns:'68px 1fr 24px',gap:'5px',alignItems:'center'}}>
                <span style={{fontSize:'7px',letterSpacing:'0.07em',textTransform:'uppercase',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace"}}>{label}</span>
                <div style={{height:'3px',background:'var(--bg)',borderRadius:'2px',overflow:'hidden'}}>
                  <div style={{width:`${Math.round(clamp01(v)*100)}%`,height:'100%',background:'var(--accent)',opacity:0.6}}/>
                </div>
                <span style={{fontSize:'7px',color:'var(--text-mid)',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Mono',monospace",textAlign:'right'}}>{Math.round(clamp01(v)*100)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Card: Volumen 3D CTA */}
        <div style={{...Wb.stripCard('148px'),alignItems:'flex-start',justifyContent:'space-between'}}>
          <p style={Wb.stripTitle}>Volumen 3D</p>
          <div style={{flex:1,display:'flex',flexDirection:'column',justifyContent:'center',gap:'8px'}}>
            <p style={{fontSize:'9px',color:'var(--text-dim)',fontFamily:"'Space Mono',monospace",lineHeight:1.6}}>Explora la gramática como forma isométrica</p>
            <button
              onClick={onVolume}
              style={{alignSelf:'flex-start',fontSize:'8px',letterSpacing:'0.12em',textTransform:'uppercase',color:'var(--surface)',background:'var(--text)',border:'none',cursor:'pointer',padding:'6px 12px',borderRadius:'2px',fontFamily:"'Space Mono',monospace",transition:'opacity 150ms'}}
            >
              Abrir →
            </button>
          </div>
        </div>

      </div>

      {corpusOpen && <CorpusDrawer entries={entries} activeId={activeEntry?.id} onSelect={applyEntry} onClose={() => setCorpusOpen(false)}/>}
    </div>
  )
}
