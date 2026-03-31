#!/usr/bin/env node
/**
 * search-corpus.js
 * CLI wrapper — retrieval local sobre corpus/entries.json
 *
 * Uso:
 *   node scripts/search-corpus.js "tocado ceremonial"
 *   node scripts/search-corpus.js "alta densidad revestimiento"
 *   node scripts/search-corpus.js "sedente lateral orejera"
 */

import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { tokenize, searchCorpus } from '../src/lib/corpus-search.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CORPUS_PATH = resolve(__dirname, '../corpus/entries.json')
const SNIPPET_LEN = 140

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

const results = searchCorpus(entries, query)

console.log(`\nQuery: "${query}"`)
console.log(`Tokens: [${tokenize(query).join(', ')}]`)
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
