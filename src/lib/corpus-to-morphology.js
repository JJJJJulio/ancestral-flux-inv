// ─── corpus-to-morphology.js ─────────────────────────────────────────────────
// Capa de traducción morfológica: corpus entry → perfil geométrico de 12 campos
// Este archivo conecta los rasgos semánticos del corpus con el generador 3D.
//
// FLUJO:
//   corpus entry → corpusEntryToMorphology() → MorphoProfile (12 campos)
//   MorphoProfile → morphologyToFamilyParams() → parámetros shader por familia
//
// Las 4 familias y sus semánticas de uniforms:
//   MÁSCARA  → uFlatness=profundidad placa · uBodyRadius=ancho superior · uNeckRadius=hendidura
//   VASIJA   → uBodyRadius=vientre · uNeckRadius=cuello · uBlend=grosor pared
//   FIGURA   → uHeadRadius=cabeza · uBodyRadius=torso · uNeckRadius=unión cuello
//   MÓDULOS  → uN=núm bandas · uBodyRadius=radio máx · uBaseRadius=radio mín
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// familia (morpho) → uFamilyType index en el shader
export const FAMILY_INDEX = { 'máscara': 0, 'vasija': 1, 'figura': 2, 'módulos': 3 }

// formalFamily (corpus-translate) → uFamilyType index
export const FORMAL_FAMILY_INDEX = {
  mask_frontality:        0,
  ceremonial_vessel:      1,
  anthropomorphic_axis:   2,
  modular_pattern_volume: 3,
  compressed_core:        0,  // placa plana → máscara
  open_crown:             2,  // figura con corona → figura
}

// ─── corpusEntryToMorphology ──────────────────────────────────────────────────
export function corpusEntryToMorphology(entry) {
  const tipo      = (entry.tipologia          ?? '').toLowerCase()
  const logica    = (entry.logica_formal      ?? '').toLowerCase()
  const simetria  = (entry.simetria           ?? '').toLowerCase()
  const composicion = (entry.composicion      ?? '').toLowerCase()
  const peso      = (entry.peso_visual        ?? '').toLowerCase()
  const dens      = (entry.densidad_visual    ?? '').toLowerCase()
  const motivos   = (entry.motivos            ?? []).join(' ').toLowerCase()
  const formas    = (entry.formas_dominantes  ?? []).join(' ').toLowerCase()

  // ── familyHint ──────────────────────────────────────────────────────────────
  let familyHint = 'figura'
  if (tipo.includes('vasija') || tipo.includes('contenedor') ||
      (motivos.includes('vasija globular') && !tipo.includes('figurin')))
    familyHint = 'vasija'
  else if (tipo.includes('sello') || tipo.includes('placa') ||
           tipo.includes('motivo palmar') || tipo.includes('motivo abstracto') ||
           (tipo.includes('motivo') && !tipo.includes('figurin') && !tipo.includes('figura')))
    familyHint = 'máscara'
  else if ((motivos.includes('revestimiento') || formas.includes('módulo lanceolado')) &&
           (tipo.includes('figurin') || tipo.includes('figura')))
    familyHint = 'módulos'

  // ── axiality ────────────────────────────────────────────────────────────────
  const axiality = logica.includes('axial') ? 0.85 :
    composicion.includes('axial') ? 0.75 :
    logica.includes('organico') ? 0.40 :
    composicion.includes('longitudinal') ? 0.30 : 0.60

  // ── frontality ──────────────────────────────────────────────────────────────
  const frontality = (composicion.includes('frontal') && simetria.includes('alta')) ? 0.90 :
    composicion.includes('frontal') ? 0.75 :
    simetria.includes('alta') ? 0.65 : 0.40

  // ── bodySegments ─────────────────────────────────────────────────────────────
  const hasHead  = motivos.includes('rostro') || motivos.includes('tocado') || motivos.includes('cabeza')
  const hasBase  = motivos.includes('base') || motivos.includes('sedente') || motivos.includes('pie')
  const hasBands = motivos.includes('bandas') || motivos.includes('anillos') || formas.includes('banda')
  const bodySegments = hasBands ? 5 : hasHead && hasBase ? 3 : hasHead ? 2 : 1

  // ── neckStrength ─────────────────────────────────────────────────────────────
  const neckStrength = tipo.includes('vasija') ? 0.80 :
    motivos.includes('cuello') || motivos.includes('gola') ? 0.72 :
    motivos.includes('collar') ? 0.55 : 0.28

  // ── apertureType ─────────────────────────────────────────────────────────────
  const apertureType = tipo.includes('vasija') ? 'top' :
    motivos.includes('boca') ? 'face' :
    motivos.includes('cavidad') || motivos.includes('ahuecados') ? 'cavity' : 'none'

  // ── anthropomorphicDegree ────────────────────────────────────────────────────
  const anthropomorphicDegree =
    (tipo.includes('motivo') && !tipo.includes('figura')) ? 0.10 :
    tipo.includes('vasija') ? 0.45 :
    (tipo.includes('figura') || tipo.includes('figurin')) ? 0.85 : 0.60

  // ── modularRepetition ────────────────────────────────────────────────────────
  const modularRepetition = formas.includes('módulo lanceolado') || logica.includes('modular') ? 0.82 :
    motivos.includes('revestimiento') || motivos.includes('repetit') ? 0.75 :
    formas.includes('banda') || motivos.includes('anillos') ? 0.58 :
    motivos.includes('inciso') ? 0.32 : 0.14

  // ── incisionDensity ──────────────────────────────────────────────────────────
  const incisionDensity = dens.includes('muy alta') ? 0.90 :
    dens.includes('alta') ? 0.70 :
    dens.includes('media') ? 0.45 : 0.20

  // ── symmetryType ─────────────────────────────────────────────────────────────
  const symmetryType = simetria.includes('alta') ? 'high' :
    simetria.includes('media') ? 'medium' : 'low'

  // ── massDistribution ─────────────────────────────────────────────────────────
  const massDistribution = peso.includes('superior') ? 'top' :
    peso.includes('inferior') || peso.includes('base') ? 'base' :
    peso.includes('central') ? 'center' : 'distributed'

  // ── baseType ─────────────────────────────────────────────────────────────────
  const baseType = (tipo.includes('reclinada') || tipo.includes('prona')) ? 'none' :
    (motivos.includes('base') || motivos.includes('soporte')) ? 'pedestal' :
    (tipo.includes('sedente') || tipo.includes('pie')) ? 'integrated' : 'flat'

  // ── cavityPresence ───────────────────────────────────────────────────────────
  const cavityPresence = tipo.includes('vasija') ? 0.90 :
    motivos.includes('ahuecados') ? 0.78 :
    motivos.includes('perforado') ? 0.65 :
    apertureType !== 'none' ? 0.48 : 0.10

  return {
    familyHint, axiality, frontality, bodySegments, neckStrength,
    apertureType, anthropomorphicDegree, modularRepetition, incisionDensity,
    symmetryType, massDistribution, baseType, cavityPresence,
  }
}

// ─── morphologyToFamilyParams ─────────────────────────────────────────────────
// Mapea el perfil morfológico a parámetros de shader específicos por familia.
// Cada familia reinterpreta los uniformes con semántica propia.
export function morphologyToFamilyParams(morpho) {
  const {
    familyHint, axiality, frontality, neckStrength, bodySegments,
    massDistribution, modularRepetition, incisionDensity, cavityPresence,
    anthropomorphicDegree, symmetryType,
  } = morpho

  const family = FAMILY_INDEX[familyHint] ?? 2
  const sym = symmetryType === 'high' ? 0.90 : symmetryType === 'medium' ? 0.55 : 0.20
  const topHeavy = massDistribution === 'top' ? 0.15 : 0

  // ── MÁSCARA ─────────────────────────────────────────────────────────────────
  if (familyHint === 'máscara') return {
    family,
    flatness:    clamp(0.12 + frontality * 0.42, 0.12, 0.54),           // starts flatter for high frontality
    bodyRadius:  clamp(0.74 + incisionDensity * 0.22, 0.74, 0.96),      // upper plate width
    baseRadius:  clamp(0.60 + sym * 0.18, 0.60, 0.78),                  // lower plate width
    neckRadius:  clamp(0.14 + (1 - incisionDensity) * 0.16, 0.14, 0.30),
    headRadius:  clamp(0.92 + axiality * 0.34, 0.92, 1.26),             // taller plate scale
    blend: 0.30, neckY: 0.08, headY: 0.18, n: 2.4, m: 1.9,
  }

  // ── VASIJA ──────────────────────────────────────────────────────────────────
  if (familyHint === 'vasija') return {
    family,
    flatness:    0.94,
    bodyRadius:  clamp(0.72 + cavityPresence * 0.20, 0.72, 0.92),       // wider belly range
    neckRadius:  clamp(0.14 + (1 - neckStrength) * 0.22, 0.14, 0.36),  // slightly narrower base
    headRadius:  clamp(0.26 + cavityPresence * 0.22, 0.26, 0.48),       // smaller rim vs belly
    baseRadius:  clamp(0.44 + (massDistribution === 'base' ? 0.20 : 0), 0.44, 0.64),
    blend:       clamp(0.10 + (1 - cavityPresence) * 0.18, 0.10, 0.40),
    neckY: 0.04, headY: 0.28, n: 1.9, m: 1.7,
  }

  // ── FIGURA ──────────────────────────────────────────────────────────────────
  if (familyHint === 'figura') return {
    family,
    flatness:    clamp(0.88 + frontality * 0.12, 0.88, 1.0),
    headRadius:  clamp(0.76 + anthropomorphicDegree * 0.28 + topHeavy, 0.76, 1.18), // wider range
    bodyRadius:  clamp(0.36 + anthropomorphicDegree * 0.24, 0.36, 0.60),            // wider range
    baseRadius:  clamp(0.52 + (massDistribution === 'base' ? 0.18 : 0), 0.52, 0.70),
    neckRadius:  clamp(0.12 + (1 - neckStrength) * 0.14, 0.12, 0.26),
    blend: clamp(0.26 + sym * 0.12, 0.26, 0.38),
    neckY: 0.06, headY: 0.16, n: 2.5, m: 2.2,
  }

  // ── MÓDULOS ─────────────────────────────────────────────────────────────────
  return {
    family,
    flatness:    1.0,
    n:           clamp(Math.round(4 + modularRepetition * 4), 4, 8),
    bodyRadius:  clamp(0.50 + modularRepetition * 0.28, 0.50, 0.78),    // slightly wider
    baseRadius:  clamp(0.22 + (1 - modularRepetition) * 0.22, 0.22, 0.44),
    neckRadius:  clamp(0.08 + (1 - incisionDensity) * 0.08, 0.08, 0.16), // wider groove hint
    headRadius:  0.60, blend: 0.30,
    neckY: 0.06, headY: 0.18, m: 2.0,
  }
}
