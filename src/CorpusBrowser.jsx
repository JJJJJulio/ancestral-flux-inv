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
      className="w-full flex items-start gap-3 px-4 py-3 text-left border-b border-neutral-900 transition-colors duration-100"
      style={{ background: isSelected ? '#ffffff08' : hovered ? '#ffffff04' : 'transparent' }}>
      <img
        src={`/${e.image_path}`}
        alt={e.id}
        className="w-10 h-10 object-cover flex-shrink-0 bg-neutral-900"
        onError={ev => { ev.currentTarget.style.visibility = 'hidden' }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-neutral-400">{e.id}</span>
          {s !== null && (
            <span className="text-[9px] text-neutral-700 flex-shrink-0">{s} pts</span>
          )}
        </div>
        <p className="text-[10px] text-neutral-600 truncate mt-0.5 leading-snug">{e.tipologia}</p>
        <div className="flex items-center gap-2 mt-1.5">
          <span className="text-[9px] text-neutral-700">{e.modo_lab_sugerido}</span>
          <span className="text-neutral-800 text-[9px]">·</span>
          <span className="inline-flex items-center gap-1 text-[9px] text-neutral-700">
            <span className="w-1.5 h-1.5 rounded-full inline-block flex-shrink-0"
              style={{ background: PALETTE_DOTS[e.paleta_sugerida] ?? '#555' }} />
            {e.paleta_sugerida}
          </span>
        </div>
      </div>
    </button>
  )
}

// ─── Entry detail ─────────────────────────────────────────────────────────────
function Field({ label, value }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="flex gap-4 items-baseline">
      <span className="text-[9px] tracking-[0.14em] uppercase text-neutral-700 w-32 flex-shrink-0">{label}</span>
      <span className="text-[11px] text-neutral-400">{value}</span>
    </div>
  )
}

function EntryDetail({ entry: e }) {
  return (
    <div className="p-8 max-w-2xl">
      {/* Header */}
      <div className="flex items-start gap-6 mb-8">
        <img
          src={`/${e.image_path}`}
          alt={e.id}
          className="w-44 h-44 object-cover bg-neutral-900 flex-shrink-0"
          onError={ev => { ev.currentTarget.style.visibility = 'hidden' }}
        />
        <div className="space-y-1.5 pt-1">
          <p className="font-mono text-neutral-200 text-sm">{e.id}</p>
          <p className="text-[11px] text-neutral-400 leading-snug">{e.tipologia}</p>
          <p className="text-[10px] text-neutral-700 mt-1">
            {e.cultura}{e.periodo ? ` · ${e.periodo}` : ''}
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3">
            <Field label="Modo lab" value={e.modo_lab_sugerido} />
            <Field label="Paleta" value={e.paleta_sugerida} />
            <Field label="Densidad" value={e.densidad_sugerida} />
            <Field label="Variación" value={e.variacion_sugerida !== null ? `${e.variacion_sugerida}%` : null} />
          </div>
        </div>
      </div>

      {/* Fields */}
      <div className="space-y-2.5 mb-7">
        <Field label="Lógica formal"   value={e.logica_formal} />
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

      {/* Prose fields */}
      {e.descripcion && (
        <ProseBlock label="Descripción" text={e.descripcion} />
      )}
      {e.texto_retrieval && (
        <ProseBlock label="Texto retrieval" text={e.texto_retrieval} muted />
      )}
      {e.notas_traduccion && (
        <ProseBlock label="Notas de traducción" text={e.notas_traduccion} italic muted />
      )}
    </div>
  )
}

function ProseBlock({ label, text, muted = false, italic = false }) {
  return (
    <div className="mb-5">
      <p className="text-[9px] tracking-[0.18em] uppercase text-neutral-700 mb-2">{label}</p>
      <p className={[
        'text-[11px] leading-relaxed',
        muted ? 'text-neutral-600' : 'text-neutral-400',
        italic ? 'italic' : '',
      ].join(' ')}>
        {text}
      </p>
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
          className="w-full bg-neutral-900 text-neutral-200 text-xs px-4 py-2.5 outline-none border border-neutral-800 focus:border-neutral-600 transition-colors"
          autoFocus
        />
        <p className="text-[9px] text-neutral-700 mt-1.5 px-1">
          {query.trim()
            ? `${results.length} resultado${results.length !== 1 ? 's' : ''} · ${entries.length} entradas`
            : `${entries.length} entradas · escribe para filtrar`}
        </p>
      </div>

      {/* Body: list + detail */}
      <div className="flex flex-1 overflow-hidden">
        {/* Results list */}
        <div className="w-72 flex-shrink-0 overflow-y-auto border-r border-neutral-900">
          {results.length === 0
            ? <p className="px-4 py-6 text-[10px] text-neutral-700">Sin resultados.</p>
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
                <p className="text-[10px] text-neutral-800">
                  Selecciona una entrada para ver el detalle
                </p>
              </div>
            )
          }
        </div>
      </div>
    </div>
  )
}
