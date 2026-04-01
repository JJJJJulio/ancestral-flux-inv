// ─── Intérprete local de consultas ───────────────────────────────────────────
// Capa de simulación del futuro flujo IA -> perfil -> laboratorio.
//
// FLUJO ACTUAL (dos etapas):
//   1. retrieveFromCorpus(query)  — intenta recuperar la entrada más cercana
//      del corpus usando scoring local sobre campos reales.
//      Si hay match (score >= THRESHOLD) → buildDerivedProfile(entry)
//
//   2. Fallback sintético         — si no hay match útil, construye un
//      externalProfile desde keywords y reglas locales.
//
// FUTURO: la etapa 1 se reemplaza con RAG real (embeddings + Claude API).
// La firma de salida NO cambia: siempre devuelve un profile con labSuggestion.
// ─────────────────────────────────────────────────────────────────────────────

import { buildExternalProfile, buildDerivedProfile } from './corpus-translate.js'
import { tokenize, fieldText }                        from './corpus-search.js'
import entries                                        from '../../corpus/entries.json'

// ─── Normalización ────────────────────────────────────────────────────────────
function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ─── Recuperación local del corpus ───────────────────────────────────────────
// Pesos ajustados para recuperación semántica (distintos a los del browser).
// logica_formal y composicion tienen más peso aquí porque la consulta suele
// expresar intención formal, no nombres de piezas.

const RETRIEVAL_WEIGHTS = {
  logica_formal     : 4,
  composicion       : 3,
  tags              : 3,
  texto_retrieval   : 2,
  formas_dominantes : 2,
  peso_visual       : 2,
  modo_lab_sugerido : 2,
  paleta_sugerida   : 2,
  motivos           : 1,
  simetria          : 1,
  descripcion       : 1,
}

// Umbral mínimo para considerar un match útil del corpus.
// Score < THRESHOLD → se usa el fallback sintético.
const RETRIEVAL_THRESHOLD = 5

function scoreEntry(entry, queryTokens) {
  let total = 0
  const matched = []
  for (const [field, weight] of Object.entries(RETRIEVAL_WEIGHTS)) {
    const fieldTokens = tokenize(fieldText(entry, field))
    const hits = queryTokens.filter(qt =>
      fieldTokens.some(t => t.includes(qt) || qt.includes(t))
    )
    if (hits.length > 0) {
      total += hits.length * weight
      matched.push(field)
    }
  }
  return { score: total, matchedFields: matched }
}

function retrieveFromCorpus(rawText) {
  const queryTokens = tokenize(rawText)
  if (queryTokens.length === 0) return null

  const results = entries
    .map(e => {
      const { score, matchedFields } = scoreEntry(e, queryTokens)
      return { entry: e, score, matchedFields }
    })
    .filter(r => r.score >= RETRIEVAL_THRESHOLD)
    .sort((a, b) => b.score - a.score)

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
// FUTURO: la etapa de recuperación se reemplaza con RAG real.
// La firma de retorno no cambia.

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
          method       : 'corpus-retrieval',
          entryId      : retrieved.entry.id,
          tipologia    : retrieved.entry.tipologia,
          score        : retrieved.score,
          matchedFields: retrieved.matchedFields,
          threshold    : RETRIEVAL_THRESHOLD,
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
