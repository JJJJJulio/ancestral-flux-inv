import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { archiveHref, filterPieces, hasModel, parseArchiveRoute, pieceName, sourceUrl } from './lib/archive-flow.js'
import './archive.css'

const text = value => typeof value === 'string' && value.trim() ? value : 'No documentado'
const condition = value => ({ fotografia_objeto: 'Fotografía del objeto', digitalizacion: 'Digitalización del objeto', reconstruccion: 'Reconstrucción digital', reinterpretacion: 'Reinterpretación digital' }[value] || 'Sin determinar')
const statusName = value => ({ COMPLETA: 'Completa', INCOMPLETA: 'Incompleta', BLOQUEADA: 'Bloqueada', PENDIENTE: 'Pendiente' }[value] || 'Pendiente')

class ViewBoundary extends Component {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  render() { return this.state.error ? <div role="alert"><p>No se pudo abrir el visor 3D.</p><button onClick={this.props.onRetry}>Reintentar visor</button></div> : this.props.children }
}

function PieceImage({ piece, detail = false }) {
  const [state, setState] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const path = piece.imagen_fuente?.ruta
  if (!path || state === 'error') return <div className={`af-image af-image-fallback ${detail ? 'af-image-detail' : ''}`}><p>{path ? 'No se pudo cargar la imagen.' : 'Imagen pendiente.'}</p>{path && <button onClick={() => { setAttempt(n => n + 1); setState('loading') }}>Reintentar imagen</button>}</div>
  return <div className={`af-image ${detail ? 'af-image-detail' : ''}`} aria-busy={state === 'loading'}>
    {state === 'loading' && <span className="af-image-loading">Cargando imagen…</span>}
    <img key={attempt} src={`/${path}${attempt ? `?reintento=${attempt}` : ''}`} alt={`${piece.id.toUpperCase()} — ${pieceName(piece)}`} loading={detail ? 'eager' : 'lazy'} onLoad={() => setState('ready')} onError={() => setState('error')} />
  </div>
}

function ModelSection({ piece }) {
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const Viewer = useMemo(() => lazy(() => import('./components/ArchiveModel.jsx')), [attempt])
  const retry = () => setAttempt(n => n + 1)
  if (!hasModel(piece)) return <section className="af-section" aria-labelledby="model-title"><h2 id="model-title">Modelo 3D pendiente</h2><p>Esta pieza todavía no tiene un modelo 3D disponible para explorar. Puedes consultar su imagen y los datos de la ficha.</p>{piece.modelos_descartados?.length > 0 && <p>El archivo recibido no corresponde a esta pieza y permanece sin enlazar.</p>}</section>
  const model = piece.modelo_3d
  return <section className="af-section" aria-labelledby="model-title">
    <h2 id="model-title">Modelo 3D disponible</h2>
    <p><strong>{condition(model.condicion)}</strong>{model.autor ? ` · ${model.autor}` : ''}</p>
    <p>{model.condicion === 'reinterpretacion' ? 'Interpretación creada a partir de una imagen de referencia; no es un escaneo del objeto original.' : model.condicion === 'reconstruccion' ? 'Reconstrucción digital de la pieza; no es el objeto original.' : 'La condición de esta representación digital está pendiente de documentar.'}</p>
    {model.nota_atribucion && <p className="af-notice">{model.nota_atribucion}</p>}
    {!open ? <button onClick={() => setOpen(true)}>Ver modelo 3D{piece.datos_tecnicos?.modelo_3d?.bytes ? ` (${Math.ceil(piece.datos_tecnicos.modelo_3d.bytes / 1024 / 1024)} MB)` : ''}</button> : <>
      <ViewBoundary key={attempt} onRetry={retry}><Suspense fallback={<p role="status">Preparando visor 3D…</p>}><Viewer modelUrl={model.url} name={pieceName(piece)} onRetry={retry} /></Suspense></ViewBoundary>
      <button className="af-close-model" onClick={() => setOpen(false)}>Cerrar modelo 3D</button>
    </>}
  </section>
}

function PieceDetail({ piece, pieces, filters, onExperiment }) {
  const position = pieces.findIndex(p => p.id === piece.id)
  const reference = piece.fuente_verificable?.referencia
  const url = sourceUrl(reference)
  return <>
    <nav className="af-piece-nav" aria-label="Navegación de piezas"><a href={archiveHref(null, filters)}>← Volver a biblioteca</a><div>{position > 0 ? <a href={archiveHref(pieces[position - 1].id, filters)}>← Anterior</a> : <span>Primera pieza</span>}<span>{position + 1} / {pieces.length}</span>{position >= 0 && position < pieces.length - 1 ? <a href={archiveHref(pieces[position + 1].id, filters)}>Siguiente →</a> : <span>Última pieza</span>}</div></nav>
    <div className="af-piece-heading"><div><p className="af-code">{piece.id.toUpperCase()} / ARCHIVO ACTIVO</p><h1 tabIndex="-1" id="af-heading">{pieceName(piece)}</h1></div><button className="af-experiment" onClick={() => onExperiment?.(piece)}>Experimentar con esta pieza →</button></div>
    {!piece.nombre && <p className="af-muted">Nombre pendiente. Se muestra la descripción tipológica existente.</p>}
    <div className="af-piece-flow" aria-label="Proceso de transformación"><span className="is-active">01 · pieza</span><i/><span>02 · lectura formal</span><i/><span>03 · gramática</span><i/><span>04 · patrón</span><i/><span>05 · volumen</span></div>
    <div className="af-detail-grid"><div><PieceImage piece={piece} detail /><p className="af-caption">Imagen fuente · {condition(piece.imagen_fuente?.condicion)}<br />Crédito: {text(piece.imagen_fuente?.credito)}</p><ModelSection piece={piece} /></div>
      <div>
        <section className="af-section"><h2>Datos de la pieza</h2><dl>{[['Cultura', piece.cultura], ['Procedencia', piece.procedencia], ['Periodo', piece.periodo], ['Material', piece.material], ['Técnica', piece.tecnica], ['Colección', piece.coleccion], ['Número de objeto', piece.numero_objeto], ['Dimensiones', piece.dimensiones]].filter(([, value]) => typeof value === 'string' && value.trim()).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{piece.descripcion && <p>{piece.descripcion}</p>}</section>
        <section className="af-section"><h2>Fuente y documentación</h2>{url ? <a href={url} target="_blank" rel="noreferrer">Consultar fuente ↗</a> : reference ? <p>{reference}</p> : <p className="af-muted">Fuente verificable pendiente.</p>}{piece.fuente_verificable?.fecha_consulta && <p>Fecha de consulta: {piece.fuente_verificable.fecha_consulta}</p>}{piece.imagen_fuente?.derechos && <p>Derechos de imagen: {piece.imagen_fuente.derechos}</p>}<p>Verificación: {text(piece.estado_verificacion).replaceAll('_', ' ')}</p><p>Estado documental: <strong>{statusName(piece.estado_documental)}</strong></p><p>Integración 3D: <strong>{statusName(piece.estado_integracion)}</strong></p>
          {piece.contradicciones?.filter(c => c.estado === 'pendiente').map((c, i) => <p className="af-notice" key={i}>{c.descripcion}</p>)}
          {!!piece.motivos_completitud?.documental?.length && <details><summary>Información documental pendiente</summary><ul>{piece.motivos_completitud.documental.map((m, i) => <li key={i}>{m}</li>)}</ul></details>}
        </section>
      </div>
    </div>
  </>
}

export default function ArchiveApp({ onExperiment }) {
  const [route, setRoute] = useState(() => parseArchiveRoute(window.location.hash || `#${window.location.pathname}${window.location.search}`))
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const main = useRef(null)
  useEffect(() => { const update = () => setRoute(parseArchiveRoute(window.location.hash || `#${window.location.pathname}${window.location.search}`)); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update) }, [])
  useEffect(() => {
    let active = true
    setError(false)
    import('../corpus/entries.json').then(module => { if (!Array.isArray(module.default)) throw new Error('Invalid corpus'); if (active) setData(module.default) }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [])
  const filtered = useMemo(() => filterPieces(data ?? [], route.filters), [data, route.filters])
  const piece = data?.find(p => p.id === route.id)
  useEffect(() => { if (!data) return; document.title = piece ? `${piece.id.toUpperCase()} · ${pieceName(piece)} — Ancestral Flux` : 'Biblioteca — Ancestral Flux'; main.current?.querySelector('h1')?.focus({ preventScroll: true }); window.scrollTo(0, 0) }, [route.id, data, piece])
  const setFilter = (key, value) => {
    const next = { ...route.filters, [key]: value }
    const href = archiveHref(null, next)
    window.history.replaceState(null, '', href)
    setRoute(parseArchiveRoute(href))
  }
  const cultures = [...new Set((data ?? []).map(p => p.cultura).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
  return <div className="af-archive"><a className="af-skip" href="#af-main" onClick={event => { event.preventDefault(); main.current?.focus() }}>Saltar al contenido</a><header className="af-header"><a className="af-archive-brand" href="#/inicio"><span aria-hidden="true"/>Ancestral Flux</a><nav aria-label="Secciones del sitio"><a href="#/inicio">Inicio</a><a href="#/laboratorio">Laboratorio</a><a href="#/volumen">Volumen 3D</a><a href={archiveHref(null)} aria-current="page">Biblioteca</a></nav></header><main id="af-main" ref={main} tabIndex="-1">
    {error ? <div role="alert"><h1>No se pudo cargar la biblioteca</h1><p>Intenta cargarla de nuevo.</p><button onClick={() => window.location.reload()}>Reintentar biblioteca</button></div> : !data ? <p role="status" className="af-loading">Cargando biblioteca…</p> : route.id ? piece ? <PieceDetail key={piece.id} piece={piece} filters={route.filters} pieces={filtered.some(p => p.id === piece.id) ? filtered : data} onExperiment={onExperiment} /> : <div><h1>Pieza no encontrada</h1><p>La dirección no corresponde a una pieza del corpus.</p><a href={archiveHref(null, route.filters)}>Volver a biblioteca</a></div> : <>
      <section className="af-library-intro"><p className="af-code">ARCHIVO / 36 REGISTROS</p><h1 tabIndex="-1" id="af-heading">Biblioteca del corpus</h1><p>Explora las piezas como fuentes de relaciones, reglas y transformaciones. Cada registro puede abrir una lectura documental o activar el laboratorio.</p><div aria-hidden="true"><span>PIEZA</span><i/><span>GRAMÁTICA</span><i/><span>PATRÓN</span><i/><span>VOLUMEN</span></div></section>
      <div className="af-filters"><label>Buscar piezas<input type="search" value={route.filters.buscar} onChange={e => setFilter('buscar', e.target.value)} placeholder="ID, nombre, material o descripción" /></label><label>Cultura<select value={route.filters.cultura} onChange={e => setFilter('cultura', e.target.value)}><option value="">Todas las culturas</option>{cultures.map(c => <option key={c}>{c}</option>)}</select></label><label>Modelo 3D<select value={route.filters.modelo} onChange={e => setFilter('modelo', e.target.value)}><option value="">Todas las piezas</option><option value="con">Con modelo 3D</option><option value="sin">Sin modelo 3D</option></select></label><a href={archiveHref(null)}>Limpiar filtros</a></div>
      <p role="status" aria-live="polite" className="af-result-count">{filtered.length} de {data.length} piezas / selección documental activa</p>
      {!filtered.length ? <section className="af-empty"><h2>No hay piezas con estos criterios</h2><p>Prueba otra búsqueda o elimina los filtros.</p><a href={archiveHref(null)}>Mostrar todas las piezas</a></section> : <ul className="af-library">{filtered.map((p, index) => <li key={p.id} className={`af-card ${index % 9 === 0 ? 'af-card-featured' : ''}`}><span className="af-card-index">{String(index + 1).padStart(2, '0')}</span><PieceImage piece={p} /><div className="af-card-body"><p className="af-code">{p.id.toUpperCase()} / {statusName(p.estado_documental)}</p><h2><a href={archiveHref(p.id, route.filters)}>{pieceName(p)}</a></h2><p>{text(p.cultura)}</p><p className={`af-model-state ${hasModel(p) ? 'is-ready' : ''}`}>{hasModel(p) ? '● Modelo 3D disponible' : '○ Modelo 3D pendiente'}</p>{p.estado_documental === 'BLOQUEADA' && <p className="af-notice">Datos en conflicto</p>}<a className="af-open-piece" href={archiveHref(p.id, route.filters)} aria-label={`Abrir ficha ${p.id.toUpperCase()}`}>Abrir ficha →</a></div></li>)}</ul>}
    </>}
  </main></div>
}
