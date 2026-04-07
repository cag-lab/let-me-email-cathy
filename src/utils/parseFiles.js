// Parse a CSV string into array of objects
export function parseCsv(text) {
  const lines = text.trim().split('\n')
  const headers = splitCsvLine(lines[0])
  return lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = splitCsvLine(line)
    const obj = {}
    headers.forEach((h, i) => { obj[h.trim()] = (vals[i] || '').trim() })
    return obj
  })
}

function splitCsvLine(line) {
  const result = []
  let cur = '', inQ = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') { inQ = !inQ }
    else if (c === ',' && !inQ) { result.push(cur); cur = '' }
    else { cur += c }
  }
  result.push(cur)
  return result
}

// Infer column types from data rows
export function inferTypes(rows) {
  if (!rows.length) return {}
  const cols = Object.keys(rows[0])
  const types = {}
  cols.forEach(col => {
    const vals = rows.map(r => r[col]).filter(v => v !== '' && v != null)
    const numericCount = vals.filter(v => !isNaN(Number(v)) && v !== '').length
    const uniqueVals = [...new Set(vals)]
    const ratio = numericCount / (vals.length || 1)
    if (ratio > 0.85) {
      types[col] = 'numeric'
    } else if (uniqueVals.length <= 20 && uniqueVals.length < vals.length * 0.5) {
      types[col] = 'categorical'
    } else {
      types[col] = 'text'
    }
  })
  return types
}

// Check if a column is patient-level (constant within each anonymized_id)
export function isPatientLevel(rows, col) {
  const idCol = Object.keys(rows[0] || {}).find(k => /anonymized_id/i.test(k))
  if (!idCol) return false
  const byId = {}
  for (const r of rows) {
    const id = r[idCol]
    if (id == null || id === '') continue
    if (byId[id] === undefined) byId[id] = r[col]
    else if (byId[id] !== r[col]) return false
  }
  return true
}

// Deduplicate rows by anonymized_id (keep first occurrence)
export function deduplicateById(rows) {
  const idCol = Object.keys(rows[0] || {}).find(k => /anonymized_id/i.test(k))
  if (!idCol) return rows
  const seen = new Set()
  return rows.filter(r => {
    const id = r[idCol]
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

// Compute basic stats for numeric columns
export function computeStats(rows, col, type) {
  const effectiveRows = isPatientLevel(rows, col) ? deduplicateById(rows) : rows
  const vals = effectiveRows.map(r => r[col]).filter(v => v !== '' && v != null)
  if (type === 'numeric') {
    const nums = vals.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b)
    if (!nums.length) return {}
    const mean = nums.reduce((a, b) => a + b, 0) / nums.length
    return {
      min: nums[0].toFixed(2),
      max: nums[nums.length - 1].toFixed(2),
      mean: mean.toFixed(2),
      count: nums.length
    }
  } else if (type === 'categorical') {
    const freq = {}
    vals.forEach(v => { freq[v] = (freq[v] || 0) + 1 })
    const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1])
    return {
      unique: sorted.length,
      top: sorted.slice(0, 5).map(([k, v]) => `${k} (${v})`).join(', '),
      count: vals.length
    }
  }
  return { count: vals.length, unique: [...new Set(vals)].length }
}

// Build a compact context string from the dataset for the LLM
export function buildDataContext(dataRows, variables, papers) {
  const idCol = Object.keys(dataRows[0] || {}).find(k => /anonymized_id/i.test(k))
  const patientCount = idCol ? new Set(dataRows.map(r => r[idCol])).size : null
  const sampleRows = dataRows.slice(0, 10)
  const varSummary = variables.map(v => {
    const patientLevel = idCol && isPatientLevel(dataRows, v.name)
    const statsStr = v.stats ? ' | stats (patient-level): ' + Object.entries(v.stats).map(([k,vv]) => `${k}=${vv}`).join(', ') : ''
    const levelNote = patientLevel ? ' [PATIENT-LEVEL: one value per patient, stats already deduplicated by anonymized_id]' : ' [VISIT-LEVEL: varies per patient-day]'
    return `${v.name} [${v.type}]${levelNote}: ${v.description || 'no description'}${statsStr}`
  }).join('\n')

  const paperContext = papers.length
    ? '\n\nExample papers context (excerpts):\n' + papers.map((p, i) =>
        `Paper ${i + 1} (${p.name}):\n${p.text.slice(0, 1200)}`
      ).join('\n\n')
    : ''

  return `Dataset overview:
Rows: ${dataRows.length} (patient-days)${patientCount ? `, Unique patients: ${patientCount}` : ''}, Columns: ${variables.length}

Variables:
${varSummary}

Sample data (first 10 rows):
${JSON.stringify(sampleRows, null, 1)}
${paperContext}`
}
