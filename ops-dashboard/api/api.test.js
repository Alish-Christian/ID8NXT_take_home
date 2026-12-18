import { describe, expect, it } from 'vitest'
import request from 'supertest'
import summary from './summary.js'
import timeseries from './timeseries.js'
import services from './services.js'
import quality from './quality.js'

describe('Vercel function adapters', () => {
  it('returns JSON from each API endpoint', async () => {
    const [summaryResponse, seriesResponse, servicesResponse, qualityResponse] = await Promise.all([
      request(summary).get('/'),
      request(timeseries).get('/'),
      request(services).get('/'),
      request(quality).get('/'),
    ])
    expect(summaryResponse.status).toBe(200)
    expect(summaryResponse.body.services).toHaveLength(8)
    expect(seriesResponse.body.series.length).toBeGreaterThan(0)
    expect(servicesResponse.body.services).toHaveLength(8)
    expect(qualityResponse.body.issues.length).toBeGreaterThan(0)
  })

  it('preserves query strings for summary filters', async () => {
    const response = await request(summary).get('/?service=search&from=2026-10-24')
    expect(response.status).toBe(200)
    expect(response.body.services.map((item) => item.service)).toEqual(['search'])
  })
})
