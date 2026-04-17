// ─── Adaptador IA — Ancestral Flux ───────────────────────────────────────────
//
// Envía una consulta en texto libre al endpoint local /api/ai-query,
// que construye el contexto del corpus, llama a OpenAI y devuelve
// una respuesta conforme al contrato AI definido en ai-contract.js.
//
// Uso:
//   import { queryAI } from './ai-adapter.js'
//   const result = await queryAI('figura chamánica radial')
//   // result: { ok, profile, error? }
//
// El resultado es compatible directamente con onQueryResult(result.profile).

import { processAIResponse } from './corpus-translate.js'

export async function queryAI(text) {
  if (!text?.trim()) {
    return { ok: false, error: 'Consulta vacía' }
  }

  let raw
  try {
    const res = await fetch('/api/ai-query', {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify({ query: text.trim() }),
    })

    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      return { ok: false, error: body.error ?? `Error HTTP ${res.status}` }
    }

    raw = await res.json()
  } catch (e) {
    return { ok: false, error: `Red: ${e.message}` }
  }

  return processAIResponse(raw)
}
