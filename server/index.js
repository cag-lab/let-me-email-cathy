import express from 'express'
import cors from 'cors'
import multer from 'multer'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import { spawn } from 'child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const upload = multer({ dest: path.join(__dirname, '../tmp/') })

app.use(cors())
app.use(express.json({ limit: '50mb' }))

// ── Azure OpenAI chat ──────────────────────────────────────────────────────────
app.post('/api/chat', async (req, res) => {
  const { messages, azureEndpoint, azureApiKey, deploymentName, apiVersion } = req.body

  if (!azureEndpoint || !azureApiKey || !deploymentName) {
    return res.status(400).json({ error: 'Azure credentials not configured.' })
  }

  const version = apiVersion || '2024-12-01-preview'
  const url = `${azureEndpoint.replace(/\/$/, '')}/openai/deployments/${deploymentName}/chat/completions?api-version=${version}`

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': azureApiKey
      },
      body: JSON.stringify({
        messages,
        max_completion_tokens: 10000,
        model: deploymentName
      })
    })

    if (!response.ok) {
      const errText = await response.text()
      return res.status(response.status).json({ error: errText })
    }

    const data = await response.json()
    const text = data.choices?.[0]?.message?.content || ''
    res.json({ text })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ── Python code execution ──────────────────────────────────────────────────────
app.post('/api/execute', async (req, res) => {
  const { code, csvData } = req.body
  if (!code) return res.status(400).json({ error: 'No code provided.' })

  const ts = Date.now()
  const csvPath = path.join(os.tmpdir(), `dataset_${ts}.csv`)
  const scriptPath = path.join(os.tmpdir(), `script_${ts}.py`)
  const plotPrefix = `plot_${ts}_`
  const tmpDir = os.tmpdir()

  // Inject a Python monkeypatch that intercepts ALL plt.savefig / plt.show calls
  // and redirects them to uniquely-named temp files — no regex fragility
  const header = `import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as _plt_mod
import os as _os

DATA_PATH = r"${csvPath}"
_PLOT_DIR = r"${tmpDir}"
_PLOT_PREFIX = "${plotPrefix}"
_PLOT_COUNT = [0]

_orig_savefig = _plt_mod.savefig
def _patched_savefig(*args, **kwargs):
    _path = _os.path.join(_PLOT_DIR, f"{_PLOT_PREFIX}{_PLOT_COUNT[0]}.png")
    _PLOT_COUNT[0] += 1
    _orig_savefig(_path, dpi=120, bbox_inches='tight')
    _plt_mod.close('all')
_plt_mod.savefig = _patched_savefig

_orig_show = _plt_mod.show
def _patched_show(*args, **kwargs):
    _patched_savefig()
_plt_mod.show = _patched_show

`

  let patched = code
    // Override any LLM-defined DATA_PATH
    .replace(/DATA_PATH\s*=\s*r?['"][^'"]*['"]/g, `DATA_PATH = r"${csvPath}"`)
    // Always load CSV with low_memory=False
    .replace(/pd\.read_csv\(DATA_PATH(?:,\s*low_memory\s*=\s*\w+)?\)/g, 'pd.read_csv(DATA_PATH, low_memory=False)')
    .replace(/pd\.read_csv\(['"]([^'"]+)['"]\)/g, 'pd.read_csv(DATA_PATH, low_memory=False)')
    .replace(/read_csv\(['"]([^'"]+)['"]\)/g, 'read_csv(DATA_PATH)')

  const script = header + patched

  try {
    fs.writeFileSync(csvPath, csvData || '')
    fs.writeFileSync(scriptPath, script)
  } catch (e) {
    return res.status(500).json({ error: 'Failed to write temp files: ' + e.message })
  }

  let stdout = '', stderr = ''

  await new Promise((resolve) => {
    const proc = spawn('python3', [scriptPath], { timeout: 30000 })
    proc.stdout.on('data', d => { stdout += d.toString() })
    proc.stderr.on('data', d => { stderr += d.toString() })
    proc.on('close', resolve)
    proc.on('error', (e) => { stderr += e.message; resolve() })
  })

  // Collect all plot images written by the monkeypatch
  let images = []
  try {
    const files = fs.readdirSync(tmpDir)
      .filter(f => f.startsWith(plotPrefix) && f.endsWith('.png'))
      .sort()
    for (const f of files) {
      const p = path.join(tmpDir, f)
      images.push('data:image/png;base64,' + fs.readFileSync(p).toString('base64'))
      try { fs.unlinkSync(p) } catch {}
    }
  } catch {}

  // Cleanup script and csv
  for (const f of [csvPath, scriptPath]) {
    try { fs.unlinkSync(f) } catch {}
  }

  res.json({ stdout: stdout.trim(), stderr: stderr.trim(), images })
})

// ── PDF text extraction ────────────────────────────────────────────────────────
app.post('/api/parse-pdf', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' })

  try {
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default
    const buffer = fs.readFileSync(req.file.path)
    const data = await pdfParse(buffer)
    fs.unlinkSync(req.file.path)
    res.json({ text: data.text.slice(0, 8000), pages: data.numpages })
  } catch (err) {
    try { fs.unlinkSync(req.file.path) } catch {}
    res.status(500).json({ error: err.message })
  }
})

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ ok: true }))

const PORT = 3002
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`))
