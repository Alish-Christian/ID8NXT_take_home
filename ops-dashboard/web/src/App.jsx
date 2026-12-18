import { useEffect, useId, useMemo, useRef, useState } from 'react'
import './App.css'

const money = (value) => value == null ? '—' : `$${value.toFixed(2)}`
const percent = (value) => value == null ? '—' : `${(value * 100).toFixed(2)}%`
const number = (value) => value == null ? '—' : Math.round(value).toLocaleString()

const metricConfig = {
  approxP95: {
    label: 'Approx. p95 latency',
    shortLabel: 'Approx. p95',
    description: 'Request-weighted average of available daily p95 values; this is an approximation, not an aggregate percentile.',
  },
  errorRate: {
    label: 'Error rate',
    shortLabel: 'Error rate',
    format: percent,
    description: 'Failed requests divided by total requests over the selected period.',
  },
  costPer1k: {
    label: 'Cost per 1k requests',
    shortLabel: 'Cost / 1k',
    format: money,
    description: 'Cost divided by requests with cost data, multiplied by 1,000. Null-cost days are excluded.',
  },
}

function queryString(filters) {
  const params = new URLSearchParams()
  if (filters.service !== 'all') params.set('service', filters.service)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  return params.toString()
}

function readFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search)
  return {
    service: params.get('service') || 'all',
    from: params.get('from') || '',
    to: params.get('to') || '',
  }
}

function Delta({ value, lowerIsBetter = true, suffix = '%' }) {
  if (value == null) return <span className="delta delta-muted">No comparison</span>
  const good = lowerIsBetter ? value <= 0 : value >= 0
  const arrow = value === 0 ? '→' : value > 0 ? '↑' : '↓'
  const direction = value === 0 ? 'No change' : good ? 'Better' : 'Worse'
  const display = suffix === ' pp'
    ? `${value > 0 ? '+' : ''}${(value * 100).toFixed(2)} pp`
    : `${value > 0 ? '+' : ''}${(value * 100).toFixed(1)}%`
  return <span className={`delta ${good ? 'delta-good' : 'delta-bad'}`} aria-label={`${direction}: ${display} versus prior 7 days`}>
    <span aria-hidden="true">{arrow}</span> {display} <span className="delta-period">vs prior 7 days</span>
  </span>
}

function AnimatedValue({ value, format }) {
  const [displayValue, setDisplayValue] = useState(0)
  const hasAnimated = useRef(false)

  useEffect(() => {
    if (value == null) {
      setDisplayValue(null)
      return undefined
    }
    if (hasAnimated.current) {
      setDisplayValue(value)
      return undefined
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      hasAnimated.current = true
      setDisplayValue(value)
      return undefined
    }

    let frame
    let startTime
    const duration = 460
    const animate = (time) => {
      if (startTime === undefined) startTime = time
      const progress = Math.min((time - startTime) / duration, 1)
      setDisplayValue(value * (1 - (1 - progress) ** 3))
      if (progress < 1) frame = window.requestAnimationFrame(animate)
      else hasAnimated.current = true
    }
    frame = window.requestAnimationFrame(animate)
    return () => {
      window.cancelAnimationFrame(frame)
      if (!hasAnimated.current) setDisplayValue(0)
    }
  }, [value])

  return <span>{format(displayValue)}</span>
}

function InfoTip({ text }) {
  const tooltipId = useId()
  return <span className="info-tip">
    <button type="button" aria-label="How this metric is calculated" aria-describedby={tooltipId}>?</button>
    <span id={tooltipId} className="tooltip" role="tooltip">{text}</span>
  </span>
}

function Sparkline({ series, metric, label }) {
  const values = series.map((point) => point[metric]).filter((value) => value != null)
  if (!values.length) return <span className="sparkline-empty" aria-hidden="true" />
  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = max - min || 1
  const points = values.map((value, index) => {
    const x = values.length < 2 ? 50 : index / (values.length - 1) * 100
    const y = 24 - ((value - min) / spread) * 20
    return `${x},${y}`
  }).join(' ')
  return <svg className="sparkline" viewBox="0 0 100 28" role="img" aria-label={`${label} sparkline`}>
    <polyline points={points} />
  </svg>
}

function KpiCard({ label, value, format, unit, delta, suffix, description, series, metric, lowerIsBetter = true }) {
  return <article className="kpi-card">
    <div className="kpi-heading">
      <h3>{label}</h3>
      <InfoTip text={description} />
    </div>
    <p className="kpi-value"><AnimatedValue value={value} format={format} />{unit && <small> {unit}</small>}</p>
    <div className="kpi-support">
      <Delta value={delta} suffix={suffix} lowerIsBetter={lowerIsBetter} />
      <Sparkline series={series} metric={metric} label={label} />
    </div>
  </article>
}

function AttentionBanner({ attention, onSelectService }) {
  const hasAttention = attention.length > 0
  return <section className={`attention ${hasAttention ? 'attention-watch' : 'attention-healthy'}`} aria-live="polite" aria-atomic="true">
    <span className="attention-icon" aria-hidden="true">{hasAttention ? '!' : '✓'}</span>
    <div className="attention-content">
      <h2>{hasAttention ? 'Needs attention' : 'All services look healthy'}</h2>
      {hasAttention ? <ul>
        {attention.map((item) => <li key={item.service}>
          <button type="button" onClick={() => onSelectService(item.service)}>
            <strong>{item.service}</strong>
            <span>p95 {number(item.priorP95)} → {number(item.recentP95)} ms</span>
            <span>Errors {percent(item.priorErrorRate)} → {percent(item.recentErrorRate)}</span>
          </button>
        </li>)}
      </ul> : <p>No services currently meet the attention thresholds.</p>}
    </div>
    <p className="attention-legend"><span className="status-dot status-dot-act" /> Act <span className="status-dot status-dot-watch" /> Watch</p>
  </section>
}

function IntroStrip() {
  return <details className="intro-strip" open>
    <summary>What am I looking at?</summary>
    <p>This briefing summarizes service reliability, latency, and cost so you can spot where to focus first. Green means OK, amber means Watch, and red means Act; each status is also written out as a label. Invalid and duplicate rows are cleaned on load, with every action listed under Data quality.</p>
  </details>
}

function formatMetric(value, metric) {
  if (metric === 'approxP95') return `${number(value)} ms`
  if (metric === 'errorRate') return percent(value)
  return money(value)
}

function smoothPath(points) {
  if (points.length < 2) return points.length ? `M ${points[0].x} ${points[0].y}` : ''
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`
    const previous = points[index - 1]
    const middle = (previous.x + point.x) / 2
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`
  }, '')
}

function TrendChart({ series, metric, service }) {
  const values = series.map((point) => point[metric]).filter((value) => value != null)
  if (!values.length) return <div className="empty-chart">No trend data for this selection yet.</div>

  const width = 800
  const height = 250
  const pad = { left: 62, right: 20, top: 20, bottom: 38 }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const spread = max - min || Math.max(Math.abs(max) * 0.15, 1)
  const points = series.flatMap((point, index) => point[metric] == null ? [] : [{
    x: pad.left + (series.length <= 1 ? 0.5 : index / (series.length - 1)) * (width - pad.left - pad.right),
    y: pad.top + (1 - (point[metric] - min) / spread) * (height - pad.top - pad.bottom),
    ...point,
  }])
  const line = smoothPath(points)
  const baseline = height - pad.bottom
  const area = `${line} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`
  const label = metricConfig[metric].label

  return <div className="chart-wrap">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Daily ${label.toLowerCase()} trend${service === 'all' ? ' across all services' : ` for ${service}`}`}>
      <defs><linearGradient id="trendFill" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" className="gradient-start" />
        <stop offset="100%" className="gradient-end" />
      </linearGradient></defs>
      {[0, 0.5, 1].map((tick) => <line key={tick} x1={pad.left} x2={width - pad.right} y1={pad.top + tick * (height - pad.top - pad.bottom)} y2={pad.top + tick * (height - pad.top - pad.bottom)} className="grid-line" />)}
      <path d={area} className="chart-area" />
      <path d={line} className={`chart-line ${service !== 'all' ? 'chart-line-selected' : ''}`} />
      {points.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="3.5" className="chart-dot">
        <title>{point.date}: {formatMetric(point[metric], metric)}</title>
      </circle>)}
      <text x="4" y={pad.top + 4} className="axis-label">{formatMetric(max, metric)}</text>
      <text x="4" y={baseline} className="axis-label">{formatMetric(min, metric)}</text>
      <text x={points[0].x} y={height - 10} className="axis-label">{points[0].date.slice(5)}</text>
      <text x={points[points.length - 1].x} y={height - 10} textAnchor="end" className="axis-label">{points[points.length - 1].date.slice(5)}</text>
    </svg>
  </div>
}

function SortButton({ label, column, sort, onSort }) {
  const active = sort.key === column
  const ariaSort = active ? (sort.direction === 1 ? 'ascending' : 'descending') : 'none'
  return <th scope="col" aria-sort={ariaSort}>
    <button type="button" className="sort-button" onClick={() => onSort(column)}>
      {label}<span aria-hidden="true">{active ? (sort.direction === 1 ? ' ↑' : ' ↓') : ''}</span>
    </button>
  </th>
}

function ServiceTable({ services, service, onSelectService, sort, onSort }) {
  const maxErrorRate = Math.max(0, ...services.map((item) => item.errorRate ?? 0))
  const columns = [
    ['Service', 'service'],
    ['Status', 'status'],
    ['Requests', 'requests'],
    ['Error rate', 'errorRate'],
    ['Approx. p95', 'approxP95'],
    ['Cost / 1k', 'costPer1k'],
    ['7-day error change', 'trend'],
  ]

  return <section className="panel service-panel" aria-labelledby="service-heading">
    <div className="panel-heading">
      <div><p className="eyebrow">SERVICE BREAKDOWN</p><h2 id="service-heading">Where to look first</h2></div>
    </div>
    {services.length ? <div className="table-scroll">
      <table>
        <thead><tr>{columns.map(([label, column]) => <SortButton key={column} label={label} column={column} sort={sort} onSort={onSort} />)}</tr></thead>
        <tbody>
          {services.map((item) => {
            const selected = item.service === service
            const barWidth = maxErrorRate ? Math.min((item.errorRate ?? 0) / maxErrorRate * 100, 100) : 0
            return <tr key={item.service} className={selected ? 'selected-row' : ''} onClick={() => onSelectService(selected ? 'all' : item.service)} onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelectService(selected ? 'all' : item.service)
              }
            }} tabIndex="0" aria-selected={selected} aria-label={`Filter to ${item.service}; status ${item.status}; ${number(item.requests)} requests; error rate ${percent(item.errorRate)}; approximate p95 ${number(item.approxP95)} milliseconds; cost per 1,000 requests ${money(item.costPer1k)}`}>
              <td className="service-name">{item.service}</td>
              <td><span className={`status status-${item.status.toLowerCase()}`}><span aria-hidden="true">{item.status === 'OK' ? '✓' : item.status === 'Watch' ? '!' : '×'}</span> {item.status}</span></td>
              <td>{number(item.requests)}</td>
              <td><div className="rate-cell" role="img" aria-label={`Error rate ${percent(item.errorRate)}`}>
                <span className="rate-track" aria-hidden="true"><span style={{ width: `${barWidth}%` }} /></span>
                <span>{percent(item.errorRate)}</span>
              </div></td>
              <td>{number(item.approxP95)} ms</td>
              <td>{money(item.costPer1k)}</td>
              <td><Delta value={item.trend.errorRate.change} suffix=" pp" /></td>
            </tr>
          })}
        </tbody>
      </table>
    </div> : <div className="empty-state">No services match these filters. Try another date range or choose all services.</div>}
  </section>
}

function qualityLabel(item) {
  const labels = {
    duplicate: 'Removed duplicate',
    'negative-cost': 'Fixed negative cost',
    reassigned: 'Reassigned mislabeled row',
    'normalized-service': 'Normalized service name',
    'missing-latency': 'Kept row without latency',
    'invalid-date': 'Dropped invalid date',
    'invalid-service': 'Dropped invalid service',
    'invalid-number': 'Dropped invalid value',
    'negative-count': 'Dropped negative count',
    'errors-exceed-requests': 'Dropped invalid error count',
    'negative-latency': 'Dropped negative latency',
  }
  return labels[item.type] || item.action
}

function QualityPanel({ quality }) {
  return <details className="quality-panel">
    <summary><span>Data quality</span><span className="quality-count">{quality.length} {quality.length === 1 ? 'action' : 'actions'}</span></summary>
    {quality.length ? <ul>
      {quality.map((item, index) => <li key={`${item.type}-${item.date}-${item.service}-${index}`}>
        <span className="quality-chip">{qualityLabel(item)}</span>
        <span className="quality-meta">{item.date || 'Unknown date'} · {item.service || 'Unknown service'}</span>
        <span className="quality-detail">{item.detail}</span>
      </li>)}
    </ul> : <p className="quality-empty">No data quality issues were found.</p>}
  </details>
}

function DashboardSkeleton() {
  return <div className="dashboard-skeleton" aria-label="Loading service health data" role="status">
    <div className="skeleton attention-skeleton" />
    <div className="skeleton-kpis">{[0, 1, 2].map((item) => <div className="skeleton" key={item} />)}</div>
    <div className="skeleton skeleton-panel" />
    <div className="skeleton skeleton-panel skeleton-chart" />
  </div>
}

function getDatePeriod(series, from, to) {
  const first = from || series[0]?.date
  const last = to || series[series.length - 1]?.date
  if (!first || !last) return 'No date range'
  const start = new Date(`${first}T00:00:00Z`)
  const end = new Date(`${last}T00:00:00Z`)
  const month = new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' })
  const day = new Intl.DateTimeFormat('en', { day: 'numeric', timeZone: 'UTC' })
  const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'UTC' })
  const sameMonth = start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()
  if (sameMonth) return `${month.format(start)} ${day.format(start)}–${day.format(end)}, ${year.format(end)}`
  return `${month.format(start)} ${day.format(start)} – ${month.format(end)} ${day.format(end)}, ${year.format(end)}`
}

function App() {
  const initialFilters = useMemo(readFiltersFromUrl, [])
  const [service, setService] = useState(initialFilters.service)
  const [from, setFrom] = useState(initialFilters.from)
  const [to, setTo] = useState(initialFilters.to)
  const [allServices, setAllServices] = useState([])
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState({ key: 'status', direction: 1 })
  const [metric, setMetric] = useState('approxP95')
  const [summary, setSummary] = useState(null)
  const [series, setSeries] = useState([])
  const [quality, setQuality] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [retryVersion, setRetryVersion] = useState(0)
  const [copyMessage, setCopyMessage] = useState('')
  const [theme, setTheme] = useState(() => {
    const savedTheme = window.localStorage.getItem('service-health-theme')
    return savedTheme || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  })

  const query = useMemo(() => queryString({ service, from, to }), [service, from, to])

  useEffect(() => {
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    window.history.replaceState(null, '', nextUrl)
  }, [query])

  useEffect(() => {
    const handlePopState = () => {
      const filters = readFiltersFromUrl()
      setService(filters.service)
      setFrom(filters.from)
      setTo(filters.to)
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('service-health-theme', theme)
  }, [theme])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const getJson = async (url) => {
      const response = await fetch(url)
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'The server returned an error.')
      return body
    }
    Promise.all([
      getJson(`/api/summary${query ? `?${query}` : ''}`),
      getJson(`/api/timeseries${query ? `?${query}` : ''}`),
      getJson('/api/quality'),
    ]).then(([nextSummary, nextSeries, nextQuality]) => {
      if (!active) return
      setSummary(nextSummary)
      setSeries(nextSeries.series)
      setQuality(nextQuality.issues)
      setAllServices((current) => service === 'all' || !current.length ? nextSummary.services.map((item) => item.service) : current)
    }).catch((reason) => {
      if (active) setError(reason.message || 'An unexpected error occurred.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [query, retryVersion, service])

  const services = summary?.services ?? []
  const serviceOptions = allServices.length ? allServices : services.map((item) => item.service)
  const visibleServices = services.filter((item) => item.service.includes(search.trim().toLowerCase()))
  if (sort.key) visibleServices.sort((left, right) => {
    const leftValue = sort.key === 'service' ? left.service : sort.key === 'status' ? ({ Act: 0, Watch: 1, OK: 2 })[left.status] : sort.key === 'trend' ? left.trend.errorRate.change : left[sort.key]
    const rightValue = sort.key === 'service' ? right.service : sort.key === 'status' ? ({ Act: 0, Watch: 1, OK: 2 })[right.status] : sort.key === 'trend' ? right.trend.errorRate.change : right[sort.key]
    if (leftValue == null) return 1
    if (rightValue == null) return -1
    const result = (typeof leftValue === 'string' ? leftValue.localeCompare(rightValue) : leftValue - rightValue) * sort.direction
    if (result !== 0 || sort.key !== 'status') return result
    return (right.errorRate ?? -1) - (left.errorRate ?? -1)
  })

  const attention = summary?.insights ?? []
  const selectedService = services.find((item) => item.service === service)
  const setSortColumn = (key) => setSort((current) => ({ key, direction: current.key === key ? current.direction * -1 : key === 'status' ? 1 : -1 }))
  const copyLink = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.')
      await navigator.clipboard.writeText(window.location.href)
      setCopyMessage('Link copied')
    } catch {
      setCopyMessage('Could not copy link')
    }
    window.setTimeout(() => setCopyMessage(''), 2200)
  }

  const datePeriod = getDatePeriod(series, from, to)
  const headerPeriod = `${datePeriod} · ${services.length} ${services.length === 1 ? 'service' : 'services'}`

  return <main className="dashboard">
    <header className="topbar">
      <div className="brand">
        <p className="eyebrow">OPERATIONS BRIEFING</p>
        <h1>Service health</h1>
        <p className="subtitle">{headerPeriod}</p>
      </div>
      <div className="header-controls">
        <label className="header-filter">Service
          <select value={service} onChange={(event) => setService(event.target.value)} aria-label="Filter dashboard by service">
            <option value="all">All services</option>
            {serviceOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" className="theme-toggle" aria-pressed={theme === 'dark'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          Dark mode <span>{theme === 'dark' ? 'On' : 'Off'}</span>
        </button>
        <div className="copy-control">
          <button type="button" className="copy-button" onClick={copyLink}>Copy link</button>
          <span className="copy-message" aria-live="polite">{copyMessage}</span>
        </div>
      </div>
    </header>

    <IntroStrip />

    {summary && <AttentionBanner attention={attention} onSelectService={setService} />}
    {error && <div className="error-state" role="alert">
      <div><strong>We couldn’t load the dashboard.</strong><span>{error}</span></div>
      <button type="button" onClick={() => setRetryVersion((version) => version + 1)}>Retry</button>
    </div>}

    {loading && !summary && <DashboardSkeleton />}

    {summary && services.length === 0 && !loading && <section className="empty-dashboard" aria-live="polite">
      <span className="empty-mark" aria-hidden="true">⌕</span>
      <h2>No service data in this range</h2>
      <p>Try a different date range or clear the current service filter to see the full picture.</p>
      <button type="button" onClick={() => { setService('all'); setFrom(''); setTo('') }}>Clear filters</button>
    </section>}

    {summary && services.length > 0 && <>
      {loading && <p className="refreshing" role="status">Refreshing metrics…</p>}
      <section className={`kpis ${loading ? 'is-refreshing' : ''}`} aria-label="Key metrics" aria-busy={loading}>
        <KpiCard label="Error rate" value={summary.errorRate} format={percent} delta={summary.trend.errorRate.change} suffix=" pp" description="Failed requests divided by total requests over the selected period." series={series} metric="errorRate" />
        <KpiCard label="Approx. p95 latency" value={summary.approxP95} format={number} unit="ms" delta={summary.trend.approxP95.changePercent} description="Request-weighted average of available daily p95 values; this is an approximation, not an aggregate percentile." series={series} metric="approxP95" />
        <KpiCard label="Cost per 1k requests" value={summary.costPer1k} format={money} delta={summary.trend.costPer1k.changePercent} description="Cost divided by requests with cost data, multiplied by 1,000. Null-cost days are excluded." series={series} metric="costPer1k" />
      </section>

      <section className="filters-panel panel" aria-label="Service table filters">
        <div className="filter-heading"><div><p className="eyebrow">FILTERS</p><h2>Refine the view</h2></div></div>
        <div className="filters">
          <label>Search services<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a service" /></label>
          <label>From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
        </div>
      </section>

      <ServiceTable services={visibleServices} service={service} onSelectService={setService} sort={sort} onSort={setSortColumn} />

      <section className="panel chart-panel" aria-labelledby="chart-heading" aria-busy={loading}>
        <div className="panel-heading">
          <div><p className="eyebrow">DAILY TREND</p><h2 id="chart-heading">{service === 'all' ? 'All services' : service} · {metricConfig[metric].label}</h2></div>
          <div className="segmented" role="group" aria-label="Chart metric">
            {Object.entries(metricConfig).map(([key, config]) => <button key={key} type="button" className={metric === key ? 'active' : ''} aria-pressed={metric === key} onClick={() => setMetric(key)}>{config.shortLabel}</button>)}
          </div>
        </div>
        <TrendChart series={series} metric={metric} service={service} />
        <p className="chart-caption">{metricConfig[metric].description}</p>
      </section>

      <QualityPanel quality={quality} />
      {selectedService && <p className="selection-note">Viewing {selectedService.service}. Select the service again or choose All services to clear.</p>}
    </>}

    <footer>Data: service-usage.json · cleaned on load</footer>
  </main>
}

export default App
