import React, { useState } from 'react'
import { azureChat } from '../utils/azureApi.js'
import { buildDataContext } from '../utils/parseFiles.js'

export default function ResearchIdeas({ variables, dataRows, papers, settings }) {
  const [ideas, setIdeas] = useState([])
  const [loading, setLoading] = useState(false)
  const [focus, setFocus] = useState('')
  const [expanded, setExpanded] = useState(null)

  const generate = async () => {
    setIdeas([])
    setLoading(true)
    const ctx = buildDataContext(dataRows, variables, papers)
    const focusClause = focus.trim() ? ` with a focus on: ${focus.trim()}` : ''
    try {
      const text = await azureChat([
        { role: 'system', content: `You are a social science / data science research advisor. Given a dataset and example papers, generate 6 concrete research questions${focusClause}. For each, return a JSON array where each item has: "title" (short question, ≤12 words), "question" (full research question), "variables" (array of variable names from the dataset that are relevant), "rationale" (2 sentences linking to the example papers or dataset patterns), "method" (suggested analytical approach in 1 sentence). Return ONLY the JSON array, no markdown.` },
        { role: 'user', content: ctx }
      ], settings)
      const clean = text.replace(/```json|```/g, '').trim()
      setIdeas(JSON.parse(clean))
    } catch (e) {
      setIdeas([{ title: 'Error', question: e.message, variables: [], rationale: '', method: '' }])
    }
    setLoading(false)
  }

  const COLORS = ['#8b5cf6', '#8b5cf6', '#059669', '#d97706', '#dc2626', '#0891b2']

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(139,92,246,0.1)', display: 'flex', gap: '10px', flexShrink: 0 }}>
        <input
          style={{ flex: 1, padding: '8px 12px', borderRadius: '6px' }}
          placeholder="Optional: focus area (e.g. health disparities, socioeconomic outcomes)…"
          value={focus}
          onChange={e => setFocus(e.target.value)}
        />
        <button onClick={generate} disabled={loading} style={{
          padding: '8px 18px', borderRadius: '6px', fontSize: '16px', fontWeight: 500,
          background: '#8b5cf6', color: '#fff', border: 'none', opacity: loading ? 0.5 : 1
        }}>{loading ? 'generating…' : papers.length ? `generate (${papers.length} paper${papers.length > 1 ? 's' : ''} loaded)` : 'generate ideas'}</button>
      </div>

      {papers.length === 0 && (
        <div style={{ padding: '10px 20px', background: 'rgba(217,119,6,0.06)', borderBottom: '1px solid rgba(217,119,6,0.15)' }}>
          <span style={{ fontSize: '16px', color: '#d97706' }}>↑ Upload example papers in the sidebar for richer, paper-grounded research ideas</span>
        </div>
      )}

      <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
        {ideas.length === 0 && !loading && (
          <div style={{ color: '#a89fc0', fontSize: '16px', paddingTop: '20px' }}>
            Click "generate ideas" to surface research questions grounded in your dataset and papers
          </div>
        )}
        {loading && <div style={{ color: '#a89fc0', fontSize: '16px', paddingTop: '20px' }}>Analysing dataset and papers…</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {ideas.map((idea, i) => (
            <div key={i}
              onClick={() => setExpanded(expanded === i ? null : i)}
              style={{
                borderRadius: '10px', border: '1px solid rgba(139,92,246,0.12)',
                background: '#fff', cursor: 'pointer', overflow: 'hidden',
                borderLeft: `3px solid ${COLORS[i % COLORS.length]}`,
                boxShadow: '0 1px 3px rgba(139,92,246,0.06)'
              }}
            >
              <div style={{ padding: '14px 16px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '16px', color: COLORS[i % COLORS.length], flexShrink: 0, marginTop: '2px' }}>Q{i + 1}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '16px', fontWeight: 500, color: '#2d2060', marginBottom: '4px' }}>{idea.title}</div>
                  <div style={{ fontSize: '16px', color: '#6d648f', lineHeight: 1.6 }}>{idea.question}</div>
                </div>
                <span style={{ color: '#a89fc0', fontSize: '16px', flexShrink: 0 }}>{expanded === i ? '▲' : '▼'}</span>
              </div>

              {expanded === i && (
                <div style={{ padding: '0 16px 16px 40px', borderTop: '1px solid rgba(139,92,246,0.08)' }}>
                  {idea.variables?.length > 0 && (
                    <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {idea.variables.map(v => (
                        <span key={v} style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '16px', padding: '2px 7px', borderRadius: '4px', background: 'rgba(139,92,246,0.1)', color: '#8b5cf6', border: '1px solid rgba(139,92,246,0.2)' }}>{v}</span>
                      ))}
                    </div>
                  )}
                  {idea.rationale && <div style={{ marginTop: '10px', fontSize: '16px', color: '#6d648f', lineHeight: 1.7 }}><span style={{ color: '#a89fc0' }}>Rationale: </span>{idea.rationale}</div>}
                  {idea.method && <div style={{ marginTop: '8px', fontSize: '16px', color: '#6d648f', lineHeight: 1.7 }}><span style={{ color: '#a89fc0' }}>Method: </span>{idea.method}</div>}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
