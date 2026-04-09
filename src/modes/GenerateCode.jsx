import React, { useState } from 'react'
import { azureChat } from '../utils/azureApi.js'
import { buildDataContext, isPatientLevel, deduplicateById } from '../utils/parseFiles.js'

const TEMPLATES = [
  { label: 'Summary statistics', prompt: 'Generate code to compute summary statistics for all numeric and categorical variables' },
  { label: 'Missing data audit', prompt: 'Generate code to identify and visualize missing data patterns across all columns' },
  { label: 'Correlation matrix', prompt: 'Generate code to compute and plot a correlation matrix for numeric variables' },
  { label: 'Distribution plots', prompt: 'Generate code to plot distributions for all numeric variables' },
  { label: 'Group comparison', prompt: 'Generate code to compare a numeric outcome variable across categories of a categorical variable' },
  { label: 'Regression model', prompt: 'Generate code to run a simple linear regression predicting one numeric variable from others' },
]

// ── Chart renderers ────────────────────────────────────────────────────────────

function Histogram({ rows, column, color = '#8b5cf6' }) {
  const vals = rows.map(r => parseFloat(r[column])).filter(v => !isNaN(v))
  if (!vals.length) return null
  const min = Math.min(...vals), max = Math.max(...vals)
  const bins = 20
  const binSize = (max - min) / bins || 1
  const counts = Array(bins).fill(0)
  vals.forEach(v => {
    const i = Math.min(Math.floor((v - min) / binSize), bins - 1)
    counts[i]++
  })
  const maxCount = Math.max(...counts)
  const W = 480, H = 160, padL = 8, padR = 8, padT = 8, padB = 28
  const plotW = W - padL - padR, plotH = H - padT - padB
  const barW = plotW / bins

  return (
    <div>
      <div style={{ fontSize: '13px', color: '#3d3868', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }}>{column} — distribution (n={vals.length.toLocaleString()})</div>
      <svg width={W} height={H} style={{ display: 'block' }}>
        {counts.map((c, i) => {
          const bh = maxCount ? (c / maxCount) * plotH : 0
          const x = padL + i * barW
          const y = padT + plotH - bh
          return (
            <g key={i}>
              <rect x={x + 1} y={y} width={Math.max(barW - 2, 1)} height={bh}
                fill={color} opacity={0.75} rx={1} />
            </g>
          )
        })}
        {/* x-axis labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
          const v = (min + t * (max - min)).toFixed(1)
          const x = padL + t * plotW
          return (
            <text key={i} x={x} y={H - 8} textAnchor="middle"
              fontSize="9" fill="#6e68a0" fontFamily="IBM Plex Mono, monospace">{v}</text>
          )
        })}
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="rgba(139,92,246,0.15)" />
      </svg>
    </div>
  )
}

function BarChart({ rows, column, color = '#8b5cf6', maxBars = 15 }) {
  const freq = {}
  rows.forEach(r => {
    const v = r[column]
    if (v != null && v !== '') freq[v] = (freq[v] || 0) + 1
  })
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, maxBars)
  if (!sorted.length) return null
  const maxCount = sorted[0][1]
  const W = 480, barH = 22, gap = 4, padL = 110, padR = 50, padT = 4, padB = 4
  const H = padT + sorted.length * (barH + gap) + padB
  const plotW = W - padL - padR

  return (
    <div>
      <div style={{ fontSize: '13px', color: '#3d3868', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }}>{column} — top {sorted.length} categories</div>
      <svg width={W} height={H} style={{ display: 'block' }}>
        {sorted.map(([label, count], i) => {
          const y = padT + i * (barH + gap)
          const bw = (count / maxCount) * plotW
          return (
            <g key={i}>
              <text x={padL - 6} y={y + barH / 2 + 4} textAnchor="end"
                fontSize="10" fill="#3d3868" fontFamily="IBM Plex Mono, monospace">
                {String(label).length > 14 ? String(label).slice(0, 13) + '…' : label}
              </text>
              <rect x={padL} y={y} width={bw} height={barH} fill={color} opacity={0.75} rx={2} />
              <text x={padL + bw + 5} y={y + barH / 2 + 4}
                fontSize="10" fill="#6e68a0" fontFamily="IBM Plex Mono, monospace">{count.toLocaleString()}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function ScatterPlot({ rows, xCol, yCol, color = '#8b5cf6' }) {
  const pts = rows
    .map(r => ({ x: parseFloat(r[xCol]), y: parseFloat(r[yCol]) }))
    .filter(p => !isNaN(p.x) && !isNaN(p.y))
  if (pts.length < 2) return null
  const sample = pts.length > 400 ? pts.filter((_, i) => i % Math.ceil(pts.length / 400) === 0) : pts
  const xs = sample.map(p => p.x), ys = sample.map(p => p.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const W = 480, H = 200, padL = 12, padR = 12, padT = 8, padB = 24
  const plotW = W - padL - padR, plotH = H - padT - padB
  const sx = v => padL + ((v - minX) / (maxX - minX || 1)) * plotW
  const sy = v => padT + plotH - ((v - minY) / (maxY - minY || 1)) * plotH

  return (
    <div>
      <div style={{ fontSize: '13px', color: '#3d3868', marginBottom: '6px', fontFamily: 'IBM Plex Mono, monospace' }}>{xCol} vs {yCol} (n={sample.length.toLocaleString()})</div>
      <svg width={W} height={H} style={{ display: 'block' }}>
        {sample.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={2} fill={color} opacity={0.35} />
        ))}
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="rgba(139,92,246,0.15)" />
        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="rgba(139,92,246,0.15)" />
        {[minX, maxX].map((v, i) => (
          <text key={i} x={i === 0 ? padL : W - padR} y={H - 8} textAnchor={i === 0 ? 'start' : 'end'}
            fontSize="9" fill="#6e68a0" fontFamily="IBM Plex Mono, monospace">{v.toFixed(1)}</text>
        ))}
      </svg>
    </div>
  )
}

function ChartPreview({ preview, dataRows, variables }) {
  if (!preview || !dataRows.length) return null

  const { type, columns = [], x, y } = preview
  const numericCols = variables.filter(v => v.type === 'numeric').map(v => v.name)
  const catCols = variables.filter(v => v.type === 'categorical').map(v => v.name)

  const charts = []

  const rowsFor = (col) => isPatientLevel(dataRows, col) ? deduplicateById(dataRows) : dataRows

  if (type === 'histogram' || type === 'distribution') {
    const cols = columns.length ? columns : numericCols.slice(0, 6)
    cols.forEach((col, i) => {
      const hues = ['#8b5cf6', '#8b5cf6', '#7c3aed', '#a78bfa', '#059669', '#0891b2']
      charts.push(<Histogram key={col} rows={rowsFor(col)} column={col} color={hues[i % hues.length]} />)
    })
  } else if (type === 'bar' || type === 'categorical') {
    const cols = columns.length ? columns : catCols.slice(0, 4)
    cols.forEach((col, i) => {
      const hues = ['#8b5cf6', '#8b5cf6', '#a78bfa', '#7c3aed']
      charts.push(<BarChart key={col} rows={rowsFor(col)} column={col} color={hues[i % hues.length]} />)
    })
  } else if (type === 'scatter' && x && y) {
    charts.push(<ScatterPlot key={`${x}-${y}`} rows={dataRows} xCol={x} yCol={y} />)
  } else if (type === 'mixed' || type === 'summary') {
    numericCols.slice(0, 3).forEach((col, i) => {
      const hues = ['#8b5cf6', '#8b5cf6', '#7c3aed']
      charts.push(<Histogram key={col} rows={rowsFor(col)} column={col} color={hues[i % hues.length]} />)
    })
    catCols.slice(0, 2).forEach((col, i) => {
      charts.push(<BarChart key={col} rows={rowsFor(col)} column={col} color={i === 0 ? '#8b5cf6' : '#a78bfa'} />)
    })
  }

  if (!charts.length) return null

  return (
    <div style={{ borderRadius: '8px', border: '1px solid rgba(139,92,246,0.14)', background: '#fff', padding: '16px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ fontSize: '13px', fontWeight: 600, color: '#8b5cf6', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Preview</div>
      {charts}
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

export default function GenerateCode({ variables, dataRows, papers, settings }) {
  const [lang, setLang] = useState('python')
  const [input, setInput] = useState('')
  const [code, setCode] = useState('')
  const [explanation, setExplanation] = useState('')
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const generate = async (prompt) => {
    const q = prompt || input.trim()
    if (!q || loading) return
    setCode('')
    setExplanation('')
    setPreview(null)
    setLoading(true)
    const ctx = buildDataContext(dataRows, variables, papers)
    const langLabel = lang === 'python' ? 'Python (pandas + matplotlib/seaborn)' : 'R (tidyverse + ggplot2)'
    try {
      const text = await azureChat([
        { role: 'system', content: `You are a data analyst. Generate working ${langLabel} code for the user's request using the actual column names from the dataset. Return ONLY a JSON object with three keys:
- "code": the code as a string
- "explanation": 1-2 sentences explaining what the code does
- "preview": a chart spec object with:
  - "type": one of "histogram", "bar", "scatter", "mixed", "summary", or null if not visual
  - "columns": array of column names to visualize (for histogram/bar)
  - "x" and "y": column names (for scatter only)
  Pick columns that actually exist in the dataset. Use the actual file path "data.csv" as the filename.
Dataset context:\n\n${ctx}` },
        { role: 'user', content: q }
      ], settings)
      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      setCode(parsed.code || '')
      setExplanation(parsed.explanation || '')
      setPreview(parsed.preview || null)
    } catch (e) {
      setCode('# Error: ' + e.message)
    }
    setLoading(false)
  }

  const copy = () => {
    navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(139,92,246,0.1)', display: 'flex', gap: '10px', alignItems: 'center', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: '4px', background: 'rgba(139,92,246,0.08)', borderRadius: '6px', padding: '3px' }}>
          {['python', 'r'].map(l => (
            <button key={l} onClick={() => setLang(l)} style={{
              padding: '5px 12px', borderRadius: '4px', fontSize: '13px', fontWeight: 500,
              background: lang === l ? '#fff' : 'none',
              color: lang === l ? '#1a1040' : '#3d3868',
              border: lang === l ? '1px solid rgba(139,92,246,0.15)' : '1px solid transparent',
              fontFamily: 'IBM Plex Mono, monospace',
              boxShadow: lang === l ? '0 1px 3px rgba(139,92,246,0.08)' : 'none'
            }}>{l === 'python' ? 'Python' : 'R'}</button>
          ))}
        </div>
        <input
          style={{ flex: 1, padding: '8px 12px', borderRadius: '6px' }}
          placeholder="Describe what analysis you want to run…"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && generate()}
        />
        <button onClick={() => generate()} disabled={!input.trim() || loading} style={{
          padding: '8px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: 500,
          background: '#8b5cf6', color: '#fff', border: 'none', opacity: loading ? 0.5 : 1
        }}>{loading ? 'generating…' : 'generate'}</button>
      </div>

      {/* Quick templates */}
      <div style={{ padding: '12px 20px', borderBottom: '1px solid rgba(139,92,246,0.1)', display: 'flex', gap: '8px', flexWrap: 'wrap', flexShrink: 0 }}>
        {TEMPLATES.map(t => (
          <button key={t.label} onClick={() => generate(t.prompt)} style={{
            padding: '5px 11px', borderRadius: '5px', fontSize: '13px', fontWeight: 500,
            border: '1px solid rgba(139,92,246,0.14)', color: '#3d3868', background: '#fff',
            boxShadow: '0 1px 2px rgba(139,92,246,0.06)'
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {explanation && (
          <div style={{ padding: '12px 16px', borderRadius: '8px', background: 'rgba(5,150,105,0.07)', border: '1px solid rgba(5,150,105,0.15)', fontSize: '13px', color: '#3d3868', lineHeight: 1.7 }}>
            {explanation}
          </div>
        )}

        <ChartPreview preview={preview} dataRows={dataRows} variables={variables} />

        {code ? (
          <div style={{ position: 'relative' }}>
            <div style={{ position: 'absolute', top: '12px', right: '14px', zIndex: 1 }}>
              <button onClick={copy} style={{
                padding: '5px 12px', borderRadius: '5px', fontSize: '13px',
                background: copied ? 'rgba(5,150,105,0.12)' : 'rgba(139,92,246,0.08)',
                color: copied ? '#059669' : '#3d3868',
                border: `1px solid ${copied ? 'rgba(5,150,105,0.25)' : 'rgba(139,92,246,0.15)'}`,
                fontFamily: 'IBM Plex Mono, monospace'
              }}>{copied ? 'copied!' : 'copy'}</button>
            </div>
            <pre style={{
              background: '#f0ebff', border: '1px solid rgba(139,92,246,0.14)', borderRadius: '8px',
              padding: '16px', overflow: 'auto', fontSize: '13px', lineHeight: 1.8,
              fontFamily: 'IBM Plex Mono, monospace', color: '#1a1040', margin: 0, minHeight: '200px'
            }}><code>{code}</code></pre>
          </div>
        ) : !loading && (
          <div style={{ color: '#6e68a0', fontSize: '13px', paddingTop: '20px' }}>
            Use a template above or describe what you'd like to analyse
          </div>
        )}

        {loading && (
          <div style={{ color: '#6e68a0', fontSize: '13px', paddingTop: '20px' }}>Generating {lang} code…</div>
        )}

      </div>
    </div>
  )
}
