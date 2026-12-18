import { useEffect, useMemo, useState } from 'react'
import './App.css'

const money = (value) => value == null ? '—' : `$${value.toFixed(2)}`
const percent = (value) => value == null ? '—' : `${(value * 100).toFixed(2)}%`
const number = (value) => value == null ? '—' : Math.round(value).toLocaleString()

function queryString(filters) {
  const params = new URLSearchParams()
  if (filters.service !== 'all') params.set('service', filters.service)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return params.toString()
}

function Delta({ value, lowerIsBetter = true, suffix = '%' }) {
  if (value == null) return <span className="delta muted">No comparison</span>
  const good = lowerIsBetter ? value <= 0 : value >= 0
  const display = suffix === ' pp' ? `${(value * 100).toFixed(2)} pp` : `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`
  return <span className={`delta ${good ? 'good' : 'bad'}`}>{display} vs prior 7 days</span>
}

function TrendChart({ series, metric }) {
  const values = series.map((point) => point[metric]).filter((value) => value != null)
  if (!values.length) return <div className="empty-chart">No chart data for this selection.</div>
  const width = 800
  const height = 210
  const pad = { left: 52, right: 20, top: 16, bottom: 34 }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = max - min || Math.max(max * 0.15, 1)
  const points = series.flatMap((point, index) => point[metric] == null ? [] : [{
    x: pad.left + (series.length <= 1 ? 0 : index / (series.length - 1)) * (width - pad.left - pad.right),
    y: pad.top + (1 - (point[metric] - min) / spread) * (height - pad.top - pad.bottom),
    ...point,
  }])
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')
  return <div className="chart-wrap">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={metric === 'approxP95' ? 'Daily approximate p95 latency trend' : 'Daily error rate trend'}>
      {[0, 0.5, 1].map((tick) => <line key={tick} x1={pad.left} x2={width - pad.right} y1={pad.top + tick * (height - pad.top - pad.bottom)} y2={pad.top + tick * (height - pad.top - pad.bottom)} className="grid-line" />)}
      <path d={path} className="chart-line" />
      {points.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="3.5" className="chart-dot"><title>{point.date}: {metric === 'approxP95' ? `${Math.round(point.approxP95)} ms` : percent(point.errorRate)}</title></circle>)}
      {points.length > 0 && <>
        <text x="4" y={pad.top + 4} className="axis-label">{metric === 'approxP95' ? `${Math.round(max)} ms` : percent(max)}</text>
        <text x="4" y={height - pad.bottom} className="axis-label">{metric === 'approxP95' ? `${Math.round(min)} ms` : percent(min)}</text>
        <text x={pad.left} y={height - 8} className="axis-label">{points[0].date.slice(5)}</text>
        <text x={width - pad.right} y={height - 8} textAnchor="end" className="axis-label">{points.at(-1).date.slice(5)}</text>
      </>}
    </svg>
  </div>
}

function App() {
  const [service, setService] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState({ key: '', direction: -1 })
  const [metric, setMetric] = useState('approxP95')
  const [summary, setSummary] = useState(null)
  const [series, setSeries] = useState([])
  const [quality, setQuality] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const query = useMemo(() => queryString({ service, from, to }), [service, from, to])
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([
      fetch(`/api/summary${query ? `?${query}` : ''}`).then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body }),
      fetch(`/api/timeseries${query ? `?${query}` : ''}`).then(async (response) => { const body = await response.json(); if (!response.ok) throw new Error(body.error); return body }),
      fetch('/api/quality').then((response) => response.json()),
    ]).then(([nextSummary, nextSeries, nextQuality]) => {
      if (!active) return
      setSummary(nextSummary)
      setSeries(nextSeries.series)
      setQuality(nextQuality.issues)
    }).catch((reason) => active && setError(reason.message)).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [query])

  const services = summary?.services ?? []
  const visibleServices = services.filter((item) => item.service.includes(search.trim().toLowerCase()))
  if (sort.key) visibleServices.sort((left, right) => {
    const leftValue = sort.key === 'service' ? left.service : sort.key === 'status' ? ({ Act: 0, Watch: 1, OK: 2 })[left.status] : sort.key === 'trend' ? left.trend.errorRate.change : left[sort.key]
    const rightValue = sort.key === 'service' ? right.service : sort.key === 'status' ? ({ Act: 0, Watch: 1, OK: 2 })[right.status] : sort.key === 'trend' ? right.trend.errorRate.change : right[sort.key]
    if (leftValue == null) return 1
    if (rightValue == null) return -1
    return (typeof leftValue === 'string' ? leftValue.localeCompare(rightValue) : leftValue - rightValue) * sort.direction
  })
  const attention = summary?.insights ?? []
  const selectedService = services.find((item) => item.service === service)
  const sortHeader = (label, key) => <button className="sort-button" onClick={() => setSort((current) => ({ key, direction: current.key === key ? current.direction * -1 : -1 }))}>{label}{sort.key === key ? (sort.direction === -1 ? ' ↓' : ' ↑') : ''}</button>

  return <main className="dashboard">
    <header className="topbar">
      <div><div className="eyebrow">OPERATIONS / DAILY BRIEFING</div><h1>Service health</h1><p className="subtitle">Thirty days of usage, ready for your morning check.</p></div>
      <div className="freshness"><span className="live-dot" /> Data window <strong>{from || 'Oct 1'} – {to || 'Oct 30, 2026'}</strong></div>
    </header>

    <section className={`attention ${attention.length ? 'has-attention' : ''}`} aria-live="polite">
      <div className="attention-mark">{attention.length ? '!' : '✓'}</div>
      <div className="attention-body"><h2>{attention.length ? 'Needs attention' : 'No services are worsening'}</h2>
        {attention.length ? attention.map((item) => <p key={item.service}><strong>{item.service}</strong> — approx. p95 {number(item.priorP95)} → {number(item.recentP95)} ms; errors {percent(item.priorErrorRate)} → {percent(item.recentErrorRate)} across the prior and recent seven-day windows.</p>) : <p>Services are stable against the previous seven-day window.</p>}
      </div>
      <span className="rule-note">Latency +30% and errors +0.30 pp</span>
    </section>

    {error && <div className="error-state" role="alert">Could not load dashboard: {error}</div>}
    {loading && !summary && <div className="loading-state" role="status">Loading service data…</div>}

    {summary && <>
      <section className="kpis" aria-label="Key metrics">
        <article className="kpi-card"><div className="kpi-label">Overall error rate <span className="kpi-icon">↗</span></div><div className="kpi-value">{percent(summary.errorRate)}</div><Delta value={summary.trend.errorRate.change} suffix=" pp" /><div className="kpi-foot">{number(summary.errors)} failed of {number(summary.requests)} requests</div></article>
        <article className="kpi-card"><div className="kpi-label">Approx. p95 latency <span className="kpi-icon">◷</span></div><div className="kpi-value">{number(summary.approxP95)}<small> ms</small></div><Delta value={summary.trend.approxP95.changePercent} /><div className="kpi-foot">Worst day: {summary.worstDay ? `${summary.worstDay.date} · ${number(summary.worstDay.p95Ms)} ms` : '—'}</div></article>
        <article className="kpi-card"><div className="kpi-label">Cost per 1k requests <span className="kpi-icon">$</span></div><div className="kpi-value">{money(summary.costPer1k)}</div><Delta value={summary.trend.costPer1k.changePercent} /><div className="kpi-foot">{money(summary.totalCost)} total cost · null-cost days excluded</div></article>
      </section>

      <section className="panel service-panel">
        <div className="panel-heading"><div><div className="eyebrow">SERVICE BREAKDOWN</div><h2>Where to look first</h2></div><div className="controls">
          <label>Service<select value={service} onChange={(event) => setService(event.target.value)}><option value="all">All services</option>{services.map((item) => <option key={item.service} value={item.service}>{item.service}</option>)}</select></label>
          <label>Search<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find service" /></label>
          <label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div></div>
        {visibleServices.length ? <div className="table-scroll"><table><thead><tr><th>{sortHeader('Service', 'service')}</th><th>{sortHeader('Status', 'status')}</th><th>{sortHeader('Requests', 'requests')}</th><th>{sortHeader('Error rate', 'errorRate')}</th><th>{sortHeader('Approx. p95', 'approxP95')}</th><th>{sortHeader('Cost / 1k', 'costPer1k')}</th><th>{sortHeader('7-day error change', 'trend')}</th></tr></thead><tbody>
          {visibleServices.map((item) => <tr key={item.service} className={item.service === service ? 'selected-row' : ''} onClick={() => setService(service === item.service ? 'all' : item.service)} tabIndex="0" onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setService(service === item.service ? 'all' : item.service) }} aria-label={`Filter to ${item.service}`}><td className="service-name">{item.service}</td><td><span className={`status status-${item.status.toLowerCase()}`}>{item.status}</span></td><td>{number(item.requests)}</td><td>{percent(item.errorRate)}</td><td>{number(item.approxP95)} ms</td><td>{money(item.costPer1k)}</td><td><Delta value={item.trend.errorRate.change} suffix=" pp" /></td></tr>)}
        </tbody></table></div> : <div className="empty-state">No services match these filters.</div>}
      </section>

      <section className="panel chart-panel"><div className="panel-heading"><div><div className="eyebrow">DAILY TREND</div><h2>{service === 'all' ? 'All services' : service} · {metric === 'approxP95' ? 'latency' : 'error rate'}</h2></div><div className="segmented" role="group" aria-label="Chart metric"><button className={metric === 'approxP95' ? 'active' : ''} onClick={() => setMetric('approxP95')}>Approx. p95</button><button className={metric === 'errorRate' ? 'active' : ''} onClick={() => setMetric('errorRate')}>Error rate</button></div></div>
        {series.length ? <TrendChart series={series} metric={metric} /> : <div className="empty-chart">No time-series data for this selection.</div>}
        <p className="chart-caption">Approximate p95 is request-weighted across non-null daily p95 values.</p>
      </section>

      <details className="quality-panel"><summary>Data quality <span>{quality.length} recorded issues</span></summary>{quality.length ? <ul>{quality.map((item, index) => <li key={`${item.type}-${item.date}-${item.service}-${index}`}><strong>{item.date || 'Unknown date'} · {item.service || 'Unknown service'}</strong><span>{item.action}: {item.detail}</span></li>)}</ul> : <p>No data quality issues found.</p>}</details>
      {selectedService && <p className="selection-note">Showing {selectedService.service}; click the selected row or choose All services to clear.</p>}
    </>}
    <footer>Ops brief <span>·</span> Built for the first ten minutes of the day</footer>
  </main>
}

export default App
