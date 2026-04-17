// ─── Contrato de salida para IA — Ancestral Flux ─────────────────────────────
//
// Fuente única de verdad para la estructura que debe devolver cualquier IA
// integrada en el sistema. El gateway (processAIResponse en corpus-translate.js)
// valida contra este contrato antes de construir el perfil activable en el lab.
//
// ─── ESTRUCTURA EN TRES NIVELES ───────────────────────────────────────────────
//
//   context   → quién generó la respuesta, con qué intención y desde qué fuente
//   retrieval → qué entradas del corpus se usaron y por qué
//   profile   → parámetros directamente activables en el laboratorio
//
// ─── TIPOS DE RESPUESTA (context.response_type) ───────────────────────────────
//
//   'corpus-retrieval'  → la IA recuperó y usó una entrada real del corpus
//   'hybrid-synthesis'  → la IA combinó dos o más entradas del corpus
//   'external'          → la IA generó parámetros sin anclar en el corpus
//
// ─── CAMPOS OBLIGATORIOS ──────────────────────────────────────────────────────
//
//   context.response_type          string  — tipo de respuesta
//   profile.modo_lab_sugerido      string  — modo visual del laboratorio
//   profile.paleta_sugerida        string  — paleta de color
//   profile.densidad_sugerida      number  — densidad de puntos (2–12)
//   profile.variacion_sugerida     number  — variación posicional (0–100)
//   profile.composition_regime     string  — gramática espacial
//
// ─── CAMPOS OPCIONALES ────────────────────────────────────────────────────────
//
//   context.query                  string  — consulta original del usuario
//   context.source                 string  — modelo o sistema que generó esto
//   context.generation_mode        string  — modo de generación interno de la IA
//
//   retrieval.retrieved_entries    string[] — IDs considerados por la IA
//   retrieval.selected_entries     string[] — IDs efectivamente usados
//   retrieval.selection_type       string   — 'single' | 'hybrid' | 'none'
//   retrieval.reasoning            string   — justificación de la selección
//
// ─── CAPA SEMÁNTICA INTERMEDIA (semantic_operations) ─────────────────────────
//
//   Bloque opcional que expresa la intensidad de operaciones semánticas
//   inferidas desde los rasgos formales. Cada campo: number 0.0–1.0.
//
//   semantic_operations.invested_presence        — figura con carga visual concentrada
//   semantic_operations.central_mediation        — eje mediador entre zonas
//   semantic_operations.ceremonial_concentration — acumulación de signos ceremoniales
//   semantic_operations.rank_display             — exhibición de rango por ornamentación
//   semantic_operations.transformative_tension   — tensión entre formas opuestas
//   semantic_operations.dual_balance             — equilibrio dual entre mitades
//   semantic_operations.protective_enclosure     — cierre protector: marcos, anillos
//   semantic_operations.offering_axis            — orientación gestual hacia receptor
//
//   profile.center_bias            number  — sesgo hacia el centro (0.3–2.5)
//   profile.connection_style       string  — estilo de conexión entre módulos
//   profile.module_family          string  — familia de módulos visuales
//   profile.label                  string  — etiqueta legible del perfil
//   profile.source_trace           object  — rasgos formales que originaron el perfil
//   profile.vertical_bias          number  — gravedad vertical (-1 base · 0 neutro · +1 cefálico)
//   profile.compactness            number  — compacidad de la distribución (0 libre · 1 apretado)
//   profile.symmetry               string  — 'bilateral' especular · 'free' orgánico
//   profile.upper_hierarchy        number  — escala de zona superior (0–1)
//   profile.cranial_expansion      number  — expansión lateral de zona cefálica (0–1)
//   profile.central_action         number  — burst focal en centro (0–1)
//   profile.base_mass              number  — escala y compresión de zona inferior (0–1)
//   profile.symmetry_strength      number  — simetría bilateral graduada (0 libre · 1 espejo total)
//   profile.ornament_distribution  string  — 'peripheral'|'zonal'|'central'|'none'
//
// ─────────────────────────────────────────────────────────────────────────────

// ─── Valores válidos ──────────────────────────────────────────────────────────

export const VALID_RESPONSE_TYPES  = ['corpus-retrieval', 'hybrid-synthesis', 'external']
export const VALID_GENERATION_MODES = ['retrieval', 'synthesis', 'generative']
export const VALID_SELECTION_TYPES  = ['single', 'hybrid', 'none']

export const VALID_MODOS   = ['Retícula', 'Radial', 'Orgánico', 'Espiral']
export const VALID_PALETAS = ['Tierra', 'Obsidiana', 'Coral', 'Jade']
export const VALID_REGIMES = ['axial', 'radial', 'banded', 'clustered']
export const VALID_CONN    = ['linear', 'curved', 'none']
export const VALID_MOD_FAM  = ['rect', 'circle']
export const VALID_SYMMETRY      = ['bilateral', 'free']
export const VALID_ORNAMENT_DIST = ['peripheral', 'zonal', 'central', 'none']

// ─── Validación ───────────────────────────────────────────────────────────────

export function validateAIContract(raw) {
  if (!raw || typeof raw !== 'object')
    return { ok: false, error: 'La respuesta de IA no es un objeto válido', field: null }

  // ── Nivel 1: context ────────────────────────────────────────────────────────
  if (!raw.context || typeof raw.context !== 'object')
    return { ok: false, error: 'Falta el bloque "context"', field: 'context' }

  if (!VALID_RESPONSE_TYPES.includes(raw.context.response_type))
    return {
      ok: false,
      error: `context.response_type inválido: "${raw.context.response_type}". Valores: ${VALID_RESPONSE_TYPES.join(', ')}`,
      field: 'context.response_type',
    }

  if (raw.context.generation_mode !== undefined &&
      !VALID_GENERATION_MODES.includes(raw.context.generation_mode))
    return {
      ok: false,
      error: `context.generation_mode inválido: "${raw.context.generation_mode}". Valores: ${VALID_GENERATION_MODES.join(', ')}`,
      field: 'context.generation_mode',
    }

  // ── Nivel 2: retrieval (bloque completo opcional) ───────────────────────────
  if (raw.retrieval !== undefined) {
    if (typeof raw.retrieval !== 'object')
      return { ok: false, error: '"retrieval" debe ser un objeto', field: 'retrieval' }

    if (raw.retrieval.selection_type !== undefined &&
        !VALID_SELECTION_TYPES.includes(raw.retrieval.selection_type))
      return {
        ok: false,
        error: `retrieval.selection_type inválido: "${raw.retrieval.selection_type}". Valores: ${VALID_SELECTION_TYPES.join(', ')}`,
        field: 'retrieval.selection_type',
      }
  }

  // ── Nivel 3: profile ────────────────────────────────────────────────────────
  if (!raw.profile || typeof raw.profile !== 'object')
    return { ok: false, error: 'Falta el bloque "profile"', field: 'profile' }

  const p = raw.profile

  if (!VALID_MODOS.includes(p.modo_lab_sugerido))
    return {
      ok: false,
      error: `profile.modo_lab_sugerido inválido: "${p.modo_lab_sugerido}". Valores: ${VALID_MODOS.join(', ')}`,
      field: 'profile.modo_lab_sugerido',
    }

  if (!VALID_PALETAS.includes(p.paleta_sugerida))
    return {
      ok: false,
      error: `profile.paleta_sugerida inválida: "${p.paleta_sugerida}". Valores: ${VALID_PALETAS.join(', ')}`,
      field: 'profile.paleta_sugerida',
    }

  if (typeof p.densidad_sugerida !== 'number' || p.densidad_sugerida < 2 || p.densidad_sugerida > 12)
    return {
      ok: false,
      error: `profile.densidad_sugerida fuera de rango: ${p.densidad_sugerida}. Rango válido: 2–12`,
      field: 'profile.densidad_sugerida',
    }

  if (typeof p.variacion_sugerida !== 'number' || p.variacion_sugerida < 0 || p.variacion_sugerida > 100)
    return {
      ok: false,
      error: `profile.variacion_sugerida fuera de rango: ${p.variacion_sugerida}. Rango válido: 0–100`,
      field: 'profile.variacion_sugerida',
    }

  if (!VALID_REGIMES.includes(p.composition_regime))
    return {
      ok: false,
      error: `profile.composition_regime inválido: "${p.composition_regime}". Valores: ${VALID_REGIMES.join(', ')}`,
      field: 'profile.composition_regime',
    }

  if (p.connection_style !== undefined && !VALID_CONN.includes(p.connection_style))
    return {
      ok: false,
      error: `profile.connection_style inválido: "${p.connection_style}". Valores: ${VALID_CONN.join(', ')}`,
      field: 'profile.connection_style',
    }

  if (p.module_family !== undefined && !VALID_MOD_FAM.includes(p.module_family))
    return {
      ok: false,
      error: `profile.module_family inválido: "${p.module_family}". Valores: ${VALID_MOD_FAM.join(', ')}`,
      field: 'profile.module_family',
    }

  if (p.center_bias !== undefined && typeof p.center_bias !== 'number')
    return { ok: false, error: 'profile.center_bias debe ser un número', field: 'profile.center_bias' }

  if (p.vertical_bias !== undefined) {
    if (typeof p.vertical_bias !== 'number' || p.vertical_bias < -1 || p.vertical_bias > 1)
      return { ok: false, error: 'profile.vertical_bias fuera de rango: número entre -1 y +1', field: 'profile.vertical_bias' }
  }

  if (p.compactness !== undefined) {
    if (typeof p.compactness !== 'number' || p.compactness < 0 || p.compactness > 1)
      return { ok: false, error: 'profile.compactness fuera de rango: número entre 0 y 1', field: 'profile.compactness' }
  }

  if (p.symmetry !== undefined && !VALID_SYMMETRY.includes(p.symmetry))
    return {
      ok: false,
      error: `profile.symmetry inválido: "${p.symmetry}". Valores: ${VALID_SYMMETRY.join(', ')}`,
      field: 'profile.symmetry',
    }

  for (const field of ['upper_hierarchy', 'cranial_expansion', 'central_action', 'base_mass', 'symmetry_strength']) {
    if (p[field] !== undefined && (typeof p[field] !== 'number' || p[field] < 0 || p[field] > 1))
      return { ok: false, error: `profile.${field} fuera de rango: número entre 0 y 1`, field: `profile.${field}` }
  }

  if (p.ornament_distribution !== undefined && !VALID_ORNAMENT_DIST.includes(p.ornament_distribution))
    return {
      ok: false,
      error: `profile.ornament_distribution inválido: "${p.ornament_distribution}". Valores: ${VALID_ORNAMENT_DIST.join(', ')}`,
      field: 'profile.ornament_distribution',
    }

  // ── Nivel 4: semantic_operations (bloque completo opcional) ────────────────
  if (raw.semantic_operations !== undefined) {
    if (typeof raw.semantic_operations !== 'object' || Array.isArray(raw.semantic_operations))
      return { ok: false, error: '"semantic_operations" debe ser un objeto', field: 'semantic_operations' }

    const SO_FIELDS = [
      'invested_presence', 'central_mediation', 'ceremonial_concentration',
      'rank_display', 'transformative_tension', 'dual_balance',
      'protective_enclosure', 'offering_axis',
    ]

    for (const field of SO_FIELDS) {
      const v = raw.semantic_operations[field]
      if (v !== undefined && (typeof v !== 'number' || v < 0 || v > 1))
        return {
          ok: false,
          error: `semantic_operations.${field} fuera de rango: número entre 0.0 y 1.0`,
          field: `semantic_operations.${field}`,
        }
    }
  }

  return { ok: true }
}

// ─── Ejemplos de referencia ───────────────────────────────────────────────────

export const AI_CONTRACT_EXAMPLE_MINIMAL = {
  context: {
    response_type: 'external',
  },
  profile: {
    modo_lab_sugerido  : 'Orgánico',
    paleta_sugerida    : 'Jade',
    densidad_sugerida  : 7,
    variacion_sugerida : 55,
    composition_regime : 'clustered',
  },
}

export const AI_CONTRACT_EXAMPLE_FULL = {
  context: {
    query           : 'figura chamánica con expansión lateral y baja simetría',
    response_type   : 'corpus-retrieval',
    source          : 'claude-opus-4-6',
    generation_mode : 'retrieval',
  },
  retrieval: {
    retrieved_entries : ['jc_004', 'jc_011', 'jc_014'],
    selected_entries  : ['jc_004'],
    selection_type    : 'single',
    reasoning         : 'jc_004 presenta la mayor coherencia con lógica orgánica y nodos diferenciados',
  },
  semantic_operations: {
    invested_presence        : 0.60,
    central_mediation        : 0.20,
    ceremonial_concentration : 0.55,
    rank_display             : 0.45,
    transformative_tension   : 0.65,
    dual_balance             : 0.20,
    protective_enclosure     : 0.20,
    offering_axis            : 0.60,
  },
  profile: {
    modo_lab_sugerido  : 'Orgánico',
    paleta_sugerida    : 'Jade',
    densidad_sugerida  : 9,
    variacion_sugerida : 65,
    composition_regime : 'clustered',
    center_bias        : 0.55,
    connection_style   : 'none',
    module_family      : 'rect',
    label              : 'figura chamánica · expansión lateral',
    source_trace       : {
      composicion      : 'núcleos diferenciados sin eje dominante, coexistencia de morfologías',
      simetria         : 'baja',
      logicaFormal     : 'organico',
      formasDominantes : ['masa orgánica', 'apéndice curvado', 'módulo asimétrico'],
    },
  },
}
