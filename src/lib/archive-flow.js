export const pieceName = piece => piece.nombre?.trim() || piece.tipologia?.trim() || 'Pieza sin nombre'
export const hasModel = piece => Boolean(piece.modelo_3d?.vinculado && piece.modelo_3d?.url && piece.modelo_3d?.correspondencia === 'verificada' && piece.datos_tecnicos?.modelo_3d?.disponible)
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function filterPieces(pieces, { buscar = '', cultura = '', modelo = '' } = {}) {
  const terms = normalize(buscar).trim().split(/\s+/).filter(Boolean)
  return pieces.filter(piece => {
    if (cultura && piece.cultura !== cultura) return false
    if (modelo === 'con' && !hasModel(piece)) return false
    if (modelo === 'sin' && hasModel(piece)) return false
    const text = normalize([piece.id, pieceName(piece), piece.cultura, piece.procedencia, piece.material, piece.descripcion, ...(piece.tags ?? [])].join(' '))
    return terms.every(term => text.includes(term))
  })
}

export function parseArchiveRoute(hash) {
  const [pathname, query = ''] = hash.replace(/^#/, '').split('?')
  const params = new URLSearchParams(query)
  let id = null
  try { if (pathname?.startsWith('/pieza/')) id = decodeURIComponent(pathname.slice(7)) } catch { id = '__invalid__' }
  return { id, filters: { buscar: params.get('buscar') || '', cultura: params.get('cultura') || '', modelo: params.get('modelo') || '' } }
}

export function archiveHref(id, filters = {}) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  return `#/${id ? `pieza/${encodeURIComponent(id)}` : 'biblioteca'}${params.size ? `?${params}` : ''}`
}

export function sourceUrl(reference) {
  try { const url = new URL(reference); return ['http:', 'https:'].includes(url.protocol) ? url.href : null } catch { return null }
}
