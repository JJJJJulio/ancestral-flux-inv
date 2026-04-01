// ─── Intérprete local de consultas ───────────────────────────────────────────
// Capa de simulación del futuro flujo IA -> perfil -> laboratorio.
//
// HOY: convierte texto libre/semiestructurado en un externalProfile
//      usando reglas locales, diccionarios y mapeos por palabras clave.
//
// MAÑANA: este módulo se reemplaza (o se envuelve) con una llamada a:
//   - un modelo de lenguaje (Claude API, OpenAI, etc.)
//   - un sistema RAG sobre el corpus
//   - una API externa que devuelva directamente un labActivationPayload
//
// El punto de integración futuro es claro:
//   interpretQuery(text) → hoy: reglas locales
//                        → mañana: await fetchAIProfile(text)
//
// La firma de salida NO cambia: siempre devuelve buildExternalProfile(...)
// ─────────────────────────────────────────────────────────────────────────────

import { buildExternalProfile } from './corpus-translate.js'

// ─── Normalización ────────────────────────────────────────────────────────────
function norm(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

// ─── Diccionarios por dimensión ───────────────────────────────────────────────
// Orden importante: primer match gana. Términos más específicos primero.

const REGIME_MAP = [
  {
    keys  : ['axial', 'frontal', 'vertical', 'espina', 'columna',
             'simetrico', 'simetria alta', 'tension', 'jerarquia', 'axialidad'],
    value : 'axial',
  },
  {
    keys  : ['radial', 'orbital', 'anillos', 'expansion', 'centrifugo',
             'periferico', 'periferica', 'orbitando', 'circular'],
    value : 'radial',
  },
  {
    keys  : ['bandas', 'estratos', 'estrato', 'franjas', 'horizontal',
             'segmentado', 'capas', 'banded', 'nivel', 'niveles'],
    value : 'banded',
  },
  {
    keys  : ['cluster', 'nucleos', 'disperso', 'dispersa', 'grupos',
             'islas', 'nodos', 'fragmentado', 'polo', 'polos', 'separado'],
    value : 'clustered',
  },
]

const PALETA_MAP = [
  {
    keys  : ['tierra', 'ocre', 'terracota', 'calido', 'calida',
             'marron', 'arcilla', 'dorado', 'arena', 'calido'],
    value : 'Tierra',
  },
  {
    keys  : ['obsidiana', 'oscuro', 'oscura', 'negro', 'noche',
             'frio', 'fria', 'sombrio', 'morado', 'violeta', 'tenue'],
    value : 'Obsidiana',
  },
  {
    keys  : ['coral', 'rojo', 'rojizo', 'caliente', 'vibrante', 'naranja'],
    value : 'Coral',
  },
  {
    keys  : ['jade', 'verde', 'vegetal', 'fresco', 'fresca', 'natural'],
    value : 'Jade',
  },
]

const MODO_MAP = [
  { keys: ['reticula', 'cuadricula', 'modulos', 'rejilla', 'grilla'],             value: 'Retícula' },
  { keys: ['radial', 'anillos', 'orbital'],                                        value: 'Radial' },
  { keys: ['organico', 'organica', 'red organica', 'red de conexiones', 'malla'], value: 'Orgánico' },
  { keys: ['espiral', 'fibonacci', 'caracol', 'helice'],                           value: 'Espiral' },
]

// ─── Matching ─────────────────────────────────────────────────────────────────
function matchFirst(text, map) {
  for (const { keys, value } of map) {
    if (keys.some(k => text.includes(norm(k)))) return value
  }
  return null
}

// ─── Densidad ─────────────────────────────────────────────────────────────────
function deriveDensidad(t) {
  if (/muy densa|muy denso|maxima densidad|altisima|saturado/.test(t))   return 11
  if (/densa|denso|alta densidad|compacto|compacta|cargado|lleno/.test(t)) return 9
  if (/baja densidad|disperso|abierto|abierta|escasa|minima/.test(t))    return 3
  // 'vacio' eliminado: "vacío central" ≠ densidad baja — es un rasgo de régimen
  return 7
}

// ─── Variación ────────────────────────────────────────────────────────────────
function deriveVariacion(t) {
  if (/muy alta variacion|libre|fluida|fluido|sin control|caos/.test(t))             return 80
  if (/alta variacion|variable|dinamica|dinamico|irregular/.test(t))                  return 62
  if (/baja variacion|poca variacion|controlado|regular|fijo|rigido|compacto|compacta/.test(t)) return 14
  // 'compacto' añadido: implica variación contenida además de densidad alta
  if (/sin variacion|estatico|exacto|uniforme/.test(t))                               return 4
  return 35
}

// ─── Center bias ──────────────────────────────────────────────────────────────
// Devuelve null si no hay señal explícita → se usará defaultBiasForRegime().
function deriveCenterBias(t) {
  if (/jerarquia superior|peso superior|superior.central|concentrado arriba/.test(t)) return 2.2
  if (/jerarquia central|peso central|focal|nucleo|concentrado/.test(t))              return 1.8
  if (/jerarquia/.test(t))                                                             return 1.8
  // 'jerarquia' genérico → bias alto (señal de organización jerárquica)
  if (/periferico|periferica|expansivo|exterior|borde|vacio/.test(t))                 return 0.45
  // 'vacio' → bias bajo (centro vacío → lectura periférica)
  if (/lateral|asimetrico/.test(t))                                                   return 0.6
  return null  // sin señal explícita → se usa defaultBiasForRegime
}

// ─── Bias por régimen (fallback cuando no hay señal explícita) ────────────────
// Cada régimen tiene un bias estructuralmente coherente:
//   axial    → fuerte concentración central
//   radial   → concentración moderada (expansión desde centro)
//   banded   → casi neutro (distribución uniforme en franjas)
//   clustered→ periférico (los módulos se alejan del centro)
function defaultBiasForRegime(regime) {
  if (regime === 'clustered') return 0.5
  if (regime === 'banded')    return 1.1
  if (regime === 'radial')    return 1.4
  return 1.8   // axial
}

// ─── Connection style ─────────────────────────────────────────────────────────
// Fallback por régimen: clustered → 'none' (grupos aislados por defecto)
function deriveConnectionStyle(t, regime) {
  if (/sin conexion|aislado|sin linea|desconectado/.test(t)) return 'none'
  if (/curva|curvo|fluido|ondulante|suave/.test(t))          return 'curved'
  if (regime === 'clustered')                                 return 'none'
  return 'linear'
}

// ─── Module family ────────────────────────────────────────────────────────────
// Fallback por régimen: radial → 'circle' (lectura orbital naturalmente circular)
function deriveModuleFamily(t, regime) {
  if (/circular|circulos|discos|arcos|anillos|esfera/.test(t)) return 'circle'
  if (regime === 'radial')                                       return 'circle'
  return 'rect'
}

// ─── Modo (fallback por régimen) ──────────────────────────────────────────────
function deriveModoFromRegime(regime) {
  if (regime === 'radial')    return 'Radial'
  if (regime === 'clustered') return 'Orgánico'
  if (regime === 'banded')    return 'Retícula'
  return 'Retícula'   // axial
}

// ─── Peso visual (para formalTraits) ─────────────────────────────────────────
function derivePesoVisual(bias) {
  if (bias >= 2.0) return 'superior-central'
  if (bias >= 1.5) return 'centro-superior'
  if (bias < 0.7)  return 'periférico'
  return 'central'
}

// ─── Punto de entrada principal ───────────────────────────────────────────────
// FUTURO: reemplazar el cuerpo de esta función con una llamada a la capa IA.
// La firma de retorno no cambia.

export function interpretQuery(rawText) {
  const t = norm(rawText)

  // Dimensiones categoriales
  const regime      = matchFirst(t, REGIME_MAP) ?? 'axial'
  const paleta      = matchFirst(t, PALETA_MAP) ?? 'Tierra'
  const modoMatched = matchFirst(t, MODO_MAP)
  const modo        = modoMatched ?? deriveModoFromRegime(regime)

  // Center bias: señal explícita o fallback por régimen
  const rawBias = deriveCenterBias(t)
  const bias    = rawBias ?? defaultBiasForRegime(regime)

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

  // Trazabilidad de interpretación (útil para debug y futura capa IA)
  const queryInterpretation = {
    regimeSource  : matchFirst(t, REGIME_MAP) ? 'keyword' : 'default-axial',
    paletaSource  : matchFirst(t, PALETA_MAP) ? 'keyword' : 'default-Tierra',
    modoSource    : modoMatched               ? 'keyword' : `regime-fallback(${regime})`,
    biasSource    : rawBias !== null          ? 'keyword' : `regime-default(${regime}→${bias})`,
  }

  return buildExternalProfile(labSuggestion, {
    id                  : `query_${Date.now()}`,
    label               : rawText.trim().slice(0, 48),
    generatedFrom       : 'local-query-interpreter',
    queryInterpretation,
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
