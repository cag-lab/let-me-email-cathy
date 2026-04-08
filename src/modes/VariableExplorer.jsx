import React, { useState, useMemo } from 'react'
import { azureChat } from '../utils/azureApi.js'
import { buildDataContext } from '../utils/parseFiles.js'

const TYPE_COLORS = {
  numeric: { bg: 'rgba(139,92,246,0.1)', color: '#8b5cf6', border: 'rgba(139,92,246,0.25)' },
  categorical: { bg: 'rgba(139,92,246,0.1)', color: '#8b5cf6', border: 'rgba(139,92,246,0.25)' },
  text: { bg: 'rgba(217,119,6,0.1)', color: '#d97706', border: 'rgba(217,119,6,0.2)' },
}

function Badge({ type }) {
  const c = TYPE_COLORS[type] || TYPE_COLORS.text
  return (
    <span style={{ fontSize: '13px', padding: '2px 7px', borderRadius: '4px', fontWeight: 500, fontFamily: 'IBM Plex Mono, monospace', background: c.bg, color: c.color, border: `1px solid ${c.border}` }}>
      {type}
    </span>
  )
}

function VarCard({ v, onClick, selected }) {
  return (
    <div
      onClick={onClick}
      style={{
        padding: '14px 16px', borderRadius: '8px', cursor: 'pointer',
        border: `1px solid ${selected ? 'rgba(139,92,246,0.4)' : 'rgba(139,92,246,0.12)'}`,
        background: selected ? 'rgba(139,92,246,0.08)' : '#fff',
        transition: 'border-color 0.15s, background 0.15s',
        boxShadow: selected ? 'none' : '0 1px 3px rgba(139,92,246,0.06)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', fontWeight: 500, color: '#1a1040' }}>{v.name}</span>
        <Badge type={v.type} />
      </div>
      <div style={{ fontSize: '13px', color: '#3d3868', lineHeight: 1.5 }}>{v.description || '—'}</div>
      {v.stats && (
        <div style={{ marginTop: '8px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {Object.entries(v.stats).map(([k, val]) => (
            <span key={k} style={{ fontSize: '13px', color: '#6e68a0', fontFamily: 'IBM Plex Mono, monospace' }}>
              {k}: <span style={{ color: '#3d3868' }}>{val}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function renderMarkdown(text) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`'))
      return <code key={i} style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', background: 'rgba(139,92,246,0.1)', padding: '1px 5px', borderRadius: '3px' }}>{part.slice(1, -1)}</code>
    return part
  })
}

export default function VariableExplorer({ variables, dataRows, papers, settings }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [insight, setInsight] = useState('')
  const [loading, setLoading] = useState(false)

  const filtered = useMemo(() => variables.filter(v => {
    const matchType = filter === 'all' || v.type === filter
    const matchSearch = !search || v.name.toLowerCase().includes(search.toLowerCase()) || (v.description || '').toLowerCase().includes(search.toLowerCase())
    return matchType && matchSearch
  }), [variables, filter, search])

  const getInsight = async (v) => {
    setSelected(v.name)
    setInsight('')
    setLoading(true)
    try {
      const ctx = buildDataContext(dataRows, variables, papers)
      const text = await azureChat([
        { role: 'system', content: `You are a data analyst. Given the dataset context, provide a concise (3-5 sentence) analytical summary of the variable "${v.name}". IMPORTANT: This is a patient-day dataset. Variables marked [PATIENT-LEVEL] have one value per patient — always use the pre-computed stats (which are already deduplicated by anonymized_id) for counts and distributions, not the raw row count. Variables marked [VISIT-LEVEL] vary per day. Cover: what the variable measures, its distribution or categories using the pre-computed stats, any notable patterns, and how it's used in the example papers if present. Be specific and quantitative.` },
        { role: 'user', content: ctx }
      ], settings)
      setInsight(text)
    } catch (e) {
      setInsight('Error: ' + e.message)
    }
    setLoading(false)
  }

  const counts = { all: variables.length, numeric: 0, categorical: 0, text: 0 }
  variables.forEach(v => { if (counts[v.type] !== undefined) counts[v.type]++ })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Toolbar */}
      <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(139,92,246,0.1)', display: 'flex', gap: '10px', alignItems: 'center', flexShrink: 0 }}>
        <input
          style={{ flex: 1, padding: '8px 12px', borderRadius: '6px' }}
          placeholder="Search variables…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {['all', 'numeric', 'categorical', 'text'].map(t => (
          <button key={t} onClick={() => setFilter(t)} style={{
            padding: '6px 12px', borderRadius: '6px', fontSize: '13px', fontWeight: 500,
            background: filter === t ? 'rgba(139,92,246,0.12)' : 'none',
            color: filter === t ? '#8b5cf6' : '#3d3868',
            border: `1px solid ${filter === t ? 'rgba(139,92,246,0.3)' : 'rgba(139,92,246,0.12)'}`,
          }}>
            {t} <span style={{ opacity: 0.6 }}>({counts[t]})</span>
          </button>
        ))}
      </div>

      {/* Grid + detail */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
          {filtered.length === 0 ? (
            <div style={{ color: '#6e68a0', fontSize: '13px', paddingTop: '40px', textAlign: 'center' }}>No variables match</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px' }}>
              {filtered.map(v => (
                <VarCard key={v.name} v={v} selected={selected === v.name} onClick={() => getInsight(v)} />
              ))}
            </div>
          )}
        </div>

        {selected && (
          <div style={{ width: '300px', borderLeft: '1px solid rgba(139,92,246,0.1)', padding: '20px', overflow: 'auto', flexShrink: 0, background: '#f0ebff' }}>
            <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', color: '#8b5cf6', marginBottom: '12px' }}>{selected}</div>
            {loading ? (
              <div style={{ color: '#6e68a0', fontSize: '13px' }}>Generating insight…</div>
            ) : (
              <div style={{ fontSize: '13px', color: '#3d3868', lineHeight: 1.8 }}>{renderMarkdown(insight)}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
