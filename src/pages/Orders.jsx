import React, { useEffect, useMemo, useState } from 'react'
import { rpc, num, money, fmtDate, fmtDateTime, daysUntil, cn, useAsync, useDebounced, todayStr } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, StatusPill, PriorityPill, Input, Select, Textarea, Field, Switch,
  SearchBox, Segmented, Modal, Drawer, Pager, EmptyState, LoadingBlock, Progress, Confirm, Detail, SectionTitle, useToast,
} from '../components/ui.jsx'

const PER_PAGE = 20

export default function Orders() {
  const { t, registerHandlers } = useApp()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(1)

  const list = useAsync(() => rpc('orders.list', { q, status, page, perPage: PER_PAGE }), [q, status, page])
  const lookups = useAsync(
    async () => ({
      products: (await rpc('products.list', { perPage: 300 })).rows,
      machines: await rpc('machines.list'),
      workers: await rpc('workers.list'),
    }),
    []
  )

  const [detailId, setDetailId] = useState(null)
  const [completeId, setCompleteId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)

  const rows = (list.data && list.data.rows) || []
  const counts = (list.data && list.data.counts) || {}

  const refresh = () => {
    list.reload()
    lookups.reload()
  }

  useEffect(() => {
    registerHandlers({
      openRunningOrder: () => {
        const first = rows.find((r) => r.status === 'running')
        if (first) setDetailId(first.id)
      },
      completeRunningOrder: () => {
        const first = rows.find((r) => r.status === 'running')
        if (first) setCompleteId(first.id)
      },
      openNewOrder: () => setFormOpen(true),
    })
  }, [rows, registerHandlers])

  const statusOptions = [
    { value: 'all', label: t('common.all') },
    { value: 'open', label: t('status.open') },
    { value: 'running', label: t('status.running') },
    { value: 'draft', label: t('status.draft') },
    { value: 'done', label: t('status.done') },
  ]

  return (
    <div>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder={t('orders.searchPlaceholder')} />
        <Segmented options={statusOptions} value={status} onChange={(v) => { setStatus(v); setPage(1) }} />
        <div className="spacer" />
        <Button variant="primary" icon="plus" onClick={() => setFormOpen(true)}>
          {t('orders.new')}
        </Button>
      </div>

      <Card>
        <CardHead
          title={`${num(list.data ? list.data.total : 0)} ${t('orders.listTitle')}`}
          sub={
            <span className="stat-line">
              <span>{t('status.running')}: <b>{num(counts.running || 0)}</b></span>
              <span>{t('status.draft')}: <b>{num(counts.draft || 0)}</b></span>
              <span>{t('status.done')}: <b>{num(counts.done || 0)}</b></span>
            </span>
          }
        />
        {list.loading && !list.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState icon="orders" text={t('orders.noOrders')} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('orders.code')}</th>
                    <th>{t('orders.product')}</th>
                    <th className="right">{t('orders.planned')}</th>
                    <th style={{ width: 172 }}>{t('orders.progress')}</th>
                    <th>{t('common.machine')}</th>
                    <th>{t('common.dueDate')}</th>
                    <th>{t('common.status')}</th>
                    <th style={{ width: 40 }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => {
                    const days = daysUntil(o.due_at)
                    const late = days != null && days < 0 && o.status !== 'done' && o.status !== 'cancelled'
                    return (
                      <tr key={o.id} className="clickable" onClick={() => setDetailId(o.id)}>
                        <td className="mono nowrap">{o.code}</td>
                        <td>
                          <div className="cell-main">{o.product_name}</div>
                          <div className="cell-sub">{o.product_code} · {num(o.qty_planned)} {o.product_unit}</div>
                        </td>
                        <td className="right mono">{num(o.qty_planned)}</td>
                        <td>
                          <div className="row" style={{ gap: 8 }}>
                            <Progress
                              value={o.qty_produced}
                              max={o.qty_planned}
                              tone={o.status === 'done' ? 'ok' : undefined}
                            />
                            <span className="mono" style={{ fontSize: 11.5, minWidth: 52 }}>
                              {num(o.qty_produced)}
                            </span>
                          </div>
                        </td>
                        <td className="nowrap">{o.machine_name || '—'}</td>
                        <td className="nowrap">
                          <span className="mono" style={{ fontSize: 12 }}>{fmtDate(o.due_at)}</span>
                          {late && <Pill tone="bad" dot={false} className="ml-4" style={{ marginInlineStart: 6 }}>{t('dashboard.overdue')}</Pill>}
                        </td>
                        <td><StatusPill status={o.status} t={t} /></td>
                        <td className="right">
                          <Button size="sm" variant="ghost" icon="chevronLeft" onClick={(e) => { e.stopPropagation(); setDetailId(o.id) }} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="tfoot">
              <span>
                {t('common.page')} {list.data.page} {t('common.of')} {Math.max(1, Math.ceil(list.data.total / PER_PAGE))}
              </span>
              <Pager page={page} perPage={PER_PAGE} total={list.data.total} onPage={setPage} />
            </div>
          </>
        )}
      </Card>

      {detailId && (
        <OrderDrawer
          id={detailId}
          onClose={() => setDetailId(null)}
          onChanged={refresh}
          onComplete={(id) => { setDetailId(null); setCompleteId(id) }}
        />
      )}

      {completeId && (
        <CompleteModal
          id={completeId}
          onClose={() => setCompleteId(null)}
          onDone={() => { setCompleteId(null); refresh(); toast.ok(t('orders.completed')) }}
        />
      )}

      {formOpen && (
        <OrderForm
          lookups={lookups.data}
          onClose={() => setFormOpen(false)}
          onDone={() => { setFormOpen(false); setPage(1); refresh(); toast.ok(t('orders.created')) }}
        />
      )}

      {confirm && (
        <Confirm
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.label}
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            try {
              await confirm.run()
              setConfirm(null)
              refresh()
              toast.ok(confirm.done)
            } catch (err) {
              toast.error(err.message)
            }
          }}
        />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ drawer
function OrderDrawer({ id, onClose, onChanged, onComplete }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const detail = useAsync(() => rpc('orders.get', { id }), [id])
  const [busy, setBusy] = useState(false)

  const d = detail.data
  const order = d && d.order
  const materials = (d && d.materials) || []
  const moves = (d && d.moves) || []
  const shortages = materials.filter((m) => m.stock < m.qty_planned - m.qty_used)

  const act = async (fn, message) => {
    setBusy(true)
    try {
      await fn()
      toast.ok(message)
      detail.reload()
      onChanged()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Drawer
      title={order ? order.code : t('common.loading')}
      sub={order ? order.product_name : ''}
      onClose={onClose}
      headerExtra={
        order && (
          <div className="row" style={{ marginTop: 8, gap: 8 }}>
            <StatusPill status={order.status} t={t} />
            <PriorityPill priority={order.priority} t={t} />
            {order.machine_name && <Pill tone="plain" dot={false}>{order.machine_name}</Pill>}
          </div>
        )
      }
      footer={
        order && (
          <>
            {(order.status === 'draft' || order.status === 'running') && (
              <Button variant="primary" icon="checkCircle" onClick={() => onComplete(order.id)}>
                {t('orders.complete')}
              </Button>
            )}
            {order.status === 'draft' && (
              <Button icon="play" disabled={busy} onClick={() => act(() => rpc('orders.start', { id: order.id }), t('orders.started'))}>
                {t('orders.start')}
              </Button>
            )}
            <div className="spacer" />
            {order.status !== 'done' && (
              <Button
                variant="danger"
                icon="close"
                disabled={busy}
                onClick={() => act(() => rpc('orders.cancel', { id: order.id }), t('orders.cancelled'))}
              >
                {t('orders.cancel')}
              </Button>
            )}
          </>
        )
      }
    >
      {detail.loading && !d ? (
        <LoadingBlock label={t('common.loading')} />
      ) : detail.error ? (
        <div className="danger-box">{detail.error.message}</div>
      ) : (
        <>
          <div className="detail-grid">
            <Detail label={t('orders.qtyPlanned')}>{num(order.qty_planned)} {order.product_unit}</Detail>
            <Detail label={t('orders.produced')}>{num(order.qty_produced)}</Detail>
            <Detail label={t('orders.scrapped')}>{num(order.qty_scrapped)}</Detail>
            <Detail label={t('common.machine')}>{order.machine_name || '—'}</Detail>
            <Detail label={t('orders.supervisor')}>{order.supervisor_name || '—'}</Detail>
            <Detail label={t('common.dueDate')}>{fmtDate(order.due_at)}</Detail>
            <Detail label={t('orders.createdAt')}>{fmtDateTime(order.created_at)}</Detail>
            <Detail label={t('orders.startedAt')}>{fmtDateTime(order.started_at)}</Detail>
            <Detail label={t('orders.finishedAt')}>{fmtDateTime(order.finished_at)}</Detail>
          </div>

          {order.notes && (
            <>
              <SectionTitle>{t('common.notes')}</SectionTitle>
              <div className="info-box">{order.notes}</div>
            </>
          )}

          <SectionTitle>{t('orders.materials')}</SectionTitle>
          {shortages.length > 0 && order.status !== 'done' && (
            <div className="warn-box" style={{ marginBottom: 10 }}>
              {t('orders.shortageWarning')}: {shortages.map((s) => s.name_ar).join(' · ')}
            </div>
          )}
          <Card>
            <div className="table-wrap">
              <table className="tbl compact">
                <thead>
                  <tr>
                    <th>{t('orders.material')}</th>
                    <th className="right">{t('orders.required')}</th>
                    <th className="right">{t('orders.usedQty')}</th>
                    <th className="right">{t('orders.available')}</th>
                    <th className="right">{t('materials.unitCost')}</th>
                    <th className="right">{t('common.cost')}</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m) => {
                    const short = m.stock < m.qty_planned - m.qty_used
                    return (
                      <tr key={m.id}>
                        <td>
                          <div className="cell-main">{m.name_ar}</div>
                          <div className="cell-sub mono">{m.code}</div>
                        </td>
                        <td className="right mono">{num(m.qty_planned, 2)} {m.unit}</td>
                        <td className="right mono">{num(m.qty_used, 2)}</td>
                        <td className={cn('right mono', short && 'strong')} style={short ? { color: 'var(--bad)' } : undefined}>
                          {num(m.stock, 2)}
                        </td>
                        <td className="right mono">{num(m.unit_cost, 2)}</td>
                        <td className="right mono">{money(m.qty_used * m.unit_cost, currency, 2)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="row" style={{ marginTop: 12, gap: 26 }}>
            <div className="detail">
              <div className="dt">{t('orders.materialCost')}</div>
              <div className="dd mono">{money(d.cost.materialCost, currency, 2)}</div>
            </div>
            <div className="detail">
              <div className="dt">{t('orders.unitCost')}</div>
              <div className="dd mono">{d.cost.unitCost ? money(d.cost.unitCost, currency, 2) : '—'}</div>
            </div>
            <div className="detail">
              <div className="dt">{t('orders.plannedCost')}</div>
              <div className="dd mono">{money(d.cost.plannedCost, currency, 2)}</div>
            </div>
          </div>

          <SectionTitle>{t('orders.timeline')}</SectionTitle>
          {moves.length === 0 ? (
            <EmptyState icon="layers" text={t('materials.noMoves')} />
          ) : (
            <Card>
              <div className="table-wrap">
                <table className="tbl compact">
                  <thead>
                    <tr>
                      <th>{t('common.date')}</th>
                      <th>{t('materials.reason')}</th>
                      <th>{t('orders.material')}</th>
                      <th className="right">{t('common.quantity')}</th>
                      <th className="right">{t('materials.unitCost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moves.map((m) => (
                      <tr key={m.id}>
                        <td className="mono nowrap" style={{ fontSize: 12 }}>{fmtDateTime(m.at)}</td>
                        <td>
                          <Pill tone={m.reason === 'issue' ? 'warn' : m.reason === 'output' ? 'ok' : 'neutral'} dot={false}>
                            {t(`reason.${m.reason}`, m.reason)}
                          </Pill>
                        </td>
                        <td>{m.item_type === 'material' ? t('orders.material') : t('orders.product')}</td>
                        <td className="right mono">{num(m.qty_change, 2)}</td>
                        <td className="right mono">{num(m.unit_cost, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </Drawer>
  )
}

// -------------------------------------------------------------------- form
function OrderForm({ lookups, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const products = (lookups && lookups.products) || []
  const machines = (lookups && lookups.machines) || []
  const workers = (lookups && lookups.workers) || []

  const [form, setForm] = useState({
    productId: products[0] ? products[0].id : '',
    qtyPlanned: 100,
    machineId: '',
    supervisorId: '',
    dueAt: todayStr(),
    priority: 'normal',
    notes: '',
    startNow: false,
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const req = useAsync(
    () => (form.productId ? rpc('orders.requirements', { productId: Number(form.productId), qty: Number(form.qtyPlanned) || 0 }) : Promise.resolve([])),
    [form.productId, form.qtyPlanned]
  )
  const rows = req.data || []
  const totalCost = rows.reduce((s, r) => s + r.required * r.unit_cost, 0)
  const short = rows.filter((r) => r.short > 0)

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('orders.create', {
        ...form,
        productId: Number(form.productId),
        qtyPlanned: Number(form.qtyPlanned),
        machineId: form.machineId ? Number(form.machineId) : null,
        supervisorId: form.supervisorId ? Number(form.supervisorId) : null,
      })
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('orders.new')}
      sub={t('orders.requirements')}
      onClose={onClose}
      size="wide"
      titleIcon="orders"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy || !form.productId} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('orders.product')}>
          <Select value={form.productId} onChange={set('productId')}>
            <option value="">—</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name_ar} · {p.code}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('orders.qtyPlanned')}>
          <Input type="number" min="1" className="num" value={form.qtyPlanned} onChange={set('qtyPlanned')} />
        </Field>
        <Field label={t('common.machine')}>
          <Select value={form.machineId} onChange={set('machineId')}>
            <option value="">—</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>{m.name_ar} · {m.code}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('orders.supervisor')}>
          <Select value={form.supervisorId} onChange={set('supervisorId')}>
            <option value="">—</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>{w.name} · {w.role}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('common.dueDate')}>
          <Input type="date" value={form.dueAt} onChange={set('dueAt')} />
        </Field>
        <Field label={t('common.priority')}>
          <Select value={form.priority} onChange={set('priority')}>
            <option value="low">{t('priority.low')}</option>
            <option value="normal">{t('priority.normal')}</option>
            <option value="high">{t('priority.high')}</option>
          </Select>
        </Field>
        <Field label={t('common.notes')} className="span-2" >
          <Textarea value={form.notes} onChange={set('notes')} rows={2} placeholder={t('common.optional')} />
        </Field>
      </div>

      <div className="row" style={{ marginTop: 12 }}>
        <Switch checked={form.startNow} onChange={(v) => setForm((f) => ({ ...f, startNow: v }))} label={t('orders.startNow')} />
      </div>

      <SectionTitle>{t('orders.requirements')}</SectionTitle>
      {rows.length === 0 ? (
        <div className="info-box">{t('orders.noRecipe')}</div>
      ) : (
        <Card>
          <div className="table-wrap">
            <table className="tbl compact">
              <thead>
                <tr>
                  <th>{t('orders.material')}</th>
                  <th className="right">{t('orders.perUnit')}</th>
                  <th className="right">{t('orders.required')}</th>
                  <th className="right">{t('orders.available')}</th>
                  <th className="right">{t('common.cost')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.material_id}>
                    <td>{r.name_ar}</td>
                    <td className="right mono">{num(r.qty_per_unit, 3)}</td>
                    <td className="right mono">{num(r.required, 2)} {r.unit}</td>
                    <td className="right mono" style={r.short > 0 ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                      {num(r.stock, 2)}
                    </td>
                    <td className="right mono">{money(r.required * r.unit_cost, 'EGP', 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tfoot">
            <span>{t('orders.recipeCost')}: <b className="mono">{money(rows.reduce((s, r) => s + r.qty_per_unit * r.unit_cost, 0), 'EGP', 2)}</b></span>
            <div className="spacer" />
            <span>{t('orders.materialCost')}: <b className="mono">{money(totalCost, 'EGP', 0)}</b></span>
          </div>
        </Card>
      )}
      {short.length > 0 && (
        <div className="warn-box" style={{ marginTop: 10 }}>
          {t('orders.shortageWarning')}: {short.map((s) => `${s.name_ar} (−${num(s.short, 2)})`).join(' · ')}
        </div>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------- complete
function CompleteModal({ id, onClose, onDone }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const detail = useAsync(() => rpc('orders.get', { id }), [id])
  const [produced, setProduced] = useState('')
  const [scrapped, setScrapped] = useState('0')
  const [note, setNote] = useState('')
  const [force, setForce] = useState(false)
  const [used, setUsed] = useState({})
  const [busy, setBusy] = useState(false)
  const [shortages, setShortages] = useState(null)

  const d = detail.data
  const order = d && d.order
  const materials = useMemo(() => (d && d.materials) || [], [d])

  useEffect(() => {
    if (order && produced === '') {
      setProduced(String(order.qty_planned))
      const init = {}
      for (const m of materials) init[m.material_id] = String(m.qty_planned)
      setUsed(init)
    }
  }, [order, materials, produced])

  if (detail.loading && !d) {
    return (
      <Modal title={t('orders.completeTitle')} onClose={onClose} size="wide">
        <LoadingBlock label={t('common.loading')} />
      </Modal>
    )
  }
  if (detail.error) {
    return (
      <Modal title={t('orders.completeTitle')} onClose={onClose} size="wide">
        <div className="danger-box">{detail.error.message}</div>
      </Modal>
    )
  }

  const rows = materials.map((m) => ({
    ...m,
    usedQty: Number(used[m.material_id] ?? m.qty_planned),
  }))
  const over = rows.filter((r) => r.usedQty > r.stock)

  const submit = async () => {
    setBusy(true)
    setShortages(null)
    try {
      await rpc('orders.complete', {
        id,
        produced: Number(produced) || 0,
        scrapped: Number(scrapped) || 0,
        force,
        scrapNote: note,
        materials: rows.map((r) => ({ material_id: r.material_id, qtyUsed: r.usedQty })),
      })
      onDone()
    } catch (err) {
      if (err.code === 'SHORTAGE') setShortages(err.shortages || [err.message])
      else toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('orders.completeTitle')}
      sub={`${order.code} · ${order.product_name}`}
      onClose={onClose}
      size="wide"
      titleIcon="checkCircle"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="check" disabled={busy} onClick={submit}>{t('common.confirm')}</Button>
        </>
      }
    >
      <div className="grid grid-3" style={{ gap: 14 }}>
        <Field label={t('orders.produced')}>
          <Input type="number" className="num" value={produced} onChange={(e) => setProduced(e.target.value)} />
        </Field>
        <Field label={t('orders.scrapped')}>
          <Input type="number" className="num" value={scrapped} onChange={(e) => setScrapped(e.target.value)} />
        </Field>
        <Field label={t('common.notes')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('common.optional')} />
        </Field>
      </div>

      <SectionTitle>{t('orders.usedQty')}</SectionTitle>
      <Card>
        <div className="table-wrap">
          <table className="tbl compact">
            <thead>
              <tr>
                <th>{t('orders.material')}</th>
                <th className="right">{t('orders.required')}</th>
                <th className="right">{t('orders.available')}</th>
                <th className="right" style={{ width: 130 }}>{t('orders.usedQty')}</th>
                <th className="right">{t('common.cost')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.material_id}>
                  <td>
                    <div className="cell-main">{m.name_ar}</div>
                    <div className="cell-sub mono">{m.code}</div>
                  </td>
                  <td className="right mono">{num(m.qty_planned, 2)}</td>
                  <td className="right mono" style={m.usedQty > m.stock ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                    {num(m.stock, 2)}
                  </td>
                  <td className="right">
                    <Input
                      type="number"
                      className="num"
                      style={{ height: 28, width: 110, textAlign: 'center' }}
                      value={used[m.material_id] ?? ''}
                      onChange={(e) => setUsed((u) => ({ ...u, [m.material_id]: e.target.value }))}
                    />
                  </td>
                  <td className="right mono">{money(m.usedQty * m.unit_cost, currency, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {(over.length > 0 || shortages) && (
        <div className="danger-box" style={{ marginTop: 12 }}>
          {shortages ? shortages.join('\n') : `${t('orders.shortageWarning')}: ${over.map((o) => o.name_ar).join(' · ')}`}
        </div>
      )}

      <div className="row" style={{ marginTop: 12, gap: 14 }}>
        <Switch checked={force} onChange={setForce} label={t('orders.forceComplete')} />
        <div className="spacer" />
        <span className="hint">
          {t('orders.produced')}: <b className="mono">{num(Number(produced) || 0)}</b> · {t('orders.scrapped')}:{' '}
          <b className="mono">{num(Number(scrapped) || 0)}</b>
        </span>
      </div>
    </Modal>
  )
}
