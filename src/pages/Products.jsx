import React, { useEffect, useMemo, useState } from 'react'
import { rpc, num, money, fmtDate, useAsync, useDebounced } from '../lib.js'
import { useApp } from '../App.jsx'
import {
  Card, CardHead, Button, Pill, Input, Select, Textarea, Field, Switch, SearchBox, Segmented, Modal,
  Pager, EmptyState, LoadingBlock, Confirm, SectionTitle, useToast, IconButton, Drawer, Detail,
} from '../components/ui.jsx'

const PER_PAGE = 20

export default function Products() {
  const { t, currency, registerHandlers } = useApp()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [edit, setEdit] = useState(null)
  const [recipeId, setRecipeId] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const list = useAsync(() => rpc('products.list', { q, filter, page, perPage: PER_PAGE }), [q, filter, page])
  const rows = (list.data && list.data.rows) || []

  useEffect(() => {
    registerHandlers({
      openProductBom: () => {
        const first = rows.find((r) => r.bom_rows > 0) || rows[0]
        if (first) setRecipeId(first.id)
      },
    })
  }, [rows, registerHandlers])

  const remove = async (p) => {
    try {
      await rpc('products.remove', { id: p.id })
      toast.ok(t('products.deleted'))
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
            { value: 'low', label: t('products.filterLow') },
            { value: 'inactive', label: t('products.filterInactive') },
          ]}
        />
        <div className="spacer" />
        <Button variant="primary" icon="plus" onClick={() => setEdit({})}>{t('products.new')}</Button>
      </div>

      <Card>
        <CardHead title={`${num(list.data ? list.data.total : 0)} ${t('nav.products')}`} sub={t('products.subtitle')} />
        {list.loading && !list.data ? (
          <LoadingBlock label={t('common.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState icon="products" text={t('products.noProducts')} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t('common.code')}</th>
                    <th>{t('common.name')}</th>
                    <th className="right">{t('products.stdCost')}</th>
                    <th className="right">{t('products.salePrice')}</th>
                    <th className="right">{t('common.stock')}</th>
                    <th className="right">{t('products.reorderLevel')}</th>
                    <th className="right">{t('products.bomRows')}</th>
                    <th style={{ width: 116 }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => {
                    const low = p.stock <= p.reorder_level
                    return (
                      <tr key={p.id}>
                        <td className="mono nowrap">{p.code}</td>
                        <td>
                          <div className="cell-main">{p.name_ar}</div>
                          <div className="cell-sub">{p.category || '—'} · {p.unit}</div>
                        </td>
                        <td className="right mono">{money(p.std_cost, currency, 2)}</td>
                        <td className="right mono">{money(p.sale_price, currency, 2)}</td>
                        <td className="right mono" style={low ? { color: 'var(--bad)', fontWeight: 600 } : undefined}>
                          {num(p.stock, 1)}
                        </td>
                        <td className="right mono muted">{num(p.reorder_level)}</td>
                        <td className="right">
                          <Pill tone={p.bom_rows ? 'info' : 'warn'} dot={false}>{num(p.bom_rows)}</Pill>
                        </td>
                        <td className="right nowrap">
                          <div className="row" style={{ justifyContent: 'flex-end', gap: 2 }}>
                            <IconButton icon="layers" label={t('products.recipe')} onClick={() => setRecipeId(p.id)} />
                            <IconButton icon="edit" label={t('common.edit')} onClick={() => setEdit(p)} />
                            <IconButton icon="trash" label={t('common.delete')} onClick={() => setConfirm(p)} />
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

      {edit && (
        <ProductForm
          product={edit}
          onClose={() => setEdit(null)}
          onDone={() => { setEdit(null); list.reload(); toast.ok(t('products.saved')) }}
        />
      )}

      {recipeId && (
        <RecipeModal
          productId={recipeId}
          onClose={() => setRecipeId(null)}
          onDone={() => { setRecipeId(null); list.reload(); toast.ok(t('products.recipeSaved')) }}
        />
      )}

      {confirm && (
        <Confirm
          title={t('products.confirmDelete')}
          message={confirm.name_ar}
          confirmLabel={t('common.delete')}
          onClose={() => setConfirm(null)}
          onConfirm={() => { remove(confirm); setConfirm(null) }}
        />
      )}
    </div>
  )
}

function ProductForm({ product, onClose, onDone }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const isNew = !product.id
  const [form, setForm] = useState({
    id: product.id,
    code: product.code || '',
    name_ar: product.name_ar || '',
    name_en: product.name_en || '',
    category: product.category || '',
    unit: product.unit || 'قطعة',
    sale_price: product.sale_price ?? '',
    reorder_level: product.reorder_level ?? 0,
    opening_stock: '',
    notes: product.notes || '',
    active: product.active !== 0,
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target ? e.target.value : e }))

  const submit = async () => {
    setBusy(true)
    try {
      await rpc('products.save', form)
      onDone()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={isNew ? t('products.newTitle') : t('products.editTitle')}
      onClose={onClose}
      size="wide"
      titleIcon="products"
      footer={
        <>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={submit}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="grid grid-2" style={{ gap: 14 }}>
        <Field label={t('common.name')}>
          <Input value={form.name_ar} onChange={set('name_ar')} autoFocus />
        </Field>
        <Field label={t('products.nameEn')}>
          <Input value={form.name_en} onChange={set('name_en')} />
        </Field>
        <Field label={t('common.code')} hint={isNew ? t('common.optional') : ''}>
          <Input className="num" value={form.code} onChange={set('code')} />
        </Field>
        <Field label={t('common.category')}>
          <Input value={form.category} onChange={set('category')} />
        </Field>
        <Field label={t('common.unit')}>
          <Input value={form.unit} onChange={set('unit')} />
        </Field>
        <Field label={t('products.salePrice')}>
          <Input type="number" className="num" value={form.sale_price} onChange={set('sale_price')} />
        </Field>
        <Field label={t('products.reorderLevel')}>
          <Input type="number" className="num" value={form.reorder_level} onChange={set('reorder_level')} />
        </Field>
        {isNew && (
          <Field label={t('products.openingStock')}>
            <Input type="number" className="num" value={form.opening_stock} onChange={set('opening_stock')} />
          </Field>
        )}
        <Field label={t('common.notes')}>
          <Textarea value={form.notes} onChange={set('notes')} rows={2} />
        </Field>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <Switch checked={form.active} onChange={(v) => setForm((f) => ({ ...f, active: v }))} label={t('products.active')} />
        <div className="spacer" />
        {!isNew && <span className="hint">{t('products.unitCostNote')}: <b className="mono">{money(product.std_cost, currency, 2)}</b></span>}
      </div>
    </Modal>
  )
}

function RecipeModal({ productId, onClose, onDone }) {
  const { t, currency } = useApp()
  const toast = useToast()
  const detail = useAsync(() => rpc('products.get', { id: productId }), [productId])
  const mats = useAsync(() => rpc('materials.list', { perPage: 300 }), [])
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (detail.data && !rows) {
      setRows(
        detail.data.bom.map((b) => ({
          materialId: b.material_id,
          qtyPerUnit: String(b.qty_per_unit),
          wastePct: String(b.waste_pct),
        }))
      )
    }
  }, [detail.data, rows])

  if (!detail.data || !rows) {
    return (
      <Modal title={t('products.recipeTitle')} onClose={onClose} size="wide">
        <LoadingBlock label={t('common.loading')} />
      </Modal>
    )
  }

  const product = detail.data.product
  const materials = (mats.data && mats.data.rows) || []
  const byId = Object.fromEntries(materials.map((m) => [m.id, m]))

  const cost = rows.reduce((s, r) => {
    const m = byId[r.materialId]
    if (!m) return s
    return s + (Number(r.qtyPerUnit) || 0) * (1 + (Number(r.wastePct) || 0) / 100) * m.unit_cost
  }, 0)
  const margin = product.sale_price - cost

  const update = (i, key, value) => setRows((list) => list.map((r, idx) => (idx === i ? { ...r, [key]: value } : r)))
  const addRow = () => setRows((list) => [...list, { materialId: materials[0] ? materials[0].id : '', qtyPerUnit: '1', wastePct: '0' }])
  const removeRow = (i) => setRows((list) => list.filter((_, idx) => idx !== i))

  const save = async () => {
    setBusy(true)
    try {
      await rpc('products.bom', {
        productId,
        rows: rows
          .filter((r) => r.materialId)
          .map((r) => ({ materialId: Number(r.materialId), qtyPerUnit: Number(r.qtyPerUnit), wastePct: Number(r.wastePct) })),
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
      title={t('products.recipeTitle')}
      sub={`${product.name_ar} · ${t('products.recipeHint')}`}
      onClose={onClose}
      size="wide"
      titleIcon="layers"
      footer={
        <>
          <span className="hint">
            {t('products.costPerUnit')}: <b className="mono">{money(cost, currency, 2)}</b> · {t('products.margin')}:{' '}
            <b className="mono" style={{ color: margin >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{money(margin, currency, 2)}</b>
          </span>
          <div className="spacer" />
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" icon="save" disabled={busy} onClick={save}>{t('products.saveRecipe')}</Button>
        </>
      }
    >
      <Card>
        <div className="table-wrap">
          <table className="tbl compact">
            <thead>
              <tr>
                <th>{t('orders.material')}</th>
                <th className="right" style={{ width: 130 }}>{t('products.qtyPerUnit')}</th>
                <th className="right" style={{ width: 110 }}>{t('orders.waste')}</th>
                <th className="right">{t('materials.unitCost')}</th>
                <th className="right">{t('common.cost')}</th>
                <th style={{ width: 36 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const m = byId[r.materialId]
                const line = m ? (Number(r.qtyPerUnit) || 0) * (1 + (Number(r.wastePct) || 0) / 100) * m.unit_cost : 0
                return (
                  <tr key={i}>
                    <td>
                      <Select value={r.materialId} onChange={(e) => update(i, 'materialId', e.target.value)}>
                        {materials.map((mat) => (
                          <option key={mat.id} value={mat.id}>{mat.name_ar} · {mat.unit}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="right">
                      <Input
                        type="number"
                        step="0.001"
                        className="num"
                        style={{ height: 30, textAlign: 'end' }}
                        value={r.qtyPerUnit}
                        onChange={(e) => update(i, 'qtyPerUnit', e.target.value)}
                      />
                    </td>
                    <td className="right">
                      <Input
                        type="number"
                        className="num"
                        style={{ height: 30, textAlign: 'end' }}
                        value={r.wastePct}
                        onChange={(e) => update(i, 'wastePct', e.target.value)}
                      />
                    </td>
                    <td className="right mono">{m ? num(m.unit_cost, 2) : '—'}</td>
                    <td className="right mono">{money(line, currency, 2)}</td>
                    <td className="right">
                      <IconButton icon="close" label={t('common.remove')} onClick={() => removeRow(i)} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="tfoot">
          <Button size="sm" variant="soft" icon="plus" onClick={addRow}>{t('products.addMaterial')}</Button>
          <div className="spacer" />
          <span>
            {t('products.salePrice')}: <b className="mono">{money(product.sale_price, currency, 2)}</b>
          </span>
        </div>
      </Card>
    </Modal>
  )
}
