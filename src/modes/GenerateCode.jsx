import React, { useState } from 'react'
import { azureChat } from '../utils/azureApi.js'
import { buildDataContext } from '../utils/parseFiles.js'

const TEMPLATES = [
  { label: 'Summary statistics', prompt: 'Generate code to compute summary statistics for all numeric and categorical variables' },
  { label: 'Missing data audit', prompt: 'Generate code to identify and visualize missing data patterns across all columns' },
  { label: 'Correlation matrix', prompt: 'Generate code to compute and plot a correlation matrix for numeric variables' },
  { label: 'Distribution plots', prompt: 'Generate code to plot distributions for all numeric variables' },
  { label: 'Group comparison', prompt: 'Generate code to compare a numeric outcome variable across categories of a categorical variable' },
  { label: 'Regression model', prompt: 'Generate code to run a simple linear regression predicting one numeric variable from others' },
]

export default function GenerateCode({ variables, dataRows, papers, settings }) {
  const [lang, setLang] = useState('python')
  const [input, setInput] = useState('')
  const [code, setCode] = useState('')
  const [explanation, setExplanation] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  const generate = async (prompt) => {
    const q = prompt || input.trim()
    if (!q || loading) return
    setCode('')
    setExplanation('')
    setLoading(true)
    const ctx = buildDataContext(dataRows, variables, papers)
    const langLabel = lang === 'python' ? 'Python (pandas + matplotlib/seaborn)' : 'R (tidyverse + ggplot2)'
    try {
      const text = await azureChat([
        { role: 'system', content: `You are a data analyst. Generate working ${langLabel} code for the user's request using the actual column names from the dataset. Return ONLY a JSON object with two keys:
- "code": the complete, runnable code as a string
- "explanation": 1-2 sentences explaining what the code does
Dataset context:\n\n${ctx}` },
        { role: 'user', content: q }
      ], settings)
      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      setCode(parsed.code || '')
      setExplanation(parsed.explanation || '')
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
          <button key={t.label} onClick={() => generate(t.prompt)} disabled={loading} style={{
            padding: '5px 11px', borderRadius: '5px', fontSize: '13px', fontWeight: 500,
            border: '1px solid rgba(139,92,246,0.14)', color: '#3d3868', background: '#fff',
            boxShadow: '0 1px 2px rgba(139,92,246,0.06)',
            opacity: loading ? 0.5 : 1
          }}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {explanation && (
          <div style={{ padding: '12px 16px', borderRadius: '8px', background: 'rgba(5,150,105,0.07)', border: '1px solid rgba(5,150,105,0.15)', fontSize: '13px', color: '#3d3868', lineHeight: 1.7 }}>
            {explanation}
          </div>
        )}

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
