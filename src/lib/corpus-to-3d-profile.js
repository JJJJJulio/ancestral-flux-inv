const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

const FAMILY_PROFILES = {
  anthropomorphic_axis: {
    baseRadius: 0.54, bodyRadius: 0.76, neckRadius: 0.34, headRadius: 1.02,
    neckY: 0.09, headY: 0.18, flatness: 1.00, nBase: 2.50, mBase: 2.20,
  },
  mask_frontality: {
    baseRadius: 0.50, bodyRadius: 0.72, neckRadius: 0.24, headRadius: 1.26,
    neckY: 0.10, headY: 0.11, flatness: 0.74, nBase: 2.15, mBase: 1.72,
  },
  ceremonial_vessel: {
    baseRadius: 0.62, bodyRadius: 0.96, neckRadius: 0.46, headRadius: 0.68,
    neckY: 0.06, headY: 0.30, flatness: 0.94, nBase: 1.82, mBase: 1.48,
  },
  modular_pattern_volume: {
    baseRadius: 0.56, bodyRadius: 0.80, neckRadius: 0.40, headRadius: 0.94,
    neckY: 0.12, headY: 0.22, flatness: 0.88, nBase: 3.05, mBase: 2.25,
  },
  compressed_core: {
    baseRadius: 0.40, bodyRadius: 0.56, neckRadius: 0.44, headRadius: 0.78,
    neckY: 0.14, headY: 0.28, flatness: 0.28, nBase: 3.75, mBase: 1.32,
  },
  open_crown: {
    baseRadius: 0.44, bodyRadius: 0.62, neckRadius: 0.24, headRadius: 1.34,
    neckY: 0.08, headY: 0.13, flatness: 0.96, nBase: 2.38, mBase: 1.88,
  },
}

export function familyToShaderParams(family, grammar = {}) {
  const prof      = { ...(FAMILY_PROFILES[family] ?? FAMILY_PROFILES.anthropomorphic_axis) }
  const hierarchy = grammar.upperHierarchy   ?? 0
  const cranial   = grammar.cranialExpansion ?? 0
  const compact   = grammar.compactness      ?? 0.35
  const baseMass  = grammar.baseMass         ?? 0
  const regime    = grammar.compositionRegime ?? 'axial'

  // compressed_core distinguishes conical (non-radial) vs planar (radial)
  if (family === 'compressed_core' && regime !== 'radial') {
    prof.flatness   = 1.00
    prof.nBase      = clamp(prof.nBase + 0.45, 3.80, 4.50)
    prof.neckRadius = clamp(prof.neckRadius + 0.06, 0.38, 0.56)
    prof.headRadius = clamp(prof.headRadius - 0.08, 0.60, 0.80)
  }

  prof.headRadius = clamp(prof.headRadius + cranial * 0.18 + hierarchy * 0.08, 0.60, 1.48)
  prof.neckRadius = clamp(prof.neckRadius - hierarchy * 0.05, 0.14, 0.56)
  prof.bodyRadius = clamp(prof.bodyRadius + compact * 0.08, 0.50, 1.06)
  prof.baseRadius = clamp(prof.baseRadius + baseMass * 0.12, 0.26, 0.80)
  prof.headY      = clamp(prof.headY - cranial * 0.04, 0.05, 0.32)

  return {
    family,
    nBase:      prof.nBase,
    mBase:      prof.mBase,
    baseRadius: prof.baseRadius,
    bodyRadius: prof.bodyRadius,
    neckRadius: prof.neckRadius,
    headRadius: prof.headRadius,
    neckY:      prof.neckY,
    headY:      prof.headY,
    flatness:   prof.flatness,
  }
}

export function corpusTo3DProfile(grammar) {
  const family = grammar?.formalFamily ?? 'anthropomorphic_axis'
  return familyToShaderParams(family, grammar)
}
