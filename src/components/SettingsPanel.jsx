import React, { useState } from 'react'

const s = {
  overlay: {
    position: 'fixed', inset: 0, background: 'rgba(30,27,75,0.3)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
    backdropFilter: 'blur(4px)'
  },
  panel: {
    background: '#fdfbff', border: '1px solid rgba(139,92,246,0.18)',
    borderRadius: '12px', padding: '32px', width: '480px', maxWidth: '94vw',
    boxShadow: '0 8px 32px rgba(139,92,246,0.12)'
  },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' },
  title: { fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', fontWeight: 500, color: '#1a1040' },
  badge: {
    fontSize: '13px', padding: '3px 8px', borderRadius: '4px', fontWeight: 500,
    background: 'rgba(139,92,246,0.1)', color: '#8b5cf6', border: '1px solid rgba(139,92,246,0.25)',
    fontFamily: 'IBM Plex Mono, monospace'
  },
  group: { marginBottom: '18px' },
  label: { display: 'block', fontSize: '13px', fontWeight: 500, color: '#3d3868', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.06em' },
  input: { width: '100%', padding: '9px 12px', borderRadius: '6px', fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace' },
  hint: { fontSize: '13px', color: '#6e68a0', marginTop: '5px' },
  divider: { height: '1px', background: 'rgba(139,92,246,0.1)', margin: '20px 0' },
  row: { display: 'flex', gap: '10px' },
  actions: { display: 'flex', gap: '10px', marginTop: '24px', justifyContent: 'flex-end' },
  btnSave: {
    padding: '9px 20px', borderRadius: '6px', fontSize: '13px', fontWeight: 500,
    background: '#8b5cf6', color: '#fff', border: 'none', cursor: 'pointer'
  },
  btnCancel: {
    padding: '9px 16px', borderRadius: '6px', fontSize: '13px',
    background: 'none', color: '#3d3868', border: '1px solid rgba(139,92,246,0.18)', cursor: 'pointer'
  },
  statusRow: {
    display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px',
    borderRadius: '6px', background: 'rgba(5,150,105,0.08)', border: '1px solid rgba(5,150,105,0.2)',
    marginTop: '16px'
  },
  dot: { width: '7px', height: '7px', borderRadius: '50%', background: '#059669', flexShrink: 0 },
  statusText: { fontSize: '13px', color: '#059669', fontFamily: 'IBM Plex Mono, monospace' }
}

export default function SettingsPanel({ settings, onSave, onClose }) {
  const [form, setForm] = useState({
    azureEndpoint: settings.azureEndpoint || '',
    azureApiKey: settings.azureApiKey || '',
    deploymentName: settings.deploymentName || 'gpt-5.4-nano',
    apiVersion: settings.apiVersion || '2024-12-01-preview',
  })
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [showKey, setShowKey] = useState(false)

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Reply with just the word: connected' }],
          ...form
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTestResult({ ok: true, msg: 'Connection successful — ' + data.text.trim() })
    } catch (err) {
      setTestResult({ ok: false, msg: err.message })
    }
    setTesting(false)
  }

  const isComplete = form.azureEndpoint && form.azureApiKey && form.deploymentName

  return (
    <div style={s.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={s.panel}>
        <div style={s.header}>
          <span style={s.title}>Azure OpenAI settings</span>
          <span style={s.badge}>secure · local only</span>
        </div>

        <div style={s.group}>
          <label style={s.label}>Endpoint URL</label>
          <input
            style={s.input}
            type="url"
            placeholder="https://YOUR-RESOURCE.openai.azure.com"
            value={form.azureEndpoint}
            onChange={e => set('azureEndpoint', e.target.value)}
          />
          <div style={s.hint}>Your Azure OpenAI resource endpoint from the Azure portal</div>
        </div>

        <div style={s.group}>
          <label style={s.label}>API key</label>
          <div style={{ position: 'relative' }}>
            <input
              style={{ ...s.input, paddingRight: '60px' }}
              type={showKey ? 'text' : 'password'}
              placeholder="••••••••••••••••••••••••••••••••"
              value={form.azureApiKey}
              onChange={e => set('azureApiKey', e.target.value)}
              autoComplete="off"
            />
            <button
              onClick={() => setShowKey(v => !v)}
              style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', fontSize: '13px', color: '#6e68a0', background: 'none', border: 'none', cursor: 'pointer' }}
            >{showKey ? 'hide' : 'show'}</button>
          </div>
          <div style={s.hint}>Key 1 or Key 2 from your Azure OpenAI resource → Keys and Endpoint</div>
        </div>

        <div style={s.divider} />

        <div style={s.row}>
          <div style={{ ...s.group, flex: 1 }}>
            <label style={s.label}>Deployment name</label>
            <input
              style={s.input}
              placeholder="gpt-5.4-nano"
              value={form.deploymentName}
              onChange={e => set('deploymentName', e.target.value)}
            />
          </div>
          <div style={{ ...s.group, flex: 1 }}>
            <label style={s.label}>API version</label>
            <select
              style={{ ...s.input, padding: '9px 10px' }}
              value={form.apiVersion}
              onChange={e => set('apiVersion', e.target.value)}
            >
              <option value="2024-12-01-preview">2024-12-01-preview</option>
              <option value="2024-02-15-preview">2024-02-15-preview</option>
              <option value="2024-05-01-preview">2024-05-01-preview</option>
              <option value="2024-08-01-preview">2024-08-01-preview</option>
              <option value="2023-05-15">2023-05-15 (stable)</option>
            </select>
          </div>
        </div>

        <div style={s.hint}>Deployment name is the name you gave when deploying the model in Azure AI Studio</div>

        {testResult && (
          <div style={{ ...s.statusRow, ...(testResult.ok ? {} : { background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)' }) }}>
            <div style={{ ...s.dot, ...(testResult.ok ? {} : { background: '#dc2626' }) }} />
            <span style={{ ...s.statusText, ...(testResult.ok ? {} : { color: '#dc2626' }) }}>{testResult.msg}</span>
          </div>
        )}

        <div style={s.actions}>
          <button style={s.btnCancel} onClick={handleTest} disabled={!isComplete || testing}>
            {testing ? 'testing…' : 'test connection'}
          </button>
          <button style={s.btnCancel} onClick={onClose}>cancel</button>
          <button style={{ ...s.btnSave, opacity: isComplete ? 1 : 0.5 }} disabled={!isComplete} onClick={() => { onSave(form); onClose() }}>
            save settings
          </button>
        </div>
      </div>
    </div>
  )
}
