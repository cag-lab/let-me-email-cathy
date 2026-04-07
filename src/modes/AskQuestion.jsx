import React, { useState, useRef, useEffect } from 'react'
import { azureChat } from '../utils/azureApi.js'
import { buildDataContext } from '../utils/parseFiles.js'

function renderMarkdown(text) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`'))
      return <code key={i} style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', background: 'rgba(124,58,237,0.1)', padding: '1px 5px', borderRadius: '3px' }}>{part.slice(1, -1)}</code>
    return part
  })
}

export default function AskQuestion({ variables, dataRows, papers, settings }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const systemPrompt = `You are a data analyst assistant. Answer questions about the dataset described below. Be specific, quantitative, and concise. Reference variable names using backticks. If asked for patterns or insights, draw on both the data context and any example papers provided.\n\n${buildDataContext(dataRows, variables, papers)}`

  const send = async () => {
    const q = input.trim()
    if (!q || loading) return
    setInput('')
    const newMessages = [...messages, { role: 'user', content: q }]
    setMessages(newMessages)
    setLoading(true)
    try {
      const apiMessages = [{ role: 'system', content: systemPrompt }, ...newMessages]
      const text = await azureChat(apiMessages, settings)
      setMessages(m => [...m, { role: 'assistant', content: text }])
    } catch (e) {
      setMessages(m => [...m, { role: 'assistant', content: 'Error: ' + e.message, error: true }])
    }
    setLoading(false)
  }

  const STARTERS = [
    'What are the key variables I should know about?',
    'Summarize the dataset in 3-5 sentences',
    'Which variables have the most missing data?',
    'What relationships would be worth exploring?',
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ flex: 1, overflow: 'auto', padding: '20px' }}>
        {messages.length === 0 ? (
          <div style={{ paddingTop: '20px' }}>
            <div style={{ color: '#9590b5', fontSize: '13px', marginBottom: '20px' }}>Ask anything about your dataset. Try:</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {STARTERS.map(s => (
                <button key={s} onClick={() => { setInput(s); }} style={{
                  textAlign: 'left', padding: '10px 14px', borderRadius: '8px', fontSize: '13px',
                  border: '1px solid rgba(109,40,217,0.14)', color: '#5b5280',
                  background: '#fff', cursor: 'pointer',
                  boxShadow: '0 1px 3px rgba(109,40,217,0.06)'
                }}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {messages.map((m, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                <div style={{
                  maxWidth: '80%', padding: '12px 16px', borderRadius: m.role === 'user' ? '12px 12px 4px 12px' : '12px 12px 12px 4px',
                  background: m.role === 'user' ? 'rgba(124,58,237,0.12)' : '#fff',
                  border: `1px solid ${m.role === 'user' ? 'rgba(124,58,237,0.25)' : 'rgba(109,40,217,0.12)'}`,
                  color: m.error ? '#dc2626' : '#1e1b4b',
                  fontSize: '13px', lineHeight: 1.7,
                  whiteSpace: m.role === 'user' ? 'pre-wrap' : 'normal',
                  boxShadow: m.role === 'user' ? 'none' : '0 1px 3px rgba(109,40,217,0.06)'
                }}>
                  {m.role === 'assistant' ? renderMarkdown(m.content) : m.content}
                </div>
              </div>
            ))}
            {loading && (
              <div style={{ display: 'flex' }}>
                <div style={{ padding: '12px 16px', borderRadius: '12px 12px 12px 4px', background: '#fff', border: '1px solid rgba(109,40,217,0.12)' }}>
                  <span style={{ color: '#9590b5', fontSize: '13px' }}>thinking…</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(109,40,217,0.1)', display: 'flex', gap: '10px', flexShrink: 0 }}>
        <input
          style={{ flex: 1, padding: '10px 14px', borderRadius: '8px' }}
          placeholder="Ask about your dataset…"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
        />
        <button onClick={send} disabled={!input.trim() || loading} style={{
          padding: '10px 18px', borderRadius: '8px', fontWeight: 500, fontSize: '13px',
          background: input.trim() && !loading ? '#7c3aed' : 'rgba(124,58,237,0.15)',
          color: input.trim() && !loading ? '#fff' : '#7c3aed',
          border: '1px solid rgba(124,58,237,0.3)', transition: 'all 0.15s'
        }}>
          send
        </button>
      </div>
    </div>
  )
}
