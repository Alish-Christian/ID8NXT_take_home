import { describe, expect, it } from 'vitest'
import { clean } from './clean.js'

const row = (overrides = {}) => ({ date: '2026-10-01', service: 'search', region: 'us-east-1', requests: 100, errors: 2, p95_ms: 30, cost_usd: 4, ...overrides })

describe('clean', () => {
  it('drops duplicate date/service rows and keeps the first', () => {
    const result = clean([row(), row({ requests: 101 })])
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].requests).toBe(100)
    expect(result.issues[0].type).toBe('duplicate')
  })
  it('normalizes names and reassigns the October 19 payments row', () => {
    const result = clean([row({ date: '2026-10-19', service: ' Payments-API ', requests: 588000, errors: 4, p95_ms: 46 })])
    expect(result.rows[0].service).toBe('web-gateway')
    expect(result.issues.some((entry) => entry.type === 'reassigned')).toBe(true)
  })
  it('nulls impossible cost and preserves null p95', () => {
    const result = clean([row({ date: '2026-10-09', cost_usd: -130.28 }), row({ service: 'media-resize', date: '2026-10-05', p95_ms: null })])
    expect(result.rows[0].cost_usd).toBeNull()
    expect(result.rows[1].p95_ms).toBeNull()
  })
  it('flags malformed rows without crashing', () => {
    const result = clean([null, 'bad', row({ date: '2026-02-30' }), row({ requests: 'many' }), row({ requests: -1 }), row({ requests: 3, errors: 4 })])
    expect(result.rows).toHaveLength(0)
    expect(result.issues.length).toBeGreaterThanOrEqual(5)
  })
})
