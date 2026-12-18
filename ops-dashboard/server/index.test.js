import { describe, expect, it } from 'vitest'
import request from 'supertest'
import { app } from './index.js'

describe('summary API', () => {
  it('returns 200 with eight services', async () => {
    const response = await request(app).get('/api/summary')
    expect(response.status).toBe(200)
    expect(response.body.services).toHaveLength(8)
  })
  it('rejects an invalid date query clearly', async () => {
    const response = await request(app).get('/api/summary?from=2026-02-30')
    expect(response.status).toBe(400)
    expect(response.body.error).toMatch(/real calendar date/)
  })
})
