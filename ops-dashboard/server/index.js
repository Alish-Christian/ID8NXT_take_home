import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import raw from '../data/service-usage.json' with { type: 'json' }
import { clean } from './clean.js'
import { buildSummary, summarize } from './metrics.js'
import { findInsights } from './insights.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(here, '..')
const cleaned = clean(raw)

function parseDate(value, name) {
  if (value === undefined || value === '') return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${name} must use YYYY-MM-DD format.`)
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) throw new Error(`${name} must be a real calendar date.`)
  return value
}

function filteredRows(query) {
  const from = parseDate(query.from, 'from')
  const to = parseDate(query.to, 'to')
  if (from && to && from > to) throw new Error('from must be on or before to.')
  return cleaned.rows.filter((row) => (!query.service || query.service === 'all' || row.service === query.service)
    && (!from || row.date >= from) && (!to || row.date <= to))
}

export function createApp({ serveStatic = true } = {}) {
  const app = express()
  app.get('/api/summary', (req, res) => {
    try {
      const rows = filteredRows(req.query)
      const summary = buildSummary(rows)
      res.json({ ...summary, insights: findInsights(rows) })
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })
  app.get('/api/timeseries', (req, res) => {
    try {
      const rows = filteredRows(req.query)
      const dates = [...new Set(rows.map((row) => row.date))].sort()
      const series = dates.map((date) => {
        const daily = rows.filter((row) => row.date === date)
        return { date, ...summarize(daily) }
      })
      res.json({ series })
    } catch (error) {
      res.status(400).json({ error: error.message })
    }
  })
  app.get('/api/services', (_req, res) => res.json({ services: [...new Set(cleaned.rows.map((row) => row.service))].sort() }))
  app.get('/api/quality', (_req, res) => res.json({ issues: cleaned.issues }))

  const distPath = path.join(projectRoot, 'web', 'dist')
  if (serveStatic && fs.existsSync(distPath)) {
    app.use(express.static(distPath))
    app.get('*path', (_req, res) => res.sendFile(path.join(distPath, 'index.html')))
  }
  return app
}

export const app = createApp()
export const dataQuality = cleaned.issues

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000)
  app.listen(port, '127.0.0.1', () => console.log(`Ops dashboard listening at http://127.0.0.1:${port}`))
}
