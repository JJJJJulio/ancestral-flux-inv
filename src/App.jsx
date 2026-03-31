import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import CorpusBrowser from './CorpusBrowser.jsx'

// ─── Palettes ──────────────────────────────────────────────────────────────────
const PALETAS = {
  tierra: {
    label: 'Tierra',
    bg: '#0d0b08', surface: '#141008',
    dim: '#3a2010', mid: '#744020',
    dot: '#c87840', bright: '#e8a050',
    echo: '#a05e28', grid: '#b87038',
  },
  obsidiana: {
    label: 'Obsidiana',
    bg: '#0a0a10', surface: '#0e0e18',
    dim: '#1e1e38', mid: '#484878',
    dot: '#8484b4', bright: '#a8a8d4',
    echo: '#5a5a90', grid: '#6868a0',
  },
  coral: {
    label: 'Coral',
    bg: '#100c0a', surface: '#160e0b',
    dim: '#481810', mid: '#884030',
    dot: '#c85f4a', bright: '#e87e64',
    echo: '#a04030', grid: '#b05040',
  },
  jade: {
    label: 'Jade',
    bg: '#090e0b', surface: '#0d1510',
    dim: '#102818', mid: '#2d6038',
    dot: '#569068', bright: '#76b088',
    echo: '#386850', grid: '#447060',
  },
}

const FORMAS = ['Retícula', 'Radial', 'Orgánico', 'Espiral']

const W = 600
const H = 420
const CX = W / 2
const CY = H / 2
const MAX_R = Math.sqrt(CX * CX + CY * CY)

// Repulsion field constants
const REPULSE_R   = 90    // radius of influence in SVG units
const REPULSE_MAX = 20    // max displacement in px

function cdist(cx, cy) {
  return Math.sqrt((cx - CX) ** 2 + (cy - CY) ** 2) / MAX_R
}

// Returns displacement vector and strength for a point given mouse position
function repulse(cx, cy, mouse) {
  if (!mouse) return { dx: 0, dy: 0, str: 0 }
  const dx = cx - mouse.x
  const dy = cy - mouse.y
  const d = Math.sqrt(dx * dx + dy * dy)
  if (d >= REPULSE_R) return { dx: 0, dy: 0, str: 0 }
  const str = (1 - d / REPULSE_R) ** 2          // quadratic falloff, 0–1
  const norm = Math.max(d, 1)
  return {
    dx: (dx / norm) * str * REPULSE_MAX,
    dy: (dy / norm) * str * REPULSE_MAX,
    str,
  }
}

// CSS transition strings — long return creates the "field release" feel
const T_ACTIVE  = 'transform 90ms ease-out'
const T_RELEASE = 'transform 500ms cubic-bezier(0.25, 0, 0, 1)'

// ─── Layer 1: Background trama ────────────────────────────────────────────────
function BackgroundLayer({ pal }) {
  const els = []
  for (let x = 0; x <= W; x += 50)
    els.push(<line key={`v${x}`} x1={x} y1={0} x2={x} y2={H}
      stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.055" />)
  for (let y = 0; y <= H; y += 50)
    els.push(<line key={`h${y}`} x1={0} y1={y} x2={W} y2={y}
      stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.055" />)
  for (let r = 60; r < MAX_R + 50; r += 60)
    els.push(<circle key={`c${r}`} cx={CX} cy={CY} r={r}
      fill="none" stroke={pal.grid} strokeWidth="0.25" strokeOpacity="0.032" />)
  els.push(
    <line key="chx" x1={CX - 14} y1={CY} x2={CX + 14} y2={CY}
      stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.22" />,
    <line key="chy" x1={CX} y1={CY - 14} x2={CX} y2={CY + 14}
      stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.22" />,
    <circle key="chc" cx={CX} cy={CY} r={3}
      fill="none" stroke={pal.mid} strokeWidth="0.5" strokeOpacity="0.28" />
  )
  return <g>{els}</g>
}

// ─── Layer 2: Echo halos ──────────────────────────────────────────────────────
function EchoLayer({ points, pal, mouse }) {
  return (
    <g>
      {points.map(p => {
        const rep = repulse(p.cx, p.cy, mouse)
        const proximity = Math.max(0, 1 - p.dist * 1.6)
        return (
          <circle key={p.index}
            cx={p.cx} cy={p.cy}
            r={p.size * (1.5 + proximity * 1.1)}
            fill={pal.echo}
            fillOpacity={0.016 + proximity * 0.044}
            style={{
              transform: `translate(${rep.dx}px, ${rep.dy}px)`,
              transition: mouse ? T_ACTIVE : T_RELEASE,
            }}
          />
        )
      })}
    </g>
  )
}

// ─── Retícula modules ─────────────────────────────────────────────────────────
function MReticula({ cx, cy, size, color, bright, dim, rotation, zone, mouse }) {
  const rep = repulse(cx, cy, mouse)
  const rot = rotation + rep.str * 7 * (rep.dx >= 0 ? 1 : -1)
  const focal = zone === 0
  const s = size * (focal ? 0.70 : 0.60)
  const c = focal ? bright : color
  const sw = focal ? 1.0 : 0.72

  const frame = <rect x={cx - s} y={cy - s} width={s * 2} height={s * 2}
    fill="none" stroke={dim} strokeWidth="0.5" />

  let inner
  if (zone === 0) {
    inner = (
      <>
        <line x1={cx - s * 0.84} y1={cy} x2={cx + s * 0.84} y2={cy} stroke={c} strokeWidth={sw} />
        <line x1={cx} y1={cy - s * 0.84} x2={cx} y2={cy + s * 0.84} stroke={c} strokeWidth={sw} />
      </>
    )
  } else if (zone === 1) {
    const is = s * 0.52
    inner = <rect x={cx - is} y={cy - is} width={is * 2} height={is * 2}
      fill="none" stroke={c} strokeWidth={sw} />
  } else {
    inner = (
      <>
        <line x1={cx - s * 0.68} y1={cy - s * 0.68} x2={cx + s * 0.68} y2={cy + s * 0.68} stroke={c} strokeWidth={sw} />
        <line x1={cx + s * 0.68} y1={cy - s * 0.68} x2={cx - s * 0.68} y2={cy + s * 0.68} stroke={c} strokeWidth={sw} />
      </>
    )
  }

  const cs = s * 0.09
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy], i) => {
    const mx = cx + dx * s * 0.80, my = cy + dy * s * 0.80
    return <rect key={i} x={mx - cs} y={my - cs} width={cs * 2} height={cs * 2}
      fill={focal ? bright : dim + 'cc'}
      transform={`rotate(45,${mx},${my})`} />
  })

  return (
    <g style={{ transform: `translate(${rep.dx}px, ${rep.dy}px)`, transition: mouse ? T_ACTIVE : T_RELEASE }}>
      <g transform={`rotate(${rot},${cx},${cy})`}>
        {frame}{inner}
        <circle cx={cx} cy={cy} r={s * 0.11} fill={c} />
        {corners}
      </g>
    </g>
  )
}

// ─── Radial system ────────────────────────────────────────────────────────────
function RadialSystem({ pal, densidad, variacion, mouse }) {
  const rings = Math.max(2, Math.round(densidad * 0.65))
  const v = variacion / 100
  const ecc = 0.55 + v * 0.45
  const els = []

  for (let ring = 1; ring <= rings; ring++) {
    const rx = (ring / rings) * (W * 0.42)
    const ry = rx * ecc
    const n = Math.round(ring * 5.8)
    const off = v * (Math.PI / n) * ring * 0.8
    const majorEvery = Math.max(4, Math.round(n / 6))

    els.push(
      <ellipse key={`re-${ring}`} cx={CX} cy={CY} rx={rx} ry={ry}
        fill="none" stroke={pal.dim} strokeWidth="0.55" strokeOpacity="0.85" />
    )

    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + off
      const cos = Math.cos(a), sin = Math.sin(a)
      const px = CX + cos * rx, py = CY + sin * ry
      const major = i % majorEvery === 0
      const tickLen = major ? 9 : 4.5
      const rep = repulse(px, py, mouse)

      els.push(
        <g key={`rt-${ring}-${i}`} style={{ transform: `translate(${rep.dx}px, ${rep.dy}px)`, transition: mouse ? T_ACTIVE : T_RELEASE }}>
          <line x1={px} y1={py} x2={px + cos * tickLen} y2={py + sin * tickLen}
            stroke={major ? pal.dot : pal.mid} strokeWidth={major ? 0.85 : 0.5} />
          {major && <circle cx={px + cos * (tickLen + 3.5)} cy={py + sin * (tickLen + 3.5)} r={1.6} fill={pal.dot} />}
        </g>
      )
    }
  }

  // Center anchor — does not move
  const a1 = 5.5, a2 = 13, a3 = 23, a4 = 34
  els.push(
    <circle key="ca4" cx={CX} cy={CY} r={a4} fill="none" stroke={pal.dim} strokeWidth="0.4" strokeOpacity="0.65" />,
    <circle key="ca3" cx={CX} cy={CY} r={a3} fill="none" stroke={pal.mid} strokeWidth="0.55" />,
    <circle key="ca2" cx={CX} cy={CY} r={a2} fill="none" stroke={pal.dot} strokeWidth="0.75" />,
    <line key="cah" x1={CX - a3} y1={CY} x2={CX + a3} y2={CY} stroke={pal.dim} strokeWidth="0.35" strokeOpacity="0.7" />,
    <line key="cav" x1={CX} y1={CY - a3} x2={CX} y2={CY + a3} stroke={pal.dim} strokeWidth="0.35" strokeOpacity="0.7" />,
    <circle key="ca1" cx={CX} cy={CY} r={a1} fill={pal.dim} stroke={pal.bright} strokeWidth="0.85" />,
    <circle key="ca0" cx={CX} cy={CY} r={2.2} fill={pal.bright} />
  )

  return <g>{els}</g>
}

// ─── Orgánico system ──────────────────────────────────────────────────────────
function OrganicSystem({ points, pal, variacion, mouse }) {
  const connections = useMemo(() => {
    const conns = []
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const threshold = p.size * 3.2
      for (let j = i + 1; j < points.length; j++) {
        const q = points[j]
        const d = Math.sqrt((q.cx - p.cx) ** 2 + (q.cy - p.cy) ** 2)
        if (d < threshold + q.size * 1.6)
          conns.push({ i, j, avgDist: (p.dist + q.dist) / 2 })
      }
    }
    return conns
  }, [points])

  return (
    <g>
      {/* Connection network — endpoints follow repulsion */}
      {connections.map(({ i, j, avgDist }) => {
        const p = points[i], q = points[j]
        const rp = repulse(p.cx, p.cy, mouse)
        const rq = repulse(q.cx, q.cy, mouse)
        return (
          <line key={`cn-${i}-${j}`}
            x1={p.cx + rp.dx} y1={p.cy + rp.dy}
            x2={q.cx + rq.dx} y2={q.cy + rq.dy}
            stroke={pal.mid} strokeWidth="0.4"
            strokeOpacity={Math.max(0.06, 0.38 - avgDist * 0.48)}
          />
        )
      })}

      {/* Polygon modules */}
      {points.map(p => {
        const focal = p.dist < 0.16
        const sides = focal ? 9 : (p.dist < 0.42 ? 7 : 6)
        const base = p.size * (focal ? 0.60 : 0.50)
        const c = focal ? pal.bright : pal.dot
        const rep = repulse(p.cx, p.cy, mouse)
        const pts = Array.from({ length: sides }, (_, i) => {
          const a = (i / sides) * Math.PI * 2
          const r = base * (1 + Math.sin(p.index * 1.3 + i * 2.1) * variacion * 0.005)
          return `${p.cx + Math.cos(a) * r},${p.cy + Math.sin(a) * r}`
        }).join(' ')

        return (
          <g key={p.index}
            style={{ transform: `translate(${rep.dx}px, ${rep.dy}px)`, transition: mouse ? T_ACTIVE : T_RELEASE }}>
            <polygon points={pts}
              fill={focal ? pal.dim + '80' : pal.dim + '55'}
              stroke={c} strokeWidth={focal ? 0.85 : 0.6} />
            <circle cx={p.cx} cy={p.cy} r={base * (focal ? 0.17 : 0.11)} fill={c} opacity="0.9" />
          </g>
        )
      })}
    </g>
  )
}

// ─── Espiral system ───────────────────────────────────────────────────────────
function EspiralSystem({ points, pal, mouse }) {
  const ARM_STEP = 8
  const indexMap = useMemo(() => {
    const m = {}
    points.forEach(p => { m[p.index] = p })
    return m
  }, [points])

  return (
    <g>
      {/* Fibonacci arm lines — endpoints follow repulsion */}
      {points.map(p => {
        const prev = indexMap[p.index - ARM_STEP]
        if (!prev) return null
        const rp = repulse(p.cx, p.cy, mouse)
        const rq = repulse(prev.cx, prev.cy, mouse)
        const avgDist = (p.dist + prev.dist) / 2
        return (
          <line key={`arm-${p.index}`}
            x1={p.cx + rp.dx} y1={p.cy + rp.dy}
            x2={prev.cx + rq.dx} y2={prev.cy + rq.dy}
            stroke={pal.mid} strokeWidth="0.38"
            strokeOpacity={Math.max(0.06, 0.32 - avgDist * 0.38)}
          />
        )
      })}

      {/* Diamond modules */}
      {points.map(p => {
        const focal = p.dist < 0.18
        const s = p.size * (0.28 + (1 - p.dist) * 0.24)
        const c = focal ? pal.bright : pal.dot
        const angle = p.angle * 180 / Math.PI + 45
        const rep = repulse(p.cx, p.cy, mouse)

        return (
          <g key={p.index}
            style={{ transform: `translate(${rep.dx}px, ${rep.dy}px)`, transition: mouse ? T_ACTIVE : T_RELEASE }}>
            <g transform={`rotate(${angle},${p.cx},${p.cy})`}>
              <rect x={p.cx - s} y={p.cy - s} width={s * 2} height={s * 2}
                fill={p.dist < 0.28 ? pal.dim + '95' : pal.dim + '55'}
                stroke={c} strokeWidth={focal ? 0.75 : 0.55}
                transform={`rotate(45,${p.cx},${p.cy})`} />
              {focal && <circle cx={p.cx} cy={p.cy} r={s * 0.32} fill={pal.bright} opacity="0.85" />}
            </g>
          </g>
        )
      })}
    </g>
  )
}

// ─── Spatial layouts ──────────────────────────────────────────────────────────
function buildPoints(forma, densidad, variacion) {
  const v = variacion / 100

  if (forma === 'Retícula') {
    const cols = densidad + 2
    const rows = Math.round(cols * 0.75)
    const cw = W / cols, ch = H / rows
    const wAmp = variacion * 0.052
    const pts = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const bx = cw * (c + 0.5), by = ch * (r + 0.5)
        const wx = Math.sin((r / rows) * Math.PI * 2 + v * Math.PI) * wAmp
        const wy = Math.sin((c / cols) * Math.PI * 2 + v * Math.PI * 1.3) * wAmp
        const dist = cdist(bx, by)
        const zone = dist < 0.2 ? 0 : dist < 0.5 ? 1 : 2
        pts.push({
          cx: bx + wx, cy: by + wy,
          size: Math.min(cw, ch) * (0.44 + (1 - dist) * 0.08),
          rotation: Math.sin(i * 3.1) * variacion * 0.12,
          dist, zone, index: i,
        })
      }
    }
    return pts
  }

  if (forma === 'Radial') {
    const rings = Math.max(2, Math.round(densidad * 0.65))
    const ecc = 0.55 + v * 0.45
    const pts = [{ cx: CX, cy: CY, size: 16, dist: 0, index: 0 }]
    let idx = 1
    for (let ring = 1; ring <= rings; ring++) {
      const n = Math.round(ring * 5.8)
      const rx = (ring / rings) * (W * 0.42)
      const ry = rx * ecc
      const off = v * (Math.PI / n) * ring * 0.8
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + off
        const cx = CX + Math.cos(a) * rx, cy = CY + Math.sin(a) * ry
        pts.push({ cx, cy, size: 7 + (ring / rings) * 6, dist: cdist(cx, cy), index: idx++ })
      }
    }
    return pts
  }

  if (forma === 'Orgánico') {
    const cols = densidad + 2
    const rows = Math.round(cols * 0.75)
    const cw = W / cols, ch = H / rows
    const jAmp = variacion * 0.092
    const pts = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c
        const hx = (r % 2) * cw * 0.5
        const bx = cw * (c + 0.5) + hx, by = ch * (r + 0.5)
        const dist = cdist(bx, by)
        const j = jAmp * (0.35 + dist * 0.65)
        pts.push({
          cx: bx + Math.sin(i * 1.9) * j, cy: by + Math.cos(i * 2.3) * j,
          size: Math.min(cw, ch) * (0.38 + (1 - dist) * 0.20),
          dist, index: i,
        })
      }
    }
    return pts
  }

  if (forma === 'Espiral') {
    const GOLDEN = 137.508 * Math.PI / 180
    const tight = 0.017 + (1 - v) * 0.009
    const count = Math.round((densidad + 2) * (densidad + 2) * 2.5)
    const pts = []
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(i + 1) * Math.min(W, H) * tight
      const theta = i * GOLDEN
      const cx = CX + Math.cos(theta) * r, cy = CY + Math.sin(theta) * r
      if (cx < 5 || cx > W - 5 || cy < 5 || cy > H - 5) continue
      const dist = cdist(cx, cy)
      pts.push({ cx, cy, angle: theta, size: 3.5 + (1 - dist) * 9, dist, index: i })
    }
    return pts
  }

  return []
}

// ─── Unified renderer ─────────────────────────────────────────────────────────
function RenderForma({ forma, points, pal, variacion, densidad, mouse }) {
  if (forma === 'Radial')
    return <RadialSystem pal={pal} densidad={densidad} variacion={variacion} mouse={mouse} />
  if (forma === 'Orgánico')
    return <OrganicSystem points={points} pal={pal} variacion={variacion} mouse={mouse} />
  if (forma === 'Espiral')
    return <EspiralSystem points={points} pal={pal} mouse={mouse} />
  return (
    <>
      {points.map(p => (
        <MReticula key={p.index}
          cx={p.cx} cy={p.cy} size={p.size}
          color={pal.dot} bright={pal.bright} dim={pal.dim}
          rotation={p.rotation ?? 0} zone={p.zone ?? 2} mouse={mouse} />
      ))}
    </>
  )
}

// ─── Visual engine ────────────────────────────────────────────────────────────
function GridPreview({ forma, densidad, variacion, paleta, svgRef }) {
  const pal = PALETAS[paleta]

  // Morph transition
  const [prevForma, setPrevForma] = useState(null)
  const prevFormaRef = useRef(forma)

  useEffect(() => {
    if (forma === prevFormaRef.current) return
    const old = prevFormaRef.current
    prevFormaRef.current = forma
    setPrevForma(old)
    const t = setTimeout(() => setPrevForma(null), 860)
    return () => clearTimeout(t)
  }, [forma])

  // Mouse interaction
  const [mousePos, setMousePos] = useState(null)

  const handleMouseMove = useCallback((e) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    setMousePos({
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    })
  }, [])

  const handleMouseLeave = useCallback(() => setMousePos(null), [])

  const activePoints = useMemo(
    () => buildPoints(forma, densidad, variacion),
    [forma, densidad, variacion]
  )
  const prevPoints = useMemo(
    () => prevForma ? buildPoints(prevForma, densidad, variacion) : [],
    [prevForma, densidad, variacion]
  )

  const morphOrigin = `${CX}px ${CY}px`

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-full cursor-crosshair"
      style={{ background: pal.bg }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <defs>
        <radialGradient id="vig" cx="50%" cy="50%" r="62%">
          <stop offset="25%" stopColor={pal.bg} stopOpacity="0" />
          <stop offset="100%" stopColor={pal.bg} stopOpacity="0.74" />
        </radialGradient>
      </defs>

      {/* Layer 1 — background (static, does not breathe or react) */}
      <BackgroundLayer pal={pal} />

      {/* Breathing wrapper */}
      <g style={{ animation: 'breathe 14s ease-in-out infinite', transformOrigin: morphOrigin }}>

        {/* Layer 2 — echo halos */}
        {prevForma && (
          <g key={`ep-${prevForma}`} style={{ animation: 'morphOut 860ms ease forwards', transformOrigin: morphOrigin }}>
            <EchoLayer points={prevPoints} pal={pal} mouse={null} />
          </g>
        )}
        <g key={`ea-${forma}`} style={{ animation: 'morphIn 860ms ease forwards', transformOrigin: morphOrigin }}>
          <EchoLayer points={activePoints} pal={pal} mouse={mousePos} />
        </g>

        {/* Layer 3 — modules */}
        {prevForma && (
          <g key={`mp-${prevForma}`} style={{ animation: 'morphOut 860ms ease forwards', transformOrigin: morphOrigin }}>
            <RenderForma forma={prevForma} points={prevPoints} pal={pal}
              variacion={variacion} densidad={densidad} mouse={null} />
          </g>
        )}
        <g key={`ma-${forma}`} style={{ animation: 'morphIn 860ms ease forwards', transformOrigin: morphOrigin }}>
          <RenderForma forma={forma} points={activePoints} pal={pal}
            variacion={variacion} densidad={densidad} mouse={mousePos} />
        </g>

      </g>

      {/* Vignette */}
      <rect width={W} height={H} fill="url(#vig)" />
    </svg>
  )
}

// ─── Panel control row ────────────────────────────────────────────────────────
function ControlRow({ label, value, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] tracking-widest uppercase text-neutral-500">{label}</span>
        <span className="text-xs text-neutral-300 tabular-nums font-light">{value}</span>
      </div>
      {children}
    </div>
  )
}

// ─── Views ────────────────────────────────────────────────────────────────────
function HomeView({ onEnter }) {
  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-200 flex flex-col items-center justify-center px-6">
      <div className="max-w-lg w-full space-y-6">
        <h1 className="text-2xl font-light tracking-widest uppercase text-neutral-100">
          Ancestral Flux
        </h1>
        <p className="text-sm text-neutral-500 leading-relaxed">
          Generador visual de patrones arqueológicos. Explora formas, símbolos y composiciones
          inspiradas en la cultura Jama-Coaque.
        </p>
        <div className="pt-2">
          <button
            onClick={onEnter}
            className="text-xs tracking-widest uppercase border border-neutral-700 px-5 py-2.5 text-neutral-400 hover:border-neutral-400 hover:text-neutral-200 transition-colors duration-200"
          >
            Comenzar
          </button>
        </div>
      </div>
    </main>
  )
}

function LabView({ onBack, onCorpus }) {
  const [forma, setForma] = useState('Retícula')
  const [densidad, setDensidad] = useState(5)
  const [variacion, setVariacion] = useState(30)
  const [paleta, setPaleta] = useState('tierra')

  const pal = PALETAS[paleta]
  const svgRef = useRef(null)

  const PRESET_MAX = 12
  const STORAGE_KEY = 'ancestral-flux-presets'

  const [presets, setPresets] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? [] }
    catch { return [] }
  })

  const persistPresets = (list) => {
    setPresets(list)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  }

  const savePreset = useCallback(() => {
    const baseName = `${forma} · ${PALETAS[paleta].label}`
    const existing = presets.filter(p => p.name === baseName || p.name.startsWith(baseName + ' '))
    const name = existing.length === 0 ? baseName : `${baseName} ${existing.length + 1}`
    persistPresets([...presets, { id: Date.now(), name, forma, densidad, variacion, paleta }])
  }, [forma, densidad, variacion, paleta, presets])

  const loadPreset = useCallback((p) => {
    setForma(p.forma)
    setDensidad(p.densidad)
    setVariacion(p.variacion)
    setPaleta(p.paleta)
  }, [])

  const deletePreset = useCallback((id) => {
    persistPresets(presets.filter(p => p.id !== id))
  }, [presets])

  const buildSVGString = useCallback(() => {
    const svg = svgRef.current
    if (!svg) return null
    const clone = svg.cloneNode(true)
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(W))
    clone.setAttribute('height', String(H))
    clone.querySelectorAll('[style]').forEach(el => {
      el.style.removeProperty('animation')
      el.style.removeProperty('transition')
    })
    return new XMLSerializer().serializeToString(clone)
  }, [])

  const exportSVG = useCallback(() => {
    const str = buildSVGString()
    if (!str) return
    const blob = new Blob([str], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ancestral-flux-${forma.toLowerCase()}-${paleta}.svg`
    a.click()
    URL.revokeObjectURL(url)
  }, [buildSVGString, forma, paleta])

  const exportPNG = useCallback(() => {
    const str = buildSVGString()
    if (!str) return
    const blob = new Blob([str], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const scale = 2
      const canvas = document.createElement('canvas')
      canvas.width = W * scale
      canvas.height = H * scale
      const ctx = canvas.getContext('2d')
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0, W, H)
      URL.revokeObjectURL(url)
      canvas.toBlob(pngBlob => {
        const pngUrl = URL.createObjectURL(pngBlob)
        const a = document.createElement('a')
        a.href = pngUrl
        a.download = `ancestral-flux-${forma.toLowerCase()}-${paleta}.png`
        a.click()
        URL.revokeObjectURL(pngUrl)
      }, 'image/png')
    }
    img.onerror = () => URL.revokeObjectURL(url)
    img.src = url
  }, [buildSVGString, forma, paleta])

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-200 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4"
        style={{ borderBottom: `1px solid ${pal.mid}28` }}>
        <span className="text-[10px] tracking-[0.22em] uppercase text-neutral-500">
          Ancestral Flux — Laboratorio
        </span>
        <div className="flex items-center gap-5">
          <button onClick={onCorpus}
            className="text-[10px] tracking-widest uppercase text-neutral-600 hover:text-neutral-300 transition-colors duration-200">
            Corpus
          </button>
          <button onClick={onBack}
            className="text-[10px] tracking-widest uppercase text-neutral-600 hover:text-neutral-300 transition-colors duration-200">
            ← Volver
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="canvas-area w-full max-w-2xl aspect-[10/7] overflow-hidden"
            style={{ border: `1px solid ${pal.mid}35` }}>
            <GridPreview forma={forma} densidad={densidad} variacion={variacion} paleta={paleta} svgRef={svgRef} />
          </div>
        </div>

        <aside className="w-52 flex flex-col overflow-hidden"
          style={{ borderLeft: `1px solid ${pal.mid}22` }}>
          <div className="px-5 py-4" style={{ borderBottom: `1px solid ${pal.mid}18` }}>
            <span className="text-[9px] tracking-[0.24em] uppercase text-neutral-600">Parámetros</span>
          </div>

          <div className="flex flex-col px-5 py-6 gap-7 overflow-y-auto">
            <ControlRow label="Forma" value="">
              <div className="relative">
                <select value={forma} onChange={e => setForma(e.target.value)}
                  className="w-full bg-neutral-900 text-neutral-300 text-xs px-2 py-1.5 appearance-none cursor-pointer transition-colors"
                  style={{ border: `1px solid ${pal.dim}cc` }}>
                  {FORMAS.map(f => <option key={f}>{f}</option>)}
                </select>
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-600 text-[10px] pointer-events-none">▾</span>
              </div>
            </ControlRow>

            <ControlRow label="Densidad" value={densidad}>
              <input type="range" min={2} max={12} value={densidad}
                onChange={e => setDensidad(Number(e.target.value))}
                className="w-full" style={{ accentColor: pal.dot }} />
            </ControlRow>

            <ControlRow label="Variación" value={`${variacion}%`}>
              <input type="range" min={0} max={100} value={variacion}
                onChange={e => setVariacion(Number(e.target.value))}
                className="w-full" style={{ accentColor: pal.dot }} />
            </ControlRow>

            <div style={{ borderTop: `1px solid ${pal.dim}80` }} />

            <div className="space-y-3">
              <span className="text-[9px] tracking-[0.24em] uppercase text-neutral-600">Paleta</span>
              <div className="flex flex-col gap-1">
                {Object.entries(PALETAS).map(([key, p]) => (
                  <button key={key} onClick={() => setPaleta(key)}
                    className="flex items-center justify-between text-xs px-3 py-2 transition-colors duration-150"
                    style={{
                      border: paleta === key ? `1px solid ${pal.mid}80` : '1px solid transparent',
                      background: paleta === key ? pal.surface : 'transparent',
                      color: paleta === key ? '#e0e0e0' : '#666666',
                    }}>
                    <span className="flex items-center gap-2.5">
                      <span className="inline-block w-2 h-2 rounded-full flex-shrink-0"
                        style={{ background: p.dot }} />
                      {p.label}
                    </span>
                    {paleta === key && <span className="text-[8px]" style={{ color: pal.mid }}>◆</span>}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${pal.dim}80` }} />

            <div className="flex flex-col gap-2">
              <button onClick={exportSVG}
                className="text-[9px] tracking-[0.22em] uppercase px-3 py-2 transition-colors duration-150 text-left"
                style={{ color: pal.dot, border: `1px solid ${pal.dim}cc` }}>
                Exportar SVG
              </button>
              <button onClick={exportPNG}
                className="text-[9px] tracking-[0.22em] uppercase px-3 py-2 transition-colors duration-150 text-left"
                style={{ color: pal.dot, border: `1px solid ${pal.dim}cc` }}>
                Exportar PNG
              </button>
            </div>

            <div style={{ borderTop: `1px solid ${pal.dim}80` }} />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[9px] tracking-[0.24em] uppercase text-neutral-600">Presets</span>
                <button
                  onClick={savePreset}
                  disabled={presets.length >= PRESET_MAX}
                  className="text-[9px] tracking-widest uppercase transition-colors duration-150"
                  style={{ color: presets.length >= PRESET_MAX ? '#333' : pal.mid }}>
                  Guardar
                </button>
              </div>
              <div className="flex flex-col gap-0.5 max-h-36 overflow-y-auto">
                {presets.length === 0
                  ? <span className="text-[10px] text-neutral-700 px-1">—</span>
                  : presets.map(p => (
                    <div key={p.id}
                      className="flex items-center justify-between group px-2 py-1.5 cursor-pointer transition-colors duration-100"
                      style={{ background: 'transparent' }}
                      onMouseEnter={e => e.currentTarget.style.background = pal.dim + '44'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      onClick={() => loadPreset(p)}>
                      <span className="text-[10px] text-neutral-400 truncate pr-2 leading-none">{p.name}</span>
                      <button
                        onClick={e => { e.stopPropagation(); deletePreset(p.id) }}
                        className="text-[9px] text-neutral-700 hover:text-neutral-400 transition-colors duration-100 flex-shrink-0 leading-none">
                        ×
                      </button>
                    </div>
                  ))
                }
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}

// ─── App shell ────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState('home')
  const [visible, setVisible] = useState(true)

  const navigate = (target) => {
    setVisible(false)
    setTimeout(() => { setView(target); setVisible(true) }, 200)
  }

  return (
    <div style={{
      opacity: visible ? 1 : 0,
      transform: visible ? 'translateY(0)' : 'translateY(6px)',
      transition: 'opacity 200ms ease, transform 200ms ease',
    }}>
      {view === 'home'
        ? <HomeView onEnter={() => navigate('lab')} />
        : view === 'corpus'
        ? <CorpusBrowser onBack={() => navigate('lab')} />
        : <LabView onBack={() => navigate('home')} onCorpus={() => navigate('corpus')} />
      }
    </div>
  )
}
