// ─── corpus-piece-geometry.js ────────────────────────────────────────────────
// Per-piece formal fingerprints for the 20 Jama-Coaque corpus pieces.
//
// PURPOSE: Replace generic family archetypes with piece-specific proportional
// identities so that each generated 3D form is formally traceable to a real
// corpus piece rather than a shared archetype.
//
// FIELDS (per piece):
//   headRadius      → cephalic mass scale (corona, tocado, cabeza)
//   bodyRadius      → torso / body width
//   neckRadius      → neck waist (lower = more constricted)
//   baseRadius      → base / foot / soporte width
//   neckY / headY   → vertical offsets for neck and head zones
//   flatness        → 0 = fully flat/planar plate · 1 = full volumetric 3D
//   nBase / mBase   → superellipsoid starting exponents (sharpness / geometry)
//   grooveDepth     → incision carved depth (calibrated from densidad_visual)
//   reliefGradient  → where incisions concentrate (0 = uniform · 1 = top-heavy)
//   moduleCount     → horizontal band / ring segment count
//   cavityY         → aperture / hollow center Y position
//   cavityRadius    → aperture opening size
//   cluster         → structural family cluster (see PIECE_CLUSTERS)
//
// MAPPING TO SHADER UNIFORMS:
//   headRadius → uHeadRadius    bodyRadius → uBodyRadius
//   neckRadius → uNeckRadius    baseRadius → uBaseRadius
//   neckY      → uNeckY         headY      → uHeadY
//   flatness   → uFlatness      nBase → uN  mBase → uM
//   grooveDepth → uGrooveDepth  reliefGradient → uReliefGradient
//   moduleCount → uModuleCount
// ─────────────────────────────────────────────────────────────────────────────

export const PIECE_GEOMETRY = {
  // ── jc_001 ────────────────────────────────────────────────────────────────
  // figurina sedente, eje vertical marcado, remate superior altamente ornamentado
  // Compact seated body, dominant head, axial hierarchy
  jc_001: {
    headRadius: 1.10, bodyRadius: 0.56, neckRadius: 0.28, baseRadius: 0.58,
    neckY: 0.08, headY: 0.16, flatness: 0.96,
    nBase: 2.60, mBase: 2.20,
    grooveDepth: 0.07, reliefGradient: 0.72, moduleCount: 5, moduleScale: 0.18,
    cavityY: 0.20, cavityRadius: 0.16,
    cluster: 'sedente_jerarquico',
  },

  // ── jc_002 ────────────────────────────────────────────────────────────────
  // vasija de doble cuerpo con efigie, bipartita asimétrica, cuerpos amplios
  // Two-volume, lateralized weight, small efigie head, wide body
  jc_002: {
    headRadius: 0.50, bodyRadius: 1.02, neckRadius: 0.20, baseRadius: 0.60,
    neckY: 0.06, headY: 0.28, flatness: 0.92,
    nBase: 1.85, mBase: 1.55,
    grooveDepth: 0.04, reliefGradient: 0.35, moduleCount: 4, moduleScale: 0.10,
    cavityY: 0.28, cavityRadius: 0.14,
    cluster: 'composicion_lateral',
  },

  // ── jc_003 ────────────────────────────────────────────────────────────────
  // figurina frontal, orejeras discoidales, masa cefálica y tocado-pectoral
  // Wide head with disc orejeras, bilateral symmetry, subordinated torso
  jc_003: {
    headRadius: 1.18, bodyRadius: 0.58, neckRadius: 0.30, baseRadius: 0.52,
    neckY: 0.09, headY: 0.14, flatness: 0.98,
    nBase: 2.50, mBase: 2.10,
    grooveDepth: 0.08, reliefGradient: 0.75, moduleCount: 5, moduleScale: 0.28,
    cavityY: 0.18, cavityRadius: 0.18,
    cluster: 'sedente_jerarquico',
  },

  // ── jc_004 ────────────────────────────────────────────────────────────────
  // figura compuesta, módulos lanceolados, revestimiento corporal, base rectangular
  // Dense full-body texture, wide base, elevated arms, modular rhythm
  jc_004: {
    headRadius: 1.08, bodyRadius: 0.86, neckRadius: 0.36, baseRadius: 0.70,
    neckY: 0.10, headY: 0.18, flatness: 0.98,
    nBase: 2.90, mBase: 2.40,
    grooveDepth: 0.10, reliefGradient: 0.80, moduleCount: 7, moduleScale: 0.16,
    cavityY: 0.16, cavityRadius: 0.16,
    cluster: 'masa_ornamental',
  },

  // ── jc_005 ────────────────────────────────────────────────────────────────
  // figurina sedente con objeto sostenido, doble foco visual head + object
  // Moderate head, slightly widened mid-body for held object, arco de brazos
  jc_005: {
    headRadius: 0.96, bodyRadius: 0.60, neckRadius: 0.26, baseRadius: 0.56,
    neckY: 0.08, headY: 0.16, flatness: 0.94,
    nBase: 2.45, mBase: 2.00,
    grooveDepth: 0.06, reliefGradient: 0.58, moduleCount: 5, moduleScale: 0.12,
    cavityY: 0.14, cavityRadius: 0.20,
    cluster: 'sedente_activado',
  },

  // ── jc_006 ────────────────────────────────────────────────────────────────
  // figurina reclinada / prona, composición longitudinal, gran gola envolvente
  // Strong head, elongated body, low base, dense head/neck zone
  jc_006: {
    headRadius: 1.20, bodyRadius: 0.70, neckRadius: 0.18, baseRadius: 0.44,
    neckY: 0.06, headY: 0.12, flatness: 0.88,
    nBase: 2.30, mBase: 1.90,
    grooveDepth: 0.09, reliefGradient: 0.85, moduleCount: 4, moduleScale: 0.20,
    cavityY: 0.08, cavityRadius: 0.22,
    cluster: 'composicion_lateral',
  },

  // ── jc_007 ────────────────────────────────────────────────────────────────
  // figura de pie, superestructura cefálica mascariforme, colgante circular
  // Very large head/superstructure, slender standing body, disc pectoral
  jc_007: {
    headRadius: 1.34, bodyRadius: 0.52, neckRadius: 0.22, baseRadius: 0.50,
    neckY: 0.08, headY: 0.13, flatness: 0.98,
    nBase: 2.65, mBase: 2.15,
    grooveDepth: 0.07, reliefGradient: 0.78, moduleCount: 5, moduleScale: 0.22,
    cavityY: 0.22, cavityRadius: 0.20,
    cluster: 'figura_de_pie',
  },

  // ── jc_008 ────────────────────────────────────────────────────────────────
  // figurina lateralizada, simetría baja, composición curva orgánica
  // Rounded continuous volume, low-symmetry, object between hands
  jc_008: {
    headRadius: 0.92, bodyRadius: 0.64, neckRadius: 0.30, baseRadius: 0.48,
    neckY: 0.10, headY: 0.18, flatness: 0.88,
    nBase: 2.20, mBase: 1.85,
    grooveDepth: 0.05, reliefGradient: 0.52, moduleCount: 4, moduleScale: 0.22,
    cavityY: 0.12, cavityRadius: 0.16,
    cluster: 'composicion_lateral',
  },

  // ── jc_009 ────────────────────────────────────────────────────────────────
  // figurina sedente con atributos manuales, activación bilateral en manos
  // Balanced head, compact seated base, bilateral hand focal points
  jc_009: {
    headRadius: 0.96, bodyRadius: 0.56, neckRadius: 0.28, baseRadius: 0.58,
    neckY: 0.08, headY: 0.16, flatness: 0.96,
    nBase: 2.50, mBase: 2.10,
    grooveDepth: 0.06, reliefGradient: 0.60, moduleCount: 5, moduleScale: 0.12,
    cavityY: 0.16, cavityRadius: 0.20,
    cluster: 'sedente_activado',
  },

  // ── jc_010 ────────────────────────────────────────────────────────────────
  // figurina frontal, revestimiento ornamental, campo frontal rectangular
  // Near-uniform incision coverage, peripheral appendages, dense surface
  jc_010: {
    headRadius: 1.12, bodyRadius: 0.82, neckRadius: 0.32, baseRadius: 0.64,
    neckY: 0.10, headY: 0.18, flatness: 0.98,
    nBase: 2.80, mBase: 2.30,
    grooveDepth: 0.09, reliefGradient: 0.82, moduleCount: 6, moduleScale: 0.22,
    cavityY: 0.18, cavityRadius: 0.18,
    cluster: 'masa_ornamental',
  },

  // ── jc_011 ────────────────────────────────────────────────────────────────
  // figura sedente, expansión cefálica, colgante bilobulado, collar segmentado
  // Expanded cranial mass, wide shoulders, bilobulated pendant at mid-body
  jc_011: {
    headRadius: 1.22, bodyRadius: 0.54, neckRadius: 0.26, baseRadius: 0.56,
    neckY: 0.08, headY: 0.15, flatness: 0.96,
    nBase: 2.55, mBase: 2.20,
    grooveDepth: 0.08, reliefGradient: 0.74, moduleCount: 5, moduleScale: 0.24,
    cavityY: 0.20, cavityRadius: 0.18,
    cluster: 'sedente_jerarquico',
  },

  // ── jc_012 ────────────────────────────────────────────────────────────────
  // figura sedente, tocado cónico, torso compacto, base estable, geométrico
  // Conic (not expanded) crown, clean silhouette, strong stable base
  jc_012: {
    headRadius: 1.06, bodyRadius: 0.54, neckRadius: 0.30, baseRadius: 0.64,
    neckY: 0.08, headY: 0.16, flatness: 0.98,
    nBase: 2.70, mBase: 2.30,
    grooveDepth: 0.05, reliefGradient: 0.55, moduleCount: 4, moduleScale: 0.14,
    cavityY: 0.22, cavityRadius: 0.16,
    cluster: 'sedente_jerarquico',
  },

  // ── jc_013 ────────────────────────────────────────────────────────────────
  // motivo palmar con espiral central, muy plano, centrípeto, sintético
  // Extreme flatness, palm outline, spiral reads as deep incision
  jc_013: {
    headRadius: 0.88, bodyRadius: 0.72, neckRadius: 0.48, baseRadius: 0.52,
    neckY: 0.12, headY: 0.24, flatness: 0.20,
    nBase: 2.40, mBase: 1.80,
    grooveDepth: 0.08, reliefGradient: 0.62, moduleCount: 4, moduleScale: 0.06,
    cavityY: 0.24, cavityRadius: 0.22,
    cluster: 'motivo_plano',
  },

  // ── jc_014 ────────────────────────────────────────────────────────────────
  // figura frontal, medallón pectoral, base compleja irregular
  // Wide irregular base, medallón adds mid-body width, medium asymmetry
  jc_014: {
    headRadius: 1.04, bodyRadius: 0.64, neckRadius: 0.28, baseRadius: 0.74,
    neckY: 0.08, headY: 0.16, flatness: 0.96,
    nBase: 2.45, mBase: 2.10,
    grooveDepth: 0.07, reliefGradient: 0.68, moduleCount: 5, moduleScale: 0.20,
    cavityY: 0.12, cavityRadius: 0.20,
    cluster: 'figura_base_activa',
  },

  // ── jc_015 ────────────────────────────────────────────────────────────────
  // figura asociada a vasija globular, doble registro: figura frontal + globo
  // Wide globular body volume, figure readable on front face
  jc_015: {
    headRadius: 1.10, bodyRadius: 0.96, neckRadius: 0.28, baseRadius: 0.60,
    neckY: 0.06, headY: 0.18, flatness: 0.90,
    nBase: 1.95, mBase: 1.80,
    grooveDepth: 0.06, reliefGradient: 0.60, moduleCount: 5, moduleScale: 0.16,
    cavityY: 0.26, cavityRadius: 0.22,
    cluster: 'vasija_compuesta',
  },

  // ── jc_016 ────────────────────────────────────────────────────────────────
  // figura de pie, masa continua, baja densidad, bloque vertical tubular
  // Minimal differentiation, tubular silhouette, continuous block, low groove
  jc_016: {
    headRadius: 0.98, bodyRadius: 0.50, neckRadius: 0.34, baseRadius: 0.52,
    neckY: 0.10, headY: 0.18, flatness: 1.00,
    nBase: 2.40, mBase: 2.00,
    grooveDepth: 0.03, reliefGradient: 0.28, moduleCount: 3, moduleScale: 0.08,
    cavityY: 0.24, cavityRadius: 0.14,
    cluster: 'figura_de_pie',
  },

  // ── jc_017 ────────────────────────────────────────────────────────────────
  // motivo abstracto angular, no simétrico, muy plano, espirales secundarios
  // Angular compact mark, broken linear structure, extreme flatness, low symmetry
  jc_017: {
    headRadius: 0.78, bodyRadius: 0.66, neckRadius: 0.46, baseRadius: 0.44,
    neckY: 0.12, headY: 0.26, flatness: 0.16,
    nBase: 2.60, mBase: 2.00,
    grooveDepth: 0.09, reliefGradient: 0.70, moduleCount: 4, moduleScale: 0.06,
    cavityY: 0.24, cavityRadius: 0.22,
    cluster: 'motivo_plano',
  },

  // ── jc_018 ────────────────────────────────────────────────────────────────
  // figura sedente, peto rectangular + tocado expandido, alta densidad peto
  // Expanded head + wide peto body = two major horizontal mass zones
  jc_018: {
    headRadius: 1.24, bodyRadius: 0.70, neckRadius: 0.24, baseRadius: 0.56,
    neckY: 0.08, headY: 0.14, flatness: 0.96,
    nBase: 2.60, mBase: 2.20,
    grooveDepth: 0.09, reliefGradient: 0.80, moduleCount: 5, moduleScale: 0.18,
    cavityY: 0.22, cavityRadius: 0.18,
    cluster: 'sedente_jerarquico',
  },

  // ── jc_019 ────────────────────────────────────────────────────────────────
  // objeto cónico, cabeza esquemática, cuerpo cónico estrecho, alta síntesis
  // Tapered cone body: wide at head, very narrow at base — unique silhouette
  jc_019: {
    headRadius: 0.86, bodyRadius: 0.44, neckRadius: 0.20, baseRadius: 0.36,
    neckY: 0.10, headY: 0.22, flatness: 0.98,
    nBase: 2.80, mBase: 1.90,
    grooveDepth: 0.03, reliefGradient: 0.32, moduleCount: 3, moduleScale: 0.10,
    cavityY: 0.28, cavityRadius: 0.14,
    cluster: 'figura_de_pie',
  },

  // ── jc_020 ────────────────────────────────────────────────────────────────
  // figura frontal, objeto tubular, acción manual central, doble jerarquía
  // Strong head + activated mid-axis (tubular object + raised hands)
  jc_020: {
    headRadius: 1.16, bodyRadius: 0.62, neckRadius: 0.26, baseRadius: 0.56,
    neckY: 0.08, headY: 0.15, flatness: 0.98,
    nBase: 2.55, mBase: 2.20,
    grooveDepth: 0.07, reliefGradient: 0.68, moduleCount: 5, moduleScale: 0.16,
    cavityY: 0.14, cavityRadius: 0.22,
    cluster: 'sedente_activado',
  },
}

// ─── Structural cluster definitions ──────────────────────────────────────────
// 8 clusters grouping the 20 pieces by structural logic, not by broad label.
// Each cluster defines shared compositional behaviors that distinguish it from
// adjacent clusters, while preserving piece-level individuality.
//
// sharedBehavior fields nudge the blended output when interpolating within
// a cluster (blendGeometry). They are descriptive metadata, not applied automatically.

export const PIECE_CLUSTERS = {
  sedente_jerarquico: {
    label: 'Sedente jerárquico',
    pieces: ['jc_001', 'jc_003', 'jc_011', 'jc_012', 'jc_018'],
    description: 'Seated body with clear upper hierarchy. Well-defined neck waist. Head and ornament zone dominate.',
    sharedBehavior: { headDominant: true, neckConstricted: true, baseStable: true, ornamentZone: 'top' },
  },
  sedente_activado: {
    label: 'Sedente activado',
    pieces: ['jc_005', 'jc_009', 'jc_020'],
    description: 'Seated figures with secondary focal activation — held objects, raised hands, tubular attributes.',
    sharedBehavior: { midBodyActivation: true, dualFoci: true, ornamentZone: 'top+mid' },
  },
  masa_ornamental: {
    label: 'Masa ornamental',
    pieces: ['jc_004', 'jc_010'],
    description: 'Near-uniform modular coverage across body surface. Texture and rhythm define identity, not silhouette alone.',
    sharedBehavior: { uniformTexture: true, highBandRhythm: true, ornamentZone: 'full' },
  },
  figura_de_pie: {
    label: 'Figura de pie',
    pieces: ['jc_007', 'jc_016', 'jc_019'],
    description: 'Standing figures. Full vertical axis without seated mass. Wide range of silhouette tension.',
    sharedBehavior: { verticalAxis: true, noSeatMass: true, ornamentZone: 'top' },
  },
  composicion_lateral: {
    label: 'Composición lateral',
    pieces: ['jc_002', 'jc_006', 'jc_008'],
    description: 'Non-frontal, asymmetric or lateralized compositions. Horizontal weight, curved axis, or bipartite logic.',
    sharedBehavior: { reducedFlatness: true, asymmetricWeight: true, ornamentZone: 'head+front' },
  },
  vasija_compuesta: {
    label: 'Vasija compuesta',
    pieces: ['jc_015'],
    description: 'Figura-contenedor composite. Globular vessel volume with frontal anthropomorphic register.',
    sharedBehavior: { dualVolume: true, globularBody: true, ornamentZone: 'top+front' },
  },
  motivo_plano: {
    label: 'Motivo plano',
    pieces: ['jc_013', 'jc_017'],
    description: 'Flat abstract marks. Extreme flatness distinguishes from all volumetric families.',
    sharedBehavior: { extremeFlat: true, abstractForm: true, ornamentZone: 'surface' },
  },
  figura_base_activa: {
    label: 'Figura base activa',
    pieces: ['jc_014'],
    description: 'Frontal figure with complex or irregular base morphology introducing secondary lower focal zone.',
    sharedBehavior: { complexBase: true, dualHierarchy: true, ornamentZone: 'top+base' },
  },
}

// ─── Reverse lookup: piece → cluster ─────────────────────────────────────────
export function getClusterForPiece(entryId) {
  for (const [key, cluster] of Object.entries(PIECE_CLUSTERS)) {
    if (cluster.pieces.includes(entryId)) return { id: key, ...cluster }
  }
  return null
}

// ─── getPieceGeometry ─────────────────────────────────────────────────────────
// Returns the formal fingerprint for a specific corpus piece.
// Returns null if the piece is not in the map (safe fallback to existing path).
export function getPieceGeometry(entryId) {
  return PIECE_GEOMETRY[entryId] ?? null
}

// ─── blendGeometry ────────────────────────────────────────────────────────────
// Interpolates between two piece fingerprints.
// weight=0 → pure primary · weight=1 → pure secondary
// Cluster from primary is preserved.
// moduleCount is rounded to integer.
export function blendGeometry(primaryId, secondaryId, weight = 0.3) {
  const a = PIECE_GEOMETRY[primaryId]
  const b = PIECE_GEOMETRY[secondaryId]
  if (!a) return b ?? null
  if (!b) return a
  const w = Math.max(0, Math.min(1, weight))
  const lerp = (x, y) => x * (1 - w) + y * w
  return {
    headRadius:     lerp(a.headRadius,     b.headRadius),
    bodyRadius:     lerp(a.bodyRadius,     b.bodyRadius),
    neckRadius:     lerp(a.neckRadius,     b.neckRadius),
    baseRadius:     lerp(a.baseRadius,     b.baseRadius),
    neckY:          lerp(a.neckY,          b.neckY),
    headY:          lerp(a.headY,          b.headY),
    flatness:       lerp(a.flatness,       b.flatness),
    nBase:          lerp(a.nBase,          b.nBase),
    mBase:          lerp(a.mBase,          b.mBase),
    grooveDepth:    lerp(a.grooveDepth,    b.grooveDepth),
    reliefGradient: lerp(a.reliefGradient, b.reliefGradient),
    moduleCount:    Math.round(lerp(a.moduleCount,    b.moduleCount)),
    moduleScale:    lerp(a.moduleScale ?? 0, b.moduleScale ?? 0),
    cavityY:        lerp(a.cavityY,        b.cavityY),
    cavityRadius:   lerp(a.cavityRadius,   b.cavityRadius),
    cluster: a.cluster,
  }
}
