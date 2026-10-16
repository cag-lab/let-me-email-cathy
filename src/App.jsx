import React, { useState, useCallback } from 'react'
import SettingsPanel from './components/SettingsPanel.jsx'
import VariableExplorer from './modes/VariableExplorer.jsx'
import PatientExplorer from './modes/PatientExplorer.jsx'
import AskQuestion from './modes/AskQuestion.jsx'
import GenerateCode from './modes/GenerateCode.jsx'
import RunAnalysis from './modes/RunAnalysis.jsx'
import ResearchIdeas from './modes/ResearchIdeas.jsx'
import { parseCsv, inferTypes, computeStats } from './utils/parseFiles.js'
import { parsePdfOnServer } from './utils/azureApi.js'

const MODES = [
  { id: 'variables', label: 'Variable explorer', icon: '▦' },
  { id: 'patient', label: 'Individual patient', icon: '⌁' },
  { id: 'ask', label: 'Ask a question', icon: '◎' },
  { id: 'code', label: 'Generate code', icon: '</>' },
  { id: 'analysis', label: 'Run analysis (beta)', icon: '⚡' },
  { id: 'research', label: 'Research ideas', icon: '✦' },
]

function FileDropZone({ label, accept, loaded, onLoad, uploading }) {
  const [dragging, setDragging] = useState(false)

  const handleFile = async (file) => {
    if (!file) return
    const text = await file.text()
    onLoad({ name: file.name, text })
  }

  return (
    <div
      onDragOver={e => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]) }}
      style={{
        border: `1px dashed ${dragging ? 'rgba(139,92,246,0.5)' : loaded ? 'rgba(5,150,105,0.4)' : 'rgba(139,92,246,0.2)'}`,
        borderRadius: '6px', padding: '10px 12px', cursor: 'pointer',
        background: dragging ? 'rgba(139,92,246,0.06)' : loaded ? 'rgba(5,150,105,0.06)' : 'transparent',
        transition: 'all 0.15s', position: 'relative'
      }}
      onClick={() => { const el = document.createElement('input'); el.type = 'file'; el.accept = accept; el.onchange = e => handleFile(e.target.files[0]); el.click() }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <div style={{ width: '6px', height: '6px', borderRadius: '50%', background: loaded ? '#059669' : 'rgba(139,92,246,0.2)', flexShrink: 0 }} />
        <div>
          <div style={{ fontSize: '13px', color: loaded ? '#1a1040' : '#6e68a0', fontWeight: loaded ? 500 : 400 }}>
            {loaded ? loaded.name : label}
          </div>
          {!loaded && <div style={{ fontSize: '13px', color: '#9b96c0', marginTop: '1px' }}>click or drag to load</div>}
        </div>
      </div>
    </div>
  )
}

function PdfList({ papers, onAdd, onRemove }) {
  const [uploading, setUploading] = useState(false)

  const handleFile = async (file) => {
    if (!file) return
    setUploading(true)
    try {
      const result = await parsePdfOnServer(file)
      onAdd({ name: file.name, text: result.text, pages: result.pages })
    } catch (e) {
      alert('PDF parse error: ' + e.message)
    }
    setUploading(false)
  }

  return (
    <div>
      {papers.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 8px', borderRadius: '5px', marginBottom: '4px', background: 'rgba(139,92,246,0.06)' }}>
          <div style={{ width: '5px', height: '5px', borderRadius: '50%', background: '#059669', flexShrink: 0 }} />
          <span style={{ flex: 1, fontSize: '13px', color: '#3d3868', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
          <span style={{ fontSize: '13px', color: '#6e68a0' }}>{p.pages}p</span>
          <button onClick={() => onRemove(i)} style={{ fontSize: '13px', color: '#6e68a0', padding: '0 2px' }}>✕</button>
        </div>
      ))}
      <button
        onClick={() => { const el = document.createElement('input'); el.type = 'file'; el.accept = '.pdf'; el.onchange = e => handleFile(e.target.files[0]); el.click() }}
        disabled={uploading}
        style={{
          width: '100%', padding: '7px 10px', borderRadius: '5px', fontSize: '13px',
          border: '1px dashed rgba(139,92,246,0.2)', color: '#6e68a0',
          background: 'none', cursor: 'pointer', marginTop: papers.length ? '6px' : 0
        }}
      >
        {uploading ? 'parsing…' : '+ add paper (PDF)'}
      </button>
    </div>
  )
}

export default function App() {
  const [mode, setMode] = useState('variables')
  const [showSettings, setShowSettings] = useState(false)
  const [settings, setSettings] = useState({ azureEndpoint: '', azureApiKey: '', deploymentName: 'gpt-5.4-nano', apiVersion: '2024-12-01-preview' })

  const [dataFile, setDataFile] = useState(null)
  const [dictFile, setDictFile] = useState(null)
  const [papers, setPapers] = useState([])

  const [dataRows, setDataRows] = useState([])
  const [variables, setVariables] = useState([])
  const [rawCsv, setRawCsv] = useState('')
  const [loadingSynthetic, setLoadingSynthetic] = useState(false)

  const handleDataLoad = ({ name, text }) => {
    const rows = parseCsv(text)
    const types = inferTypes(rows)
    setDataRows(rows)
    setRawCsv(text)
    setDataFile({ name })
    buildVariables(rows, types, dictFile?.vars || [])
  }

  const handleDictLoad = ({ name, text }) => {
    const rows = parseCsv(text)
    setDictFile({ name, vars: rows })
    if (dataRows.length) {
      const types = inferTypes(dataRows)
      buildVariables(dataRows, types, rows)
    }
  }

  const buildVariables = (rows, types, dictRows) => {
    const dictMap = {}
    if (dictRows.length) {
      const keys = Object.keys(dictRows[0])
      if (keys.length === 1) {
        // Single column: each cell is "variable name: description"
        dictRows.forEach(r => {
          const raw = r[keys[0]] || ''
          const colonIdx = raw.indexOf(':')
          if (colonIdx !== -1) {
            const varName = raw.slice(0, colonIdx).trim()
            const desc = raw.slice(colonIdx + 1).trim()
            dictMap[varName] = desc
          }
        })
      } else {
        const nameCol = keys.find(k => /name|variable|column|var/i.test(k)) || keys[0]
        const descCol = keys.find(k => /desc|label|definition|meaning/i.test(k)) || keys[1]
        dictRows.forEach(r => { dictMap[r[nameCol]?.trim()] = r[descCol]?.trim() })
      }
    }

    const cols = Object.keys(rows[0] || {})
    const vars = cols.map(col => ({
      name: col,
      type: types[col] || 'text',
      description: dictMap[col] || '',
      stats: computeStats(rows, col, types[col] || 'text')
    }))
    setVariables(vars)
  }

  const loadSyntheticExample = useCallback(async () => {
    setLoadingSynthetic(true)
    try {
      const [datasetRes, dictRes] = await Promise.all([
        fetch('/examples/synthetic_icu_demo_dataset.csv'),
        fetch('/examples/synthetic_icu_demo_data_dictionary.csv')
      ])

      if (!datasetRes.ok || !dictRes.ok) {
        throw new Error('Could not load bundled example files')
      }

      const [datasetText, dictText] = await Promise.all([datasetRes.text(), dictRes.text()])
      const rows = parseCsv(datasetText)
      const dictRows = parseCsv(dictText)
      const types = inferTypes(rows)

      setRawCsv(datasetText)
      setDataRows(rows)
      setDataFile({ name: 'synthetic_icu_demo_dataset.csv' })
      setDictFile({ name: 'synthetic_icu_demo_data_dictionary.csv', vars: dictRows })
      buildVariables(rows, types, dictRows)
    } catch (err) {
      alert('Failed to load synthetic example: ' + err.message)
    }
    setLoadingSynthetic(false)
  }, [])

  const isConfigured = settings.azureEndpoint && settings.azureApiKey && settings.deploymentName
  const isReady = dataRows.length > 0

  const modeProps = { variables, dataRows, rawCsv, papers, settings }

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* Sidebar */}
      <div style={{ width: '220px', background: '#f0ebff', borderRight: '1px solid rgba(139,92,246,0.12)', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        {/* Logo */}
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid rgba(139,92,246,0.1)' }}>
          <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', fontWeight: 500, color: '#1a1040', letterSpacing: '-0.02em' }}>let me email Cathy: a dataset explorer</div>
          <div style={{ fontSize: '13px', color: '#6e68a0', marginTop: '2px' }}>azure openai · local</div>
        </div>

        {/* Nav */}
        <div style={{ padding: '12px 8px', flex: 1, overflow: 'auto' }}>
          <div style={{ fontSize: '13px', color: '#6e68a0', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 8px', marginBottom: '6px' }}>Mode</div>
          {MODES.map(m => (
            <button key={m.id} onClick={() => setMode(m.id)} style={{
              width: '100%', textAlign: 'left', padding: '8px 10px', borderRadius: '6px',
              display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '2px',
              background: mode === m.id ? 'rgba(139,92,246,0.12)' : 'none',
              color: mode === m.id ? '#8b5cf6' : '#3d3868',
              border: `1px solid ${mode === m.id ? 'rgba(139,92,246,0.25)' : 'transparent'}`,
              transition: 'all 0.1s',
              opacity: !isReady && m.id !== 'variables' ? 0.4 : 1
            }}>
              <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', width: '18px', textAlign: 'center' }}>{m.icon}</span>
              <span style={{ fontSize: '13px', fontWeight: mode === m.id ? 500 : 400 }}>{m.label}</span>
            </button>
          ))}

          {/* Files */}
          <div style={{ fontSize: '13px', color: '#6e68a0', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 8px', marginTop: '20px', marginBottom: '8px' }}>Data files</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 4px' }}>
            <FileDropZone label="Dataset CSV" accept=".csv" loaded={dataFile} onLoad={handleDataLoad} />
            <FileDropZone label="Data dictionary CSV" accept=".csv" loaded={dictFile} onLoad={handleDictLoad} />
            <button
              onClick={loadSyntheticExample}
              disabled={loadingSynthetic}
              style={{
                width: '100%', padding: '7px 10px', borderRadius: '5px', fontSize: '13px',
                border: '1px dashed rgba(139,92,246,0.2)', color: '#6e68a0',
                background: 'none', cursor: loadingSynthetic ? 'default' : 'pointer'
              }}
            >
              {loadingSynthetic ? 'loading synthetic example…' : 'load in synthetic example'}
            </button>
          </div>

          <div style={{ fontSize: '13px', color: '#6e68a0', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.08em', padding: '0 8px', marginTop: '16px', marginBottom: '8px' }}>Example papers</div>
          <div style={{ padding: '0 4px' }}>
            <PdfList papers={papers} onAdd={p => setPapers(pp => [...pp, p])} onRemove={i => setPapers(pp => pp.filter((_, j) => j !== i))} />
          </div>
        </div>

        {/* Settings button */}
        <div style={{ padding: '12px', borderTop: '1px solid rgba(139,92,246,0.1)' }}>
          <button onClick={() => setShowSettings(true)} style={{
            width: '100%', padding: '8px 10px', borderRadius: '6px', fontSize: '13px', fontWeight: 500,
            display: 'flex', alignItems: 'center', gap: '8px',
            background: isConfigured ? 'rgba(5,150,105,0.1)' : 'rgba(217,119,6,0.1)',
            color: isConfigured ? '#059669' : '#d97706',
            border: `1px solid ${isConfigured ? 'rgba(5,150,105,0.25)' : 'rgba(217,119,6,0.25)'}`,
          }}>
            <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px' }}>⚙</span>
            {isConfigured ? 'azure connected' : 'configure azure'}
          </button>
        </div>
      </div>

      {/* Main */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#fdfbff' }}>
        {/* Header bar */}
        <div style={{ padding: '14px 24px', borderBottom: '1px solid rgba(139,92,246,0.1)', display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
          <span style={{ fontSize: '13px', fontWeight: 500, color: '#1a1040' }}>{MODES.find(m => m.id === mode)?.label}</span>
          {isReady && (
            <span style={{ fontSize: '13px', color: '#6e68a0', fontFamily: 'IBM Plex Mono, monospace' }}>
              {dataRows.length.toLocaleString()} rows · {variables.length} vars
              {papers.length > 0 && ` · ${papers.length} paper${papers.length > 1 ? 's' : ''}`}
            </span>
          )}
          {!isReady && (
            <span style={{ fontSize: '13px', color: '#d97706', background: 'rgba(217,119,6,0.08)', padding: '3px 8px', borderRadius: '4px', border: '1px solid rgba(217,119,6,0.2)' }}>
              load a dataset CSV to get started
            </span>
          )}
        </div>

        {/* Mode content */}
        <div style={{ flex: 1, overflow: 'hidden' }}>
          {!isReady ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#6e68a0', fontSize: '13px' }}>
              Drop a CSV file in the sidebar to begin
            </div>
          ) : (
            <>
              {mode === 'variables' && <VariableExplorer {...modeProps} />}
              {mode === 'patient' && <PatientExplorer {...modeProps} />}
              {mode === 'ask' && <AskQuestion {...modeProps} />}
              {mode === 'analysis' && <RunAnalysis {...modeProps} />}
              {mode === 'code' && <GenerateCode {...modeProps} />}
              {mode === 'research' && <ResearchIdeas {...modeProps} />}
            </>
          )}
        </div>
      </div>

      {showSettings && (
        <SettingsPanel settings={settings} onSave={setSettings} onClose={() => setShowSettings(false)} />
      )}
    </div>
  )
}
