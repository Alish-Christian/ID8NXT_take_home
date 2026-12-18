import { summarize, trend } from './metrics.js'

export const WORSENING_P95_INCREASE = 0.3
export const MEANINGFUL_ERROR_RATE_INCREASE = 0.003

export function findInsights(rows) {
  const services = [...new Set(rows.map((row) => row.service))]
  const rangeDates = [...new Set(rows.map((row) => row.date))].sort()
  return services.flatMap((service) => {
    const serviceRows = rows.filter((row) => row.service === service)
    const comparison = trend(serviceRows, rangeDates)
    const latencyRise = comparison.approxP95.changePercent ?? 0
    const errorRise = comparison.errorRate.change ?? 0
    if (latencyRise < WORSENING_P95_INCREASE || errorRise < MEANINGFUL_ERROR_RATE_INCREASE) return []
    const priorRows = serviceRows.filter((row) => comparison.priorDates.includes(row.date))
    const recentRows = serviceRows.filter((row) => comparison.recentDates.includes(row.date))
    const prior = summarize(priorRows)
    const recent = summarize(recentRows)
    return [{
      service,
      type: 'worsening',
      priorP95: prior.approxP95,
      recentP95: recent.approxP95,
      priorErrorRate: prior.errorRate,
      recentErrorRate: recent.errorRate,
      priorDates: comparison.priorDates,
      recentDates: comparison.recentDates,
    }]
  })
}
