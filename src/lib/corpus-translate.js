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
  'jc_010': 'banded',
  // jc_011–020: entradas donde logica_formal no deriva el régimen correcto
  'jc_011': 'radial',    // sello espiral → expansión centrífuga
  'jc_012': 'radial',    // máscara con corona irradiante
  'jc_013': 'radial',    // vasija globular concéntrica
  'jc_017': 'banded',    // vasija efigie bipartita → dos estratos
  'jc_018': 'radial',    // tocado helicoidal → expansión rotacional
  'jc_020': 'radial',    // ornamentación perimetral irradiante
}

function deriveRegime(entry) {
  if (REGIME_OVERRIDES[entry.id]) return REGIME_OVERRIDES[entry.id]
  const logica = (entry.logica_formal ?? '').toLowerCase()
  if (logica === 'axial')    return 'axial'
  if (logica === 'organico') return 'clustered'
  if (logica === 'modular')  return 'banded'
  return 'axial'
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

    labSuggestion: {
      modo_lab_sugerido  : entry.modo_lab_sugerido  ?? null,
      paleta_sugerida    : entry.paleta_sugerida     ?? null,
      densidad_sugerida  : entry.densidad_sugerida   ?? null,
      variacion_sugerida : entry.variacion_sugerida  ?? null,
      center_bias        : morphology.center_bias,
      connection_style   : morphology.connection_style,
      module_family      : morphology.module_family,
      composition_regime : deriveRegime(entry),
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

    labSuggestion: {
      modo_lab_sugerido  : labSuggestion.modo_lab_sugerido  ?? null,
      paleta_sugerida    : labSuggestion.paleta_sugerida     ?? null,
      densidad_sugerida  : labSuggestion.densidad_sugerida   ?? null,
      variacion_sugerida : labSuggestion.variacion_sugerida  ?? null,
      center_bias        : labSuggestion.center_bias         ?? null,
      connection_style   : labSuggestion.connection_style    ?? null,
      module_family      : labSuggestion.module_family       ?? null,
      composition_regime : labSuggestion.composition_regime  ?? null,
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

// ─── profile → labActivationPayload ──────────────────────────────────────────
// Funciona con cualquier tipo de perfil (corpus-entry-profile o external-profile).
export function profileToLabParams(profile) {
  return { ...profile.labSuggestion }
}

// ─── Punto de entrada público (API sin cambios) ───────────────────────────────
export function translateEntry(entry) {
  return profileToLabParams(buildDerivedProfile(entry))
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
