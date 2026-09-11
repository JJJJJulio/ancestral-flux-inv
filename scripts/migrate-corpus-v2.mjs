import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { computeCorpusStatus } from '../src/lib/corpus-status.js'

export function migrateCorpus(entries, models, root) {
  const moved = new Set(['titulo', 'image_path', 'thumbnail_path', 'derechos', 'referencia', 'verificacion'])
  const defaults = Object.fromEntries([...new Set(entries.flatMap(entry => Object.keys(entry)))].filter(key => !moved.has(key)).map(key => [key, null]))
  const fileInfo = relative => {
    const filename = relative ? path.join(root, relative) : null
    const available = Boolean(filename && fs.existsSync(filename))
    const bytes = available ? fs.readFileSync(filename) : null
    return { disponible: available, bytes: bytes?.length ?? null, sha256: bytes ? createHash('sha256').update(bytes).digest('hex') : null }
  }
  return entries.map(old => {
    if (old.version_datos === 2) return old
    const { titulo, image_path, thumbnail_path, derechos, referencia, verificacion, ...retained } = old
    const legacyModel = models[old.id]
    const { representation, attributionNote, ...modelPaths } = legacyModel ?? {}
    const model = legacyModel ? {
      ...modelPaths,
      condicion: representation?.startsWith('Reinterpretación digital') ? 'reinterpretacion' : null,
      autor: representation?.split(' · ')[1] ?? null,
      nota_atribucion: attributionNote ?? null,
      correspondencia: 'verificada',
      vinculado: true,
    } : null
    const conflicts = []
    if (attributionNote) {
      conflicts.push({ ambito: 'documental', campo: 'cultura', valor_alternativo: 'Tolita-Tumaco', fuente: 'Entrega Carolina Cordova, FICHAS_DEFINITIVAS.md, PIEZA_03; https://www.metmuseum.org/art/collection/search/313567', estado: 'pendiente', descripcion: attributionNote })
      conflicts.push({ ambito: 'documental', campo: 'material', valor_alternativo: 'hueso', fuente: 'Entrega Carolina Cordova, FICHAS_DEFINITIVAS.md, PIEZA_03; https://www.metmuseum.org/art/collection/search/313567', estado: 'pendiente', descripcion: 'El corpus indica cerámica; la entrega documenta hueso. Se conservan ambas afirmaciones sin resolver su atribución.' })
      conflicts.push({ ambito: 'integracion', campo: 'modelo_3d', valor_alternativo: null, fuente: 'Correspondencia visual del bloque 3D', estado: 'pendiente', descripcion: 'Modelo enlazado y técnicamente cargable, con conflicto documental de cultura y material sin resolver.' })
    }
    if (old.id === 'jc_002') conflicts.push({ ambito: 'integracion', campo: 'modelo_3d', valor_alternativo: null, fuente: 'Inspección local de la geometría en cuatro vistas', estado: 'pendiente', descripcion: 'El archivo denominado JC-002 representa una figura de pie con brazos levantados; la ficha muestra una vasija de doble cuerpo. Archivo descartado como asociación.' })
    const piece = {
      ...defaults,
      ...retained,
      version_datos: 2,
      nombre: titulo || null,
      imagen_fuente: { ruta: image_path ?? null, miniatura: thumbnail_path ?? null, condicion: null, credito: null, derechos: derechos ?? null },
      fuente_verificable: { referencia: referencia ?? null, fecha_consulta: null },
      estado_verificacion: conflicts.some(c => c.ambito === 'documental') ? 'en_conflicto' : verificacion || 'pendiente',
      modelo_3d: model,
      modelos_descartados: old.id === 'jc_002' ? [{ url: '/assets/models/jama-coaque/figura%20antropomorfa/jc_002_figura_antropomorfa_base_02.glb', motivo: conflicts[0].descripcion }] : [],
      contradicciones: conflicts,
      datos_tecnicos: {
        imagen: { ...fileInfo(image_path), miniatura_disponible: Boolean(thumbnail_path && fs.existsSync(path.join(root, thumbnail_path))) },
        modelo_3d: model ? { ...fileInfo('public' + decodeURI(model.url)), carga_tecnica: 'verificada', visualizacion_interfaz: 'pendiente', evidencia: 'Bloque 3D 2026-09-09: HTTP 200 y bytes exactos en desarrollo/producción; GLTFLoader y decodificación de texturas correctos. Interfaz impedida por política del navegador.' } : null,
      },
    }
    return { ...piece, ...computeCorpusStatus(piece) }
  })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [entriesPath, modelsPath] = process.argv.slice(2)
  if (!entriesPath || !modelsPath) throw new Error('Uso: node scripts/migrate-corpus-v2.mjs <entries.json> <registro-GLB-legado.json>')
  const root = path.resolve(path.dirname(entriesPath), '..')
  const entries = JSON.parse(fs.readFileSync(entriesPath, 'utf8'))
  const migrated = migrateCorpus(entries, JSON.parse(fs.readFileSync(modelsPath, 'utf8')), root)
  fs.writeFileSync(entriesPath, JSON.stringify(migrated, null, 2) + '\n')
  console.log(`Migradas ${migrated.length} piezas`)
}
