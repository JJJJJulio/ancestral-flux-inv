import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { archiveHref, filterPieces, hasModel, parseArchiveRoute, pieceName, sourceUrl } from '../src/lib/archive-flow.js'
const pieces = JSON.parse(fs.readFileSync(new URL('../corpus/entries.json', import.meta.url)))

test('36 real cards, four available models, 32 without linked model', () => {
  assert.equal(filterPieces(pieces).length, 36)
  assert.equal(filterPieces(pieces,{modelo:'con'}).length,4)
  assert.equal(filterPieces(pieces,{modelo:'sin'}).length,32)
  assert.equal(hasModel(pieces.find(p=>p.id==='jc_002')),false)
})
test('search supports IDs, accents and existing cultural filters', () => {
  assert.deepEqual(filterPieces(pieces,{buscar:'JC_002'}).map(p=>p.id),['jc_002'])
  assert.deepEqual(filterPieces(pieces,{buscar:'ceramica'}),filterPieces(pieces,{buscar:'cerámica'}))
  assert.deepEqual(filterPieces(pieces,{cultura:'Tolita-Tumaco',modelo:'con'}).map(p=>p.id),['jc_019','jc_045'])
  assert.equal(filterPieces(pieces,{buscar:'no-existe-esta-pieza'}).length,0)
})
test('detail links preserve filters and direct IDs across navigation', () => {
  const filters={buscar:'figura & cerámica',cultura:'Jama-Coaque',modelo:'con'}
  for(const p of pieces)assert.deepEqual(parseArchiveRoute(archiveHref(p.id,filters)),{id:p.id,filters})
  assert.deepEqual(parseArchiveRoute(archiveHref(null,filters)),{id:null,filters})
  assert.equal(parseArchiveRoute('#/pieza/%E0%A4%A').id,'__invalid__')
})
test('incomplete metadata and non-web references are safe', () => {
  assert.equal(pieceName({nombre:null,tipologia:'Nombre existente'}),'Nombre existente')
  assert.equal(pieceName({}),'Pieza sin nombre')
  assert.equal(hasModel({}),false)
  assert.equal(sourceUrl('javascript:alert(1)'),null)
  assert.equal(sourceUrl('Ficha técnica pendiente'),null)
  assert.equal(sourceUrl('https://example.org/object/123'),'https://example.org/object/123')
})
