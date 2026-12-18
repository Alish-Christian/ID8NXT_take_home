function ratio(numerator, denominator) {
  return denominator ? numerator / denominator : null
}

export function summarize(rows) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0)
  const errors = rows.reduce((sum, row) => sum + row.errors, 0)
  const latencyRows = rows.filter((row) => row.p95_ms !== null)
  const latencyWeight = latencyRows.reduce((sum, row) => sum + row.requests, 0)
  const costRows = rows.filter((row) => row.cost_usd !== null)
  const costRequests = costRows.reduce((sum, row) => sum + row.requests, 0)
  const totalCost = costRows.reduce((sum, row) => sum + row.cost_usd, 0)
  const worstDay = latencyRows.reduce((worst, row) => !worst || row.p95_ms > worst.p95_ms ? row : worst, null)

  return {
    requests,
    errors,
    errorRate: ratio(errors, requests),
    approxP95: ratio(latencyRows.reduce((sum, row) => sum + row.p95_ms * row.requests, 0), latencyWeight),
    worstDay: worstDay ? { date: worstDay.date, p95Ms: worstDay.p95_ms } : null,
    totalCost,
    costPer1k: ratio(totalCost, costRequests) === null ? null : ratio(totalCost, costRequests) * 1000,
  }
}

function delta(current, previous) {
  return {
    current,
    previous,
    change: current === null || previous === null ? null : current - previous,
    changePercent: current === null || previous === null || previous === 0 ? null : (current - previous) / previous,
  }
}

export const ACT_ERROR_RATE = 0.02
export const ACT_ERROR_RATE_INCREASE = 0.01
export const WATCH_ERROR_RATE = 0.01
export const WATCH_ERROR_RATE_INCREASE = 0.003
export const WATCH_P95_INCREASE = 0.3

// The windows use distinct observed dates, so missing service rows do not shift the comparison.
export function trend(rows, dateWindow = [...new Set(rows.map((row) => row.date))].sort()) {
  const dates = [...dateWindow].sort()
  const recentDates = new Set(dates.slice(-7))
  const priorDates = new Set(dates.slice(-14, -7))
  const recent = summarize(rows.filter((row) => recentDates.has(row.date)))
  const prior = summarize(rows.filter((row) => priorDates.has(row.date)))
  return {
    recentDates: [...recentDates],
    priorDates: [...priorDates],
    errorRate: delta(recent.errorRate, prior.errorRate),
    approxP95: delta(recent.approxP95, prior.approxP95),
    costPer1k: delta(recent.costPer1k, prior.costPer1k),
  }
}

export function statusFor(summary, trends) {
  const rate = summary.errorRate ?? 0
  if (rate >= ACT_ERROR_RATE || (trends.errorRate.change ?? 0) >= ACT_ERROR_RATE_INCREASE) return 'Act'
  if (rate >= WATCH_ERROR_RATE || (trends.errorRate.change ?? 0) >= WATCH_ERROR_RATE_INCREASE || (trends.approxP95.changePercent ?? 0) >= WATCH_P95_INCREASE) return 'Watch'
  return 'OK'
}

export function buildSummary(rows) {
  const rangeDates = [...new Set(rows.map((row) => row.date))].sort()
  const overall = summarize(rows)
  const overallTrend = trend(rows, rangeDates)
  const services = [...new Set(rows.map((row) => row.service))].sort().map((service) => {
    const serviceRows = rows.filter((row) => row.service === service)
    const metrics = summarize(serviceRows)
    const trends = trend(serviceRows, rangeDates)
    return { service, ...metrics, trend: trends, status: statusFor(metrics, trends) }
  }).sort((left, right) => {
    const priority = { Act: 0, Watch: 1, OK: 2 }
    return priority[left.status] - priority[right.status] || (right.errorRate ?? -1) - (left.errorRate ?? -1)
  })
  return { ...overall, trend: overallTrend, services }
}
