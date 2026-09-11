import { useState, useMemo } from 'react'
import entries from '../corpus/entries.json'
import { searchCorpus } from './lib/corpus-search.js'
import { translateEntry, profileToLabParams, buildHybridProfile, processAIResponse } from './lib/corpus-translate.js'
import { DEV_PROFILES } from './lib/dev-profiles.js'
import { interpretQuery, findCandidates } from './lib/query-interpreter.js'
import { queryAI } from './lib/ai-adapter.js'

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
      className="w-full flex items-start gap-4 px-4 py-5 text-left border-b transition-colors duration-100"
      style={{
        borderColor: '#141414',
        background: isSelected ? '#ffffff07' : hovered ? '#ffffff03' : 'transparent',
      }}>

      {/* Thumbnail */}
      <img
        src={`/${e.imagen_fuente.ruta}`}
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

        <p className="text-[10px] leading-snug truncate mb-2.5" style={{ color: '#555' }}>
          {e.tipologia}
        </p>

        {/* Indicators */}
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
              style={{ background: PALETTE_DOTS[e.paleta_sugerida] ?? '#444' }} />
            <span className="text-[8px]" style={{ color: '#4e4e4e' }}>{e.paleta_sugerida}</span>
          </span>
          <span style={{ color: '#3a3a3a' }}>·</span>
          <span className="text-[8px]" style={{ color: '#4e4e4e' }}>{e.modo_lab_sugerido}</span>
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
        style={{ color: '#4a4a4a' }}>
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
function EntryDetail({ entry: e, onApply }) {
  return (
    <div className="max-w-xl">

      {/* Block A — Image + identity */}
      <div className="w-full h-72 overflow-hidden flex items-center justify-center" style={{ background: '#0d0d0d' }}>
        <img
          src={`/${e.imagen_fuente.ruta}`}
          alt={e.id}
          className="w-full h-full object-contain"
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

      {onApply && (
        <div className="px-8 pt-4 pb-1">
          <button
            onClick={() => onApply(translateEntry(e), {
              label     : e.tipologia,
              id        : e.id,
              image_path: e.imagen_fuente.ruta,
              sourceType: 'corpus-entry',
            })}
            className="text-[9px] tracking-[0.18em] uppercase px-4 py-2 transition-colors duration-150"
            style={{ border: '1px solid #2a2a2a', color: '#555' }}
            onMouseEnter={ev => { ev.currentTarget.style.borderColor = '#444'; ev.currentTarget.style.color = '#aaa' }}
            onMouseLeave={ev => { ev.currentTarget.style.borderColor = '#2a2a2a'; ev.currentTarget.style.color = '#555' }}>
            Abrir en laboratorio →
          </button>
        </div>
      )}

      <div className="px-8">
        <Divider />

        {/* Block B — Translation parameters */}
        <div className="space-y-2 mb-1">
          <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#3a3a3a' }}>
            Traducción al sistema
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-[11px]" style={{ color: '#666' }}>{e.logica_formal}</span>
            <span className="text-[9px]" style={{ color: '#3a3a3a' }}>→</span>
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
          <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#3a3a3a' }}>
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
            <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#3a3a3a' }}>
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
                <p className="text-[9px] tracking-[0.18em] uppercase mb-2" style={{ color: '#3a3a3a' }}>
                  Notas de traducción
                </p>
                <p className="text-[11px] leading-relaxed italic" style={{ color: '#585858' }}>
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

// ─── QueryResultDetail ────────────────────────────────────────────────────────
// Muestra la respuesta estructurada de una consulta interpretada localmente.
// Simula lo que devolvería una futura capa IA/RAG antes de activar el lab.
// Se renderiza en el panel de detalle derecho, igual que EntryDetail.

// Etiquetas legibles para los parámetros del laboratorio
const PARAM_LABEL = {
  modo_lab_sugerido  : 'modo',
  paleta_sugerida    : 'paleta',
  composition_regime : 'régimen',
  connection_style   : 'conexiones',
  module_family      : 'módulos',
  densidad_sugerida  : 'densidad',
  variacion_sugerida : 'variación',
  center_bias        : 'center bias',
}

function QueryResultDetail({ profile, onApply, onQueryResult }) {
  const s         = profile.labSuggestion
  const qi        = profile.metadata.queryInterpretation ?? {}
  const retrieval = profile.metadata.retrieval ?? null

  const [synthesis, setSynthesis] = useState(new Set())

  // Candidatas universales: usa las del corpus-retrieval si existen,
  // o calcula las más cercanas a partir del texto formal del perfil.
  const candidates = useMemo(() => {
    if (retrieval?.candidates?.length > 0) return retrieval.candidates
    const queryText = [
      profile.formalTraits?.composicion ?? '',
      profile.formalTraits?.logicaFormal ?? '',
      (profile.formalTraits?.formasDominantes ?? []).join(' '),
      profile.metadata?.label ?? '',
    ].join(' ').trim()
    return findCandidates(queryText, 3)
  }, [profile.id])   // eslint-disable-line react-hooks/exhaustive-deps

  function toggleSynthesis(entryId) {
    setSynthesis(prev => {
      const next = new Set(prev)
      if (next.has(entryId)) next.delete(entryId)
      else if (next.size < 2) next.add(entryId)
      return next
    })
  }

  function handleSynthesize() {
    const [idA, idB] = [...synthesis]
    const eA = entries.find(e => e.id === idA)
    const eB = entries.find(e => e.id === idB)
    if (eA && eB) onQueryResult(buildHybridProfile(eA, eB))
  }

  // Etiqueta de fuente: visible solo cuando el valor viene de fallback, no de keyword
  function SrcTag({ src }) {
    if (!src || src === 'keyword') return null
    return <span className="text-[8px] ml-2 truncate" style={{ color: '#252525' }}>{src}</span>
  }

  function Row({ label, value, src }) {
    return (
      <div className="flex items-baseline gap-3 py-1.5" style={{ borderBottom: '1px solid #0f0f0f' }}>
        <span className="text-[9px] w-28 flex-shrink-0 tracking-[0.08em]" style={{ color: '#333' }}>
          {label}
        </span>
        <span className="text-[11px]" style={{ color: '#666' }}>{value ?? '—'}</span>
        <SrcTag src={src} />
      </div>
    )
  }

  return (
    <div className="max-w-xl">

      {/* Header */}
      <div className="px-8 pt-6 pb-5" style={{ borderBottom: '1px solid #141414' }}>
        <p className="text-[8px] tracking-[0.22em] uppercase mb-2" style={{ color: '#252525' }}>
          Dev · respuesta del sistema
        </p>
        <p className="text-[9px] mb-4" style={{ color: '#2a2a2a' }}>
          simulación local — futura capa IA / RAG
        </p>
        <p className="font-mono text-[13px] leading-snug" style={{ color: '#777' }}>
          "{profile.formalTraits.composicion ?? profile.metadata.label}"
        </p>
      </div>

      {/* ─── Traza de síntesis (solo perfil híbrido) ──────────────────────── */}
      {profile.metadata.synthesisTrace && (() => {
        const tr = profile.metadata.synthesisTrace
        return (
          <div className="px-8 pt-5 pb-3" style={{ borderBottom: '1px solid #0f0f0f' }}>
            <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#3a3a3a' }}>
              Traza de síntesis
            </p>

            {/* Fuentes */}
            <div className="flex items-baseline gap-3 py-1.5 mb-1" style={{ borderBottom: '1px solid #0a0a0a' }}>
              <span className="text-[9px] w-28 flex-shrink-0 tracking-[0.08em]" style={{ color: '#333' }}>fuentes</span>
              <span className="text-[10px] font-mono" style={{ color: '#7a7a9a' }}>{tr.entryA}</span>
              <span className="text-[9px]" style={{ color: '#333' }}>×</span>
              <span className="text-[10px] font-mono" style={{ color: '#6a6a8a' }}>{tr.entryB}</span>
            </div>

            {/* Parámetros por prioridad */}
            <p className="text-[8px] tracking-[0.14em] uppercase mt-3 mb-1" style={{ color: '#2a4a2a' }}>
              prioridad — de {tr.entryA}
            </p>
            {Object.entries(tr.byPriority).map(([key, { value }]) => (
              <Row key={key} label={PARAM_LABEL[key] ?? key} value={value} />
            ))}

            {/* Parámetros promediados */}
            <p className="text-[8px] tracking-[0.14em] uppercase mt-3 mb-1" style={{ color: '#2a2a4a' }}>
              promedio — {tr.entryA} + {tr.entryB}
            </p>
            {Object.entries(tr.averaged).map(([key, { result, a, b }]) => (
              <Row key={key} label={PARAM_LABEL[key] ?? key} value={`${result}  ←  ${a} + ${b}`} />
            ))}
          </div>
        )
      })()}

      {/* Recuperación del corpus */}
      {retrieval && retrieval.method !== 'hybrid-synthesis' && (
        <div className="px-8 pt-5 pb-2" style={{ borderBottom: '1px solid #0f0f0f' }}>
          <div className="flex items-baseline justify-between mb-3">
            <p className="text-[9px] tracking-[0.18em] uppercase" style={{ color: '#3a3a3a' }}>
              {retrieval.method === 'corpus-retrieval' ? 'Entrada recuperada' : 'Origen'}
            </p>
            <span className="text-[8px]" style={{
              color: retrieval.method === 'corpus-retrieval' ? '#4a6a4a' : '#4a4a2a'
            }}>
              {retrieval.method === 'corpus-retrieval' ? '● corpus' : '○ sintético'}
            </span>
          </div>

          {/* Ancla estructural detectada — visible en ambos métodos */}
          {retrieval.anchor && (
            <div className="flex items-baseline gap-3 py-1.5 mb-1" style={{ borderBottom: '1px solid #0f0f0f' }}>
              <span className="text-[9px] w-28 flex-shrink-0 tracking-[0.08em]" style={{ color: '#4a6a4a' }}>
                ancla A
              </span>
              <span className="text-[11px]" style={{ color: '#5a8a5a' }}>
                {retrieval.anchor.term} → {retrieval.anchor.regime}
              </span>
            </div>
          )}

          {/* Capas de tokens */}
          {retrieval.tokenTiers && (
            <>
              {retrieval.tokenTiers.B?.length > 0 && (
                <Row label="moduladores B" value={retrieval.tokenTiers.B.join(', ')} />
              )}
              {retrieval.tokenTiers.C?.length > 0 && (
                <Row label="moduladores C" value={retrieval.tokenTiers.C.join(', ')} />
              )}
            </>
          )}

          {retrieval.method !== 'corpus-retrieval' && (
            <Row label="razón" value={retrieval.reason ?? 'sin match en corpus'} />
          )}
        </div>
      )}

      {/* ─── Candidatas (siempre disponibles) ──────────────────────────────── */}
      {candidates.length > 0 && (
        <div className="px-8 pt-4 pb-2" style={{ borderBottom: '1px solid #0f0f0f' }}>
          <div className="flex items-baseline justify-between mb-3">
            <p className="text-[9px] tracking-[0.18em] uppercase" style={{ color: '#3a3a3a' }}>
              Candidatas del corpus
            </p>
            <span className="text-[8px]" style={{ color: '#252525' }}>
              {retrieval?.method === 'corpus-retrieval' ? 'por query' : 'por afinidad'}
            </span>
          </div>

          {candidates.map((c, i) => {
            const isMain      = i === 0 && retrieval?.method === 'corpus-retrieval'
            const isSel       = synthesis.has(c.entryId)
            const corpusEntry = entries.find(e => e.id === c.entryId)
            const directTerms = (c.matchedTerms ?? []).filter(t => !t.startsWith('≈'))
            return (
              <div key={c.entryId}
                className="flex items-center gap-3 py-2 cursor-pointer"
                style={{
                  borderBottom: '1px solid #0a0a0a',
                  opacity    : isSel ? 1 : (isMain ? 1 : 0.55),
                  borderLeft : isSel ? '2px solid #4a4a6a' : '2px solid transparent',
                  paddingLeft: isSel ? '2px' : '4px',
                }}
                onClick={() => toggleSynthesis(c.entryId)}>

                {/* Toggle */}
                <span className="text-[8px] w-3 flex-shrink-0 select-none"
                  style={{ color: isSel ? '#6a6a9a' : (isMain ? '#4a6a4a' : '#2a2a2a') }}>
                  {isSel ? '●' : '○'}
                </span>

                {/* Thumbnail */}
                {corpusEntry?.imagen_fuente?.ruta && (
                  <img
                    src={`/${corpusEntry.imagen_fuente.ruta}`}
                    alt={c.entryId}
                    className="w-9 h-9 object-cover flex-shrink-0"
                    style={{ background: '#111' }}
                    onError={ev => { ev.currentTarget.style.display = 'none' }}
                  />
                )}

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span className="text-[10px] font-mono" style={{ color: isMain ? '#888' : '#555' }}>
                      {c.entryId}
                    </span>
                    <span className="text-[8px]" style={{ color: '#2e2e2e' }}>
                      {c.score}pts{c.anchorScore > 0 ? ` · ac:${c.anchorScore}` : ''}
                    </span>
                    {isMain && (
                      <span className="text-[7px] tracking-widest uppercase" style={{ color: '#4a6a4a' }}>principal</span>
                    )}
                  </div>
                  <p className="text-[9px] truncate mb-0.5" style={{ color: '#444' }}>{c.tipologia}</p>
                  {directTerms.length > 0 && (
                    <p className="text-[8px] truncate" style={{ color: '#2a2a2a' }}>
                      {directTerms.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>

                {/* Abrir directo */}
                {corpusEntry && (
                  <button
                    onClick={ev => { ev.stopPropagation(); onApply(translateEntry(corpusEntry), {
                      label     : corpusEntry.tipologia,
                      id        : corpusEntry.id,
                      image_path: corpusEntry.imagen_fuente.ruta,
                      sourceType: 'corpus-entry',
                    }) }}
                    className="text-[9px] flex-shrink-0 px-2 py-1 transition-colors duration-100"
                    style={{ border: '1px solid #1e1e1e', color: '#333', background: 'transparent' }}
                    onMouseEnter={ev => { ev.currentTarget.style.borderColor = '#3a3a3a'; ev.currentTarget.style.color = '#888' }}
                    onMouseLeave={ev => { ev.currentTarget.style.borderColor = '#1e1e1e'; ev.currentTarget.style.color = '#333' }}>
                    →
                  </button>
                )}
              </div>
            )
          })}

          {/* Síntesis */}
          {synthesis.size === 2 && (
            <div className="flex items-center justify-between pt-2 mt-1"
              style={{ borderTop: '1px solid #1a1a1a' }}>
              <span className="text-[8px] font-mono" style={{ color: '#4a4a6a' }}>
                {[...synthesis].join(' × ')}
              </span>
              <button
                onClick={handleSynthesize}
                className="text-[8px] px-3 py-1 transition-colors duration-100"
                style={{ border: '1px solid #3a3a5a', color: '#6a6a9a', background: 'transparent' }}
                onMouseEnter={ev => { ev.currentTarget.style.color = '#9a9aca'; ev.currentTarget.style.borderColor = '#5a5a8a' }}
                onMouseLeave={ev => { ev.currentTarget.style.color = '#6a6a9a'; ev.currentTarget.style.borderColor = '#3a3a5a' }}>
                síntesis →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Rasgos del perfil */}
      <div className="px-8 pt-5 pb-2">
        <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#3a3a3a' }}>
          Parámetros del perfil
        </p>
        <Row label="régimen"     value={s.composition_regime}      src={qi?.regimeSource} />
        <Row label="paleta"      value={s.paleta_sugerida}          src={qi?.paletaSource} />
        <Row label="modo"        value={s.modo_lab_sugerido}        src={qi?.modoSource}  />
        <Row label="center bias" value={s.center_bias}              src={qi?.biasSource}  />
        <Row label="densidad"    value={s.densidad_sugerida} />
        <Row label="variación"   value={`${s.variacion_sugerida}%`} />
        <Row label="conexiones"  value={s.connection_style} />
        <Row label="módulos"     value={s.module_family} />
        {s.vertical_bias      != null && <Row label="vert. bias"    value={s.vertical_bias} />}
        {s.compactness        != null && <Row label="compacidad"    value={s.compactness} />}
        {s.symmetry           != null && s.symmetry !== 'free' && <Row label="simetría"      value={s.symmetry} />}
        {s.symmetry_strength  != null && s.symmetry_strength > 0 && <Row label="sim. fuerza"  value={s.symmetry_strength} />}
        {s.upper_hierarchy    != null && s.upper_hierarchy > 0 && <Row label="jerarq. sup."  value={s.upper_hierarchy} />}
        {s.cranial_expansion  != null && s.cranial_expansion > 0 && <Row label="exp. cefálica" value={s.cranial_expansion} />}
        {s.central_action     != null && s.central_action > 0 && <Row label="acción central" value={s.central_action} />}
        {s.base_mass          != null && s.base_mass > 0 && <Row label="masa base"     value={s.base_mass} />}
        {s.ornament_distribution != null && s.ornament_distribution !== 'none' && <Row label="ornamento"     value={s.ornament_distribution} />}
      </div>

      {/* Metadata */}
      <div className="px-8 pt-4 pb-2">
        <p className="text-[9px] tracking-[0.18em] uppercase mb-3" style={{ color: '#2a2a2a' }}>
          Metadatos
        </p>
        <Row label="type"          value={profile.metadata.type} />
        <Row label="generatedFrom" value={profile.metadata.generatedFrom} />
        <Row label="lógica formal" value={profile.formalTraits.logicaFormal} />
        <Row label="peso visual"   value={profile.formalTraits.pesoVisual} />
        <Row label="id"            value={profile.id} />
      </div>

      {/* Acción */}
      <div className="px-8 pt-5 pb-1">
        <button
          onClick={() => {
            const srcEntry = profile.sourceEntryId
              ? entries.find(e => e.id === profile.sourceEntryId)
              : null
            onApply(profileToLabParams(profile), {
              label     : profile.metadata.label ?? profile.formalTraits?.composicion ?? profile.id,
              id        : profile.id,
              image_path: srcEntry?.imagen_fuente?.ruta ?? null,
              sourceType: profile.metadata.generatedFrom,
            })
          }}
          className="text-[9px] tracking-[0.18em] uppercase px-4 py-2 transition-colors duration-150"
          style={{ border: '1px solid #2a2a2a', color: '#555' }}
          onMouseEnter={ev => { ev.currentTarget.style.borderColor = '#444'; ev.currentTarget.style.color = '#aaa' }}
          onMouseLeave={ev => { ev.currentTarget.style.borderColor = '#2a2a2a'; ev.currentTarget.style.color = '#555' }}>
          Abrir en laboratorio →
        </button>
      </div>

      <div className="h-12" />
    </div>
  )
}

// ─── Dev panel ────────────────────────────────────────────────────────────────
// Simulación local del flujo futuro: consulta → perfil externo → laboratorio.
// El input de consulta llama a interpretQuery() (reglas locales hoy, IA mañana).
// Los perfiles fijos debajo son externalProfiles de prueba construidos a mano.

function DevPanel({ onQueryResult, onApply }) {
  const [query, setQuery]         = useState('')
  const [aiRaw, setAiRaw]         = useState('')
  const [aiResult, setAiResult]   = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError]     = useState(null)

  const submitQuery = () => {
    const q = query.trim()
    if (!q) return
    const profile = interpretQuery(q)
    setQuery('')
    onQueryResult(profile)
  }

  const submitAIQuery = async () => {
    const q = query.trim()
    if (!q || aiLoading) return
    setAiLoading(true)
    setAiError(null)
    const result = await queryAI(q)
    setAiLoading(false)
    if (result.ok) {
      setQuery('')
      onQueryResult(result.profile)
    } else {
      setAiError(result.error)
    }
  }

  const validateAI = () => {
    if (!aiRaw.trim()) return
    let parsed
    try {
      parsed = JSON.parse(aiRaw)
    } catch (e) {
      setAiResult({ ok: false, error: `Sintaxis JSON: ${e.message}`, field: null })
      return
    }
    const result = processAIResponse(parsed)
    setAiResult(result)
    if (result.ok) onQueryResult(result.profile)
  }

  return (
    <div className="border-t mt-1" style={{ borderColor: '#1a1a1a' }}>

      {/* Sección: consulta libre */}
      <p className="px-4 pt-4 pb-2 text-[8px] tracking-[0.22em] uppercase"
        style={{ color: '#2a2a2a' }}>
        Dev · consulta
      </p>

      <div className="px-4 pb-3 space-y-1.5">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setAiError(null) }}
            onKeyDown={e => e.key === 'Enter' && submitQuery()}
            placeholder="radial oscuro con baja variación…"
            className="flex-1 text-[10px] px-2.5 py-1.5 outline-none"
            style={{ background: '#0d0d0d', color: '#888', border: '1px solid #222', minWidth: 0 }}
            onFocus={ev => { ev.currentTarget.style.borderColor = '#333' }}
            onBlur={ev  => { ev.currentTarget.style.borderColor = '#222' }}
          />
          <button
            onClick={submitQuery}
            title="Reglas locales"
            className="text-[10px] px-2.5 py-1.5 flex-shrink-0 transition-colors duration-100"
            style={{ border: '1px solid #222', color: '#444', background: 'transparent' }}
            onMouseEnter={ev => { ev.currentTarget.style.color = '#888'; ev.currentTarget.style.borderColor = '#333' }}
            onMouseLeave={ev => { ev.currentTarget.style.color = '#444'; ev.currentTarget.style.borderColor = '#222' }}>
            →
          </button>
          <button
            onClick={submitAIQuery}
            disabled={!query.trim() || aiLoading}
            title="Consulta IA (OpenAI)"
            className="text-[10px] px-2.5 py-1.5 flex-shrink-0 transition-colors duration-100"
            style={{
              border    : '1px solid #1a2a1a',
              color     : (!query.trim() || aiLoading) ? '#1e2e1e' : '#3a6a3a',
              background: 'transparent',
              cursor    : (!query.trim() || aiLoading) ? 'default' : 'pointer',
            }}
            onMouseEnter={ev => { if (query.trim() && !aiLoading) { ev.currentTarget.style.color = '#5a9a5a'; ev.currentTarget.style.borderColor = '#2a3a2a' } }}
            onMouseLeave={ev => { ev.currentTarget.style.color = (!query.trim() || aiLoading) ? '#1e2e1e' : '#3a6a3a'; ev.currentTarget.style.borderColor = '#1a2a1a' }}>
            {aiLoading ? '…' : 'IA'}
          </button>
        </div>

        {aiError && (
          <div className="px-2.5 py-1.5" style={{ background: '#1a0a0a', border: '1px solid #3a1010' }}>
            <p className="text-[9px] leading-snug" style={{ color: '#cc4444' }}>{aiError}</p>
          </div>
        )}
      </div>

      {/* Sección: gateway AI */}
      <p className="px-4 pt-1 pb-2 text-[8px] tracking-[0.22em] uppercase"
        style={{ color: '#2a2a2a' }}>
        Dev · gateway AI
      </p>

      <div className="px-4 pb-3 space-y-1.5">
        <textarea
          value={aiRaw}
          onChange={e => { setAiRaw(e.target.value); setAiResult(null) }}
          placeholder={'{\n  "context": { "response_type": "external" },\n  "profile": {\n    "modo_lab_sugerido": "Orgánico",\n    "paleta_sugerida": "Jade",\n    "densidad_sugerida": 7,\n    "variacion_sugerida": 55,\n    "composition_regime": "clustered"\n  }\n}'}
          rows={6}
          className="w-full text-[9px] px-2.5 py-2 outline-none font-mono resize-none"
          style={{ background: '#0a0a0a', color: '#666', border: '1px solid #1e1e1e', lineHeight: 1.6 }}
          onFocus={ev => { ev.currentTarget.style.borderColor = '#2a2a2a' }}
          onBlur={ev  => { ev.currentTarget.style.borderColor = '#1e1e1e' }}
        />

        <button
          onClick={validateAI}
          disabled={!aiRaw.trim()}
          className="w-full text-[9px] tracking-[0.18em] uppercase py-1.5 transition-colors duration-100"
          style={{
            border     : '1px solid #222',
            color      : aiRaw.trim() ? '#555' : '#272727',
            background : 'transparent',
            cursor     : aiRaw.trim() ? 'pointer' : 'default',
          }}
          onMouseEnter={ev => { if (aiRaw.trim()) { ev.currentTarget.style.color = '#888'; ev.currentTarget.style.borderColor = '#333' } }}
          onMouseLeave={ev => { ev.currentTarget.style.color = aiRaw.trim() ? '#555' : '#272727'; ev.currentTarget.style.borderColor = '#222' }}>
          Validar →
        </button>

        {aiResult && !aiResult.ok && (
          <div className="px-2.5 py-2 space-y-0.5" style={{ background: '#1a0a0a', border: '1px solid #3a1010' }}>
            {aiResult.field && (
              <p className="text-[8px] font-mono" style={{ color: '#883333' }}>{aiResult.field}</p>
            )}
            <p className="text-[9px] leading-snug" style={{ color: '#cc4444' }}>{aiResult.error}</p>
          </div>
        )}

        {aiResult?.ok && (
          <div className="px-2.5 py-2" style={{ background: '#0a1a0a', border: '1px solid #1a3a1a' }}>
            <p className="text-[8px]" style={{ color: '#449944' }}>
              {aiResult.profile.labSuggestion.modo_lab_sugerido}
              {' · '}
              {aiResult.profile.labSuggestion.paleta_sugerida}
              {' · '}
              {aiResult.profile.labSuggestion.composition_regime}
            </p>
            <p className="text-[8px] mt-0.5" style={{ color: '#336633' }}>perfil activado en panel →</p>
          </div>
        )}
      </div>

      {/* Sección: perfiles externos fijos */}
      <p className="px-4 pt-1 pb-2 text-[8px] tracking-[0.22em] uppercase"
        style={{ color: '#2a2a2a' }}>
        Dev · perfiles externos
      </p>
      {DEV_PROFILES.map(profile => (
        <button
          key={profile.id}
          onClick={() => onQueryResult(profile)}
          className="w-full flex items-start gap-3 px-4 py-3 text-left border-b transition-colors duration-100"
          style={{ borderColor: '#111', background: 'transparent' }}
          onMouseEnter={ev => { ev.currentTarget.style.background = '#ffffff04' }}
          onMouseLeave={ev => { ev.currentTarget.style.background = 'transparent' }}>
          <div className="flex-1 min-w-0">
            <span className="block text-[10px] mb-1" style={{ color: '#444' }}>
              {profile.metadata.label ?? profile.id}
            </span>
            <span className="block text-[8px]" style={{ color: '#2e2e2e' }}>
              {profile.labSuggestion.composition_regime}
              {' · '}
              {profile.labSuggestion.modo_lab_sugerido}
              {' · '}
              {profile.labSuggestion.paleta_sugerida}
            </span>
          </div>
          <span className="text-[8px] flex-shrink-0 mt-0.5" style={{ color: '#222' }}>→</span>
        </button>
      ))}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function CorpusBrowser({ onBack, onApply }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [queryResult, setQueryResult] = useState(null)

  const results = useMemo(() => {
    if (!query.trim()) return entries.map(e => ({ entry: e, score: null }))
    return searchCorpus(entries, query)
  }, [query])

  const handleSelect = (entry) => {
    setSelected(prev => prev?.id === entry.id ? null : entry)
    setQueryResult(null)
  }

  const handleQueryResult = (profile) => {
    setQueryResult(profile)
    setSelected(null)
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
        <p className="text-[9px] mt-1.5 px-1" style={{ color: '#3a3a3a' }}>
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
            ? <p className="px-4 py-6 text-[10px]" style={{ color: '#3a3a3a' }}>Sin resultados.</p>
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

          {/* ── Dev: capa local de consulta + perfiles externos ──────────────
              Solo visible en entorno de desarrollo (import.meta.env.DEV).
              Simula el futuro flujo: consulta → IA → externalProfile → lab.
              Hoy: interpretQuery() resuelve con reglas locales y diccionarios.
              Mañana: interpretQuery() será reemplazado por llamada a IA/RAG.
          ──────────────────────────────────────────────────────────────────── */}
          {import.meta.env.DEV && (
            <DevPanel onQueryResult={handleQueryResult} onApply={onApply} />
          )}
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto">
          {selected
            ? <EntryDetail entry={selected} onApply={onApply} />
            : queryResult
            ? <QueryResultDetail key={queryResult.id} profile={queryResult} onApply={onApply} onQueryResult={handleQueryResult} />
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
