#!/usr/bin/env node
/**
 * search-corpus.js
 * Retrieval local sobre corpus/entries.json
 *
 * Uso:
 *   node scripts/search-corpus.js "tocado ceremonial"
 *   node scripts/search-corpus.js "alta densidad revestimiento"
 *   node scripts/search-corpus.js "sedente lateral orejera"
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CORPUS_PATH = resolve(__dirname, '../corpus/entries.json')
const SNIPPET_LEN = 140

// ─── Field weights ────────────────────────────────────────────────────────────
const WEIGHTS = {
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

// ─── Helpers ──────────────────────────────────────────────────────────────────
function tokenize(text) {
  if (!text) return []
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '') // strip accents
    .split(/[\s,._\-/]+/)
    .filter(t => t.length > 2)
}

function fieldText(entry, field) {
  const val = entry[field]
  if (!val) return ''
  if (Array.isArray(val)) return val.join(' ')
  return String(val)
}

function score(entry, queryTokens) {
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

function snippet(text, len) {
  if (!text) return '—'
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= len ? clean : clean.slice(0, len) + '…'
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const query = process.argv.slice(2).join(' ').trim()

if (!query) {
  console.error('Uso: node scripts/search-corpus.js "<query>"')
  process.exit(1)
}

let entries
try {
  entries = JSON.parse(readFileSync(CORPUS_PATH, 'utf8'))
} catch {
  console.error(`No se pudo leer ${CORPUS_PATH}`)
  process.exit(1)
}

const queryTokens = tokenize(query)
const results = entries
  .map(e => ({ entry: e, score: score(e, queryTokens) }))
  .filter(r => r.score > 0)
  .sort((a, b) => b.score - a.score)

console.log(`\nQuery: "${query}"`)
console.log(`Tokens: [${queryTokens.join(', ')}]`)
console.log(`Resultados: ${results.length} de ${entries.length}\n`)
console.log('─'.repeat(72))

if (results.length === 0) {
  console.log('Sin resultados. Prueba con otros términos.')
} else {
  for (const { entry: e, score: s } of results) {
    console.log(`[${e.id}]  score: ${s}`)
    console.log(`  tipologia   : ${e.tipologia || '—'}`)
    console.log(`  logica      : ${e.logica_formal || '—'}  →  ${e.modo_lab_sugerido || '—'}`)
    console.log(`  paleta      : ${e.paleta_sugerida || '—'}  densidad: ${e.densidad_sugerida ?? '—'}  variación: ${e.variacion_sugerida ?? '—'}`)
    console.log(`  retrieval   : ${snippet(e.texto_retrieval, SNIPPET_LEN)}`)
    console.log('─'.repeat(72))
  }
}
