// ─── Intérprete local de consultas ───────────────────────────────────────────
// Capa de simulación del futuro flujo IA -> perfil -> laboratorio.
//
// FLUJO (dos etapas):
//   1. retrieveFromCorpus — scoring semántico jerarquizado sobre corpus real.
//      Si score >= THRESHOLD Y ancla coherente → buildDerivedProfile(entrada real)
//   2. Fallback sintético — si no hay match útil o el ancla no tiene cobertura.
//
// JERARQUÍA DE TÉRMINOS (v3):
//   A. ANCLAS ESTRUCTURALES (3.0×): axial, radial, espiral, cluster, lateral, banded…
//      → determinan el régimen de composición; mandan sobre todo lo demás
//      → si el ancla no tiene ningún match en corpus → forzar fallback sintético
//   B. MODULADORES FORMALES (1.5×): periférico, compacto, disperso, superior…
//      → ajustan dentro del régimen sin desplazarlo
//   C. MODULADORES PLÁSTICOS (0.5×): claro, oscuro, tierra, jade, densidad…
//      → modulan el resultado, no lo determinan
// ─────────────────────────────────────────────────────────────────────────────

import { buildExternalProfile, buildDerivedProfile } from './corpus-translate.js'
import { tokenize, fieldText }                        from './corpus-search.js'
import entries                                        from '../../corpus/entries.json'

// ─── Normalización ────────────────────────────────────────────────────────────
function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ─── Stopwords ────────────────────────────────────────────────────────────────
const STOPWORDS = new Set([
  'con', 'los', 'las', 'del', 'que', 'por', 'una', 'uno', 'sus', 'les',
  'sin', 'mas', 'son', 'fue', 'hay', 'eso', 'ese', 'esa', 'muy', 'pero',
  'para', 'como', 'este', 'esta', 'esto', 'cual', 'cuando', 'donde',
  'entre', 'desde', 'hasta', 'sobre', 'bajo', 'ante',
])

function cleanTokens(tokens) {
  return tokens.filter(t => !STOPWORDS.has(t))
}

// ─── Jerarquía semántica ──────────────────────────────────────────────────────

// Nivel A: anclas estructurales — determinan el régimen de composición.
// corpusTokens: vocabulario que debería aparecer en campos primarios del corpus
// si la entrada es coherente con este régimen.
const STRUCTURAL_ANCHORS = [
  {
    stems      : ['axial'],
    regime     : 'axial',
    corpusTokens: ['axial', 'frontalidad', 'frontal'],
  },
  {
    stems      : ['radial', 'orbital'],
    regime     : 'radial',
    corpusTokens: ['radial', 'circular', 'disco', 'anillo'],
  },
  {
    stems      : ['espiral', 'espira'],
    regime     : 'espiral',              // → fallback produce modo 'Espiral' + regime 'radial'
    corpusTokens: ['espiral', 'espira', 'helicoidal'],
  },
  {
    stems      : ['cluster', 'clustered', 'organic'],
    regime     : 'clustered',
    corpusTokens: ['organico', 'asimetric', 'lateral', 'dispers'],
  },
  {
    stems      : ['lateral'],
    regime     : 'lateral',
    corpusTokens: ['lateral', 'lateralizada', 'lateralidad', 'asimetric'],
  },
  {
    stems      : ['banded', 'estrato', 'banda', 'franja'],
    regime     : 'banded',
    corpusTokens: ['banda', 'estrato', 'horizontal', 'franja'],
  },
  {
    stems      : ['frontal'],
    regime     : 'axial',
    corpusTokens: ['frontal', 'frontalidad', 'axial'],
  },
]

// Nivel B: moduladores formales — ajustan dentro del régimen.
const FORMAL_MOD_STEMS = [
  'periferic', 'central', 'superior', 'compact', 'dispers',
  'jerarqui', 'simetric', 'asimetric', 'vertical', 'diagonal', 'expansiv',
]

// Nivel C: moduladores plásticos — color, densidad, variación.
const PLASTIC_MOD_STEMS = [
  'claro', 'oscur', 'tierra', 'jade', 'coral', 'obsidian',
  'dens', 'varia', 'baja', 'alta',
]

// Multiplicadores de contribución al score por nivel
const TIER_MULT = { A: 3.0, B: 1.5, C: 0.5, _: 1.0 }

// Devuelve 'A' | 'B' | 'C' | '_' para un token de consulta.
function classifyTokenTier(token) {
  for (const anchor of STRUCTURAL_ANCHORS) {
    if (anchor.stems.some(s => s.length >= 4 && (token.startsWith(s) || s.startsWith(token)))) {
      return 'A'
    }
  }
  if (FORMAL_MOD_STEMS.some(s  => s.length >= 4 && (token.startsWith(s)  || s.startsWith(token))))  return 'B'
  if (PLASTIC_MOD_STEMS.some(s => s.length >= 4 && (token.startsWith(s)  || s.startsWith(token)))) return 'C'
  return '_'
}

// Clasifica todos los tokens y devuelve el desglose por nivel.
function classifyAllTokens(tokens) {
  const tiers = { A: [], B: [], C: [], other: [] }
  for (const t of tokens) {
    const tier = classifyTokenTier(t)
    if (tier === '_') tiers.other.push(t)
    else tiers[tier].push(t)
  }
  return tiers
}

// Devuelve el primer ancla estructural detectada en los tokens, o null.
function detectAnchor(tokens) {
  for (const token of tokens) {
    for (const anchor of STRUCTURAL_ANCHORS) {
      if (anchor.stems.some(s => s.length >= 4 && (token.startsWith(s) || s.startsWith(token)))) {
        return { ...anchor, matchedToken: token }
      }
    }
  }
  return null
}

// ─── Expansión semántica ──────────────────────────────────────────────────────
const SYNONYM_EXPANSIONS = {
  // Radial / orbital / circular
  'orbital'    : ['radial', 'anillo', 'circular', 'disco'],
  'radial'     : ['orbital', 'anillo', 'circular', 'disco'],
  'circular'   : ['anillo', 'disco', 'radial', 'orbital'],
  'anillo'     : ['circular', 'disco', 'radial', 'orbital'],

  // Periférico / expansivo
  'periferic'  : ['expansion', 'borde', 'apendice', 'adicion', 'periferica'],
  'expansiv'   : ['expansion', 'periferic', 'borde', 'lateral'],

  // Axial / frontal / vertical
  'axial'      : ['frontal', 'frontalidad', 'vertical', 'jerarqui'],
  'frontal'    : ['axial', 'frontalidad'],
  'vertical'   : ['axial', 'jerarqui', 'superior'],

  // Lateral / asimétrico / disperso
  'lateral'    : ['lateralizada', 'lateralidad', 'asimetric', 'diagonal'],
  'dispers'    : ['asimetric', 'baja', 'organico', 'lateral'],
  'asimetric'  : ['lateral', 'baja', 'diagonal'],
  'diagonal'   : ['lateral', 'asimetric', 'organico'],

  // Compacto / denso
  'compact'    : ['concentrad', 'condensad', 'denso'],
  'denso'      : ['alta', 'compacto', 'concentrad', 'densidad'],
  'dens'       : ['alta', 'compacto', 'concentrad', 'densidad'],

  // Jerarquía / cabeza / superior
  'jerarqui'   : ['superior', 'vertical', 'cefalic', 'axial'],
  'superior'   : ['jerarqui', 'cefalic', 'tocado'],
  'cefalic'    : ['jerarqui', 'superior', 'tocado'],

  // Orgánico / fluido / curvo
  'organico'   : ['curv', 'diagonal', 'fluid', 'continuo'],
  'organic'    : ['curv', 'diagonal', 'fluid'],
  'fluid'      : ['organico', 'curv', 'diagonal'],

  // Cluster / nodos / polos
  'cluster'    : ['organico', 'dispers', 'lateral'],
  'nodo'       : ['nucleo', 'cluster', 'organico'],

  // Modular / repetido
  'modular'    : ['modulo', 'repetid'],
  'modulo'     : ['modular', 'repetid'],

  // Paletas informales
  'oscuro'     : ['obsidiana'],
  'oscur'      : ['obsidiana'],
  'claro'      : ['tierra', 'coral'],
  'verde'      : ['jade'],
  'rojo'       : ['coral'],
}

function expandQueryTokens(originalTokens) {
  const origSet  = new Set(originalTokens)
  const synonyms = new Set()
  for (const token of originalTokens) {
    for (const [key, expansions] of Object.entries(SYNONYM_EXPANSIONS)) {
      if (key.length >= 4 && (token.startsWith(key) || key.startsWith(token))) {
        for (const exp of expansions) {
          if (!origSet.has(exp)) synonyms.add(exp)
        }
      }
    }
  }
  return [...synonyms]
}

// ─── Pesos de campos para retrieval ──────────────────────────────────────────
const RETRIEVAL_WEIGHTS = {
  logica_formal     : 5,
  composicion       : 4,
  tags              : 3,
  texto_retrieval   : 3,
  simetria          : 2,
  densidad_visual   : 2,
  formas_dominantes : 2,
  descripcion       : 2,
  peso_visual       : 2,
  notas_traduccion  : 1,
  motivos           : 1,
  modo_lab_sugerido : 1,
  paleta_sugerida   : 1,
}

const RETRIEVAL_THRESHOLD = 5

// ─── Puntuación de entrada (con multiplicadores de nivel) ────────────────────
// Tokens originales reciben TIER_MULT[tier] × peso_campo.
// Tokens expandidos (sinónimos) reciben 0.5 × peso_campo (sin amplificación de tier).

function scoreEntry(entry, origTokens, synTokens) {
  let total = 0
  const matchedFields = []
  const matchedTerms  = new Set()

  for (const [field, weight] of Object.entries(RETRIEVAL_WEIGHTS)) {
    const ft = tokenize(fieldText(entry, field))
    if (ft.length === 0) continue

    let fieldScore = 0
    for (const qt of origTokens) {
      if (ft.some(t => t.includes(qt) || qt.includes(t))) {
        fieldScore += weight * TIER_MULT[classifyTokenTier(qt)]
        matchedTerms.add(qt)
      }
    }
    for (const qt of synTokens) {
      if (ft.some(t => t.includes(qt) || qt.includes(t))) {
        fieldScore += weight * 0.5
        matchedTerms.add(`≈${qt}`)
      }
    }

    if (fieldScore > 0) {
      total += fieldScore
      matchedFields.push(field)
    }
  }

  return { score: Math.round(total * 10) / 10, matchedFields, matchedTerms: [...matchedTerms] }
}

// ─── Coherencia con el ancla ──────────────────────────────────────────────────
// Cuántos de los corpusTokens del ancla aparecen en los campos primarios de la entrada.
// 0 = la entrada no tiene vocabulario compatible con el régimen del ancla.

function anchorCoherenceScore(entry, anchor) {
  if (!anchor) return Infinity  // sin ancla → sin restricción

  const primaryText = [
    ...tokenize(fieldText(entry, 'logica_formal')),
    ...tokenize(fieldText(entry, 'composicion')),
    ...tokenize(fieldText(entry, 'tags')),
    ...tokenize(fieldText(entry, 'formas_dominantes')),
  ]

  return anchor.corpusTokens.filter(ct =>
    primaryText.some(ft => ft.includes(ct) || ct.includes(ft))
  ).length
}

// ─── Score de coherencia primaria (desempate secundario) ─────────────────────
function primaryCoherence(entry, origTokens, synTokens) {
  let s = 0
  for (const field of ['logica_formal', 'composicion', 'tags']) {
    const w  = RETRIEVAL_WEIGHTS[field]
    const ft = tokenize(fieldText(entry, field))
    const oh = origTokens.filter(qt => ft.some(t => t.includes(qt) || qt.includes(t)))
    const sh = synTokens.filter( qt => ft.some(t => t.includes(qt) || qt.includes(t)))
    s += oh.length * w + sh.length * w * 0.5
  }
  return s
}

// ─── Recuperación del corpus ──────────────────────────────────────────────────
// Recibe los tokens pre-computados para no duplicar trabajo.

function retrieveFromCorpus(rawTokens, synTokens, anchor) {
  if (rawTokens.length === 0) return null

  const results = entries
    .map(e => {
      const { score, matchedFields, matchedTerms } = scoreEntry(e, rawTokens, synTokens)
      const coherence    = primaryCoherence(e, rawTokens, synTokens)
      const anchorScore  = anchorCoherenceScore(e, anchor)
      return { entry: e, score, coherence, anchorScore, matchedFields, matchedTerms }
    })
    .filter(r => r.score >= RETRIEVAL_THRESHOLD)
    // 1. Primero: entradas que respetan el ancla (anchorScore desc)
    // 2. Segundo: mayor puntuación total
    // 3. Tercero: mayor coherencia primaria
    .sort((a, b) =>
      b.anchorScore - a.anchorScore ||
      b.score       - a.score       ||
      b.coherence   - a.coherence
    )

  // Si hay ancla pero ninguna entrada la satisface → forzar fallback sintético.
  if (anchor && results.length > 0 && results[0].anchorScore === 0) return null
  if (!results[0]) return null

  // Devolver el match principal + hasta 3 candidatas para la UI
  return {
    ...results[0],
    candidates: results.slice(0, 3).map(r => ({
      entryId      : r.entry.id,
      tipologia    : r.entry.tipologia,
      score        : r.score,
      anchorScore  : r.anchorScore === Infinity ? null : r.anchorScore,
      matchedTerms : r.matchedTerms,
    })),
  }
}

// ─── Diccionarios para fallback sintético ─────────────────────────────────────

const REGIME_MAP = [
  { keys: ['axial', 'frontal', 'vertical', 'espina', 'columna', 'simetrico', 'tension', 'jerarquia', 'axialidad'], value: 'axial' },
  // espiral/espira → composition_regime 'radial' (espiral es variante radial)
  // pero modo_lab quedará en 'Espiral' vía MODO_MAP
  { keys: ['radial', 'orbital', 'espiral', 'espira', 'anillos', 'expansion', 'centrifugo', 'periferico', 'periferica', 'circular'], value: 'radial' },
  { keys: ['bandas', 'estratos', 'estrato', 'franjas', 'horizontal', 'segmentado', 'capas', 'banded', 'nivel', 'niveles'],          value: 'banded' },
  { keys: ['cluster', 'nucleos', 'disperso', 'dispersa', 'grupos', 'islas', 'nodos', 'fragmentado', 'polo', 'polos', 'separado'],   value: 'clustered' },
]

const PALETA_MAP = [
  { keys: ['tierra', 'ocre', 'terracota', 'calido', 'calida', 'marron', 'arcilla', 'dorado', 'arena'],        value: 'Tierra' },
  { keys: ['obsidiana', 'oscuro', 'oscura', 'negro', 'noche', 'frio', 'fria', 'sombrio', 'morado', 'tenue'], value: 'Obsidiana' },
  { keys: ['coral', 'rojo', 'rojizo', 'caliente', 'vibrante', 'naranja'],                                     value: 'Coral' },
  { keys: ['jade', 'verde', 'vegetal', 'fresco', 'fresca', 'natural'],                                        value: 'Jade' },
]

const MODO_MAP = [
  { keys: ['reticula', 'cuadricula', 'modulos', 'rejilla', 'grilla'],                    value: 'Retícula' },
  { keys: ['radial', 'anillos', 'orbital'],                                               value: 'Radial' },
  { keys: ['organico', 'organica', 'red organica', 'red de conexiones', 'malla'],        value: 'Orgánico' },
  { keys: ['espiral', 'espira', 'fibonacci', 'caracol', 'helice'],                       value: 'Espiral' },
]

function matchFirst(text, map) {
  for (const { keys, value } of map) {
    if (keys.some(k => text.includes(norm(k)))) return value
  }
  return null
}

function deriveDensidad(t) {
  if (/muy densa|muy denso|maxima densidad|altisima|saturado/.test(t))    return 11
  if (/densa|denso|alta densidad|compacto|compacta|cargado|lleno/.test(t)) return 9
  if (/baja densidad|disperso|abierto|abierta|escasa|minima/.test(t))     return 3
  return 7
}

function deriveVariacion(t) {
  if (/muy alta variacion|libre|fluida|fluido|sin control|caos/.test(t))                         return 80
  if (/alta variacion|variable|dinamica|dinamico|irregular/.test(t))                              return 62
  if (/baja variacion|poca variacion|controlado|regular|fijo|rigido|compacto|compacta/.test(t)) return 14
  if (/sin variacion|estatico|exacto|uniforme/.test(t))                                           return 4
  return 35
}

function deriveCenterBias(t) {
  if (/jerarquia superior|peso superior|superior.central|concentrado arriba/.test(t)) return 2.2
  if (/jerarquia central|peso central|focal|nucleo|concentrado/.test(t))              return 1.8
  if (/jerarquia/.test(t))                                                             return 1.8
  if (/periferico|periferica|expansivo|exterior|borde|vacio/.test(t))                 return 0.45
  if (/lateral|asimetrico/.test(t))                                                   return 0.6
  return null
}

function defaultBiasForRegime(regime) {
  if (regime === 'clustered') return 0.5
  if (regime === 'banded')    return 1.1
  if (regime === 'radial')    return 1.4
  return 1.8
}

function deriveConnectionStyle(t, regime) {
  if (/sin conexion|aislado|sin linea|desconectado/.test(t)) return 'none'
  if (/curva|curvo|fluido|ondulante|suave/.test(t))          return 'curved'
  if (regime === 'clustered')                                 return 'none'
  return 'linear'
}

function deriveModuleFamily(t, regime) {
  if (/circular|circulos|discos|arcos|anillos|esfera/.test(t)) return 'circle'
  if (regime === 'radial')                                       return 'circle'
  return 'rect'
}

function deriveModoFromRegime(regime) {
  if (regime === 'radial')    return 'Radial'
  if (regime === 'clustered') return 'Orgánico'
  if (regime === 'banded')    return 'Retícula'
  return 'Retícula'
}

function derivePesoVisual(bias) {
  if (bias >= 2.0) return 'superior-central'
  if (bias >= 1.5) return 'centro-superior'
  if (bias < 0.7)  return 'periférico'
  return 'central'
}

// ─── findCandidates ───────────────────────────────────────────────────────────
// Devuelve las N entradas del corpus más cercanas a un texto libre.
// A diferencia de retrieveFromCorpus, NO aplica forzado de fallback por ancla:
// sirve para cualquier perfil (externo, sintético o de dev) que quiera candidatas.

export function findCandidates(rawText, n = 3) {
  const rawTokens = cleanTokens(tokenize(rawText))
  if (rawTokens.length === 0) return []
  const synTokens = expandQueryTokens(rawTokens)

  return entries
    .map(e => {
      const { score, matchedTerms } = scoreEntry(e, rawTokens, synTokens)
      return { entryId: e.id, tipologia: e.tipologia, score, anchorScore: null, matchedTerms }
    })
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
}

// ─── Punto de entrada principal ───────────────────────────────────────────────
export function interpretQuery(rawText) {
  const t = norm(rawText)

  // Computar tokens y jerarquía una sola vez
  const rawTokens  = cleanTokens(tokenize(rawText))
  const synTokens  = expandQueryTokens(rawTokens)
  const anchor     = detectAnchor(rawTokens)
  const tokenTiers = classifyAllTokens(rawTokens)

  // ── Etapa 1: recuperación del corpus ────────────────────────────────────────
  const retrieved = retrieveFromCorpus(rawTokens, synTokens, anchor)

  if (retrieved) {
    const base = buildDerivedProfile(retrieved.entry)
    return {
      ...base,
      metadata: {
        ...base.metadata,
        retrieval: {
          method        : 'corpus-retrieval',
          entryId       : retrieved.entry.id,
          tipologia     : retrieved.entry.tipologia,
          score         : retrieved.score,
          matchedFields : retrieved.matchedFields,
          matchedTerms  : retrieved.matchedTerms,
          candidates    : retrieved.candidates,
          anchor        : anchor ? { regime: anchor.regime, term: anchor.matchedToken } : null,
          tokenTiers,
          threshold     : RETRIEVAL_THRESHOLD,
        },
      },
    }
  }

  // ── Etapa 2: fallback sintético ──────────────────────────────────────────────
  const regime      = matchFirst(t, REGIME_MAP) ?? 'axial'
  const paleta      = matchFirst(t, PALETA_MAP) ?? 'Tierra'
  const modoMatched = matchFirst(t, MODO_MAP)
  const modo        = modoMatched ?? deriveModoFromRegime(regime)
  const rawBias     = deriveCenterBias(t)
  const bias        = rawBias ?? defaultBiasForRegime(regime)

  const labSuggestion = {
    modo_lab_sugerido  : modo,
    paleta_sugerida    : paleta,
    densidad_sugerida  : deriveDensidad(t),
    variacion_sugerida : deriveVariacion(t),
    center_bias        : bias,
    connection_style   : deriveConnectionStyle(t, regime),
    module_family      : deriveModuleFamily(t, regime),
    composition_regime : regime,
  }

  const queryInterpretation = {
    regimeSource : matchFirst(t, REGIME_MAP) ? 'keyword' : 'default-axial',
    paletaSource : matchFirst(t, PALETA_MAP) ? 'keyword' : 'default-Tierra',
    modoSource   : modoMatched               ? 'keyword' : `regime-fallback(${regime})`,
    biasSource   : rawBias !== null          ? 'keyword' : `regime-default(${regime}→${bias})`,
  }

  return buildExternalProfile(labSuggestion, {
    id                  : `query_${Date.now()}`,
    label               : rawText.trim().slice(0, 48),
    generatedFrom       : 'local-query-interpreter',
    queryInterpretation,
    retrieval: {
      method     : 'synthetic-fallback',
      reason     : anchor
        ? `ancla "${anchor.matchedToken}" (${anchor.regime}) sin cobertura en corpus`
        : 'no corpus match above threshold',
      anchor     : anchor ? { regime: anchor.regime, term: anchor.matchedToken } : null,
      tokenTiers,
    },
    formalTraits: {
      composicion      : rawText.trim(),
      simetria         : null,
      pesoVisual       : derivePesoVisual(bias),
      densidadVisual   : null,
      logicaFormal     : regime,
      formasDominantes : [],
    },
  })
}
