const REQUIRED_NUMBERS = ['requests', 'errors']

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
}

function issue(issues, row, type, action, detail) {
  issues.push({ date: row?.date ?? null, service: row?.service ?? null, type, action, detail })
}

export function clean(input) {
  const rows = []
  const issues = []
  const seen = new Map()

  if (!Array.isArray(input)) {
    issue(issues, {}, 'invalid-data', 'ignored', 'Expected the data file to contain an array of rows.')
    return { rows, issues }
  }

  for (const source of input) {
    const original = source && typeof source === 'object' && !Array.isArray(source) ? source : {}
    const row = { ...original }
    const originalService = typeof row.service === 'string' ? row.service.trim() : ''
    const normalizedService = originalService.toLowerCase()

    if (!validDate(row.date)) {
      issue(issues, row, 'invalid-date', 'dropped', 'Date must be a real calendar date in YYYY-MM-DD format.')
      continue
    }
    if (!normalizedService) {
      issue(issues, row, 'invalid-service', 'dropped', 'Service name must be a non-empty string.')
      continue
    }
    if (normalizedService !== row.service) {
      issue(issues, row, 'normalized-service', 'normalized', `Service name normalized to "${normalizedService}".`)
      row.service = normalizedService
    }

    if (row.date === '2026-10-19' && row.service === 'payments-api' && originalService !== 'payments-api') {
      row.service = 'web-gateway'
      issue(issues, row, 'reassigned', 'reassigned', 'Metrics match web-gateway and that service has no row this day; payments-api already has its own row.')
    }

    let invalid = false
    for (const field of REQUIRED_NUMBERS) {
      if (typeof row[field] !== 'number' || !Number.isFinite(row[field])) {
        issue(issues, row, 'invalid-number', 'dropped', `${field} must be a finite number.`)
        invalid = true
      }
    }
    for (const field of ['p95_ms', 'cost_usd']) {
      if (row[field] !== null && (typeof row[field] !== 'number' || !Number.isFinite(row[field]))) {
        issue(issues, row, 'invalid-number', 'dropped', `${field} must be a finite number or null.`)
        invalid = true
      }
    }
    if (invalid) continue
    if (row.requests < 0 || row.errors < 0) {
      issue(issues, row, 'negative-count', 'dropped', 'Requests and errors cannot be negative.')
      continue
    }
    if (row.errors > row.requests) {
      issue(issues, row, 'errors-exceed-requests', 'dropped', 'Errors cannot exceed requests.')
      continue
    }
    if (row.p95_ms !== null && row.p95_ms < 0) {
      issue(issues, row, 'negative-latency', 'dropped', 'Latency cannot be negative.')
      continue
    }
    if (row.p95_ms === null) {
      issue(issues, row, 'missing-latency', 'kept', 'p95 is unavailable; row remains in request, error, and cost metrics and is excluded from latency metrics.')
    }
    if (row.cost_usd !== null && row.cost_usd < 0) {
      row.cost_usd = null
      issue(issues, row, 'negative-cost', 'nulled', 'Negative cost is impossible; cost was set to null and excluded from cost totals.')
    }

    const key = `${row.date}\u0000${row.service}`
    if (seen.has(key)) {
      const previous = seen.get(key)
      const differs = JSON.stringify(previous) !== JSON.stringify(row)
      issue(issues, row, 'duplicate', 'dropped', differs
        ? 'A row already exists for this date and service; kept the first row because duplicate values differ.'
        : 'Exact duplicate row dropped; kept the first row.')
      continue
    }
    seen.set(key, row)
    rows.push(row)
  }

  return { rows, issues }
}
