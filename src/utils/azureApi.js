export async function azureChat(messages, settings) {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, ...settings })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'API error')
  return data.text
}

export async function parsePdfOnServer(file) {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch('/api/parse-pdf', { method: 'POST', body: form })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'PDF parse error')
  return data
}

export async function executeCode(code, csvData) {
  const res = await fetch('/api/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, csvData })
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Execution error')
  return data // { stdout, stderr, images }
}
