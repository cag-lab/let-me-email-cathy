import React, { useState, useRef, useEffect } from 'react'
import { azureChat, executeCode } from '../utils/azureApi.js'
import { buildDataContext } from '../utils/parseFiles.js'

function renderStdout(text) {
  return text.split('\n').map((line, i) => {
    if (/^### /.test(line))
      return <div key={i} style={{ fontWeight: 700, fontSize: '13px', color: '#1a1040', marginTop: '10px', marginBottom: '2px', fontFamily: 'inherit' }}>{line.slice(4)}</div>
    if (/^## /.test(line))
      return <div key={i} style={{ fontWeight: 700, fontSize: '14px', color: '#1a1040', marginTop: '14px', marginBottom: '4px', fontFamily: 'inherit' }}>{line.slice(3)}</div>
    if (/^# /.test(line))
      return <div key={i} style={{ fontWeight: 700, fontSize: '15px', color: '#1a1040', marginTop: '16px', marginBottom: '4px', fontFamily: 'inherit' }}>{line.slice(2)}</div>
    return <div key={i} style={{ fontFamily: 'IBM Plex Mono, monospace', whiteSpace: 'pre' }}>{line || '\u00a0'}</div>
  })
}

const STARTERS = [
  'Summary statistics for all variables',
  'Missing data patterns',
  'Distribution of numeric variables',
  'Correlation matrix',
  'Group comparisons across categories',
  'Simple linear regression',
]

export default function RunAnalysis({ variables, dataRows, rawCsv, papers, settings }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const run = async (question) => {
    const q = question || input.trim()
    if (!q || loading) return
    setInput('')
    setLoading(true)

    // Add a pending message
    const msgId = Date.now()
    setMessages(prev => [...prev, { id: msgId, question: q, loading: true }])

    const ctx = buildDataContext(dataRows, variables, papers)
    const MAX_RETRIES = 2

    const systemPrompt = `You are a data analyst. The user has asked a question about their dataset. Generate Python code (pandas + matplotlib/seaborn) that directly answers it with real computed results.

Return ONLY valid JSON with exactly two keys:
- "code": complete runnable Python code. RULES: (1) Load data with df = pd.read_csv(DATA_PATH) — DATA_PATH is pre-defined, do not reassign it. (2) print() every result — bare variable names produce no output in a script. (3) Use plt.savefig() not plt.show(). (4) For numeric operations (describe, quantile, mean, corr, etc.) always use select_dtypes(include='number') or numeric_only=True to avoid errors on boolean/string columns.
- "explanation": one sentence summarising what the output will show.

Dataset context:\n\n${ctx}`

    try {
      // Initial generation
      const text = await azureChat([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: q }
      ], settings)

      const clean = text.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(clean)
      let code = parsed.code || ''
      let explanation = parsed.explanation || ''

      let result = await executeCode(code, rawCsv)

      // Auto-fix loop: if stderr, ask LLM to fix and retry
      let attempt = 0
      while (result.stderr && attempt < MAX_RETRIES) {
        attempt++
        setMessages(prev => prev.map(m =>
          m.id === msgId ? { ...m, status: `fixing error (attempt ${attempt})…` } : m
        ))

        const fixText = await azureChat([
          { role: 'system', content: systemPrompt },
          { role: 'user', content: q },
          { role: 'assistant', content: JSON.stringify({ code, explanation }) },
          { role: 'user', content: `The code produced this error:\n\n${result.stderr}\n\nFix the code and return a corrected JSON object with the same two keys.` }
        ], settings)

        const fixClean = fixText.replace(/```json|```/g, '').trim()
        const fixParsed = JSON.parse(fixClean)
        code = fixParsed.code || code
        explanation = fixParsed.explanation || explanation
        result = await executeCode(code, rawCsv)
      }

      setMessages(prev => prev.map(m =>
        m.id === msgId
          ? { ...m, loading: false, status: null, explanation, code, stdout: result.stdout, stderr: result.stderr, images: result.images }
          : m
      ))
    } catch (e) {
      setMessages(prev => prev.map(m =>
        m.id === msgId
          ? { ...m, loading: false, status: null, explanation: '', code: '', stdout: '', stderr: e.message, images: [] }
          : m
      ))
    }

    setLoading(false)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

      {/* Messages */}
      <div style={{ flex: 1, overflow: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>

        {messages.length === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '12px' }}>
            <div style={{ fontSize: '13px', color: '#6e68a0' }}>Ask a question about your dataset and get real computed results.</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {STARTERS.map(s => (
                <button key={s} onClick={() => run(s)} style={{
                  padding: '6px 12px', borderRadius: '6px', fontSize: '13px',
                  border: '1px solid rgba(139,92,246,0.18)', color: '#3d3868',
                  background: '#fff', boxShadow: '0 1px 2px rgba(139,92,246,0.06)'
                }}>{s}</button>
              ))}
            </div>
          </div>
        )}

        {messages.map(msg => (
          <MessageCard key={msg.id} msg={msg} />
        ))}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{ padding: '14px 20px', borderTop: '1px solid rgba(139,92,246,0.1)', display: 'flex', gap: '10px', flexShrink: 0 }}>
        <input
          style={{ flex: 1, padding: '9px 13px', borderRadius: '7px', fontSize: '13px', border: '1px solid rgba(139,92,246,0.2)', outline: 'none' }}
          placeholder="Ask a question about your data…"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && run()}
          disabled={loading}
        />
        <button onClick={() => run()} disabled={!input.trim() || loading} style={{
          padding: '9px 18px', borderRadius: '7px', fontSize: '13px', fontWeight: 500,
          background: '#8b5cf6', color: '#fff', border: 'none',
          opacity: (!input.trim() || loading) ? 0.5 : 1
        }}>{loading ? 'running…' : 'run'}</button>
      </div>

    </div>
  )
}

function MessageCard({ msg }) {
  const [showCode, setShowCode] = useState(false)
  const hasOutput = msg.stdout || msg.stderr || msg.images?.length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Question */}
      <div style={{ alignSelf: 'flex-end', maxWidth: '80%', padding: '9px 14px', borderRadius: '10px', background: '#8b5cf6', color: '#fff', fontSize: '13px', lineHeight: 1.5 }}>
        {msg.question}
      </div>

      {/* Loading / retry status */}
      {msg.loading && (
        <div style={{ padding: '12px 16px', borderRadius: '10px', background: '#f0ebff', border: '1px solid rgba(139,92,246,0.14)', fontSize: '13px', color: '#6e68a0', fontFamily: 'IBM Plex Mono, monospace' }}>
          {msg.status || 'generating + running code…'}
        </div>
      )}

      {/* Result */}
      {!msg.loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '100%' }}>

          {msg.explanation && (
            <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(5,150,105,0.07)', border: '1px solid rgba(5,150,105,0.15)', fontSize: '13px', color: '#3d3868', lineHeight: 1.6 }}>
              {msg.explanation}
            </div>
          )}

          {msg.stdout && (
            <div style={{
              padding: '14px', background: '#f8f7ff', borderRadius: '8px',
              border: '1px solid rgba(139,92,246,0.1)', fontSize: '12px', lineHeight: 1.8,
              color: '#1a1040', overflowX: 'auto'
            }}>{renderStdout(msg.stdout)}</div>
          )}

          {msg.images?.map((src, i) => (
            <img key={i} src={src} alt="plot" style={{ maxWidth: '100%', borderRadius: '8px', border: '1px solid rgba(139,92,246,0.1)' }} />
          ))}

          {msg.stderr && (
            <pre style={{
              margin: 0, padding: '12px', background: 'rgba(220,38,38,0.05)', borderRadius: '8px',
              border: '1px solid rgba(220,38,38,0.15)', fontSize: '12px', lineHeight: 1.7,
              fontFamily: 'IBM Plex Mono, monospace', color: '#dc2626',
              whiteSpace: 'pre-wrap', wordBreak: 'break-word'
            }}>{msg.stderr}</pre>
          )}

          {!hasOutput && (
            <div style={{ fontSize: '13px', color: '#6e68a0', fontStyle: 'italic', padding: '4px 0' }}>
              Code ran with no output.
            </div>
          )}

          {msg.code && (
            <div>
              <button onClick={() => setShowCode(v => !v)} style={{
                padding: '4px 10px', borderRadius: '5px', fontSize: '12px',
                border: '1px solid rgba(139,92,246,0.15)', color: '#6e68a0',
                background: 'none'
              }}>{showCode ? 'hide code' : 'view code'}</button>
              {showCode && (
                <pre style={{
                  marginTop: '8px', padding: '14px', background: '#f0ebff',
                  borderRadius: '8px', border: '1px solid rgba(139,92,246,0.14)',
                  fontSize: '12px', lineHeight: 1.7, fontFamily: 'IBM Plex Mono, monospace',
                  color: '#1a1040', whiteSpace: 'pre-wrap', wordBreak: 'break-word'
                }}>{msg.code}</pre>
              )}
            </div>
          )}

        </div>
      )}
    </div>
  )
}
