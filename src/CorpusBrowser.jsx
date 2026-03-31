import { useState, useMemo } from 'react'
import entries from '../corpus/entries.json'
import { searchCorpus } from './lib/corpus-search.js'

const PALETTE_DOTS = {
  Tierra   : '#c87840',
  Obsidiana: '#8484b4',
  Coral    : '#c85f4a',
  Jade     : '#569068',
}

// ─── Result card ──────────────────────────────────────────────────────────────
function ResultCard({ entry: e, score: s, selected, onSelect }) {
  const [hovered, setHovered] = useState(false)
  const isSelected = selected?.id === e.id

  return (
    <button
      onClick={() => onSelect(e)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="w-full flex items-start gap-3.5 px-4 py-4 text-left border-b transition-colors duration-100"
      style={{
        borderColor: '#141414',
        background: isSelected ? '#ffffff07' : hovered ? '#ffffff03' : 'transparent',
      }}>

      {/* Thumbnail */}
      <img
        src={`/${e.image_path}`}
        alt={e.id}
        className="w-14 h-14 object-cover flex-shrink-0"
        style={{ background: '#111' }}
        onError={ev => { ev.currentTarget.style.visibility = 'hidden' }}
      />

      {/* Text */}
      <div className="flex-1 min-w-0 pt-0.5">
        <div className="flex items-baseline justify-between gap-2 mb-1">
          <span className="text-[11px] font-mono"
            style={{ color: isSelected ? '#d0d0d0' : '#666' }}>
            {e.id}
          </span>
          {s !== null && (
            <span className="text-[9px] flex-shrink-0" style={{ color: '#333' }}>{s}</span>
          )}
        </div>

        <p className="text-[10px] leading-snug truncate mb-2.5" style={{ color: '#444' }}>
          {e.tipologia}
        </p>

        {/* Indicators */}
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
              style={{ background: PALETTE_DOTS[e.paleta_sugerida] ?? '#444' }} />
            <span className="text-[8px]" style={{ color: '#383838' }}>{e.paleta_sugerida}</span>
          </span>
          <span style={{ color: '#282828' }}>·</span>
          <span className="text-[8px]" style={{ color: '#383838' }}>{e.modo_lab_sugerido}</span>
        </div>
      </div>
    </button>
  )
}

// ─── Detail subcomponents ─────────────────────────────────────────────────────
function Field({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex gap-4 items-baseline">
      <span className="text-[9px] tracking-[0.14em] uppercase w-28 flex-shrink-0"
        style={{ color: '#3a3a3a' }}>
        {label}
      </span>
      <span className="text-[11px]" style={{ color: '#777' }}>{value}</span>
    </div>
  )
}

function Divider() {
  return <div className="my-6" style={{ borderTop: '1px solid #1a1a1a' }} />
}

function CollapsibleRetrieval({ text }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 mb-2 group">
        <span className="text-[9px] tracking-[0.18em] uppercase" style={{ color: '#333' }}>
          Texto retrieval
        </span>
        <span className="text-[8px] transition-colors duration-150"
          style={{ color: open ? '#555' : '#2a2a2a' }}>
          {open ? '↑' : '↓'}
        </span>
      </button>
      {open && (
        <p className="text-[11px] leading-relaxed" style={{ color: '#474747' }}>
          {text}
        </p>
      )}
    </div>
  )
}

// ─── Entry detail ─────────────────────────────────────────────────────────────
function EntryDetail({ entry: e }) {
  return (
    <div className="max-w-xl">

      {/* Block A — Image + identity */}
      <div className="w-full h-64 overflow-hidden" style={{ background: '#0d0d0d' }}>
        <img
          src={`/${e.image_path}`}
          alt={e.id}
          className="w-full h-full object-cover"
          onError={ev => { ev.currentTarget.style.visibility = 'hidden' }}
        />
      </div>

      <div className="px-8 pt-5 pb-1">
        <div className="flex items-baseline justify-between gap-4">
          <span className="font-mono text-sm" style={{ color: '#c0c0c0' }}>{e.id}</span>
          <span className="text-[9px] tracking-[0.14em] uppercase" style={{ color: '#333' }}>
            {e.cultura}{e.periodo ? ` · ${e.periodo}` : ''}
          </span>
        </div>
        <p className="text-[11px] mt-1 leading-snug" style={{ color: '#555' }}>{e.tipologia}</p>
      </div>

      <div className="px-8">
        <Divider />

        {/* Block B — Translation parameters */}
        <div className="space-y-2 mb-1">
          <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#2e2e2e' }}>
            Traducción al sistema
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-[11px]" style={{ color: '#666' }}>{e.logica_formal}</span>
            <span className="text-[9px]" style={{ color: '#2e2e2e' }}>→</span>
            <span className="text-[11px]" style={{ color: '#888' }}>{e.modo_lab_sugerido}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full"
                style={{ background: PALETTE_DOTS[e.paleta_sugerida] ?? '#444' }} />
              <span className="text-[10px]" style={{ color: '#555' }}>{e.paleta_sugerida}</span>
            </span>
            <span style={{ color: '#282828' }}>·</span>
            <span className="text-[10px]" style={{ color: '#555' }}>
              densidad {e.densidad_sugerida}
            </span>
            <span style={{ color: '#282828' }}>·</span>
            <span className="text-[10px]" style={{ color: '#555' }}>
              var. {e.variacion_sugerida}%
            </span>
          </div>
        </div>

        <Divider />

        {/* Block C — Formal reading */}
        <div className="space-y-2.5 mb-1">
          <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#2e2e2e' }}>
            Lectura formal
          </p>
          <Field label="Composición"     value={e.composicion} />
          <Field label="Simetría"        value={e.simetria} />
          <Field label="Densidad visual" value={e.densidad_visual} />
          <Field label="Peso visual"     value={e.peso_visual} />
          <Field label="Tono dominante"  value={e.tono_dominante} />
          <Field label="Material"        value={e.material} />
          <Field label="Técnica"         value={e.tecnica} />
          <Field label="Motivos"         value={e.motivos?.join(', ')} />
          <Field label="Tags"            value={e.tags?.join(', ')} />
        </div>

        {e.descripcion && (
          <>
            <Divider />
            {/* Block D — Description (primary prose) */}
            <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#2e2e2e' }}>
              Descripción
            </p>
            <p className="text-[11px] leading-relaxed mb-1" style={{ color: '#666' }}>
              {e.descripcion}
            </p>
          </>
        )}

        {(e.texto_retrieval || e.notas_traduccion) && (
          <>
            <Divider />
            {/* Block E — Secondary prose, collapsed */}
            {e.texto_retrieval && (
              <CollapsibleRetrieval text={e.texto_retrieval} />
            )}
            {e.notas_traduccion && (
              <div className="mt-4">
                <p className="text-[9px] tracking-[0.18em] uppercase mb-2" style={{ color: '#2e2e2e' }}>
                  Notas de traducción
                </p>
                <p className="text-[11px] leading-relaxed italic" style={{ color: '#444' }}>
                  {e.notas_traduccion}
                </p>
              </div>
            )}
          </>
        )}

        <div className="h-12" /> {/* bottom breathing room */}
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function CorpusBrowser({ onBack }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)

  const results = useMemo(() => {
    if (!query.trim()) return entries.map(e => ({ entry: e, score: null }))
    return searchCorpus(entries, query)
  }, [query])

  const handleSelect = (entry) => {
    setSelected(prev => prev?.id === entry.id ? null : entry)
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-200 flex flex-col">

      {/* Top bar */}
      <header className="flex items-center justify-between px-6 py-4 border-b border-neutral-900 flex-shrink-0">
        <span className="text-[10px] tracking-[0.22em] uppercase text-neutral-500">
          Ancestral Flux — Corpus
        </span>
        <button
          onClick={onBack}
          className="text-[10px] tracking-widest uppercase text-neutral-600 hover:text-neutral-300 transition-colors duration-200">
          ← Laboratorio
        </button>
      </header>

      {/* Search bar */}
      <div className="px-4 py-3 border-b border-neutral-900 flex-shrink-0">
        <input
          type="text"
          value={query}
          onChange={e => { setQuery(e.target.value); setSelected(null) }}
          placeholder="Buscar en corpus…"
          className="w-full text-xs px-4 py-2.5 outline-none transition-colors"
          style={{
            background: '#0d0d0d',
            color: '#ccc',
            border: '1px solid #1e1e1e',
          }}
          onFocus={ev => { ev.currentTarget.style.borderColor = '#333' }}
          onBlur={ev => { ev.currentTarget.style.borderColor = '#1e1e1e' }}
          autoFocus
        />
        <p className="text-[9px] mt-1.5 px-1" style={{ color: '#2e2e2e' }}>
          {query.trim()
            ? `${results.length} de ${entries.length}`
            : `${entries.length} entradas`}
        </p>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">

        {/* Results list */}
        <div className="w-72 flex-shrink-0 overflow-y-auto border-r border-neutral-900">
          {results.length === 0
            ? <p className="px-4 py-6 text-[10px]" style={{ color: '#2e2e2e' }}>Sin resultados.</p>
            : results.map(({ entry: e, score: s }) => (
                <ResultCard
                  key={e.id}
                  entry={e}
                  score={s}
                  selected={selected}
                  onSelect={handleSelect}
                />
              ))
          }
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto">
          {selected
            ? <EntryDetail entry={selected} />
            : (
              <div className="flex items-center justify-center h-full">
                <p className="text-[10px]" style={{ color: '#222' }}>
                  Selecciona una entrada
                </p>
              </div>
            )
          }
        </div>
      </div>
    </div>
  )
}
