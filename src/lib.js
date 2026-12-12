import { useCallback, useEffect, useRef, useState } from 'react'

// ---------------------------------------------------------------- transport
export async function rpc(method, payload) {
  const res = await window.sayr.rpc(method, payload)
  if (!res || res.ok !== true) {
    const info = (res && res.error) || {}
    const err = new Error(info.message || 'Unexpected error')
    err.code = info.code
    err.shortages = info.shortages
    throw err
  }
  return res.data
}

export const api = {
  info: () => window.sayr.info(),
  exportBackup: () => window.sayr.exportBackup(),
  importBackup: () => window.sayr.importBackup(),
  exportCsv: (kind, rows) => window.sayr.exportCsv(kind, rows),
  exportPdf: (name) => window.sayr.exportPdf(name),
  loadDemo: () => window.sayr.loadDemo(),
  resetDemo: () => window.sayr.resetDemo(),
}

// --------------------------------------------------------------- formatting
const CURRENCY = { EGP: 'ج.م', USD: '$', SAR: 'ر.س', AED: 'د.إ', EUR: '€' }

export const num = (v, digits = 0) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return '0'
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export const money = (v, currency = 'EGP', digits = 0) =>
  `${num(v, digits)} ${CURRENCY[currency] || currency}`

export const compact = (v) => {
  const n = Number(v) || 0
  if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (Math.abs(n) >= 10000) return `${(n / 1000).toFixed(1)}k`
  return num(n)
}

export const pad = (n) => String(n).padStart(2, '0')

export const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const shiftDays = (days) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const fmtDate = (s) => {
  if (!s) return '—'
  const raw = String(s).slice(0, 10)
  const [y, m, d] = raw.split('-')
  if (!y || !m || !d) return raw
  return `${d}/${m}/${y}`
}

export const fmtDateTime = (s) => {
  if (!s) return '—'
  const str = String(s)
  const date = fmtDate(str)
  const time = str.length > 10 ? str.slice(11, 16) : ''
  return time ? `${date} · ${time}` : date
}

export const fmtTime = (s) => (s ? String(s).slice(0, 5) : '—')

export const daysUntil = (s) => {
  if (!s) return null
  const target = new Date(`${String(s).slice(0, 10)}T00:00:00`)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  return Math.round((target - now) / 86400000)
}

export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)

export const cn = (...args) => args.filter(Boolean).join(' ')

// -------------------------------------------------------------------- hooks
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const [tick, setTick] = useState(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    Promise.resolve()
      .then(() => fnRef.current())
      .then((data) => {
        if (alive) setState({ data, loading: false, error: null })
      })
      .catch((error) => {
        if (alive) setState({ data: null, loading: false, error })
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload }
}

export function useDebounced(value, delay = 260) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return v
}

export function useLocalState(key, initial) {
  const [v, setV] = useState(() => {
    try {
      const raw = window.localStorage.getItem(key)
      return raw ? JSON.parse(raw) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(v))
    } catch {
      /* ignore */
    }
  }, [key, v])
  return [v, setV]
}
