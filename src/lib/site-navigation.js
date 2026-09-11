export function siteView(location) {
  const path = (location.hash?.startsWith('#/') ? location.hash.slice(1) : location.pathname || '/').split('?')[0]
  if (path === '/biblioteca' || path.startsWith('/pieza/')) return 'archive'
  if (path === '/laboratorio' || path === '/lab') return 'lab'
  if (path === '/volumen') return 'volume'
  return 'home'
}

export function navigateSite(view) {
  const paths = { home: '/inicio', lab: '/laboratorio', volume: '/volumen', archive: '/biblioteca' }
  window.location.hash = paths[view] || '/inicio'
}
