import express from 'express'
import cors from 'cors'
import multer from 'multer'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const upload = multer({ dest: path.join(__dirname, '../tmp/') })

app.use(cors())
app.use(express.json({ limit: '10mb' }))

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

// ── PDF text extraction ────────────────────────────────────────────────────────
app.post('/api/parse-pdf', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' })

  try {
    // Dynamic import so the server starts even if pdf-parse isn't installed yet
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default
    const buffer = fs.readFileSync(req.file.path)
    const data = await pdfParse(buffer)
    fs.unlinkSync(req.file.path)
    // Trim to ~8000 chars to keep context manageable
    res.json({ text: data.text.slice(0, 8000), pages: data.numpages })
  } catch (err) {
    try { fs.unlinkSync(req.file.path) } catch {}
    res.status(500).json({ error: err.message })
  }
})

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_, res) => res.json({ ok: true }))

const PORT = 3001
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`))
