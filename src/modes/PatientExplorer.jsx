import React, { useMemo, useState, useEffect } from 'react'

function cleanValue(value) {
  if (value == null) return ''
  return String(value).trim()
}

function isTruthyFlag(value) {
  const normalized = cleanValue(value).toLowerCase()
  if (!normalized) return false

  if (['true', 't', 'yes', 'y', '1', 'present', 'positive', 'pos'].includes(normalized)) return true
  if (['false', 'f', 'no', 'n', '0', 'negative', 'neg'].includes(normalized)) return false

  const numeric = Number(normalized)
  if (!Number.isNaN(numeric)) return numeric > 0

  return false
}

function isIcuPositive(value, columnName) {
  const normalized = cleanValue(value)
  if (!normalized) return false

  const numeric = Number(normalized)
  if (!Number.isNaN(numeric)) {
    if (/icu_day/i.test(columnName)) return numeric >= 0
    return numeric > 0
  }

  return isTruthyFlag(normalized)
}

function isMeaningfulResultValue(value) {
  const normalized = cleanValue(value)
  if (!normalized) return false

  const lowered = normalized.toLowerCase()
  if (['na', 'n/a', 'null', 'none', 'nan', 'unknown', 'not reported', 'false', 'no', 'negative', 'neg', 'absent'].includes(lowered)) return false

  const numeric = Number(normalized)
  if (!Number.isNaN(numeric)) return numeric !== 0

  return true
}

function isPresentMetricValue(value) {
  const normalized = cleanValue(value)
  if (!normalized) return false

  const lowered = normalized.toLowerCase()
  if (['na', 'n/a', 'null', 'none', 'nan', 'unknown', 'not reported'].includes(lowered)) return false

  return true
}

function prettifyColumnName(columnName) {
  return columnName.replace(/_/g, ' ')
}

function isLikelyJsonBlob(value) {
  const normalized = cleanValue(value)
  if (!normalized) return false
  if (normalized.length < 24) return false

  return (
    (normalized.startsWith('{') && normalized.endsWith('}')) ||
    (normalized.startsWith('[') && normalized.endsWith(']'))
  )
}

function isLikelyNegativeResultText(value) {
  const normalized = cleanValue(value).toLowerCase()
  if (!normalized) return true

  const negativePhrases = [
    'not detected',
    'negative',
    'no growth',
    'none detected',
    'no organism',
    'no organisms',
    'no pathogen',
    'absent'
  ]

  if (['0', 'false', 'no', 'none', 'n/a', 'na', 'null', 'unknown'].includes(normalized)) return true

  return negativePhrases.some(phrase => normalized.includes(phrase))
}

function pathLooksLikeDetection(pathParts) {
  const pathText = pathParts.join(' ').toLowerCase()
  return /(detect|grow|isolat|organism|pathogen|culture|positive|identified|result|species)/.test(pathText)
}

function pathLooksLikeTestPanel(pathParts) {
  const pathText = pathParts.join(' ').toLowerCase()
  if (/(detect|grow|isolat|organism|pathogen|culture|positive|result|species)/.test(pathText)) return false
  return /(test|panel|assay|method|performed|ordered|target|screen|analyte)/.test(pathText)
}

function collectPathogenFindings(node, pathParts, findings) {
  if (findings.length >= 14) return

  if (Array.isArray(node)) {
    node.forEach(item => collectPathogenFindings(item, pathParts, findings))
    return
  }

  if (node && typeof node === 'object') {
    Object.entries(node).forEach(([key, value]) => {
      const nextPath = [...pathParts, key]
      if (pathLooksLikeTestPanel(nextPath)) return
      collectPathogenFindings(value, nextPath, findings)
    })
    return
  }

  if (!pathLooksLikeDetection(pathParts)) return

  const leafKey = prettifyColumnName(pathParts[pathParts.length - 1] || 'result')

  if (typeof node === 'boolean') {
    if (node) findings.push(leafKey)
    return
  }

  if (typeof node === 'number') {
    if (node > 0) findings.push(`${leafKey}: ${node}`)
    return
  }

  const textValue = cleanValue(node)
  if (!textValue || isLikelyNegativeResultText(textValue)) return

  const compactLeaf = leafKey.toLowerCase()
  if (/^detected|^grown|^isolated|^identified|^result/.test(compactLeaf)) {
    findings.push(textValue)
    return
  }

  findings.push(`${leafKey}: ${textValue}`)
}

function summarizePathogenResults(value) {
  const normalized = cleanValue(value)
  if (!normalized) return ''

  if (!isLikelyJsonBlob(normalized)) {
    if (isLikelyNegativeResultText(normalized)) return 'no detected/grown organisms'
    return normalized.length > 200 ? `${normalized.slice(0, 200)}…` : normalized
  }

  let parsed
  try {
    parsed = JSON.parse(normalized)
  } catch {
    return ''
  }

  const findings = []
  collectPathogenFindings(parsed, [], findings)

  const uniqueFindings = [...new Set(findings.map(item => cleanValue(item)).filter(Boolean))]
  if (!uniqueFindings.length) return 'no detected/grown organisms'

  return uniqueFindings.slice(0, 8).join('; ')
}

function comparePatientIds(left, right) {
  const leftNumeric = Number(left)
  const rightNumeric = Number(right)
  const bothNumeric = !Number.isNaN(leftNumeric) && !Number.isNaN(rightNumeric)

  if (bothNumeric) return leftNumeric - rightNumeric

  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
}

function findBestColumn(columns, scoreFn) {
  let bestColumn = null
  let bestScore = -Infinity

  for (const column of columns) {
    const score = scoreFn(column)
    if (score > bestScore) {
      bestScore = score
      bestColumn = column
    }
  }

  if (bestScore <= 0) return null
  return bestColumn
}

function scoreWbcMaxColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'wbc_max') score += 240
  if (/wbc.*max|max.*wbc/.test(name)) score += 190
  if (/\bwbc\b/.test(name) || /_wbc_/.test(name)) score += 100

  if (/bal_wbc/.test(name)) score -= 220

  return score
}

function scoreTemperatureMaxColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'temperature_max') score += 240
  if (/temperature.*max|max.*temperature/.test(name)) score += 200
  if (/temp.*max|max.*temp/.test(name)) score += 170
  if (/\btemp\b|\btemperature\b/.test(name)) score += 80

  return score
}

function scoreDischargeDispoColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'discharge_dispo') score += 280
  if (/discharge.*dispo|dispo.*discharge/.test(name)) score += 240
  if (/discharge.*disposition|disposition.*discharge/.test(name)) score += 220
  if (/\bdisposition\b/.test(name)) score += 140
  if (/discharge.*destination|destination.*discharge/.test(name)) score += 120

  if (/day|date|time|timestamp/.test(name)) score -= 80

  return score
}

function isGcsColumn(columnName) {
  return /(^|_)gcs(_|$)|\bgcs\b/i.test(columnName)
}

function chooseDailyMaxMetricValue(currentValue, candidateValue) {
  const candidateText = cleanValue(candidateValue)
  if (!candidateText) return currentValue

  const currentText = cleanValue(currentValue)
  const candidateNumeric = Number(candidateText)
  const currentNumeric = Number(currentText)
  const candidateIsNumeric = !Number.isNaN(candidateNumeric)
  const currentIsNumeric = !Number.isNaN(currentNumeric)

  if (candidateIsNumeric && currentIsNumeric) {
    return candidateNumeric > currentNumeric ? candidateText : currentText
  }

  if (candidateIsNumeric && !currentIsNumeric) return candidateText
  if (!candidateIsNumeric && currentIsNumeric) return currentText
  if (!currentText) return candidateText

  return currentText
}

function formatDailyMetricValue(value) {
  const text = cleanValue(value)
  if (!text) return '—'

  const numeric = Number(text)
  if (Number.isNaN(numeric)) return text

  const rounded = Math.round(numeric * 100) / 100
  return String(rounded)
}

function toNumericOrNull(value) {
  const text = cleanValue(value)
  if (!text) return null

  const numeric = Number(text)
  if (Number.isNaN(numeric)) return null

  return numeric
}

function buildLineSegments(rows, metricKey, getX, getY) {
  const segments = []
  let current = []

  rows.forEach((row, index) => {
    const metricValue = row[metricKey]
    if (metricValue == null) {
      if (current.length > 1) segments.push(current)
      current = []
      return
    }

    current.push({
      x: getX(index),
      y: getY(metricValue),
      value: metricValue,
      dayLabel: row.dayLabel,
      dayIndex: index
    })
  })

  if (current.length > 1) segments.push(current)
  return segments
}

function buildMetricScale(values, top, height) {
  if (!values.length) return null

  const minValue = Math.min(...values)
  const maxValue = Math.max(...values)
  const spread = maxValue - minValue
  const padding = spread === 0 ? Math.max(Math.abs(maxValue) * 0.1, 1) : spread * 0.1
  const paddedMin = minValue - padding
  const paddedMax = maxValue + padding

  const y = (value) => {
    if (paddedMax === paddedMin) return top + (height / 2)
    return top + ((paddedMax - value) / (paddedMax - paddedMin)) * height
  }

  return { minValue, maxValue, paddedMin, paddedMax, y }
}

function DailyTrendChart({ timeline, dayColumn, wbcMaxColumn, temperatureMaxColumn }) {
  const rows = useMemo(() => timeline.map(day => ({
    dayLabel: day.dayLabel,
    inIcu: Boolean(day.inIcu),
    balDone: Boolean(day.balDone),
    wbc: toNumericOrNull(day.wbcMaxRaw),
    temperature: toNumericOrNull(day.temperatureMaxRaw)
  })), [timeline])

  const wbcValues = rows.map(row => row.wbc).filter(value => value != null)
  const temperatureValues = rows.map(row => row.temperature).filter(value => value != null)

  if (!wbcValues.length && !temperatureValues.length) {
    return (
      <div style={{ fontSize: '12px', color: '#6e68a0', marginBottom: '10px' }}>
        No numeric values found for {wbcMaxColumn || 'WBC_max'} or {temperatureMaxColumn || 'temperature_max'} to plot.
      </div>
    )
  }

  const width = 860
  const height = 220
  const paddingLeft = 48
  const paddingRight = 48
  const paddingTop = 16
  const paddingBottom = 34
  const innerWidth = width - paddingLeft - paddingRight
  const innerHeight = height - paddingTop - paddingBottom

  const getX = (index) => {
    if (rows.length <= 1) return paddingLeft + (innerWidth / 2)
    return paddingLeft + (index / (rows.length - 1)) * innerWidth
  }

  const dayStep = rows.length > 1 ? innerWidth / (rows.length - 1) : innerWidth

  const icuRuns = []
  let currentRunStart = null

  rows.forEach((row, index) => {
    if (row.inIcu) {
      if (currentRunStart == null) currentRunStart = index
      return
    }

    if (currentRunStart != null) {
      icuRuns.push({ start: currentRunStart, end: index - 1 })
      currentRunStart = null
    }
  })

  if (currentRunStart != null) {
    icuRuns.push({ start: currentRunStart, end: rows.length - 1 })
  }

  const wbcScale = buildMetricScale(wbcValues, paddingTop, innerHeight)
  const temperatureScale = buildMetricScale(temperatureValues, paddingTop, innerHeight)

  const wbcSegments = wbcScale ? buildLineSegments(rows, 'wbc', getX, wbcScale.y) : []
  const tempSegments = temperatureScale ? buildLineSegments(rows, 'temperature', getX, temperatureScale.y) : []

  const xTickIndexes = [...new Set([0, Math.floor((rows.length - 1) / 2), Math.max(rows.length - 1, 0)])]

  return (
    <div style={{ marginBottom: '12px', padding: '10px 10px 4px', border: '1px solid rgba(139,92,246,0.12)', borderRadius: '8px', background: '#fcfbff' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px', flexWrap: 'wrap' }}>
        <div style={{ fontSize: '12px', fontWeight: 500, color: '#3d3868' }}>
          Daily trend: {wbcMaxColumn || 'WBC_max'} + {temperatureMaxColumn || 'temperature_max'}
        </div>
        <div style={{ display: 'flex', gap: '12px', fontSize: '11px', color: '#6e68a0', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '2px', background: '#2563eb', display: 'inline-block' }} />
            {wbcMaxColumn || 'WBC_max'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '2px', background: '#dc2626', display: 'inline-block' }} />
            {temperatureMaxColumn || 'temperature_max'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '10px', height: '10px', background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.2)', display: 'inline-block' }} />
            ICU day background
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '2px', height: '10px', background: 'rgba(5,150,105,0.55)', display: 'inline-block' }} />
            BAL day marker
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', height: '200px', display: 'block' }}>
        <rect x={paddingLeft} y={paddingTop} width={innerWidth} height={innerHeight} fill="#fff" stroke="rgba(139,92,246,0.12)" />

        {icuRuns.map((run, runIndex) => {
          const left = Math.max(paddingLeft, getX(run.start) - dayStep / 2)
          const right = Math.min(paddingLeft + innerWidth, getX(run.end) + dayStep / 2)
          const widthForRun = Math.max(2, right - left)

          return (
            <rect
              key={`icu-run-${runIndex}`}
              x={left}
              y={paddingTop}
              width={widthForRun}
              height={innerHeight}
              fill="rgba(139,92,246,0.1)"
            />
          )
        })}

        {[0, 0.25, 0.5, 0.75, 1].map(step => (
          <line
            key={step}
            x1={paddingLeft}
            y1={paddingTop + step * innerHeight}
            x2={paddingLeft + innerWidth}
            y2={paddingTop + step * innerHeight}
            stroke="rgba(139,92,246,0.08)"
            strokeDasharray="2 3"
          />
        ))}

        {rows.map((row, index) => {
          if (!row.balDone) return null

          return (
            <line
              key={`bal-bar-${index}`}
              x1={getX(index)}
              y1={paddingTop}
              x2={getX(index)}
              y2={paddingTop + innerHeight}
              stroke="rgba(5,150,105,0.55)"
              strokeWidth="2"
            />
          )
        })}

        {wbcSegments.map((segment, segmentIndex) => (
          <polyline
            key={`wbc-seg-${segmentIndex}`}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2"
            points={segment.map(point => `${point.x},${point.y}`).join(' ')}
          />
        ))}

        {tempSegments.map((segment, segmentIndex) => (
          <polyline
            key={`temp-seg-${segmentIndex}`}
            fill="none"
            stroke="#dc2626"
            strokeWidth="2"
            points={segment.map(point => `${point.x},${point.y}`).join(' ')}
          />
        ))}

        {rows.map((row, index) => {
          if (!wbcScale || row.wbc == null) return null
          return (
            <circle
              key={`wbc-dot-${index}`}
              cx={getX(index)}
              cy={wbcScale.y(row.wbc)}
              r="2.5"
              fill="#2563eb"
            />
          )
        })}

        {rows.map((row, index) => {
          if (!temperatureScale || row.temperature == null) return null
          return (
            <circle
              key={`temp-dot-${index}`}
              cx={getX(index)}
              cy={temperatureScale.y(row.temperature)}
              r="2.5"
              fill="#dc2626"
            />
          )
        })}

        {xTickIndexes.map(index => (
          <g key={`xtick-${index}`}>
            <line x1={getX(index)} y1={paddingTop + innerHeight} x2={getX(index)} y2={paddingTop + innerHeight + 4} stroke="rgba(139,92,246,0.35)" />
            <text
              x={getX(index)}
              y={paddingTop + innerHeight + 16}
              textAnchor="middle"
              fontSize="10"
              fill="#6e68a0"
              style={{ fontFamily: 'IBM Plex Mono, monospace' }}
            >
              {rows[index]?.dayLabel || `day ${index + 1}`}
            </text>
          </g>
        ))}

        {wbcScale && (
          <>
            <text x={paddingLeft - 6} y={paddingTop + 4} textAnchor="end" fontSize="10" fill="#2563eb" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {Math.round(wbcScale.maxValue * 100) / 100}
            </text>
            <text x={paddingLeft - 6} y={paddingTop + innerHeight} textAnchor="end" fontSize="10" fill="#2563eb" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {Math.round(wbcScale.minValue * 100) / 100}
            </text>
          </>
        )}

        {temperatureScale && (
          <>
            <text x={paddingLeft + innerWidth + 6} y={paddingTop + 4} textAnchor="start" fontSize="10" fill="#dc2626" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {Math.round(temperatureScale.maxValue * 100) / 100}
            </text>
            <text x={paddingLeft + innerWidth + 6} y={paddingTop + innerHeight} textAnchor="start" fontSize="10" fill="#dc2626" style={{ fontFamily: 'IBM Plex Mono, monospace' }}>
              {Math.round(temperatureScale.minValue * 100) / 100}
            </text>
          </>
        )}
      </svg>

      <div style={{ fontSize: '11px', color: '#6e68a0', marginTop: '2px' }}>
        X-axis: {dayColumn || 'timeline order'}
      </div>
    </div>
  )
}

function scoreIdColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'anonymized_id') score += 220
  if (name === 'patient_id' || name === 'pt_id') score += 200
  if (name === 'subject_id') score += 190
  if (/patient.*id/.test(name)) score += 180
  if (/anonymized.*id/.test(name)) score += 170
  if (/subject.*id/.test(name)) score += 160
  if (/\bmrn\b/.test(name)) score += 140
  if (/_id$/.test(name)) score += 70

  if (/episode|encounter|visit|stay|specimen|sample|order/.test(name)) score -= 160

  return score
}

function scoreDayColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'hosp_day') score += 220
  if (name === 'hospital_day') score += 210
  if (/hosp.*day|day.*hosp/.test(name)) score += 190
  if (name === 'icu_day') score += 175
  if (/admission.*day|day.*admission/.test(name)) score += 160
  if (/study_day/.test(name)) score += 140
  if (/\bday\b/.test(name) || /_day$/.test(name) || /^day_/.test(name)) score += 100
  if (/date|timestamp|time/.test(name)) score += 75

  if (/since|until|duration|los|length|total|cumulative/.test(name)) score -= 120
  if (/episode|sample|specimen|order/.test(name)) score -= 80

  return score
}

function scoreIcuColumn(columnName) {
  const name = columnName.toLowerCase()
  if (!/icu/.test(name)) return -Infinity

  let score = 40

  if (name === 'in_icu' || name === 'is_icu') score += 220
  if (/icu_flag|in_icu|is_icu|icu_today/.test(name)) score += 200
  if (name === 'icu_day') score += 180
  if (name === 'icu_stay') score += 170
  if (/stay/.test(name)) score += 40

  if (/total|los|length|cumulative/.test(name)) score -= 180

  return score
}

function scoreBalFlagColumn(columnName) {
  const name = columnName.toLowerCase()
  if (!/bal/.test(name)) return -Infinity

  let score = 10

  if (name === 'bal_done') score += 260
  if (name === 'has_bal') score += 250
  if (/bal.*(done|flag|performed|has|present)/.test(name)) score += 220
  if (/(done|flag|performed|has|present).*bal/.test(name)) score += 210

  if (/bal_type|bal_method|bal_pct|bal_wbc|pathogen/.test(name)) score -= 220

  return score
}

function scoreBalResultColumn(columnName) {
  const name = columnName.toLowerCase()
  let score = 0

  if (name === 'pathogen_results') score += 380
  if (/pathogen_comments/.test(name)) score += 340
  if (name === 'bal_type') score += 320
  if (name === 'bal_method') score += 310
  if (/pathogen_virus|viral_pathogen/.test(name)) score += 300
  if (/pathogen_bacteria|pathogen_fungi|pathogen_resistance|pathogen_aspergillus/.test(name)) score += 280
  if (/pathogen_galactomannan/.test(name)) score += 260
  if (/amylase/.test(name)) score += 240
  if (/bal_wbc_count|bal_pct_/.test(name)) score += 170
  if (/bal|pathogen|aspergillus|galactomannan|culture|organism/.test(name)) score += 90

  return score
}

function toTimelineDayValue(rawValue, fallbackIndex) {
  const cleaned = cleanValue(rawValue)
  if (!cleaned) {
    return {
      dayKey: `row-${fallbackIndex + 1}`,
      dayLabel: `Row ${fallbackIndex + 1}`,
      sortValue: fallbackIndex
    }
  }

  const numeric = Number(cleaned)
  if (!Number.isNaN(numeric)) {
    return {
      dayKey: `num-${numeric}`,
      dayLabel: `Day ${numeric}`,
      sortValue: numeric
    }
  }

  const parsedDate = Date.parse(cleaned)
  if (!Number.isNaN(parsedDate)) {
    return {
      dayKey: `date-${cleaned.toLowerCase()}`,
      dayLabel: cleaned,
      sortValue: parsedDate
    }
  }

  return {
    dayKey: `text-${cleaned.toLowerCase()}`,
    dayLabel: cleaned,
    sortValue: fallbackIndex
  }
}

function buildBalPriorityColumns(balResultColumns) {
  const priorityPatterns = [
    /bal_wbc_count|bal_cell_count|bal.*cell.*count|bal.*wbc|wbc.*bal/i,
    /bal_pct_neutro|bal_pct_neutroph|bal.*(pct|percent).*(neut|neutro|neutroph)/i,
    /bal_pct_macro|bal.*(pct|percent).*(macro|macrophage)/i,
    /bal_pct_mono|bal.*(pct|percent).*(mono|monocyte)/i,
    /bal_pct_lympho|bal.*(pct|percent).*(lymph|lymphocyte)/i,
    /bal_pct_eos|bal.*(pct|percent).*(eos|eosinophil)/i,
    /bal_pct_plasma|bal.*(pct|percent).*plasma/i,
    /bal_pct_other|bal.*(pct|percent).*other/i,
    /bal_amylase|amylase/i
  ]

  const used = new Set()
  const priorityColumns = []

  for (const pattern of priorityPatterns) {
    const match = balResultColumns.find(column => !used.has(column) && pattern.test(column))
    if (match) {
      priorityColumns.push(match)
      used.add(match)
    }
  }

  return priorityColumns
}

function buildBalTooltip(rowsForDay, balPriorityColumns, balResultColumns) {
  const lines = rowsForDay.map((row, rowIndex) => {
    const details = []
    const includedColumns = new Set()

    for (const column of balPriorityColumns) {
      if (isGcsColumn(column)) continue

      const value = cleanValue(row[column])
      if (!isPresentMetricValue(value)) continue

      details.push(`${prettifyColumnName(column)}: ${value}`)
      includedColumns.add(column)
    }

    for (const column of balResultColumns) {
      if (includedColumns.has(column)) continue
      if (isGcsColumn(column)) continue

      const value = cleanValue(row[column])

      if (/pathogen_results/i.test(column)) {
        const pathogenSummary = summarizePathogenResults(value)
        if (!pathogenSummary) continue

        details.push(`${prettifyColumnName(column)}: ${pathogenSummary}`)
        if (details.length >= 14) break
        continue
      }

      if (!isMeaningfulResultValue(value)) continue

      details.push(`${prettifyColumnName(column)}: ${value}`)
      if (details.length >= 14) break
    }

    if (!details.length) return null

    if (rowsForDay.length > 1) {
      return `BAL ${rowIndex + 1}: ${details.join(' | ')}`
    }

    return details.join(' | ')
  }).filter(Boolean)

  if (!lines.length) return 'BAL_done is true, but no BAL result fields were populated for this day.'

  const tooltip = lines.join('\n')
  if (tooltip.length > 1200) return `${tooltip.slice(0, 1200)}…`
  return tooltip
}

function buildBalSummary(rowsForDay, balResultColumns) {
  let hasAnyResult = false

  for (const row of rowsForDay) {
    for (const column of balResultColumns) {
      if (isGcsColumn(column)) continue

      const value = cleanValue(row[column])
      if (!isMeaningfulResultValue(value)) continue

      hasAnyResult = true

      if (/pathogen_results/i.test(column) && isLikelyJsonBlob(value)) continue
      if (isLikelyJsonBlob(value)) continue

      return `${prettifyColumnName(column)}: ${value}`
    }
  }

  if (hasAnyResult) return 'BAL results available (hover BAL_done)'

  return 'BAL done'
}

export default function PatientExplorer({ dataRows }) {
  const columns = useMemo(() => Object.keys(dataRows[0] || {}), [dataRows])

  const idColumn = useMemo(() => findBestColumn(columns, scoreIdColumn), [columns])
  const dayColumn = useMemo(() => findBestColumn(columns, scoreDayColumn), [columns])
  const icuColumn = useMemo(() => findBestColumn(columns, scoreIcuColumn), [columns])
  const balFlagColumn = useMemo(() => findBestColumn(columns, scoreBalFlagColumn), [columns])
  const wbcMaxColumn = useMemo(() => findBestColumn(columns, scoreWbcMaxColumn), [columns])
  const temperatureMaxColumn = useMemo(() => findBestColumn(columns, scoreTemperatureMaxColumn), [columns])
  const dischargeDispoColumn = useMemo(() => findBestColumn(columns, scoreDischargeDispoColumn), [columns])

  const balResultColumns = useMemo(() => {
    const excluded = new Set([idColumn, dayColumn, icuColumn, balFlagColumn].filter(Boolean))
    return columns
      .filter(column => !excluded.has(column))
      .map(column => ({ column, score: scoreBalResultColumn(column) }))
      .filter(item => item.score > 0)
      .sort((left, right) => right.score - left.score || left.column.localeCompare(right.column))
      .map(item => item.column)
  }, [columns, idColumn, dayColumn, icuColumn, balFlagColumn])

  const balPriorityColumns = useMemo(() => buildBalPriorityColumns(balResultColumns), [balResultColumns])

  const patientIds = useMemo(() => {
    if (!idColumn) return []
    return [...new Set(dataRows.map(row => cleanValue(row[idColumn])).filter(Boolean))].sort(comparePatientIds)
  }, [dataRows, idColumn])

  const [selectedPatientId, setSelectedPatientId] = useState('')
  const [hoveredBalDayKey, setHoveredBalDayKey] = useState(null)

  useEffect(() => {
    if (!patientIds.length) {
      setSelectedPatientId('')
      return
    }

    if (!selectedPatientId || !patientIds.includes(selectedPatientId)) {
      setSelectedPatientId(patientIds[0])
    }
  }, [patientIds, selectedPatientId])

  const patientRows = useMemo(() => {
    if (!idColumn || !selectedPatientId) return []
    return dataRows.filter(row => cleanValue(row[idColumn]) === selectedPatientId)
  }, [dataRows, idColumn, selectedPatientId])

  const dischargeDispoValue = useMemo(() => {
    if (!dischargeDispoColumn || !patientRows.length) return '—'

    const withDayOrder = patientRows
      .map((row, index) => {
        const sourceDayValue = dayColumn ? row[dayColumn] : ''
        const dayValue = toTimelineDayValue(sourceDayValue, index)

        return {
          row,
          sortValue: dayValue.sortValue,
          firstSeen: index
        }
      })
      .sort((left, right) => {
        if (left.sortValue !== right.sortValue) return left.sortValue - right.sortValue
        return left.firstSeen - right.firstSeen
      })

    for (let index = withDayOrder.length - 1; index >= 0; index -= 1) {
      const value = cleanValue(withDayOrder[index].row[dischargeDispoColumn])
      if (value) return value
    }

    return '—'
  }, [patientRows, dischargeDispoColumn, dayColumn])

  const timeline = useMemo(() => {
    if (!patientRows.length) return []

    const byDayKey = new Map()

    patientRows.forEach((row, index) => {
      const sourceDayValue = dayColumn ? row[dayColumn] : ''
      const dayValue = toTimelineDayValue(sourceDayValue, index)

      const existing = byDayKey.get(dayValue.dayKey) || {
        dayKey: dayValue.dayKey,
        dayLabel: dayValue.dayLabel,
        sortValue: dayValue.sortValue,
        firstSeen: index,
        inIcu: false,
        balDone: false,
        balRows: [],
        wbcMaxRaw: '',
        temperatureMaxRaw: ''
      }

      if (icuColumn && isIcuPositive(row[icuColumn], icuColumn)) existing.inIcu = true
      if (balFlagColumn && isTruthyFlag(row[balFlagColumn])) {
        existing.balDone = true
        existing.balRows.push(row)
      }

      if (wbcMaxColumn) {
        existing.wbcMaxRaw = chooseDailyMaxMetricValue(existing.wbcMaxRaw, row[wbcMaxColumn])
      }

      if (temperatureMaxColumn) {
        existing.temperatureMaxRaw = chooseDailyMaxMetricValue(existing.temperatureMaxRaw, row[temperatureMaxColumn])
      }

      byDayKey.set(dayValue.dayKey, existing)
    })

    return [...byDayKey.values()]
      .sort((left, right) => {
        if (left.sortValue !== right.sortValue) return left.sortValue - right.sortValue
        return left.firstSeen - right.firstSeen
      })
      .map(day => ({
        ...day,
        balTooltip: day.balDone ? buildBalTooltip(day.balRows, balPriorityColumns, balResultColumns) : '',
        balSummary: day.balDone ? buildBalSummary(day.balRows, balResultColumns) : '',
        wbcMaxValue: formatDailyMetricValue(day.wbcMaxRaw),
        temperatureMaxValue: formatDailyMetricValue(day.temperatureMaxRaw)
      }))
  }, [patientRows, dayColumn, icuColumn, balFlagColumn, wbcMaxColumn, temperatureMaxColumn, balPriorityColumns, balResultColumns])

  const icuDayCount = timeline.filter(day => day.inIcu).length
  const balDayCount = timeline.filter(day => day.balDone).length

  if (!idColumn) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', padding: '20px' }}>
        <div style={{ maxWidth: '700px', padding: '16px', borderRadius: '10px', background: '#fff', border: '1px solid rgba(217,119,6,0.2)', color: '#3d3868', fontSize: '13px', lineHeight: 1.7 }}>
          Could not detect a patient ID column. Expected a column like `anonymized_id`, `patient_id`, or `subject_id`.
        </div>
      </div>
    )
  }

  const showMissingSignal = !icuColumn || !balFlagColumn

  return (
    <div style={{ height: '100%', overflow: 'auto', padding: '20px' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '1200px' }}>
        <div style={{ background: '#fff', border: '1px solid rgba(139,92,246,0.12)', borderRadius: '10px', padding: '14px 16px' }}>
          <div style={{ fontSize: '13px', color: '#6e68a0', marginBottom: '10px' }}>
            Select a patient to build a day-level timeline with ICU status and BAL events.
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}>
            <div style={{ minWidth: '260px', flex: '1 1 260px' }}>
              <div style={{ fontSize: '13px', color: '#6e68a0', marginBottom: '4px' }}>Patient ID</div>
              <input
                list="patient-id-list"
                value={selectedPatientId}
                onChange={(event) => setSelectedPatientId(event.target.value.trim())}
                placeholder="Type or pick a patient ID"
                style={{ width: '100%', padding: '9px 12px' }}
              />
              <datalist id="patient-id-list">
                {patientIds.slice(0, 5000).map(patientId => (
                  <option key={patientId} value={patientId} />
                ))}
              </datalist>
            </div>

            <div style={{ fontSize: '13px', color: '#3d3868', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <span><strong>{patientIds.length.toLocaleString()}</strong> patients</span>
              <span><strong>{patientRows.length.toLocaleString()}</strong> rows for selected patient</span>
              <span><strong>{timeline.length.toLocaleString()}</strong> timeline days</span>
              <span><strong>{icuDayCount.toLocaleString()}</strong> ICU days</span>
              <span><strong>{balDayCount.toLocaleString()}</strong> BAL days</span>
            </div>
          </div>

          <div style={{ marginTop: '10px', fontSize: '12px', color: '#6e68a0', fontFamily: 'IBM Plex Mono, monospace' }}>
            ID: {idColumn || '—'} · Day: {dayColumn || 'row order'} · ICU: {icuColumn || 'not found'} · BAL flag: {balFlagColumn || 'not found'} · discharge: {dischargeDispoColumn || 'not found'}
          </div>

          {showMissingSignal && (
            <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '6px', border: '1px solid rgba(217,119,6,0.25)', background: 'rgba(217,119,6,0.08)', color: '#92400e', fontSize: '13px' }}>
              {icuColumn ? '' : 'ICU signal column not detected. '}
              {balFlagColumn ? '' : 'BAL_done signal column not detected.'}
            </div>
          )}
        </div>

        {!selectedPatientId || !patientIds.includes(selectedPatientId) ? (
          <div style={{ background: '#fff', border: '1px solid rgba(139,92,246,0.12)', borderRadius: '10px', padding: '16px', color: '#6e68a0', fontSize: '13px' }}>
            Enter or select a valid patient ID to render the timeline.
          </div>
        ) : (
          <div style={{ background: '#fff', border: '1px solid rgba(139,92,246,0.12)', borderRadius: '10px', padding: '14px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' }}>
              <div style={{ color: '#1a1040', fontSize: '13px', fontWeight: 500 }}>Patient timeline: {selectedPatientId}</div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', fontSize: '12px', color: '#6e68a0' }}>
                <span style={{ padding: '2px 7px', borderRadius: '10px', border: '1px solid rgba(139,92,246,0.25)', background: 'rgba(139,92,246,0.08)' }}>ICU day</span>
                <span style={{ padding: '2px 7px', borderRadius: '10px', border: '1px solid rgba(5,150,105,0.35)', background: 'rgba(5,150,105,0.08)' }}>BAL day</span>
              </div>
            </div>

            <DailyTrendChart
              timeline={timeline}
              dayColumn={dayColumn}
              wbcMaxColumn={wbcMaxColumn}
              temperatureMaxColumn={temperatureMaxColumn}
            />

            {!timeline.length ? (
              <div style={{ fontSize: '13px', color: '#6e68a0' }}>No rows found for this patient.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '8px' }}>
                {timeline.map(day => (
                  <div
                    key={day.dayKey}
                    style={{
                      borderRadius: '8px',
                      border: `1px solid ${day.balDone ? 'rgba(5,150,105,0.35)' : 'rgba(139,92,246,0.14)'}`,
                      background: day.inIcu ? 'rgba(139,92,246,0.08)' : '#fff',
                      padding: '8px 9px',
                      minHeight: '84px'
                    }}
                  >
                    <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: '#1a1040', marginBottom: '5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{day.dayLabel}</div>
                    <div style={{ fontSize: '11px', color: '#3d3868', marginBottom: '4px' }}>
                      ICU: <strong style={{ color: day.inIcu ? '#8b5cf6' : '#6e68a0' }}>{day.inIcu ? 'yes' : 'no'}</strong>
                    </div>
                    <div style={{ fontSize: '11px', color: '#3d3868', marginBottom: day.balDone ? '4px' : 0 }}>
                      BAL_done:{' '}
                      <span
                        style={{
                          position: 'relative',
                          display: 'inline-block',
                          color: day.balDone ? '#059669' : '#6e68a0',
                          fontWeight: day.balDone ? 600 : 400,
                          textDecoration: day.balDone ? 'underline dotted' : 'none',
                          cursor: day.balDone ? 'help' : 'default'
                        }}
                        onMouseEnter={day.balDone ? () => setHoveredBalDayKey(day.dayKey) : undefined}
                        onMouseLeave={day.balDone ? () => setHoveredBalDayKey(current => current === day.dayKey ? null : current) : undefined}
                        onFocus={day.balDone ? () => setHoveredBalDayKey(day.dayKey) : undefined}
                        onBlur={day.balDone ? () => setHoveredBalDayKey(current => current === day.dayKey ? null : current) : undefined}
                        tabIndex={day.balDone ? 0 : -1}
                      >
                        {day.balDone ? 'true' : 'false'}
                        {day.balDone && hoveredBalDayKey === day.dayKey && (
                          <div
                            role="tooltip"
                            style={{
                              position: 'absolute',
                              zIndex: 30,
                              left: 0,
                              top: 'calc(100% + 6px)',
                              width: 'min(420px, 72vw)',
                              maxHeight: '240px',
                              overflowY: 'auto',
                              padding: '8px 9px',
                              borderRadius: '6px',
                              border: '1px solid rgba(5,150,105,0.35)',
                              background: '#f8fffb',
                              color: '#065f46',
                              boxShadow: '0 6px 14px rgba(6,95,70,0.12)',
                              whiteSpace: 'pre-wrap',
                              wordBreak: 'break-word',
                              fontSize: '10px',
                              lineHeight: 1.45,
                              fontWeight: 400
                            }}
                          >
                            {day.balTooltip}
                          </div>
                        )}
                      </span>
                    </div>
                    <div style={{ fontSize: '10px', color: '#3d3868', marginBottom: '2px' }}>
                      WBC_max: <strong style={{ color: '#1a1040' }}>{day.wbcMaxValue}</strong>
                    </div>
                    <div style={{ fontSize: '10px', color: '#3d3868', marginBottom: day.balDone ? '4px' : 0 }}>
                      temperature_max: <strong style={{ color: '#1a1040' }}>{day.temperatureMaxValue}</strong>
                    </div>
                    {day.balDone && (
                      <div
                        style={{
                          fontSize: '10px',
                          lineHeight: 1.35,
                          color: '#065f46',
                          background: 'rgba(5,150,105,0.08)',
                          border: '1px solid rgba(5,150,105,0.18)',
                          borderRadius: '5px',
                          padding: '2px 5px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                        title={day.balSummary}
                      >
                        {day.balSummary}
                      </div>
                    )}
                  </div>
                ))}
                <div
                  key="discharge-dispo"
                  style={{
                    borderRadius: '8px',
                    border: '1px solid rgba(217,119,6,0.25)',
                    background: 'rgba(217,119,6,0.08)',
                    padding: '8px 9px',
                    minHeight: '84px'
                  }}
                  title={dischargeDispoColumn ? `${prettifyColumnName(dischargeDispoColumn)}: ${dischargeDispoValue}` : 'discharge_dispo column not found'}
                >
                  <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: '#92400e', marginBottom: '5px' }}>
                    Discharge
                  </div>
                  <div style={{ fontSize: '11px', lineHeight: 1.45, color: '#78350f', wordBreak: 'break-word' }}>
                    {dischargeDispoValue}
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '10px', color: '#92400e', opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {dischargeDispoColumn ? prettifyColumnName(dischargeDispoColumn) : 'discharge_dispo not found'}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {balDayCount > 0 && (
          <div style={{ background: '#fff', border: '1px solid rgba(139,92,246,0.12)', borderRadius: '10px', padding: '10px 12px', color: '#6e68a0', fontSize: '12px' }}>
            Hover over <strong>BAL_done: true</strong> to view BAL result details for that day.
          </div>
        )}
      </div>
    </div>
  )
}
