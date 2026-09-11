import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

// ─── Corpus context builder (Node-side) ──────────────────────────────────────

function buildCorpusContext(query) {
  const entriesPath = resolve('corpus/entries.json')
  const entries = JSON.parse(readFileSync(entriesPath, 'utf-8'))

  // Simple token search (same logic as corpus-search.js, duplicated for Node)
  const tokenize = t =>
    (t || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .split(/[\s,._\-/]+/)
      .filter(w => w.length > 2)

  const WEIGHTS = {
    texto_retrieval: 3, tags: 2, motivos: 2,
    descripcion: 1, tipologia: 1, logica_formal: 1,
    modo_lab_sugerido: 2, composicion: 1, paleta_sugerida: 2,
  }

  const qTokens = tokenize(query)

  const scored = entries.map(e => {
    let s = 0
    for (const [field, w] of Object.entries(WEIGHTS)) {
      const val  = e[field]
      const text = Array.isArray(val) ? val.join(' ') : String(val ?? '')
      const toks = tokenize(text)
      for (const qt of qTokens) {
        if (toks.some(t => t.includes(qt) || qt.includes(t))) s += w
      }
    }
    return { entry: e, score: s }
  }).filter(r => r.score > 0).sort((a, b) => b.score - a.score)

  // Top 5 entries as context
  return scored.slice(0, 5).map(r => {
    const e = r.entry
    return `ID: ${e.id}
Tipología: ${e.tipologia}
Composición: ${e.composicion}
Simetría: ${e.simetria}
Lógica formal: ${e.logica_formal}
Modos sugeridos: ${e.modo_lab_sugerido} / ${e.paleta_sugerida} / densidad ${e.densidad_sugerida} / variación ${e.variacion_sugerida}
Formas dominantes: ${(e.formas_dominantes ?? []).join(', ')}
Texto retrieval: ${e.texto_retrieval}`
  }).join('\n\n---\n\n')
}

// ─── System prompt ────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `Eres el motor de traducción visual de Ancestral Flux, un sistema generativo que convierte la lógica formal del arte Jama-Coaque precolombino en parámetros visuales para un laboratorio generativo.

El usuario te enviará una consulta en texto libre. Tu tarea es devolver EXCLUSIVAMENTE un JSON válido conforme al siguiente contrato:

{
  "context": {
    "query": "<consulta original>",
    "response_type": "<'corpus-retrieval' | 'hybrid-synthesis' | 'external'>",
    "source": "gpt-4o",
    "generation_mode": "<'retrieval' | 'synthesis' | 'generative'>"
  },
  "retrieval": {
    "retrieved_entries": ["<id>", ...],
    "selected_entries": ["<id>", ...],
    "selection_type": "<'single' | 'hybrid' | 'none'>",
    "reasoning": "<explicación breve>"
  },
  "profile": {
    "modo_lab_sugerido": "<'Retícula' | 'Radial' | 'Orgánico' | 'Espiral'>",
    "paleta_sugerida": "<'Tierra' | 'Obsidiana' | 'Coral' | 'Jade'>",
    "densidad_sugerida": <número 2–12>,
    "variacion_sugerida": <número 0–100>,
    "composition_regime": "<'axial' | 'radial' | 'banded' | 'clustered'>",
    "center_bias": <número 0.3–2.5>,
    "connection_style": "<'linear' | 'curved' | 'none'>",
    "module_family": "<'rect' | 'circle'>",
    "vertical_bias": <número -1.0 a +1.0>,
    "compactness": <número 0.0 a 1.0>,
    "symmetry": "<'bilateral' | 'free'>",
    "upper_hierarchy": <número 0.0 a 1.0>,
    "cranial_expansion": <número 0.0 a 1.0>,
    "central_action": <número 0.0 a 1.0>,
    "base_mass": <número 0.0 a 1.0>,
    "symmetry_strength": <número 0.0 a 1.0>,
    "ornament_distribution": "<'peripheral' | 'zonal' | 'central' | 'none'>",
    "label": "<etiqueta legible>",
    "source_trace": {
      "composicion": "<descripción>",
      "simetria": "<baja | media | alta>",
      "logicaFormal": "<organico | geometrico | hibrido | simetrico | asimetrico>",
      "formasDominantes": ["<forma>", ...]
    }
  }
}

Reglas estrictas:
- Devuelve SOLO el JSON, sin texto adicional, sin markdown, sin explicaciones fuera del JSON.
- Si el corpus contiene entradas relevantes, úsalas como base (response_type: 'corpus-retrieval' o 'hybrid-synthesis').
- Si no hay entradas relevantes, genera parámetros coherentes con la lógica visual Jama-Coaque (response_type: 'external').
- Todos los campos del bloque "profile" son obligatorios excepto source_trace (que siempre debes incluir).
- Los valores de los enums deben ser exactamente como se indica, respetando tildes y mayúsculas.
- vertical_bias: +1 = jerarquía superior / expansión cefálica · 0 = figura frontal/central · -1 = masa de soporte/base. Usa 0 como neutro si la figura no tiene orientación vertical clara.
- compactness: 1 = figura compacta, densa, apretada / frontalidad cerrada · 0 = distribución libre / expansiva. Figuras frontales compactas: 0.6–0.85. Figuras expansivas o abiertas: 0–0.3.
- symmetry: 'bilateral' = simetría especular fuerte (figura frontal, bilateral evidente) · 'free' = composición orgánica, asimétrica o radial.
- upper_hierarchy: 0.5–0.9 para figuras con jerarquía superior marcada (tocado, cabeza prominente, hombros anchos). 0 si no hay énfasis superior.
- cranial_expansion: 0.4–0.8 para expansión lateral en zona cefálica (tocado ancho, aureola, cabeza expandida). 0 si la cabeza es compacta.
- central_action: 0.5–0.9 para composición con gesto central legible (brazos, manos, acción ritual en centro). 0 si no hay acción central.
- base_mass: 0.5–0.9 para figura con peso inferior concentrado (soporte, plataforma, masa estabilizadora). 0 si la base es ligera.
- symmetry_strength: gradiente 0–0.85 (0=libre, 0.85=espejo casi total). Usar en vez de 'symmetry' cuando se quiera simetría graduada en lugar de binaria.
- ornament_distribution: 'peripheral'=decoración en periferia, 'zonal'=bandas ornamentales, 'central'=ornamento en núcleo, 'none'=sin efecto ornamental.`

// ─── Vite config ──────────────────────────────────────────────────────────────

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
  plugins: [
    react(),
    {
      name: 'corpus-images',
      generateBundle() {
        // Preserve the image URLs used by the corpus in the production output.
        const emitImages = (directory, outputPath) => {
          for (const entry of readdirSync(directory, { withFileTypes: true })) {
            if (entry.name.startsWith('.')) continue
            const sourcePath = resolve(directory, entry.name)
            const fileName = `${outputPath}/${entry.name}`
            if (entry.isDirectory()) {
              emitImages(sourcePath, fileName)
            } else if (entry.isFile()) {
              this.emitFile({ type: 'asset', fileName, source: readFileSync(sourcePath) })
            }
          }
        }
        emitImages(resolve('corpus/images'), 'corpus/images')
      },
      configureServer(server) {
        server.middlewares.use('/corpus/images', (req, res, next) => {
          const file = resolve('corpus/images', req.url.replace(/^\//, ''))
          if (existsSync(file)) {
            res.end(readFileSync(file))
          } else {
            next()
          }
        })
      },
    },
    {
      name: 'ai-query',
      configureServer(server) {
        server.middlewares.use('/api/ai-query', async (req, res) => {
          if (req.method !== 'POST') {
            res.writeHead(405).end(JSON.stringify({ error: 'Method not allowed' }))
            return
          }

          // Read body
          let body = ''
          req.on('data', chunk => { body += chunk })
          req.on('end', async () => {
            try {
              const { query } = JSON.parse(body)
              if (!query?.trim()) {
                res.writeHead(400, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'Parámetro "query" requerido' }))
                return
              }

              const apiKey = env.OPENAI_API_KEY
              if (!apiKey) {
                res.writeHead(500, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'OPENAI_API_KEY no configurada en .env' }))
                return
              }

              // Build corpus context
              const corpusContext = buildCorpusContext(query)
              const userMessage = corpusContext
                ? `Consulta: ${query}\n\nEntradas del corpus relevantes:\n\n${corpusContext}`
                : `Consulta: ${query}\n\n(No se encontraron entradas relevantes en el corpus — usa modo 'external')`

              // Call OpenAI
              const { default: OpenAI } = await import('openai')
              const openai = new OpenAI({ apiKey })

              const response = await openai.responses.create({
                model : 'gpt-4o',
                input : [
                  { role: 'system', content: SYSTEM_PROMPT },
                  { role: 'user',   content: userMessage   },
                ],
              })

              const text = response.output_text?.trim() ?? ''

              // Parse JSON response
              let parsed
              try {
                parsed = JSON.parse(text)
              } catch {
                // Try to extract JSON from response if it contains extra text
                const match = text.match(/\{[\s\S]*\}/)
                if (match) {
                  parsed = JSON.parse(match[0])
                } else {
                  res.writeHead(502, { 'Content-Type': 'application/json' })
                  res.end(JSON.stringify({ error: 'OpenAI no devolvió JSON válido', raw: text.slice(0, 300) }))
                  return
                }
              }

              res.writeHead(200, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify(parsed))
            } catch (err) {
              res.writeHead(500, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: err.message }))
            }
          })
        })
      },
    },
  ],
  }
})
