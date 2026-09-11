import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeCorpusStatus } from '../src/lib/corpus-status.js'
import { migrateCorpus } from './migrate-corpus-v2.mjs'
import { getCorpus3DModel, getModeledCorpusEntries } from '../src/lib/corpus-3d-models.js'
import { searchCorpus } from '../src/lib/corpus-search.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))
const entries = read('corpus/entries.json')
const schema = read('corpus/schema.json')
// Validator for the JSON Schema keywords used by this repository (no dependency).
function validate(value, spec, location = 'piece') {
  if (spec.enum) assert(spec.enum.includes(value), `${location}: enum`)
  if ('const' in spec) assert.equal(value, spec.const, location)
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  if (spec.type) assert([spec.type].flat().includes(type), `${location}: type ${type}`)
  if (typeof value === 'string' && spec.minLength) assert(value.length >= spec.minLength, location)
  if (type === 'object') {
    for (const key of spec.required ?? []) assert(Object.hasOwn(value, key), `${location}.${key}: required`)
    for (const [key, child] of Object.entries(value)) {
      if (spec.additionalProperties === false) assert(Object.hasOwn(spec.properties, key), `${location}.${key}: unknown`)
      if (spec.properties?.[key]) validate(child, spec.properties[key], `${location}.${key}`)
    }
  }
  if (type === 'array') value.forEach((child, index) => validate(child, spec.items, `${location}[${index}]`))
}

test('36 unique pieces conform to the schema with consistent derived states', () => {
  assert.equal(entries.length, 36)
  assert.equal(new Set(entries.map(e => e.id)).size, 36)
  for (const piece of entries) {
    validate(piece, schema, piece.id)
    const computed = computeCorpusStatus(piece)
    for (const [key, value] of Object.entries(computed)) assert.deepEqual(piece[key], value, `${piece.id}.${key}`)
    assert(fs.existsSync(path.join(root, piece.imagen_fuente.ruta)))
  }
})

test('single model source excludes the rejected JC-002 and JC-003 associations', () => {
  assert.equal(getModeledCorpusEntries(entries).length, 4)
  for (const piece of entries) {
    const projected = getCorpus3DModel(piece.id)
    assert.equal(Boolean(projected), Boolean(piece.modelo_3d?.vinculado))
    if (projected) {
      assert.equal(projected.url, piece.modelo_3d.url)
      assert(fs.existsSync(path.join(root, 'public', decodeURI(projected.url))))
    }
  }
  assert.equal(getCorpus3DModel('jc_002'), null)
  assert.equal(getCorpus3DModel('jc_003'), null)
  assert.equal(entries.find(e => e.id === 'jc_003').estado_integracion, 'BLOQUEADA')
  assert.equal(entries.find(e => e.id === 'jc_002').estado_integracion, 'BLOQUEADA')
})

test('resolved documentary conflicts preserve previous assertions and source evidence', () => {
  const piece = entries.find(e => e.id === 'jc_019')
  assert.equal(piece.cultura, 'Tolita-Tumaco')
  assert.equal(piece.material, 'hueso')
  assert.equal(piece.contradicciones.find(c => c.campo === 'cultura').valor_alternativo, 'Tolita-Tumaco')
  assert.equal(piece.contradicciones.find(c => c.campo === 'material').valor_alternativo, 'hueso')
  assert(piece.contradicciones.every(c => c.estado === 'resuelta'))
  assert(piece.contradicciones.some(c => c.descripcion.includes('valor previo: cerámica')))
  assert.equal(piece.estado_documental, 'COMPLETA')
  assert.equal(piece.estado_integracion, 'COMPLETA')
})

test('documentary completeness does not require GLB; technical load alone does not complete integration', () => {
  const piece = structuredClone(entries[0])
  Object.assign(piece, { nombre: 'Nombre de prueba', cultura: 'Desconocida según fuente', procedencia: 'Desconocida según fuente', periodo: 'Desconocido según fuente', material: 'Desconocido según fuente', estado_verificacion: 'verificada', contradicciones: [], modelo_3d: null })
  piece.imagen_fuente.condicion = 'fotografia_objeto'
  piece.imagen_fuente.credito = 'Crédito de prueba'
  piece.fuente_verificable = { referencia: 'Referencia de prueba', fecha_consulta: '2026-09-09' }
  assert.equal(computeCorpusStatus(piece).estado_documental, 'COMPLETA')
  assert.equal(computeCorpusStatus(piece).estado_integracion, 'PENDIENTE')
  piece.modelo_3d = { url: '/test.glb', vinculado: true, correspondencia: 'verificada', condicion: 'reinterpretacion' }
  piece.datos_tecnicos.modelo_3d = { disponible: true, carga_tecnica: 'verificada', visualizacion_interfaz: 'pendiente' }
  assert.equal(computeCorpusStatus(piece).estado_integracion, 'PENDIENTE')
  piece.datos_tecnicos.modelo_3d.visualizacion_interfaz = 'verificada'
  assert.equal(computeCorpusStatus(piece).estado_integracion, 'COMPLETA')
  piece.modelo_3d.correspondencia = 'pendiente'
  assert.equal(computeCorpusStatus(piece).estado_integracion, 'PENDIENTE')
})

test('migration is idempotent; new template contains no inherited attribution or model', () => {
  assert.deepEqual(migrateCorpus(entries, {}, root), entries)
  const template = read('corpus/template.json')
  validate(template, schema)
  assert.equal(template.cultura, null)
  assert.equal(template.modelo_3d, null)
  assert.deepEqual(template.motivos_completitud, computeCorpusStatus(template).motivos_completitud)
})

test('search remains usable after migration', () => {
  assert(searchCorpus(entries, 'tocado ceremonial').length > 0)
  assert.equal(searchCorpus(entries, '').length, 0)
})
