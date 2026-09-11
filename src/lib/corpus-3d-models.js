import entries from '../../corpus/entries.json' with { type: 'json' }

// Compatibility projection, never a second model registry.
function linkedModel(entry) {
  const model = entry?.modelo_3d
  if (!model?.vinculado || model.correspondencia !== 'verificada' || !model.url) return null
  return {
    id: entry.id,
    url: model.url,
    presetId: model.presetId,
    representation: model.condicion === 'reinterpretacion'
      ? `Reinterpretación digital${model.autor ? ` · ${model.autor}` : ''}`
      : model.condicion === 'reconstruccion' ? 'Reconstrucción digital' : null,
    attributionNote: model.nota_atribucion,
  }
}

export const CORPUS_3D_MODELS = Object.fromEntries(entries.map(entry => [entry.id, linkedModel(entry)]).filter(([, model]) => model))

export function getCorpus3DModel(entryId) {
  return CORPUS_3D_MODELS[entryId] ?? null
}

export function getModeledCorpusEntries(corpusEntries) {
  return corpusEntries.filter(entry => linkedModel(entry))
}
