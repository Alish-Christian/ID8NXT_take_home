import { describe, expect, it } from 'vitest'
import { summarize, trend } from './metrics.js'

const row = (date, requests, errors, p95_ms, cost_usd = 1) => ({ date, service: 'svc', requests, errors, p95_ms, cost_usd })

describe('metrics', () => {
  it('calculates error rate from summed counts, not an average of daily rates', () => {
    const result = summarize([row('2026-10-01', 1000, 10, 10), row('2026-10-02', 10, 5, 10)])
    expect(result.errorRate).toBeCloseTo(15 / 1010)
    expect(result.errorRate).not.toBeCloseTo((0.01 + 0.5) / 2)
  })
  it('request-weights approximate p95 and excludes null latency', () => {
    const result = summarize([row('2026-10-01', 100, 0, 10), row('2026-10-02', 300, 0, 30), row('2026-10-03', 900, 0, null)])
    expect(result.approxP95).toBe(25)
    expect(result.worstDay).toEqual({ date: '2026-10-02', p95Ms: 30 })
  })
  it('compares the final seven observed dates with the prior seven', () => {
    const rows = Array.from({ length: 14 }, (_, index) => row(`2026-10-${String(index + 1).padStart(2, '0')}`, 100, index < 7 ? 1 : 2, index < 7 ? 10 : 20))
    const result = trend(rows)
    expect(result.priorDates).toHaveLength(7)
    expect(result.recentDates).toHaveLength(7)
    expect(result.approxP95.change).toBe(10)
    expect(result.errorRate.current).toBe(0.02)
  })
})
