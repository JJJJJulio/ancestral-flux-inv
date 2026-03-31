// ─── Field weights ─────────────────────────────────────────────────────────────
export const WEIGHTS = {
  texto_retrieval  : 3,
  tags             : 2,
  motivos          : 2,
  descripcion      : 1,
  tipologia        : 1,
  logica_formal    : 1,
  modo_lab_sugerido: 2,
  composicion      : 1,
  paleta_sugerida  : 2,
}

export function tokenize(text) {
  if (!text) return []
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
    .split(/[\s,._\-/]+/)
    .filter(t => t.length > 2)
}

export function fieldText(entry, field) {
  const val = entry[field]
  if (!val) return ''
  if (Array.isArray(val)) return val.join(' ')
  return String(val)
}

export function score(entry, queryTokens) {
  let total = 0
  for (const [field, weight] of Object.entries(WEIGHTS)) {
    const tokens = tokenize(fieldText(entry, field))
    for (const qt of queryTokens) {
      if (tokens.some(t => t.includes(qt) || qt.includes(t))) {
        total += weight
      }
    }
  }
  return total
}

export function searchCorpus(entries, query) {
  if (!query.trim()) return []
  const queryTokens = tokenize(query)
  return entries
    .map(e => ({ entry: e, score: score(e, queryTokens) }))
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
}
