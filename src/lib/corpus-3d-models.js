const FIGURE_MODEL_BASE = '/assets/models/jama-coaque/figura%20antropomorfa'

export const CORPUS_3D_MODELS = {
  jc_001: {
    presetId: 'figura',
    url: `${FIGURE_MODEL_BASE}/jc_001_figura_antropomorfa_base_01.glb`,
  },
  jc_003: {
    presetId: 'figura',
    url: `${FIGURE_MODEL_BASE}/jc_002_figura_antropomorfa_base_02.glb`,
  },
}

export function getCorpus3DModel(entryId) {
  if (!entryId) return null
  const model = CORPUS_3D_MODELS[entryId]
  return model ? { id: entryId, ...model } : null
}

export function getModeledCorpusEntries(entries) {
  return entries.filter(entry => Boolean(CORPUS_3D_MODELS[entry.id]))
}
