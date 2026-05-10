import { corpusEntryToMorphology } from './corpus-to-morphology.js'

// ─── Capa de traducción corpus → motor ───────────────────────────────────────
// Punto único de entrada para toda traducción de entradas del corpus
// a parámetros del laboratorio.
//
// ARQUITECTURA: cada entrada se clasifica primero en un perfil morfológico
// compuesto, que garantiza coherencia entre parámetros. Los parámetros
// marcados como "fijos" los impone el perfil; los "variables" se afinan
// por campo específico dentro del rango del perfil.
//
// PERFILES:
//   jerarquico  ← peso_visual contiene "superior-central"
//                  centerBias: 1.55–1.70 (variable)  connectionStyle: linear (fijo)   moduleFamily: desde formas (variable)
//   expansivo   ← logica=organico O (axial + simetria media + centro-superior)
//                  centerBias: 1.30–1.55 (variable)  connectionStyle: curved (fijo)   moduleFamily: circle (fijo)
//   lateral     ← simetria=baja O logica=modular O composicion longitudinal/lateralizada/asimétrica
//                  centerBias: 0.55–0.68 (variable)  connectionStyle: none (fijo)     moduleFamily: rect (fijo)
//
// PARÁMETROS PASS-THROUGH (sin transformación):
//   modo_lab_sugerido   ← corpus.modo_lab_sugerido   valores: Retícula | Radial | Orgánico | Espiral
//   paleta_sugerida     ← corpus.paleta_sugerida      valores: Tierra | Obsidiana | Coral | Jade
//   densidad_sugerida   ← corpus.densidad_sugerida    rango:   1–12  (entero)
//   variacion_sugerida  ← corpus.variacion_sugerida   rango:   0–100 (entero)
//
// Para añadir un parámetro nuevo:
//   1. Documentarlo aquí arriba
//   2. Añadir su lógica en applyProfile() para los perfiles que lo soporten
//   3. Incluirlo en translateEntry()
// ─────────────────────────────────────────────────────────────────────────────

// ─── Clasificación de perfil ──────────────────────────────────────────────────
function classifyProfile(entry) {
  const logica      = (entry.logica_formal ?? '').toLowerCase()
  const simetria    = (entry.simetria      ?? '').toLowerCase()
  const composicion = (entry.composicion   ?? '').toLowerCase()
  const peso        = (entry.peso_visual   ?? '').toLowerCase()

  // LATERAL: señales de asimetría estructural o composición no-central
  if (
    simetria === 'baja' ||
    logica   === 'modular' ||
    composicion.includes('longitudinal') ||
    composicion.includes('lateralizada') ||
    composicion.includes('asimétrica')
  ) return 'lateral'

  // JERÁRQUICO: eje vertical dominante con peso superior-central
  if (peso.includes('superior-central')) return 'jerarquico'

  // EXPANSIVO: por defecto (organico, axial con simetría media, bilateral)
  return 'expansivo'
}

// ─── centerBias por perfil ────────────────────────────────────────────────────
// Cada perfil tiene su propio rango. El peso_visual afina dentro del rango.

const JERARQUICO_BIAS = [
  { pattern: 'superior-central', value: 2.2 },
  { pattern: 'central',          value: 2.0 },
]

const EXPANSIVO_BIAS = [
  { pattern: 'centro-superior',  value: 1.6 },
  { pattern: 'centro-medio',     value: 1.4 },
  { pattern: 'central',          value: 1.5 },
]

const LATERAL_BIAS = [
  { pattern: 'frontal',          value: 0.3 },
  { pattern: 'derecha',          value: 0.4 },
  { pattern: 'izquierda',        value: 0.4 },
]

function deriveBiasInProfile(entry, map, defaultValue) {
  const raw = (entry.peso_visual ?? '').toLowerCase()
  for (const { pattern, value } of map) {
    if (raw.includes(pattern)) return value
  }
  return defaultValue
}

// ─── moduleFamily variable (solo en perfil jerárquico) ───────────────────────
const CIRCLE_KEYWORDS = ['óvalo', 'oval', 'disco', 'circular', 'arco', 'anillo', 'hemisférico', 'curvo', 'círculo']

function deriveModuleFamily(entry) {
  const formas = (entry.formas_dominantes ?? []).join(' ').toLowerCase()
  const count = CIRCLE_KEYWORDS.filter(k => formas.includes(k)).length
  return count >= 2 ? 'circle' : 'rect'
}

// ─── Aplicación del perfil ────────────────────────────────────────────────────
function applyProfile(profile, entry) {
  if (profile === 'jerarquico') return {
    center_bias      : deriveBiasInProfile(entry, JERARQUICO_BIAS, 1.55),
    connection_style : 'linear',
    module_family    : deriveModuleFamily(entry),
  }
  if (profile === 'expansivo') return {
    center_bias      : deriveBiasInProfile(entry, EXPANSIVO_BIAS, 1.30),
    connection_style : 'curved',
    module_family    : 'circle',
  }
  // lateral
  return {
    center_bias      : deriveBiasInProfile(entry, LATERAL_BIAS, 0.58),
    connection_style : 'none',
    module_family    : 'rect',
  }
}

// ─── Derivación de los tres nuevos parámetros figura-forma ───────────────────

function deriveVerticalBias(entry) {
  const peso = (entry.peso_visual ?? '').toLowerCase()
  if (peso.includes('superior-central') || peso.includes('superior')) return  0.55
  if (peso.includes('base') || peso.includes('inferior'))             return -0.55
  return 0.0
}

function deriveCompactness(entry) {
  const dens = (entry.densidad_visual ?? '').toLowerCase()
  const comp = (entry.composicion    ?? '').toLowerCase()
  if (dens === 'alta' || comp.includes('compacta') || comp.includes('ajustada')) return 0.72
  if (dens === 'baja') return 0.18
  return 0.40
}

function deriveSymmetry(entry) {
  const sim = (entry.simetria ?? '').toLowerCase()
  return sim.includes('alta') || sim.includes('bilateral') ? 'bilateral' : 'free'
}

function deriveUpperHierarchy(entry) {
  const peso   = (entry.peso_visual       ?? '').toLowerCase()
  const formas = (entry.formas_dominantes ?? []).join(' ').toLowerCase()
  if (peso.includes('superior')) return 0.55
  if (formas.includes('tocado') || formas.includes('cabeza')) return 0.60
  return 0.0
}

function deriveCranialExpansion(entry) {
  const formas = (entry.formas_dominantes ?? []).join(' ').toLowerCase()
  const comp   = (entry.composicion       ?? '').toLowerCase()
  if (formas.includes('tocado') || formas.includes('expansión') || comp.includes('cefálica')) return 0.50
  if (comp.includes('superior')) return 0.30
  return 0.0
}

function deriveCentralAction(entry) {
  const peso    = (entry.peso_visual ?? '').toLowerCase()
  const motivos = (entry.motivos     ?? []).join(' ').toLowerCase()
  if (motivos.includes('acción') || motivos.includes('mano') || motivos.includes('brazo')) return 0.60
  if (peso.includes('central')) return 0.45
  return 0.0
}

function deriveBaseMass(entry) {
  const peso = (entry.peso_visual ?? '').toLowerCase()
  const comp = (entry.composicion ?? '').toLowerCase()
  if (peso.includes('inferior') || peso.includes('base')) return 0.60
  if (comp.includes('base') || comp.includes('soporte'))  return 0.55
  return 0.0
}

function deriveSymmetryStrength(entry) {
  const sim = (entry.simetria ?? '').toLowerCase()
  if (sim.includes('alta') || sim.includes('bilateral')) return 0.85
  if (sim.includes('media')) return 0.45
  return 0.10
}

function deriveOrnamentDistribution(entry) {
  const logica  = (entry.logica_formal ?? '').toLowerCase()
  const motivos = (entry.motivos       ?? []).join(' ').toLowerCase()
  const peso    = (entry.peso_visual   ?? '').toLowerCase()
  if (logica === 'modular') return 'zonal'
  if (motivos.includes('periférico') || motivos.includes('borde')) return 'peripheral'
  if (peso.includes('central') && motivos.length > 2) return 'central'
  return 'none'
}

// ─── deriveFormalFamily ───────────────────────────────────────────────────────
// Maps corpus entry fields to one of 6 structural archetypes that drive
// 3D silhouette geometry via corpus-to-3d-profile.js.
//
// Priority order (first match wins):
//   compressed_core       → sellos, placas, objetos planares, motivos abstractos
//   ceremonial_vessel     → vasijas y contenedores
//   modular_pattern_volume→ lógica orgánica con alta densidad modular
//   mask_frontality       → peto+tocado bilateral o tocado+orejeras bilateral
//   open_crown            → superestructuras, figuras reclinadas, objetos tubulares
//   anthropomorphic_axis  → default (figura humana con eje vertical)

function deriveFormalFamily(entry) {
  const tipo    = (entry.tipologia          ?? '').toLowerCase()
  const logica  = (entry.logica_formal      ?? '').toLowerCase()
  const simetria = (entry.simetria          ?? '').toLowerCase()
  const dens    = (entry.densidad_visual    ?? '').toLowerCase()
  const formas  = (entry.formas_dominantes  ?? []).join(' ').toLowerCase()
  const motivos = (entry.motivos            ?? []).join(' ').toLowerCase()

  if (tipo.includes('sello') || tipo.includes('placa'))
    return 'compressed_core'
  // 'motivo palmar' / 'motivo abstracto' in motivos → flat stamp/seal
  if (motivos.includes('motivo palmar') || motivos.includes('motivo abstracto'))
    return 'compressed_core'
  // tipología contains 'motivo' but NOT a figurine/figure → abstract stamp/module
  if (tipo.includes('motivo') && !tipo.includes('figura') && !tipo.includes('figurin'))
    return 'compressed_core'
  // Note: 'objeto antropomorfo' is deliberately NOT compressed_core — it can be volumetric
  if (tipo.includes('vasija') || tipo.includes('contenedor'))
    return 'ceremonial_vessel'
  if (motivos.includes('revestimiento'))
    return 'modular_pattern_volume'
  if (logica.includes('organico') && dens.includes('alta') && formas.includes('módulo'))
    return 'modular_pattern_volume'
  if ((motivos.includes('tocado') && motivos.includes('orejeras')) && simetria.includes('alta'))
    return 'mask_frontality'
  if ((motivos.includes('peto') && motivos.includes('tocado')) && simetria.includes('alta'))
    return 'mask_frontality'
  if (motivos.includes('superestructura') || motivos.includes('objeto tubular'))
    return 'open_crown'
  if (tipo.includes('reclinada') || tipo.includes('prona'))
    return 'open_crown'
  return 'anthropomorphic_axis'
}

// ─── semantic_operations ─────────────────────────────────────────────────────
// Capa intermedia entre formalTraits y labSuggestion.
// Cada campo es un número 0.0–1.0 que expresa la intensidad de una operación
// semántica inferida desde los rasgos formales del corpus.
//
//   invested_presence         → figura humana con carga visual concentrada
//   central_mediation         → eje mediador entre zonas (vertical / tierra-cielo)
//   ceremonial_concentration  → acumulación de signos ceremoniales en zona focal
//   rank_display              → exhibición de rango/estatus por ornamentación
//   transformative_tension    → tensión entre formas opuestas o lógicas en mutación
//   dual_balance              → equilibrio dual entre mitades equivalentes
//   protective_enclosure      → cierre protector: marcos, anillos, contornos
//   offering_axis             → orientación gestual hacia receptor o zona receptora

function deriveSemanticOperations(entry) {
  const logica      = (entry.logica_formal     ?? '').toLowerCase()
  const simetria    = (entry.simetria          ?? '').toLowerCase()
  const composicion = (entry.composicion       ?? '').toLowerCase()
  const peso        = (entry.peso_visual       ?? '').toLowerCase()
  const densidad    = (entry.densidad_visual   ?? '').toLowerCase()
  const motivos     = (entry.motivos           ?? []).join(' ').toLowerCase()
  const formas      = (entry.formas_dominantes ?? []).join(' ').toLowerCase()

  return {
    invested_presence: peso.includes('superior-central')             ? 0.85
      : (motivos.includes('rostro') || motivos.includes('figura'))   ? 0.60
      : 0.20,

    central_mediation: (logica === 'axial' || composicion.includes('axial')) ? 0.80
      : composicion.includes('frontal')                                       ? 0.55
      : 0.20,

    ceremonial_concentration: (densidad.includes('alta') && motivos.includes('tocado')) ? 0.80
      : densidad.includes('alta')                                                        ? 0.55
      : (motivos.includes('ceremonial') || motivos.includes('ritual'))             ? 0.60
      : 0.20,

    rank_display: (formas.includes('tocado') || motivos.includes('tocado'))          ? 0.80
      : (motivos.includes('ornament') || motivos.includes('nariguera'))              ? 0.60
      : peso.includes('superior')                                                    ? 0.45
      : 0.15,

    transformative_tension: (simetria === 'baja' && (motivos.includes('serpiente') || motivos.includes('jaguar'))) ? 0.85
      : (motivos.includes('serpiente') || motivos.includes('jaguar') || motivos.includes('híbrido'))               ? 0.65
      : simetria === 'baja'                                                                                         ? 0.40
      : 0.15,

    dual_balance: ((simetria.includes('alta') || simetria.includes('bilateral')) && composicion.includes('bipartita')) ? 0.85
      : (simetria.includes('alta') || simetria.includes('bilateral'))                                                   ? 0.65
      : composicion.includes('bipartita')                                     ? 0.55
      : 0.20,

    protective_enclosure: (formas.includes('anillo') || formas.includes('arco') || motivos.includes('borde')) ? 0.75
      : logica === 'radial'                                                                                     ? 0.50
      : 0.20,

    offering_axis: (motivos.includes('mano') || motivos.includes('brazo') || motivos.includes('ofrenda')) ? 0.80
      : motivos.includes('acción')                                                                          ? 0.60
      : (composicion.includes('frontal') && peso.includes('central'))                                       ? 0.45
      : 0.15,
  }
}

// ─── deriveZoneProfile ────────────────────────────────────────────────────────
// Convierte semantic_operations en especificaciones operativas por zona.
// Consumido por applyZonalStructure en App.jsx como último paso del render.
//
// ZONAS (en coordenadas yNorm relativas al eje de gravedad shiftedCY):
//   head      → zona superior (~30%): cabeza, tocado, zona cefálica
//   mediation → banda central (±20%): cintura, elemento mediador
//   body      → campo intermedio entre head y base
//   base      → zona inferior (~25%): soporte, plataforma, masa basal
//   transitions.sharpness → qué tan abruptos son los bordes (0 suave · 1 cortado)
//
// MAPEO DE OPERACIONES → ZONAS:
//   invested_presence        → head.size_boost · head.coherence · base.mass
//   central_mediation        → mediation.activation · mediation.size_boost
//   ceremonial_concentration → head.size_boost · transitions.sharpness
//   rank_display             → head.size_boost · head.expansion
//   transformative_tension   → mediation.tension · body.texture
//   dual_balance             → head.coherence · base.stability · body.coherence
//   protective_enclosure     → body.expansion
//   offering_axis            → base.mass · mediation.activation

export function deriveZoneProfile(ops) {
  if (!ops) return null

  const ip = ops.invested_presence        ?? 0
  const cm = ops.central_mediation        ?? 0
  const cc = ops.ceremonial_concentration ?? 0
  const rd = ops.rank_display             ?? 0
  const tt = ops.transformative_tension   ?? 0
  const db = ops.dual_balance             ?? 0
  const pe = ops.protective_enclosure     ?? 0
  const oa = ops.offering_axis            ?? 0

  return {
    head: {
      size_boost : Math.min(1.6, rd * 1.10 + ip * 0.55 + cc * 0.45),
      coherence  : ip * 0.65 + db * 0.30,
      expansion  : rd * 0.18 + Math.max(0, 1 - db) * 0.10,
    },
    mediation: {
      activation : Math.min(1, cm * 0.85 + oa * 0.45),
      size_boost : cm * 0.75 + ip * 0.25,
      tension    : tt * 0.60,
    },
    body: {
      expansion  : pe * 0.28 + Math.max(0, 1 - ip) * 0.12,
      coherence  : db * 0.45,
      texture    : tt * 0.65,
    },
    base: {
      mass       : Math.min(1, oa * 0.75 + ip * 0.28),
      stability  : Math.max(0, 1 - tt) * 0.55 + db * 0.35,
    },
    transitions: {
      sharpness  : cc * 0.55 + ip * 0.38,
    },
  }
}

// ─── compositionRegime ────────────────────────────────────────────────────────
// Valores: 'axial' | 'radial' | 'banded' | 'clustered'
// Define la gramática espacial del sistema (dónde van los módulos).
//
// OVERRIDES explícitos por ID (mapeo inicial del corpus):
//   jc_001 → axial      (figurina sedente, eje vertical marcado)
//   jc_003 → radial     (figurina frontal con formas circulares)
//   jc_004 → clustered  (figura compuesta, lógica orgánica)
//   jc_010 → banded     (figurina con revestimiento, lectura por estratos)
//
// DERIVACIÓN automática para el resto (por logica_formal):
//   axial    → axial
//   organico → clustered
//   modular  → banded
//   default  → axial

const REGIME_OVERRIDES = {
  'jc_001': 'axial',
  'jc_003': 'radial',
  'jc_004': 'clustered',
  'jc_008': 'radial',
  'jc_010': 'banded',
  // jc_013 y jc_017: logica_formal no matchea keywords → override manual
  'jc_013': 'radial',    // motivo palmar con espiral central → sistema radial centrípeto
  'jc_017': 'radial',    // motivo abstracto con espirales y angularidad → sistema radial
}

function deriveRegime(entry) {
  if (REGIME_OVERRIDES[entry.id]) return REGIME_OVERRIDES[entry.id]
  const logica = (entry.logica_formal ?? '').toLowerCase()
  if (logica === 'axial')    return 'axial'
  if (logica === 'organico') return 'clustered'
  if (logica === 'modular')  return 'banded'
  return 'axial'
}

const LAB_RULE_OVERRIDES = {
  'jc_008': {
    modo_lab_sugerido     : 'Radial',
    composition_regime    : 'radial',
    center_bias           : 2.1,
    connection_style      : 'curved',
    module_family         : 'circle',
    compactness           : 0.72,
    symmetry              : 'free',
    upper_hierarchy       : 0.74,
    cranial_expansion     : 0.62,
    central_action        : 0.78,
    base_mass             : 0.25,
    symmetry_strength     : 0.34,
    ornament_distribution : 'peripheral',
    output_behavior       : 'dense_ceremonial',
    exception             : 'ruptura',
  },
}

function deriveOutputBehavior(entry, semanticOps, morphologyProfile) {
  if (LAB_RULE_OVERRIDES[entry.id]?.output_behavior) return LAB_RULE_OVERRIDES[entry.id].output_behavior

  const densidad = (entry.densidad_visual ?? '').toLowerCase()
  const simetria = (entry.simetria ?? '').toLowerCase()
  const logica = (entry.logica_formal ?? '').toLowerCase()
  const peso = (entry.peso_visual ?? '').toLowerCase()

  if (
    densidad.includes('alta') ||
    peso.includes('superior') ||
    (semanticOps.ceremonial_concentration ?? 0) > 0.58 ||
    (semanticOps.rank_display ?? 0) > 0.58
  ) return 'dense_ceremonial'

  if (
    simetria.includes('baja') ||
    logica.includes('organico') ||
    morphologyProfile === 'lateral' ||
    (semanticOps.transformative_tension ?? 0) > 0.48
  ) return 'light_structure'

  return 'dispersed_constellation'
}

// ─── derivedProfile ───────────────────────────────────────────────────────────
// Objeto intermedio semántico entre el corpus y el laboratorio.
//
// PROPÓSITO: servir como contrato estable para tres actores:
//   1. Corpus formal       → lo produce hoy via buildDerivedProfile(entry)
//   2. Laboratorio visual  → lo consume via profileToLabParams(profile)
//   3. Futura capa IA      → podrá producirlo directamente y pasarlo a profileToLabParams
//
// FLUJO ACTUAL:
//   entry (corpus) → buildDerivedProfile → profileToLabParams → lab state
//
// FLUJO FUTURO (cuando exista IA):
//   query usuario → RAG/LLM → derivedProfile → profileToLabParams → lab state
//
// La forma del objeto NO debe cambiar sin actualizar profileToLabParams.
// La futura IA deberá respetar la misma estructura para ser compatible.
//
// CAMPOS:
//   id               → identificador único del perfil (no del corpus entry)
//   sourceEntryId    → id de la entrada de corpus que lo originó (null si viene de IA)
//   formalTraits     → rasgos formales semánticos extraídos del corpus
//   labSuggestion    → parámetros directamente consumibles por el laboratorio
//   metadata         → trazabilidad del origen del perfil

// ─── Construcción del derivedProfile ─────────────────────────────────────────
export function buildDerivedProfile(entry) {
  const morphologyProfile = classifyProfile(entry)
  const morphology        = applyProfile(morphologyProfile, entry)
  const semanticOps       = deriveSemanticOperations(entry)
  const labOverride       = LAB_RULE_OVERRIDES[entry.id] ?? {}

  return {
    id            : `profile_${entry.id}`,
    sourceEntryId : entry.id,

    formalTraits: {
      composicion      : entry.composicion       ?? null,
      simetria         : entry.simetria          ?? null,
      pesoVisual       : entry.peso_visual        ?? null,
      densidadVisual   : entry.densidad_visual    ?? null,
      logicaFormal     : entry.logica_formal      ?? null,
      formasDominantes : entry.formas_dominantes  ?? [],
    },

    semantic_operations: semanticOps,
    zone_profile       : deriveZoneProfile(semanticOps),

    labSuggestion: {
      source_entry_id    : entry.id,
      modo_lab_sugerido  : labOverride.modo_lab_sugerido ?? entry.modo_lab_sugerido ?? null,
      paleta_sugerida    : entry.paleta_sugerida     ?? null,
      densidad_sugerida  : entry.densidad_sugerida   ?? null,
      variacion_sugerida : entry.variacion_sugerida  ?? null,
      center_bias        : labOverride.center_bias        ?? morphology.center_bias,
      connection_style   : labOverride.connection_style   ?? morphology.connection_style,
      module_family      : labOverride.module_family      ?? morphology.module_family,
      composition_regime : labOverride.composition_regime ?? deriveRegime(entry),
      vertical_bias         : deriveVerticalBias(entry),
      compactness           : labOverride.compactness           ?? deriveCompactness(entry),
      symmetry              : labOverride.symmetry              ?? deriveSymmetry(entry),
      upper_hierarchy       : labOverride.upper_hierarchy       ?? deriveUpperHierarchy(entry),
      cranial_expansion     : labOverride.cranial_expansion     ?? deriveCranialExpansion(entry),
      central_action        : labOverride.central_action        ?? deriveCentralAction(entry),
      base_mass             : labOverride.base_mass             ?? deriveBaseMass(entry),
      symmetry_strength     : labOverride.symmetry_strength     ?? deriveSymmetryStrength(entry),
      ornament_distribution : labOverride.ornament_distribution ?? deriveOrnamentDistribution(entry),
      output_behavior       : deriveOutputBehavior(entry, semanticOps, morphologyProfile),
      exception             : labOverride.exception ?? null,
      formal_family         : deriveFormalFamily(entry),
      morphology3d          : corpusEntryToMorphology(entry),
    },

    metadata: {
      type             : 'corpus-entry-profile',  // distingue origen del perfil
      generatedFrom    : 'corpus-entry',
      morphologyProfile,          // 'jerarquico' | 'expansivo' | 'lateral'
      readyForFutureAI : true,
    },
  }
}

// ─── buildExternalProfile ─────────────────────────────────────────────────────
// Construye un perfil externo/sintético con la misma forma que derivedProfile.
// Hoy: usado para perfiles de prueba (dev-profiles).
// Mañana: usado por la capa IA para producir perfiles desde consultas/RAG.
//
// El único campo obligatorio es labSuggestion (lo que el lab consumirá).
// formalTraits es opcional: la IA lo llenará; los tests manuales pueden omitirlo.

export function buildExternalProfile(labSuggestion, opts = {}) {
  return {
    id            : opts.id ?? `external_${Date.now()}`,
    sourceEntryId : null,

    formalTraits: opts.formalTraits ?? {
      composicion      : null,
      simetria         : null,
      pesoVisual       : null,
      densidadVisual   : null,
      logicaFormal     : null,
      formasDominantes : [],
    },

    semantic_operations: opts.semanticOperations ?? {
      invested_presence        : 0.0,
      central_mediation        : 0.0,
      ceremonial_concentration : 0.0,
      rank_display             : 0.0,
      transformative_tension   : 0.0,
      dual_balance             : 0.0,
      protective_enclosure     : 0.0,
      offering_axis            : 0.0,
    },

    zone_profile: opts.zoneProfile ?? deriveZoneProfile(opts.semanticOperations ?? null),

    labSuggestion: {
      modo_lab_sugerido  : labSuggestion.modo_lab_sugerido  ?? null,
      paleta_sugerida    : labSuggestion.paleta_sugerida     ?? null,
      densidad_sugerida  : labSuggestion.densidad_sugerida   ?? null,
      variacion_sugerida : labSuggestion.variacion_sugerida  ?? null,
      center_bias        : labSuggestion.center_bias         ?? null,
      connection_style   : labSuggestion.connection_style    ?? null,
      module_family      : labSuggestion.module_family       ?? null,
      composition_regime : labSuggestion.composition_regime  ?? null,
      vertical_bias         : labSuggestion.vertical_bias         ?? null,
      compactness           : labSuggestion.compactness           ?? null,
      symmetry              : labSuggestion.symmetry              ?? null,
      upper_hierarchy       : labSuggestion.upper_hierarchy       ?? null,
      cranial_expansion     : labSuggestion.cranial_expansion     ?? null,
      central_action        : labSuggestion.central_action        ?? null,
      base_mass             : labSuggestion.base_mass             ?? null,
      symmetry_strength     : labSuggestion.symmetry_strength     ?? null,
      ornament_distribution : labSuggestion.ornament_distribution ?? null,
    },

    metadata: {
      type                : 'external-profile',
      generatedFrom       : opts.generatedFrom       ?? 'manual',
      label               : opts.label               ?? null,
      queryInterpretation : opts.queryInterpretation ?? null,
      retrieval           : opts.retrieval           ?? null,   // origen corpus o fallback
      synthesisTrace      : opts.synthesisTrace      ?? null,   // trazabilidad de síntesis híbrida
      readyForFutureAI    : true,
    },
  }
}

// ─── labActivationPayload ─────────────────────────────────────────────────────
// Contrato estable entre cualquier perfil (corpus o externo) y el laboratorio.
// Es exactamente profile.labSuggestion con la siguiente forma:
//
//   {
//     modo_lab_sugerido  : 'Retícula' | 'Radial' | 'Orgánico' | 'Espiral' | null,
//     paleta_sugerida    : 'Tierra' | 'Obsidiana' | 'Coral' | 'Jade'      | null,
//     densidad_sugerida  : number (1–12)   | null,
//     variacion_sugerida : number (0–100)  | null,
//     center_bias        : number          | null,
//     connection_style   : 'linear' | 'curved' | 'none'                   | null,
//     module_family      : 'rect' | 'circle'                              | null,
//     composition_regime : 'axial' | 'radial' | 'banded' | 'clustered'   | null,
//   }
//
// Hoy lo produce: translateEntry (vía buildDerivedProfile).
// Mañana también lo producirá: la capa IA (vía buildExternalProfile).
// En ambos casos se pasa a profileToLabParams → App.handleApplyTranslation → LabView.

// ─── Modulación semántica ─────────────────────────────────────────────────────
// Aplica las cuatro operaciones activas de semantic_operations como modulaciones
// aditivas sobre los parámetros del laboratorio ya derivados.
//
// OPERACIONES ACTIVAS:
//
//   invested_presence  → sube central_action, reduce variacion, sube compactness
//                        Efecto: núcleo dominante más cohesivo, menos deriva periférica
//
//   central_mediation  → sube center_bias, refuerza vertical_bias si ya es positivo,
//                        incrementa densidad ligeramente
//                        Efecto: eje central más marcado, concentración entre zonas
//
//   dual_balance       → sube symmetry_strength; si > 0.65 fuerza symmetry 'bilateral'
//                        Efecto: bilateralidad más estricta y especular
//
//   transformative_tension → sube variacion, reduce symmetry_strength
//                            Efecto: desviaciones locales y tensión interna controlada
//
// NOTA: invested_presence (reduce variacion) y transformative_tension (sube variacion)
//       son antagonistas deliberados — su tensión produce composiciones compactas/tentas.

const _c01  = v => Math.max(0, Math.min(1, v))
const _c1   = v => Math.max(-1, Math.min(1, v))

function applySemanticModulation(params, ops) {
  if (!ops) return params

  const ip = ops.invested_presence      ?? 0
  const cm = ops.central_mediation      ?? 0
  const db = ops.dual_balance           ?? 0
  const tt = ops.transformative_tension ?? 0

  // invested_presence — cohesión del núcleo dominante
  if (ip > 0.10) {
    params.central_action      = _c01((params.central_action  ?? 0)  + ip * 0.35)
    params.variacion_sugerida  = Math.round(Math.max(0,   (params.variacion_sugerida ?? 30) - ip * 15))
    params.compactness         = _c01((params.compactness     ?? 0)  + ip * 0.18)
  }

  // central_mediation — eje mediador entre zonas
  if (cm > 0.10) {
    params.center_bias         = Math.round(((params.center_bias ?? 1.0) + cm * 0.45) * 100) / 100
    if ((params.vertical_bias ?? 0) > 0.10)
      params.vertical_bias     = _c1((params.vertical_bias ?? 0) + cm * 0.15)
    params.densidad_sugerida   = Math.round(Math.min(12, (params.densidad_sugerida ?? 5) + cm * 1.5))
  }

  // dual_balance — bilateralidad y simetría efectiva
  if (db > 0.10) {
    params.symmetry_strength   = _c01((params.symmetry_strength ?? 0) + db * 0.55)
    if (db > 0.65) params.symmetry = 'bilateral'
  }

  // transformative_tension — desviaciones locales y tensión interna
  if (tt > 0.10) {
    params.variacion_sugerida  = Math.round(Math.min(100, (params.variacion_sugerida ?? 30) + tt * 18))
    params.symmetry_strength   = _c01((params.symmetry_strength ?? 0) - tt * 0.25)
  }

  return params
}

// ─── profile → labActivationPayload ──────────────────────────────────────────
// Funciona con cualquier tipo de perfil (corpus-entry-profile o external-profile).
// Las semantic_operations modulan el labSuggestion en este punto.
// zone_profile viaja como campo adicional para ser consumido por applyZonalStructure.
export function profileToLabParams(profile) {
  const params = applySemanticModulation({ ...profile.labSuggestion }, profile.semantic_operations)
  params.zone_profile = profile.zone_profile ?? null
  return params
}

// ─── Punto de entrada público (API sin cambios) ───────────────────────────────
export function translateEntry(entry) {
  return profileToLabParams(buildDerivedProfile(entry))
}

// ─── AI Gateway ───────────────────────────────────────────────────────────────
// Punto de entrada para respuestas de IA externas.
// Valida contra el contrato formal (ai-contract.js) y construye un
// externalProfile compatible con el laboratorio.
//
// CONTRATO: ver src/lib/ai-contract.js — fuente única de verdad.
//
// RETORNO:
//   { ok: true,  profile: ExternalProfile }
//   { ok: false, error: string, field: string | null }
//
// USO FUTURO EN CorpusBrowser (una línea de cambio):
//   antes:  const profile = interpretQuery(text)
//   después: const result  = processAIResponse(await callAI(text))
//            const profile = result.ok ? result.profile : interpretQuery(text)

import { validateAIContract } from './ai-contract.js'

export function processAIResponse(raw, opts = {}) {
  const validation = validateAIContract(raw)
  if (!validation.ok) return validation

  const p = raw.profile
  const r = raw.retrieval ?? {}
  const c = raw.context

  const labSuggestion = {
    modo_lab_sugerido  : p.modo_lab_sugerido,
    paleta_sugerida    : p.paleta_sugerida,
    densidad_sugerida  : Math.round(p.densidad_sugerida),
    variacion_sugerida : Math.round(p.variacion_sugerida),
    composition_regime : p.composition_regime,
    center_bias        : p.center_bias      ?? null,
    connection_style   : p.connection_style ?? null,
    module_family      : p.module_family    ?? null,
    vertical_bias         : p.vertical_bias         ?? null,
    compactness           : p.compactness           ?? null,
    symmetry              : p.symmetry              ?? null,
    upper_hierarchy       : p.upper_hierarchy       ?? null,
    cranial_expansion     : p.cranial_expansion     ?? null,
    central_action        : p.central_action        ?? null,
    base_mass             : p.base_mass             ?? null,
    symmetry_strength     : p.symmetry_strength     ?? null,
    ornament_distribution : p.ornament_distribution ?? null,
  }

  const formalTraits = p.source_trace
    ? {
        composicion      : p.source_trace.composicion      ?? null,
        simetria         : p.source_trace.simetria         ?? null,
        pesoVisual       : p.source_trace.pesoVisual       ?? null,
        densidadVisual   : p.source_trace.densidadVisual   ?? null,
        logicaFormal     : p.source_trace.logicaFormal     ?? null,
        formasDominantes : p.source_trace.formasDominantes ?? [],
      }
    : undefined

  const semanticOperations = raw.semantic_operations
    ? {
        invested_presence        : raw.semantic_operations.invested_presence        ?? 0.0,
        central_mediation        : raw.semantic_operations.central_mediation        ?? 0.0,
        ceremonial_concentration : raw.semantic_operations.ceremonial_concentration ?? 0.0,
        rank_display             : raw.semantic_operations.rank_display             ?? 0.0,
        transformative_tension   : raw.semantic_operations.transformative_tension   ?? 0.0,
        dual_balance             : raw.semantic_operations.dual_balance             ?? 0.0,
        protective_enclosure     : raw.semantic_operations.protective_enclosure     ?? 0.0,
        offering_axis            : raw.semantic_operations.offering_axis            ?? 0.0,
      }
    : undefined

  const zoneProfile = deriveZoneProfile(semanticOperations ?? null)

  const profile = buildExternalProfile(labSuggestion, {
    id               : opts.id ?? `ai_${Date.now()}`,
    label            : p.label ?? c.query ?? opts.label ?? null,
    generatedFrom    : 'ai-response',
    formalTraits,
    semanticOperations,
    zoneProfile,
    retrieval: {
      method           : 'ai-response',
      response_type    : c.response_type,
      source           : c.source            ?? null,
      generation_mode  : c.generation_mode   ?? null,
      retrieved_entries: r.retrieved_entries  ?? [],
      selected_entries : r.selected_entries   ?? [],
      selection_type   : r.selection_type     ?? null,
      reasoning        : r.reasoning          ?? null,
    },
  })

  return { ok: true, profile }
}

// ─── buildHybridProfile ───────────────────────────────────────────────────────
// Perfil híbrido a partir de dos entradas del corpus.
//
// REGLAS DE SÍNTESIS:
//   régimen, paleta, modo, conexiones, módulos → de entryA (la principal)
//   densidad, variación, center_bias           → promedio aritmético
//
// Produce un externalProfile con trazabilidad clara de ambas fuentes.

export function buildHybridProfile(entryA, entryB) {
  const a = buildDerivedProfile(entryA).labSuggestion
  const b = buildDerivedProfile(entryB).labSuggestion

  const labSuggestion = {
    modo_lab_sugerido  : a.modo_lab_sugerido,
    paleta_sugerida    : a.paleta_sugerida,
    densidad_sugerida  : Math.round((a.densidad_sugerida  + b.densidad_sugerida)  / 2),
    variacion_sugerida : Math.round((a.variacion_sugerida + b.variacion_sugerida) / 2),
    center_bias        : Math.round(((a.center_bias + b.center_bias) / 2) * 100) / 100,
    connection_style   : a.connection_style,
    module_family      : a.module_family,
    composition_regime : a.composition_regime,
    vertical_bias         : Math.round(((a.vertical_bias         ?? 0) + (b.vertical_bias         ?? 0)) / 2 * 100) / 100,
    compactness           : Math.round(((a.compactness           ?? 0) + (b.compactness           ?? 0)) / 2 * 100) / 100,
    symmetry              : a.symmetry ?? 'free',
    upper_hierarchy       : Math.round(((a.upper_hierarchy       ?? 0) + (b.upper_hierarchy       ?? 0)) / 2 * 100) / 100,
    cranial_expansion     : Math.round(((a.cranial_expansion     ?? 0) + (b.cranial_expansion     ?? 0)) / 2 * 100) / 100,
    central_action        : Math.round(((a.central_action        ?? 0) + (b.central_action        ?? 0)) / 2 * 100) / 100,
    base_mass             : Math.round(((a.base_mass             ?? 0) + (b.base_mass             ?? 0)) / 2 * 100) / 100,
    symmetry_strength     : Math.round(((a.symmetry_strength     ?? 0) + (b.symmetry_strength     ?? 0)) / 2 * 100) / 100,
    ornament_distribution : a.ornament_distribution ?? 'none',
  }

  return buildExternalProfile(labSuggestion, {
    id           : `hybrid_${entryA.id}_${entryB.id}`,
    generatedFrom: 'hybrid-synthesis',
    label        : `${entryA.id} × ${entryB.id}`,
    formalTraits : {
      composicion      : `síntesis ${entryA.id} × ${entryB.id}`,
      simetria         : null,
      pesoVisual       : null,
      densidadVisual   : null,
      logicaFormal     : `${a.composition_regime} / ${b.composition_regime}`,
      formasDominantes : [
        ...(entryA.formas_dominantes ?? []).slice(0, 2),
        ...(entryB.formas_dominantes ?? []).slice(0, 2),
      ],
    },
    retrieval: {
      method : 'hybrid-synthesis',
      sources: [entryA.id, entryB.id],
    },
    synthesisTrace: {
      entryA : entryA.id,
      entryB : entryB.id,
      // Parámetros que provienen de entryA por prioridad (sin promedio)
      byPriority: {
        modo_lab_sugerido  : { value: a.modo_lab_sugerido,  from: entryA.id },
        paleta_sugerida    : { value: a.paleta_sugerida,    from: entryA.id },
        composition_regime : { value: a.composition_regime, from: entryA.id },
        connection_style   : { value: a.connection_style,   from: entryA.id },
        module_family      : { value: a.module_family,      from: entryA.id },
      },
      // Parámetros resueltos por promedio aritmético entre A y B
      averaged: {
        densidad_sugerida  : { result: labSuggestion.densidad_sugerida,  a: a.densidad_sugerida,  b: b.densidad_sugerida  },
        variacion_sugerida : { result: labSuggestion.variacion_sugerida, a: a.variacion_sugerida, b: b.variacion_sugerida },
        center_bias        : { result: labSuggestion.center_bias,        a: a.center_bias,        b: b.center_bias        },
      },
    },
  })
}
