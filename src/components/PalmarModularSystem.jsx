import { useId, useMemo } from 'react'

const CENTER = { x: 298, y: 253 }

// Contorno sintético de jc_013. La curva mantiene la lectura de la pieza
// mientras los módulos y submódulos hacen visible su sistema constructivo.
const HAND_PATH = [
  'M 208 365',
  'C 190 358 178 341 173 318',
  'C 168 289 168 245 164 205',
  'L 162 177',
  'C 160 158 168 145 181 142',
  'C 194 139 204 150 205 168',
  'L 207 115',
  'C 208 94 216 82 229 81',
  'C 244 80 252 94 253 113',
  'L 254 75',
  'C 255 52 264 39 279 38',
  'C 295 38 303 52 303 73',
  'L 304 96',
  'C 306 74 315 62 329 62',
  'C 344 62 353 76 353 96',
  'L 354 157',
  'C 354 174 363 180 373 171',
  'L 382 163',
  'C 391 156 400 160 406 170',
  'L 419 189',
  'C 425 198 428 207 428 221',
  'L 428 300',
  'C 427 331 409 353 382 363',
  'C 335 375 253 374 208 365',
  'Z',
].join(' ')

// Versión poligonal del mismo contorno para distribuir módulos a distancia regular.
const HAND_CONTOUR = [
  [208, 365], [191, 357], [180, 342], [173, 318], [169, 284], [168, 244],
  [164, 205], [162, 177], [163, 159], [171, 147], [181, 142], [192, 144],
  [201, 154], [205, 168], [206, 139], [207, 115], [210, 96], [218, 84],
  [229, 81], [240, 84], [249, 96], [253, 113], [253, 94], [254, 75],
  [257, 55], [266, 41], [279, 38], [292, 42], [300, 55], [303, 73],
  [304, 96], [306, 79], [314, 66], [329, 62], [342, 68], [350, 82],
  [353, 96], [353, 127], [354, 157], [356, 171], [363, 179], [373, 171],
  [382, 163], [391, 158], [400, 162], [406, 170], [412, 181], [419, 189],
  [425, 201], [428, 221], [428, 260], [428, 300], [424, 326], [409, 348],
  [392, 358], [373, 365], [335, 371], [292, 372], [250, 371], [222, 368],
]

const FINGER_BANDS = [
  [[164, 184], [205, 181]],
  [[207, 129], [253, 127]],
  [[207, 158], [253, 156]],
  [[254, 91], [303, 90]],
  [[254, 126], [303, 125]],
  [[254, 161], [303, 160]],
  [[304, 111], [353, 110]],
  [[304, 146], [353, 145]],
  [[356, 191], [416, 192]],
]

const PALM_BANDS = [
  [[178, 210], [420, 210]],
  [[176, 258], [428, 258]],
  [[179, 307], [425, 307]],
  [[193, 348], [407, 348]],
]

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function seeded(index, salt = 0) {
  const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

function samplePolyline(vertices, spacing, closed = false) {
  const points = vertices.map(([x, y]) => ({ x, y }))
  const segments = []
  let total = 0
  const segmentCount = closed ? points.length : points.length - 1

  for (let index = 0; index < segmentCount; index += 1) {
    const start = points[index]
    const end = points[(index + 1) % points.length]
    const length = Math.hypot(end.x - start.x, end.y - start.y)
    segments.push({ start, end, length, from: total })
    total += length
  }

  const sampled = []
  let segmentIndex = 0
  for (let distance = 0; distance < total; distance += spacing) {
    while (
      segmentIndex < segments.length - 1
      && distance > segments[segmentIndex].from + segments[segmentIndex].length
    ) segmentIndex += 1

    const segment = segments[segmentIndex]
    const local = clamp((distance - segment.from) / Math.max(segment.length, 0.001), 0, 1)
    sampled.push({
      x: segment.start.x + (segment.end.x - segment.start.x) * local,
      y: segment.start.y + (segment.end.y - segment.start.y) * local,
    })
  }
  return sampled
}

function createInteriorGrid(density, variation, exception) {
  const spacing = clamp(23.5 - density * 0.8, 13.5, 22)
  const jitter = (variation / 100) * 3.4
  const cells = []
  let index = 0

  for (let row = 0, y = 69; y <= 360; row += 1, y += spacing) {
    const offset = row % 2 ? spacing * 0.5 : 0
    for (let x = 165 + offset; x <= 430; x += spacing) {
      const px = x + (seeded(index, 2) - 0.5) * jitter * 2
      const py = y + (seeded(index, 5) - 0.5) * jitter * 2
      const rupture = Math.abs((py - 252) - (px - CENTER.x) * 0.32) < 8
      if (exception === 'ruptura' && rupture) {
        index += 1
        continue
      }
      cells.push({
        x: px,
        y: py,
        index,
        size: 1.35 + density * 0.055 + seeded(index, 8) * 0.72,
        rotation: (seeded(index, 11) - 0.5) * variation * 0.32,
      })
      index += 1
    }
  }
  return cells
}

function createSpiral(density, variation, exception) {
  const count = Math.round(80 + density * 7)
  const turns = 4.75
  const thetaMax = turns * Math.PI * 2
  const jitter = (variation / 100) * 1.3
  const points = []

  for (let index = 0; index < count; index += 1) {
    const progress = index / Math.max(1, count - 1)
    const theta = 0.18 + progress * thetaMax
    const radius = 4.5 + theta * 3.25
    const rupture = exception === 'ruptura' && progress > 0.48 && progress < 0.55
    points.push({
      x: CENTER.x + Math.cos(theta) * radius + (seeded(index, 17) - 0.5) * jitter,
      y: CENTER.y + Math.sin(theta) * radius * 0.88 + (seeded(index, 19) - 0.5) * jitter,
      index,
      progress,
      theta,
      hidden: rupture,
    })
  }
  return points
}

function createConstruction(density, variation, exception) {
  const contourSpacing = clamp(20.5 - density * 0.72, 11.5, 19)
  const contour = samplePolyline(HAND_CONTOUR, contourSpacing, true).map((point, index) => {
    const jitter = (variation / 100) * 1.8
    return {
      ...point,
      x: point.x + (seeded(index, 23) - 0.5) * jitter,
      y: point.y + (seeded(index, 29) - 0.5) * jitter,
      index,
    }
  })

  const bandSpacing = clamp(15.5 - density * 0.35, 9.5, 15)
  const bands = [...FINGER_BANDS, ...PALM_BANDS].flatMap((segment, bandIndex) =>
    samplePolyline(segment, bandSpacing).map((point, index) => ({
      ...point,
      index: `${bandIndex}-${index}`,
      bandIndex,
    })),
  )

  return {
    contour,
    bands,
    grid: createInteriorGrid(density, variation, exception),
    spiral: createSpiral(density, variation, exception),
  }
}

function mouseOffset(x, y, mouse) {
  if (!mouse) return { x: 0, y: 0 }
  const dx = x - mouse.x
  const dy = y - mouse.y
  const distance = Math.hypot(dx, dy)
  const radius = 66
  if (distance >= radius) return { x: 0, y: 0 }
  const strength = (1 - distance / radius) ** 2
  const normal = Math.max(distance, 1)
  return {
    x: (dx / normal) * strength * 7,
    y: (dy / normal) * strength * 7,
  }
}

function polygonPoints(sides, radius, start = -Math.PI / 2) {
  return Array.from({ length: sides }, (_, index) => {
    const angle = start + index / sides * Math.PI * 2
    return `${Math.cos(angle) * radius},${Math.sin(angle) * radius}`
  }).join(' ')
}

function ModuleGlyph({
  x,
  y,
  size,
  index,
  kind,
  pal,
  mouse,
  primary = false,
  opacity = 1,
  rotation = 0,
  mutated = false,
}) {
  const offset = mouseOffset(x, y, mouse)
  const glyphKind = mutated
    ? (kind === 'rect' ? 'circle' : 'rect')
    : kind
  const finalSize = size * (mutated ? 1.42 : 1)
  const angle = rotation + (glyphKind === 'rect' ? 45 : 0)
  const strokeWidth = primary ? 0.9 : 0.58
  const color = primary ? pal.bright : pal.dot
  const subcells = primary
    ? [[-0.34, -0.34], [0.34, -0.34], [0.34, 0.34], [-0.34, 0.34]]
    : []

  return (
    <g
      transform={`translate(${x + offset.x} ${y + offset.y}) rotate(${angle})`}
      opacity={opacity}
      data-module={primary ? 'primary' : 'submodule'}
    >
      {glyphKind === 'circle' && (
        <>
          <circle r={finalSize} fill={pal.dim} fillOpacity={primary ? 0.6 : 0.32} stroke={color} strokeWidth={strokeWidth}/>
          {primary && <circle r={finalSize * 0.58} fill="none" stroke={pal.mid} strokeWidth="0.55"/>}
        </>
      )}
      {glyphKind === 'rect' && (
        <>
          <rect
            x={-finalSize}
            y={-finalSize}
            width={finalSize * 2}
            height={finalSize * 2}
            fill={pal.dim}
            fillOpacity={primary ? 0.58 : 0.3}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          {primary && (
            <rect
              x={-finalSize * 0.54}
              y={-finalSize * 0.54}
              width={finalSize * 1.08}
              height={finalSize * 1.08}
              fill="none"
              stroke={pal.mid}
              strokeWidth="0.52"
            />
          )}
        </>
      )}
      {glyphKind === 'organic' && (
        <>
          <polygon
            points={polygonPoints(6, finalSize)}
            fill={pal.dim}
            fillOpacity={primary ? 0.58 : 0.3}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          {primary && (
            <polygon points={polygonPoints(6, finalSize * 0.54)} fill="none" stroke={pal.mid} strokeWidth="0.52"/>
          )}
        </>
      )}
      {subcells.map(([dx, dy], subIndex) => (
        <circle
          key={`${index}-sub-${subIndex}`}
          cx={dx * finalSize}
          cy={dy * finalSize}
          r={Math.max(0.46, finalSize * 0.085)}
          fill={pal.bright}
        />
      ))}
      <circle r={Math.max(0.42, finalSize * (primary ? 0.11 : 0.19))} fill={color}/>
    </g>
  )
}

function moduleKind(forma, moduleFamily) {
  if (forma === 'Retícula') return 'rect'
  if (forma === 'Radial') return 'circle'
  if (forma === 'Orgánico') return 'organic'
  return moduleFamily === 'rect' ? 'rect' : 'circle'
}

function spiralPath(points) {
  let path = ''
  let drawing = false
  points.forEach(point => {
    if (point.hidden) {
      drawing = false
      return
    }
    path += `${drawing ? ' L' : ' M'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`
    drawing = true
  })
  return path.trim()
}

export default function PalmarModularSystem({
  pal,
  densidad = 5,
  variacion = 40,
  mouse = null,
  connectionStyle = 'curved',
  moduleFamily = 'circle',
  forma = 'Espiral',
  grammar = null,
}) {
  const instanceId = useId().replaceAll(':', '')
  const fieldGradientId = `jc013-palmar-field-${instanceId}`
  const coreGradientId = `jc013-palmar-core-${instanceId}`
  const clipId = `jc013-palmar-clip-${instanceId}`
  const density = clamp(Number(densidad) || 5, 2, 12)
  const variation = clamp(Number(variacion) || 0, 0, 100)
  const exception = grammar?.exception ?? 'none'
  const construction = useMemo(
    () => createConstruction(density, variation, exception),
    [density, variation, exception],
  )
  const kind = moduleKind(forma, moduleFamily)
  const mainSpiral = spiralPath(construction.spiral)
  const inverse = exception === 'inversion'
  const connectionOpacity = connectionStyle === 'none' ? 0 : connectionStyle === 'curved' ? 0.7 : 0.52
  const majorEvery = Math.max(5, Math.round(9 - density * 0.34))

  return (
    <g
      data-renderer="jc-013-palmar"
      data-composition="modular-submodular"
      aria-label="Interpretación modular del motivo palmar jc_013"
    >
      <defs>
        <linearGradient id={fieldGradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={pal.dim} stopOpacity="0.18"/>
          <stop offset="58%" stopColor={pal.dim} stopOpacity="0.34"/>
          <stop offset="100%" stopColor={pal.mid} stopOpacity="0.15"/>
        </linearGradient>
        <radialGradient id={coreGradientId} cx="50%" cy="58%" r="53%">
          <stop offset="0%" stopColor={pal.dot} stopOpacity="0.12"/>
          <stop offset="62%" stopColor={pal.dim} stopOpacity="0.08"/>
          <stop offset="100%" stopColor={pal.bg} stopOpacity="0"/>
        </radialGradient>
        <clipPath id={clipId}>
          <path d={HAND_PATH}/>
        </clipPath>
      </defs>

      {/* Campo contenedor: mantiene inequívoca la silueta incluso sin conexiones. */}
      <path d={HAND_PATH} fill={`url(#${fieldGradientId})`} stroke={pal.dim} strokeWidth="5" strokeOpacity="0.34"/>
      <path d={HAND_PATH} fill={`url(#${coreGradientId})`} stroke="none"/>

      {/* Submódulos: una trama subordinada queda recortada por la mano. */}
      <g clipPath={`url(#${clipId})`} data-layer="submodular-field">
        {construction.grid.map(cell => {
          const distance = Math.hypot(cell.x - CENTER.x, (cell.y - CENTER.y) * 0.9)
          const concentration = Math.max(0, 1 - distance / 160)
          const peripheralFade = exception === 'erosion' ? clamp(1 - distance / 205, 0.08, 1) : 1
          const opacity = (inverse ? 0.34 : 0.1 + concentration * 0.16) * peripheralFade
          return (
            <ModuleGlyph
              key={`field-${cell.index}`}
              x={cell.x}
              y={cell.y}
              size={cell.size}
              index={`field-${cell.index}`}
              kind={kind}
              pal={pal}
              mouse={mouse}
              opacity={opacity}
              rotation={cell.rotation}
              mutated={exception === 'mutación' && cell.index % 11 === 0}
            />
          )
        })}

        {/* Subdivisiones estructurales y segmentación digital de la pieza fuente. */}
        {[...FINGER_BANDS, ...PALM_BANDS].map(([[x1, y1], [x2, y2]], index) => (
          <line
            key={`division-${index}`}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={pal.mid}
            strokeWidth={index < FINGER_BANDS.length ? 0.9 : 0.55}
            strokeOpacity={index < FINGER_BANDS.length ? 0.42 : 0.2}
            strokeDasharray={index < FINGER_BANDS.length ? '2 4' : '1 7'}
          />
        ))}
        {construction.bands.map((point, index) => (
          <ModuleGlyph
            key={`band-${point.index}`}
            x={point.x}
            y={point.y}
            size={index % 4 === 0 ? 2.15 : 1.25}
            index={`band-${point.index}`}
            kind={kind}
            pal={pal}
            mouse={mouse}
            opacity={index % 4 === 0 ? 0.66 : 0.34}
            primary={index % 4 === 0}
          />
        ))}
      </g>

      {/* Estructura primaria del contorno. */}
      {connectionStyle !== 'none' && (
        <path
          d={HAND_PATH}
          fill="none"
          stroke={pal.dot}
          strokeWidth={connectionStyle === 'curved' ? 1.15 : 0.72}
          strokeOpacity={connectionOpacity}
          strokeLinejoin={connectionStyle === 'curved' ? 'round' : 'miter'}
          strokeLinecap={connectionStyle === 'curved' ? 'round' : 'square'}
        />
      )}
      <g data-layer="modular-contour">
        {construction.contour.map((point, index) => {
          const primary = index % 4 === 0
          const eroded = exception === 'erosion' && index % 5 === 0
          return (
            <ModuleGlyph
              key={`contour-${index}`}
              x={point.x}
              y={point.y}
              size={primary ? 5.1 : 2.15}
              index={`contour-${index}`}
              kind={kind}
              pal={pal}
              mouse={mouse}
              primary={primary}
              opacity={eroded ? 0.16 : primary ? 0.94 : 0.62}
              rotation={(seeded(index, 31) - 0.5) * variation * 0.18}
              mutated={exception === 'mutación' && index % 9 === 0}
            />
          )
        })}
      </g>

      {/* Foco centrípeto: espiral continua reconstruida con gradación modular. */}
      {connectionStyle !== 'none' && (
        <>
          <path
            d={mainSpiral}
            fill="none"
            stroke={pal.dim}
            strokeWidth="5.2"
            strokeOpacity="0.48"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={mainSpiral}
            fill="none"
            stroke={inverse ? pal.mid : pal.dot}
            strokeWidth={connectionStyle === 'curved' ? 1.45 : 0.9}
            strokeOpacity={inverse ? 0.5 : 0.9}
            strokeLinecap={connectionStyle === 'curved' ? 'round' : 'square'}
            strokeLinejoin={connectionStyle === 'curved' ? 'round' : 'miter'}
          />
        </>
      )}
      <g data-layer="modular-spiral">
        {construction.spiral.map((point, index) => {
          if (point.hidden) return null
          const primary = index % majorEvery === 0
          const gradation = 0.78 + point.progress * 0.42
          return (
            <ModuleGlyph
              key={`spiral-${index}`}
              x={point.x}
              y={point.y}
              size={(primary ? 4.25 : 1.45) * gradation}
              index={`spiral-${index}`}
              kind={kind}
              pal={pal}
              mouse={mouse}
              primary={primary}
              opacity={inverse ? (primary ? 0.76 : 0.48) : (primary ? 1 : 0.72)}
              rotation={point.theta * 180 / Math.PI}
              mutated={exception === 'mutación' && primary && index % (majorEvery * 3) === 0}
            />
          )
        })}
      </g>

      {/* Supermódulo central: cuatro subunidades dentro de una unidad dominante. */}
      <ModuleGlyph
        x={CENTER.x}
        y={CENTER.y}
        size={11.5}
        index="spiral-core"
        kind={kind}
        pal={pal}
        mouse={mouse}
        primary
        opacity={1}
        mutated={exception === 'mutación'}
      />
      <circle cx={CENTER.x} cy={CENTER.y} r="2.1" fill={pal.bright}/>
    </g>
  )
}
