const clamp01 = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0))

const BASE_PRIMITIVE = {
  central: 'superellipsoid',
  periferico: 'compressed-superellipsoid',
  periférico: 'compressed-superellipsoid',
  uniforme: 'superellipsoid',
  axial: 'axial-superellipsoid',
  basal: 'weighted-superellipsoid',
}

export function translate2DGrammarToSdfParams(input = {}) {
  const centro = clamp01(input.centro)
  const jerarquia = clamp01(input.jerarquia)
  const simetria = clamp01(input.simetria)
  const accion = clamp01(input.accion)
  const baseKey = String(input.base ?? 'uniforme').toLowerCase()

  const primitiveType = BASE_PRIMITIVE[baseKey] ?? 'superellipsoid'

  return {
    coreMass: clamp01(0.42 + centro * 0.42 + jerarquia * 0.16),
    radialCompression: clamp01(0.18 + jerarquia * 0.34 + simetria * 0.18 - accion * 0.10),
    primaryVolumeScale: clamp01(0.56 + jerarquia * 0.28 + centro * 0.12 + (baseKey === 'basal' ? 0.10 : 0)),
    axialMirrorWeight: simetria,
    twistAmount: clamp01(accion * 0.70 + (1 - simetria) * 0.22),
    bendAmount: clamp01(accion * 0.42 + (1 - simetria) * 0.25 + (baseKey === 'periferico' || baseKey === 'periférico' ? 0.12 : 0)),
    primitiveType,
  }
}

export function grammarStateToSdfInput(grammar = {}) {
  return {
    centro: clamp01(((grammar.centerBias ?? 1.0) - 0.3) / 2.2),
    jerarquia: clamp01(grammar.upperHierarchy ?? 0),
    simetria: clamp01(grammar.symmetryStrength ?? 0),
    accion: clamp01(grammar.centralAction ?? 0),
    base: grammar.ornamentDistribution ?? 'uniforme',
  }
}

export function sdfParamsToShaderControls(sdfParams = {}) {
  const coreMass = clamp01(sdfParams.coreMass)
  const radialCompression = clamp01(sdfParams.radialCompression)
  const primaryVolumeScale = clamp01(sdfParams.primaryVolumeScale)
  const axialMirrorWeight = clamp01(sdfParams.axialMirrorWeight)
  const twistAmount = clamp01(sdfParams.twistAmount)
  const bendAmount = clamp01(sdfParams.bendAmount)

  return {
    taper: radialCompression * 0.52 - coreMass * 0.10,
    twist: twistAmount * Math.PI * 0.5,
    bend: (bendAmount - axialMirrorWeight * 0.28) * 0.85,
    cavityY: 0.46 - primaryVolumeScale * 0.42,
    cavityRadius: 0.18 + (1 - coreMass) * 0.18 + twistAmount * 0.16,
    blend: 0.30 + (coreMass * 0.28) + (axialMirrorWeight * 0.22),
  }
}
