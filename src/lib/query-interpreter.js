// ─── Intérprete local de consultas ───────────────────────────────────────────
// Capa de simulación del futuro flujo IA -> perfil -> laboratorio.
//
// FLUJO (dos etapas):
//   1. retrieveFromCorpus(query)  — scoring semántico sobre corpus real.
//      Si score >= THRESHOLD → buildDerivedProfile(entrada real)
//   2. Fallback sintético — si no hay match útil, construye perfil desde keywords.
//
// MEJORAS DE RETRIEVAL (v2):
//   - Filtro de stopwords: tokens comunes del español se excluyen del scoring
//   - Expansión semántica: tokens de consulta informal se mapean a vocabulario
//     del corpus. Los tokens expandidos puntúan al 0.5× del peso del campo.
//   - Pesos ajustados: logica_formal y composicion dominan; se añaden
//     densidad_visual y notas_traduccion; se rebajan campos superficiales.
//   - Tiebreaking por coherencia primaria (logica_formal + composicion + tags).
//   - matchedTerms: los tokens exactos que produjeron el match, para trazabilidad.
// ─────────────────────────────────────────────────────────────────────────────

import { buildExternalProfile, buildDerivedProfile } from './corpus-translate.js'
import { tokenize, fieldText }                        from './corpus-search.js'
import entries                                        from '../../corpus/entries.json'

// ─── Normalización ────────────────────────────────────────────────────────────
function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ─── Stopwords ────────────────────────────────────────────────────────────────
// Palabras vacías del español que no aportan señal al retrieval.
// Se filtran SOLO en el intérprete (no en corpus-search, que tiene otro uso).
const STOPWORDS = new Set([
  'con', 'los', 'las', 'del', 'que', 'por', 'una', 'uno', 'sus', 'les',
  'sin', 'mas', 'son', 'fue', 'hay', 'eso', 'ese', 'esa', 'muy', 'pero',
  'para', 'como', 'este', 'esta', 'esto', 'cual', 'cuando', 'donde',
  'entre', 'desde', 'hasta', 'sobre', 'bajo', 'ante',
])

function cleanTokens(tokens) {
  return tokens.filter(t => !STOPWORDS.has(t))
}

// ─── Expansión semántica ──────────────────────────────────────────────────────
// Mapa de equivalencias: token de consulta informal → vocabulario del corpus.
// Claves y valores: sin acento, minúscula (como produce tokenize).
// Regla de match: token.startsWith(key) || key.startsWith(token) para stems.
// Peso de tokens expandidos: 0.5× el peso del campo (distinción directa/sinónimo).

const SYNONYM_EXPANSIONS = {
  // Radial / orbital / circular
  'orbital'    : ['radial', 'anillo', 'circular', 'disco'],
  'radial'     : ['orbital', 'anillo', 'circular', 'disco'],
  'circular'   : ['anillo', 'disco', 'radial', 'orbital'],
  'anillo'     : ['circular', 'disco', 'radial', 'orbital'],

  // Periférico / expansivo
  'periferic'  : ['expansion', 'borde', 'apendice', 'adicion'],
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

// Devuelve tokens de expansión que NO estaban ya en los tokens originales.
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
// Distintos a los del browser (corpus-search.js), optimizados para intención
// formal: logica_formal y composicion dominan; campos superficiales reducidos.

const RETRIEVAL_WEIGHTS = {
  logica_formal     : 5,   // clasificador primario de estructura
  composicion       : 4,   // descripción formal más rica
  tags              : 3,   // vocabulario semántico denso
  texto_retrieval   : 3,   // prosa de retrieval — más rica que descripcion
  simetria          : 2,   // señal estructural directa
  densidad_visual   : 2,   // mapea bien a "denso/disperso"
  formas_dominantes : 2,
  descripcion       : 2,
  peso_visual       : 2,
  notas_traduccion  : 1,
  motivos           : 1,
  modo_lab_sugerido : 1,   // demasiado superficial para retrieval semántico
  paleta_sugerida   : 1,
}

// Umbral mínimo para considerar un match útil del corpus.
const RETRIEVAL_THRESHOLD = 5

// ─── Puntuación de entrada ────────────────────────────────────────────────────
// origTokens: tokens directos de la consulta (tras stopwords)
// synTokens:  tokens expandidos (valen 0.5× para distinguir directo/sinónimo)

function scoreEntry(entry, origTokens, synTokens) {
  let total      = 0
  const matchedFields = []
  const matchedTerms  = new Set()

  for (const [field, weight] of Object.entries(RETRIEVAL_WEIGHTS)) {
    const ft = tokenize(fieldText(entry, field))
    if (ft.length === 0) continue

    const origHits = origTokens.filter(qt => ft.some(t => t.includes(qt) || qt.includes(t)))
    const synHits  = synTokens.filter( qt => ft.some(t => t.includes(qt) || qt.includes(t)))

    const fieldScore = origHits.length * weight + synHits.length * weight * 0.5

    if (fieldScore > 0) {
      total += fieldScore
      matchedFields.push(field)
      origHits.forEach(t => matchedTerms.add(t))
      synHits.forEach(t  => matchedTerms.add(`≈${t}`))
    }
  }

  return { score: Math.round(total * 10) / 10, matchedFields, matchedTerms: [...matchedTerms] }
}

// ─── Score de coherencia primaria (para desempate) ───────────────────────────
// Suma de puntos en los tres campos más relevantes estructuralmente.
const PRIMARY_FIELDS = ['logica_formal', 'composicion', 'tags']

function primaryCoherence(entry, origTokens, synTokens) {
  let s = 0
  for (const field of PRIMARY_FIELDS) {
    const w  = RETRIEVAL_WEIGHTS[field]
    const ft = tokenize(fieldText(entry, field))
    const oh = origTokens.filter(qt => ft.some(t => t.includes(qt) || qt.includes(t)))
    const sh = synTokens.filter( qt => ft.some(t => t.includes(qt) || qt.includes(t)))
    s += oh.length * w + sh.length * w * 0.5
  }
  return s
}

// ─── Recuperación del corpus ──────────────────────────────────────────────────
function retrieveFromCorpus(rawText) {
  const rawTokens  = cleanTokens(tokenize(rawText))
  if (rawTokens.length === 0) return null

  const synTokens = expandQueryTokens(rawTokens)

  const results = entries
    .map(e => {
      const { score, matchedFields, matchedTerms } = scoreEntry(e, rawTokens, synTokens)
      const coherence = primaryCoherence(e, rawTokens, synTokens)
      return { entry: e, score, coherence, matchedFields, matchedTerms }
    })
    .filter(r => r.score >= RETRIEVAL_THRESHOLD)
    .sort((a, b) => b.score - a.score || b.coherence - a.coherence)

  return results[0] ?? null
}

// ─── Diccionarios para fallback sintético ─────────────────────────────────────

const REGIME_MAP = [
  { keys: ['axial', 'frontal', 'vertical', 'espina', 'columna', 'simetrico', 'simetria alta', 'tension', 'jerarquia', 'axialidad'], value: 'axial' },
  { keys: ['radial', 'orbital', 'anillos', 'expansion', 'centrifugo', 'periferico', 'periferica', 'orbitando', 'circular'],         value: 'radial' },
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
  { keys: ['reticula', 'cuadricula', 'modulos', 'rejilla', 'grilla'],             value: 'Retícula' },
  { keys: ['radial', 'anillos', 'orbital'],                                        value: 'Radial' },
  { keys: ['organico', 'organica', 'red organica', 'red de conexiones', 'malla'], value: 'Orgánico' },
  { keys: ['espiral', 'fibonacci', 'caracol', 'helice'],                           value: 'Espiral' },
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
  if (/muy alta variacion|libre|fluida|fluido|sin control|caos/.test(t))              return 80
  if (/alta variacion|variable|dinamica|dinamico|irregular/.test(t))                   return 62
  if (/baja variacion|poca variacion|controlado|regular|fijo|rigido|compacto|compacta/.test(t)) return 14
  if (/sin variacion|estatico|exacto|uniforme/.test(t))                                return 4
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

// ─── Punto de entrada principal ───────────────────────────────────────────────
export function interpretQuery(rawText) {
  const t = norm(rawText)

  // ── Etapa 1: recuperación del corpus ────────────────────────────────────────
  const retrieved = retrieveFromCorpus(rawText)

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
          threshold     : RETRIEVAL_THRESHOLD,
        },
      },
    }
  }

  // ── Etapa 2: fallback sintético (sin match en corpus) ────────────────────────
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
    retrieval           : { method: 'synthetic-fallback', reason: 'no corpus match above threshold' },
    formalTraits        : {
      composicion      : rawText.trim(),
      simetria         : null,
      pesoVisual       : derivePesoVisual(bias),
      densidadVisual   : null,
      logicaFormal     : regime,
      formasDominantes : [],
    },
  })
}
