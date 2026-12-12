import React, { useEffect, useState } from 'react'
import { rpc, num, money, fmtDate, fmtDateTime, useAsync, useDebounced, todayStr } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, Input, Select, Textarea, Field, SearchBox, Segmented, Modal, Drawer,
  Pager, EmptyState, LoadingBlock, Confirm, SectionTitle, useToast, IconButton, Detail,
} from '../components/ui.jsx'

const PER_PAGE = 25

export default function Materials() {
  const { t, currency, registerHandlers } = useApp()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [receive, setReceive] = useState(false)
  const [adjust, setAdjust] = useState(null)
  const [movesOf, setMovesOf] = useState(null)
  const [edit, setEdit] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const list = useAsync(() => rpc('materials.list', { q, filter, page, perPage: PER_PAGE }), [q, filter, page])
  const rows = (list.data && list.data.rows) || []

  useEffect(() => {
    registerHandlers({ openReceiveDialog: () => setReceive(true) })
  }, [registerHandlers])

  const exportCsv = async () => {
    const header = [t('common.code'), t('common.name'), t('common.unit'), t('common.stock'), t('products.reorderLevel'), t('materials.unitCost'), t('common.value'), t('common.supplier')]
    const body = rows.map((m) => [m.code, m.name_ar, m.unit, m.stock, m.reorder_level, m.unit_cost, Math.round(m.stock * m.unit_cost), m.supplier_name || ''])
    try {
      const res = await window.sayr.exportCsv('materials', [header, ...body])
      if (res && res.ok) toast.ok(t('toast.exported'))
    } catch (err) {
      toast.error(err.message)
    }
  }

  const remove = async (m) => {
    try {
      await rpc('materials.remove', { id: m.id })
      list.reload()
    } catch (err) {
      toast.error(err.message)
    }
  }

  return (
    <div>
      <div className="toolbar">
        <SearchBox value={search} onChange={setSearch} placeholder={t('common.search')} />
        <Segmented
          value={filter}
          onChange={(v) => { setFilter(v); setPage(1) }}
          options={[
            { value: 'all', label: t('common.all') },
            { value: 'low', label: t('materials.filterLow') },
            { value: 'out', label: t('materials.filterOut') },
          ]}
        />
        <div className="spacer" />
        <Button icon="download" onClick={exportCsv}>{t('common.export')}</Button>
        <Button icon="plus" onClick={() => setEdit({})}>{t('common.new')}</Button>
        <Button variant="primary" icon="upload" onClick={() => setReceive(true)}>{t('materials.receive')}</Button>
      </div>

      <Card>
        <CardHead
          title={`${num(list.data ? list.data.total : 0)} ${t('nav.materials')}`}
          sub={
            <span className="stat-line">
              <span>
                {t('materials.totalValue')}: <b>{money(rows.reduce((s, m) => s + m.stock * m.unit_cost, 0), currency)}</b>
              </span>
            </span>
          }
        />
        {list.loading && !list.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState icon="materials" text={t('materials.noMaterials')} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('common.code')}</th>
                    <th>{t('common.name')}</th>
                    <th className="right">{t('common.stock')}</th>
                    <th className="right">{t('products.reorderLevel')}</th>
                    <th className="right">{t('materials.unitCost')}</th>
                    <th className="right">{t('common.value')}</th>
                    <th>{t('common.supplier')}</th>
                    <th>{t('materials.lastMove')}</th>
                    <th style={{ width: 108 }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((m) => {
                    const low = m.stock <= m.reorder_level
                    return (
                      <tr key={m.id}>
                        <td className="mono nowrap">{m.code}</td>
                        <td>
                          <div className="cell-main">{m.name_ar}</div>
                          <div className="cell-sub">{m.unit}</div>
                        </td>
                        <td className="right mono" style={low ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                          {num(m.stock, 2)}
                        </td>
                        <td className="right mono muted">{num(m.reorder_level)}</td>
                        <td className="right mono">{num(m.unit_cost, 2)}</td>
                        <td className="right mono">{money(m.stock * m.unit_cost, currency)}</td>
                        <td className="truncate" style={{ maxWidth: 170 }}>{m.supplier_name || '—'}</td>
                        <td className="mono nowrap" style={{ fontSize: 11.5 }}>{fmtDate(m.last_move)}</td>
                        <td className="right nowrap">
                          <div className="row" style={{ justifyContent: 'flex-end', gap: 2 }}>
                            <IconButton icon="layers" label={t('materials.moves')} onClick={() => setMovesOf(m)} />
                            <IconButton icon="edit" label={t('common.edit')} onClick={() => setEdit(m)} />
                            <IconButton icon="trash" label={t('common.delete')} onClick={() => setConfirm(m)} />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="tfoot">
              <span>{t('common.page')} {list.data.page} {t('common.of')} {Math.max(1, Math.ceil(list.data.total / PER_PAGE))}</span>
              <Pager page={page} perPage={PER_PAGE} total={list.data.total} onPage={setPage} />
            </div>
          </>
        )}
      </Card>

      {receive && (
        <ReceiveModal
          onClose={() => setReceive(false)}
          onDone={() => { setReceive(false); list.reload(); toast.ok(t('materials.received')) }}
        />
      )}

      {adjust && (
        <AdjustModal
          material={adjust}
          onClose={() => setAdjust(null)}
          onDone={() => { setAdjust(null); list.reload(); toast.ok(t('materials.adjusted')) }}
        />
      )}

      {movesOf && <MovesDrawer material={movesOf} onClose={() => setMovesOf(null)} onAdjust={() => { setAdjust(movesOf); setMovesOf(null) }} />}

      {edit && (
        <MaterialForm
          material={edit}
          onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); list.reload(); toast.ok(t('common.saved')) }}
        />
      )}

      {confirm && (
        <Confirm
          title={t('materials.confirmDelete')}
          message={confirm.name_ar}
          confirmLabel={t('common.delete')}
          onClose={() => setConfirm(null)}
          onConfirm={() => { remove(confirm); setConfirm(null) }}
        />
      )}
    </div>
  )
}

function MaterialForm({ material, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const isNew = !material.id
  const suppliers = useAsync(() => rpc('suppliers.list'), [])
  const [form, setForm] = useState({
    id: material.id,
    code: material.code || '',
    name_ar: material.name_ar || '',
    name_en: material.name_en || '',
    unit: material.unit || 'كجم',
    unit_cost: material.unit_cost ?? '',
    reorder_level: material.reorder_level ?? 0,
    supplier_id: material.supplier_id || '',
    opening_stock: '',
    notes: material.notes || '',
    active: material.active !== 0,
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('materials.save', { ...form, supplier_id: form.supplier_id ? Number(form.supplier_id) : null })
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isNew ? t('common.new') : t('common.edit')}
      onClose={onClose}
      size="wide"
      titleIcon="materials"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.name')}><Input value={form.name_ar} onChange={set('name_ar')} autoFocus /></Field>
        <Field label={t('products.nameEn')}><Input value={form.name_en} onChange={set('name_en')} /></Field>
        <Field label={t('common.code')}><Input className="num" value={form.code} onChange={set('code')} /></Field>
        <Field label={t('common.unit')}><Input value={form.unit} onChange={set('unit')} /></Field>
        <Field label={t('materials.unitCost')}><Input type="number" className="num" value={form.unit_cost} onChange={set('unit_cost')} /></Field>
        <Field label={t('products.reorderLevel')}><Input type="number" className="num" value={form.reorder_level} onChange={set('reorder_level')} /></Field>
        <Field label={t('common.supplier')}>
          <Select value={form.supplier_id} onChange={set('supplier_id')}>
            <option value="">—</option>
            {((suppliers.data) || []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
        {isNew && (
          <Field label={t('materials.opening')}>
            <Input type="number" className="num" value={form.opening_stock} onChange={set('opening_stock')} />
          </Field>
        )}
        <Field label={t('common.notes')}><Textarea value={form.notes} onChange={set('notes')} rows={2} /></Field>
      </div>
    </Modal>
  )
}

function ReceiveModal({ onClose, onDone }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const mats = useAsync(() => rpc('materials.list', { perPage: 300 }), [])
  const suppliers = useAsync(() => rpc('suppliers.list'), [])
  const [supplierId, setSupplierId] = useState('')
  const [receivedAt, setReceivedAt] = useState(todayStr())
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState([{ materialId: '', qty: '', unitCost: '' }])
  const [busy, setBusy] = useState(false)

  const materials = (mats.data && mats.data.rows) || []
  const byId = Object.fromEntries(materials.map((m) => [m.id, m]))
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0)

  useEffect(() => {
    if (!materials.length) return
    setLines((list) =>
      list.map((l, i) =>
        i === 0 && !l.materialId ? { ...l, materialId: String(materials[0].id), unitCost: String(materials[0].unit_cost) } : l
      )
    )
  }, [materials])

  const update = (i, key, value) =>
    setLines((list) =>
      list.map((l, idx) => {
        if (idx !== i) return l
        const next = { ...l, [key]: value }
        if (key === 'materialId' && byId[value]) next.unitCost = String(byId[value].unit_cost)
        return next
      })
    )

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('materials.receive', {
        supplierId: supplierId ? Number(supplierId) : null,
        receivedAt,
        notes,
        items: lines
          .filter((l) => l.materialId && Number(l.qty) > 0)
          .map((l) => ({ materialId: Number(l.materialId), qty: Number(l.qty), unitCost: Number(l.unitCost) || 0 })),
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
      title={t('materials.receiveTitle')}
      sub={t('materials.receiveHint')}
      onClose={onClose}
      size="wide"
      titleIcon="upload"
      footer={
        <>
          <span className="hint">{t('common.total')}: <b className="mono">{money(total, currency, 2)}</b></span>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-3" style={{ gap: 14 }}>
        <Field label={t('common.supplier')}>
          <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">—</option>
            {((suppliers.data) || []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
        <Field label={t('materials.receivedAt')}>
          <Input type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </Field>
        <Field label={t('common.notes')}>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('common.optional')} />
        </Field>
      </div>

      <SectionTitle>{t('materials.lines')}</SectionTitle>
      <Card>
        <div className="table-wrap">
          <table className="tbl compact">
            <thead>
              <tr>
                <th>{t('orders.material')}</th>
                <th className="right" style={{ width: 140 }}>{t('common.quantity')}</th>
                <th className="right" style={{ width: 140 }}>{t('materials.unitCost')}</th>
                <th className="right">{t('common.total')}</th>
                <th style={{ width: 36 }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>
                    <Select value={l.materialId} onChange={(e) => update(i, 'materialId', e.target.value)}>
                      <option value="">—</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>{m.name_ar} · {m.unit}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="right">
                    <Input type="number" className="num" style={{ height: 30, textAlign: 'end' }} value={l.qty} onChange={(e) => update(i, 'qty', e.target.value)} />
                  </td>
                  <td className="right">
                    <Input type="number" className="num" style={{ height: 30, textAlign: 'end' }} value={l.unitCost} onChange={(e) => update(i, 'unitCost', e.target.value)} />
                  </td>
                  <td className="right mono">{money((Number(l.qty) || 0) * (Number(l.unitCost) || 0), currency, 2)}</td>
                  <td className="right">
                    <IconButton icon="close" label={t('common.remove')} onClick={() => setLines((list) => list.filter((_, idx) => idx !== i))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tfoot">
          <Button size="sm" variant="soft" icon="plus" onClick={() => setLines((list) => [...list, { materialId: '', qty: '', unitCost: '' }])}>
            {t('materials.addLine')}
          </Button>
        </div>
      </Card>
    </Modal>
  )
}

function AdjustModal({ material, onClose, onDone }) {
  const { t } = useApp()
  const toast = useToast()
  const [qty, setQty] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('materials.adjust', { materialId: material.id, qty: Number(qty), note })
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('materials.adjustTitle')}
      sub={`${material.name_ar} · ${t('common.stock')}: ${num(material.stock, 2)} ${material.unit}`}
      onClose={onClose}
      titleIcon="edit"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy || !qty} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.quantity')} hint={t('materials.adjustHint')}>
          <Input type="number" className="num" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
        </Field>
        <Field label={t('common.notes')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('common.optional')} />
        </Field>
      </div>
    </Modal>
  )
}

function MovesDrawer({ material, onClose, onAdjust }) {
  const { t } = useApp()
  const detail = useAsync(() => rpc('materials.get', { id: material.id }), [material.id])
  const d = detail.data

  return (
    <Drawer
      title={material.name_ar}
      sub={`${material.code} · ${t('common.stock')}: ${num(material.stock, 2)} ${material.unit}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="soft" icon="edit" onClick={onAdjust}>{t('materials.adjust')}</Button>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.close')}</Button>
        </>
      }
    >
      {!d ? (
        <LoadingBlock label={t('common.loading')} />
      ) : (
        <>
          <div className="detail-grid">
            <Detail label={t('materials.unitCost')}>{num(d.material.unit_cost, 2)}</Detail>
            <Detail label={t('products.reorderLevel')}>{num(d.material.reorder_level)}</Detail>
            <Detail label={t('common.value')}>{money(d.material.stock * d.material.unit_cost, 'EGP')}</Detail>
          </div>

          <SectionTitle>{t('materials.usedIn')}</SectionTitle>
          {d.usedIn.length === 0 ? (
            <div className="hint">—</div>
          ) : (
            <div className="chips">
              {d.usedIn.map((u) => (
                <Pill key={u.id} tone="plain" dot={false}>{u.name_ar} · {num(u.qty_per_unit, 3)}</Pill>
              ))}
            </div>
          )}

          <SectionTitle>{t('materials.moves')}</SectionTitle>
          {d.moves.length === 0 ? (
            <EmptyState icon="layers" text={t('materials.noMoves')} />
          ) : (
            <Card>
              <div className="table-wrap">
                <table className="tbl compact">
                  <thead>
                    <tr>
                      <th>{t('common.date')}</th>
                      <th>{t('materials.reason')}</th>
                      <th>{t('orders.code')}</th>
                      <th className="right">{t('common.quantity')}</th>
                      <th className="right">{t('materials.unitCost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.moves.map((m) => (
                      <tr key={m.id}>
                        <td className="mono nowrap" style={{ fontSize: 12 }}>{fmtDateTime(m.at)}</td>
                        <td>
                          <Pill tone={m.qty_change >= 0 ? 'ok' : 'warn'} dot={false}>{t(`reason.${m.reason}`, m.reason)}</Pill>
                        </td>
                        <td className="mono">{m.ref_code || '—'}</td>
                        <td className="right mono" style={{ color: m.qty_change >= 0 ? 'var(--ok)' : 'var(--bad)' }}>
                          {num(m.qty_change, 2)}
                        </td>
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
