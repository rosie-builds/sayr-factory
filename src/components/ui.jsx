import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { cn } from '../lib.js'

// ------------------------------------------------------------------- icons
const PATHS = {
  dashboard: 'M3 13a9 9 0 1 1 18 0M12 13l4.5-4.5M12 21v-2',
  orders: 'M8 4h8a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 0V3m8 1V3M9 9h6M9 13h6M9 17h4',
  products: 'M12 3 3 7.5v9L12 21l9-4.5v-9L12 3Zm0 0v18M3 7.5l9 4.5 9-4.5',
  materials: 'M4 8h16M4 8l2 12h12l2-12M4 8l2-4h12l2 4M9 12v5m6-5v5',
  machines: 'M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5Zm0-5v2m0 13v2m-7.5-8.5h-2m19 0h-2M6 6 4.6 4.6M19.4 19.4 18 18M18 6l1.4-1.4M4.6 19.4 6 18',
  people: 'M16 19v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V19M9.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM21 19v-1.5a4 4 0 0 0-3-3.87M16.5 3.6a3 3 0 0 1 0 5.8',
  reports: 'M4 20h16M7 20V10m5 10V5m5 15v-7',
  settings: 'M4 7h9m4 0h3M4 12h3m4 0h9M4 17h11m4 0h1M13 5v4M9 10v4M15 15v4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M4 12.5 9 17.5 20 6.5',
  alert: 'M12 9v4m0 4h.01M10.3 3.9 2.5 17.4A1.8 1.8 0 0 0 4 20h16a1.8 1.8 0 0 0 1.5-2.6L13.7 3.9a1.8 1.8 0 0 0-3.4 0Z',
  edit: 'M4 20h4l10-10-4-4L4 16v4Zm10-14 4 4',
  trash: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13',
  download: 'M12 4v11m0 0 4-4m-4 4-4-4M4 19h16',
  upload: 'M12 16V5m0 0 4 4m-4-4L8 9M4 19h16',
  play: 'M8 5v14l11-7L8 5Z',
  checkCircle: 'M9 12.5 11.5 15 16 9.5M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Z',
  calendar: 'M7 3v3m10-3v3M3.5 9h17M5 6h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 21H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 6Z',
  wrench: 'M14.7 6.3a4 4 0 0 1 5 5L9 22H4v-5L14.7 6.3Zm0 0 3 3',
  print: 'M7 8V3h10v5M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7v-7Z',
  refresh: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6',
  filter: 'M3 5h18l-7 8v6l-4-2v-4L3 5Z',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  clock: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Zm0-13v5l3 2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1',
  box: 'M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8Zm0 0 3-4h10l3 4M9 12h6',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  bolt: 'M13 2 4 14h6l-1 8 9-12h-6l1-8Z',
  layers: 'M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5',
  building: 'M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M8 8h3M8 12h3M8 16h3M4 21h17',
  dot: 'M12 12h.01',
  info: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18Zm0-13h.01M12 11v6',
  arrowDown: 'M12 5v14m0 0 5-5m-5 5-5-5',
  arrowUp: 'M12 19V5m0 0 5 5m-5-5-5 5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  save: 'M5 3h11l3 3v15H5V3Zm3 0v6h8V3M8 21v-7h8v7',
  copy: 'M9 9h10v12H9V9Zm-4 6H3V3h12v2',
}

export function Icon({ name, size = 16, strokeWidth = 1.7, className, style }) {
  const d = PATHS[name] || PATHS.dot
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

export function BrandMark({ size = 38 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <circle cx="20" cy="20" r="7.2" stroke="currentColor" strokeWidth="2.4" />
      <path
        d="M20 4.6v4.2M20 31.2v4.2M4.6 20h4.2M31.2 20h4.2M9.1 9.1l3 3M27.9 27.9l3 3M30.9 9.1l-3 3M12.1 27.9l-3 3"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="20" cy="20" r="2.4" fill="currentColor" />
    </svg>
  )
}

// ----------------------------------------------------------------- buttons
export function Button({ children, variant = 'default', size, icon, iconEnd, className, ...rest }) {
  const cls = cn('btn', variant !== 'default' && `btn-${variant}`, size === 'sm' && 'btn-sm', className)
  return (
    <button type="button" className={cls} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 13 : 15} />}
      {children}
      {iconEnd && <Icon name={iconEnd} size={size === 'sm' ? 13 : 15} />}
    </button>
  )
}

export function IconButton({ icon, label, className, ...rest }) {
  return (
    <button type="button" className={cn('btn btn-ghost btn-icon', className)} title={label} aria-label={label} {...rest}>
      <Icon name={icon} size={15} />
    </button>
  )
}

// ------------------------------------------------------------------ layout
export function Card({ children, className, ...rest }) {
  return (
    <section className={cn('card', className)} {...rest}>
      {children}
    </section>
  )
}

export function CardHead({ title, sub, actions, children }) {
  return (
    <header className="card-head">
      {children || (
        <div style={{ minWidth: 0 }}>
          <div className="card-title">{title}</div>
          {sub && <div className="card-sub">{sub}</div>}
        </div>
      )}
      {actions && <div className="card-actions">{actions}</div>}
    </header>
  )
}

export function Kpi({ label, value, unit, meta, tone, icon, children }) {
  return (
    <div className={cn('kpi', tone)}>
      <div className="kpi-label">
        {icon && <Icon name={icon} size={13} />}
        {label}
      </div>
      <div className="kpi-value">
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {meta && <div className="kpi-meta">{meta}</div>}
      {children}
    </div>
  )
}

const STATUS_TONE = {
  draft: 'neutral',
  running: 'info',
  done: 'ok',
  cancelled: 'plain',
  idle: 'neutral',
  maintenance: 'warn',
  down: 'bad',
  present: 'ok',
  late: 'warn',
  absent: 'bad',
  leave: 'info',
  unmarked: 'plain',
  high: 'bad',
  normal: 'neutral',
  low: 'plain',
  preventive: 'info',
  corrective: 'warn',
  inspection: 'neutral',
  overdue: 'bad',
}

export function Pill({ tone = 'neutral', children, dot = true, className }) {
  return (
    <span className={cn('pill', tone, className)}>
      {dot && <span className="dot" />}
      {children}
    </span>
  )
}

export function StatusPill({ status, t, dot = true }) {
  return (
    <Pill tone={STATUS_TONE[status] || 'neutral'} dot={dot}>
      {t(`status.${status}`, status)}
    </Pill>
  )
}

export function PriorityPill({ priority, t }) {
  return <Pill tone={STATUS_TONE[priority] || 'neutral'} dot={false}>{t(`priority.${priority}`, priority)}</Pill>
}

// ------------------------------------------------------------------ inputs
export function Field({ label, hint, children, className }) {
  return (
    <label className={cn('field', className)}>
      {label && <span className="label">{label}</span>}
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  )
}

export function Input({ className, mono, ...rest }) {
  return <input className={cn('input', mono && 'num', className)} {...rest} />
}

export function Select({ children, className, ...rest }) {
  return (
    <select className={cn('select', className)} {...rest}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...rest }) {
  return <textarea className={cn('textarea', className)} {...rest} />
}

export function Switch({ checked, onChange, label }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

export function Segmented({ options, value, onChange, tiny }) {
  return (
    <div className={cn('seg', tiny && 'tiny')}>
      {options.map((o) => (
        <button key={o.value} type="button" className={cn(value === o.value && 'on')} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs">
      {tabs.map((tb) => (
        <button key={tb.value} type="button" className={cn('tab', value === tb.value && 'on')} onClick={() => onChange(tb.value)}>
          {tb.label}
        </button>
      ))}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="search">
      <Icon name="search" size={14} />
      <input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  )
}

// ------------------------------------------------------------------ modals
export function Modal({ title, sub, onClose, children, footer, size, titleIcon }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cn('modal', size)} role="dialog" aria-modal="true">
        <div className="modal-head">
          {titleIcon && <Icon name={titleIcon} size={17} />}
          <div style={{ minWidth: 0 }}>
            <div className="modal-title">{title}</div>
            {sub && <div className="modal-sub">{sub}</div>}
          </div>
          <IconButton icon="close" label="close" className="modal-close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Drawer({ title, sub, onClose, children, footer, headerExtra }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="drawer-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer" role="dialog" aria-modal="true">
        <div className="drawer-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="modal-title">{title}</div>
            {sub && <div className="modal-sub">{sub}</div>}
            {headerExtra}
          </div>
          <IconButton icon="close" label="close" onClick={onClose} />
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ title, message, confirmLabel, onConfirm, onClose, danger = true }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      size="narrow"
      titleIcon="alert"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="hint" style={{ fontSize: 13 }}>
        {message}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------- empty
export function EmptyState({ icon = 'box', text }) {
  return (
    <div className="empty">
      <Icon name={icon} size={26} />
      <div>{text}</div>
    </div>
  )
}

export function LoadingBlock({ label }) {
  return (
    <div className="loading-block">
      <span className="spin" />
      {label}
    </div>
  )
}

export function Pager({ page, perPage, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / perPage))
  return (
    <div className="pager">
      <Button size="sm" variant="ghost" icon="chevronRight" disabled={page <= 1} onClick={() => onPage(page - 1)} />
      <span className="mono" style={{ fontSize: 12 }}>
        {page} / {pages}
      </span>
      <Button size="sm" variant="ghost" icon="chevronLeft" disabled={page >= pages} onClick={() => onPage(page + 1)} />
    </div>
  )
}

// ------------------------------------------------------------------- chart
export function BarChart({ data, t }) {
  const max = Math.max(1, ...data.map((d) => d.qty))
  return (
    <div className="chart">
      {data.map((d) => {
        const h = Math.round((d.qty / max) * 100)
        return (
          <div className="bar-col" key={d.day} title={`${d.day} · ${d.qty}`}>
            <div className="bar-value mono">{d.qty}</div>
            <div className={cn('bar', d.qty === 0 && 'zero')} style={{ height: `${Math.max(h, 2)}%` }} />
            <div className="bar-label">{d.day.slice(8)}</div>
          </div>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------- toast
const ToastCtx = createContext(null)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((message, tone = 'ok') => {
    const id = Math.random().toString(36).slice(2)
    setItems((list) => [...list, { id, message, tone }])
    setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 4200)
  }, [])
  const value = useMemo(
    () => ({
      ok: (m) => push(m, 'ok'),
      error: (m) => push(m, 'error'),
    }),
    [push]
  )
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toast-host">
        {items.map((i) => (
          <div className={cn('toast', i.tone)} key={i.id}>
            <Icon name={i.tone === 'error' ? 'alert' : 'checkCircle'} size={15} />
            <span style={{ whiteSpace: 'pre-line' }}>{i.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastCtx)
  if (!ctx) throw new Error('toast outside provider')
  return ctx
}

// ------------------------------------------------------------------ pieces
export function Detail({ label, children }) {
  return (
    <div className="detail">
      <div className="dt">{label}</div>
      <div className="dd">{children}</div>
    </div>
  )
}

export function Progress({ value, max, tone }) {
  const p = Math.min(100, Math.round((value / (max || 1)) * 100))
  return (
    <div className={cn('progress', tone)}>
      <span style={{ width: `${p}%` }} />
    </div>
  )
}

export function SectionTitle({ children }) {
  return <div className="section-title">{children}</div>
}
