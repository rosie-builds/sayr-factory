'use strict'
// Headless smoke test for the data layer. Run with: npm test  (electron . --test)

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { openDatabase } = require('../db')

function assert(cond, message) {
  if (!cond) throw new Error(message)
}

function runTests(db, api, helpers) {
  const results = []
  const test = (name, fn) => {
    try {
      const detail = fn()
      results.push({ name, ok: true, detail: typeof detail === 'string' ? detail : undefined })
    } catch (err) {
      const where = (err.stack || '').split('\n').slice(1, 3).map((l) => l.trim()).join(' | ')
      results.push({ name, ok: false, detail: `${err.message}${where ? ` [${where}]` : ''}` })
    }
  }

  const count = (sql, ...args) => db.prepare(sql).get(...args).n
  const settings = api.getSettings()

  test('seed: master data', () => {
    assert(count('SELECT COUNT(*) AS n FROM products') === 10, 'expected 10 products')
    assert(count('SELECT COUNT(*) AS n FROM materials') === 14, 'expected 14 materials')
    assert(count('SELECT COUNT(*) AS n FROM machines') === 6, 'expected 6 machines')
    assert(count('SELECT COUNT(*) AS n FROM workers') === 14, 'expected 14 workers')
    assert(count("SELECT COUNT(*) AS n FROM production_orders WHERE status = 'done'") > 40, 'expected finished orders')
    assert(count('SELECT COUNT(*) AS n FROM stock_moves') > 100, 'expected stock moves')
    return `${count('SELECT COUNT(*) AS n FROM production_orders')} orders, ${count('SELECT COUNT(*) AS n FROM stock_moves')} moves`
  })

  test('dashboard: shape and numbers', () => {
    const d = api.handle('dashboard.summary')
    assert(d.outputByDay.length === 14, 'expected 14 days of output')
    assert(typeof d.kpis.onTimePct === 'number' || d.kpis.onTimePct === null, 'on-time pct')
    assert(d.kpis.machines.total === 6, 'machine total')
    assert(Array.isArray(d.runningOrders) && d.runningOrders.length > 0, 'running orders present')
    assert(d.kpis.lowMaterialCount >= 0, 'low materials')
    return `output today ${d.kpis.outputToday}, on-time ${d.kpis.onTimePct}%`
  })

  test('stock: product stock equals sum of its moves', () => {
    const p = db.prepare('SELECT id FROM products ORDER BY id LIMIT 1').get()
    const viaApi = api.stockOf('product', p.id)
    const viaSql = db
      .prepare("SELECT COALESCE(SUM(qty_change),0) AS s FROM stock_moves WHERE item_type='product' AND item_id=?")
      .get(p.id).s
    assert(Math.abs(viaApi - viaSql) < 0.001, `mismatch ${viaApi} vs ${viaSql}`)
    return `stock ${viaApi}`
  })

  test('bom: standard cost is the material cost of one unit', () => {
    const p = db.prepare('SELECT id, std_cost FROM products ORDER BY id LIMIT 1').get()
    const rows = db
      .prepare('SELECT b.qty_per_unit, b.waste_pct, m.unit_cost FROM bom b JOIN materials m ON m.id=b.material_id WHERE b.product_id=?')
      .all(p.id)
    const cost = rows.reduce((s, r) => s + r.qty_per_unit * (1 + r.waste_pct / 100) * r.unit_cost, 0)
    assert(Math.abs(cost - p.std_cost) < 0.05, `std cost ${p.std_cost} vs computed ${cost.toFixed(2)}`)
    return `${p.std_cost} per unit over ${rows.length} materials`
  })

  test('orders: create, start, complete moves stock both ways', () => {
    const product = db.prepare('SELECT id, name_ar FROM products ORDER BY id LIMIT 1').get()
    const bom = db.prepare('SELECT material_id, qty_per_unit FROM bom WHERE product_id=?').all(product.id)
    const before = {
      product: api.stockOf('product', product.id),
      materials: bom.map((b) => api.stockOf('material', b.material_id)),
    }
    const created = api.handle('orders.create', { productId: product.id, qtyPlanned: 100, priority: 'normal' })
    assert(created.code.startsWith('PO-'), 'order code prefix')
    const lines = db.prepare('SELECT * FROM production_materials WHERE order_id=?').all(created.id)
    assert(lines.length === bom.length, `expected ${bom.length} material lines, got ${lines.length}`)
    api.handle('orders.start', { id: created.id })
    const running = db.prepare('SELECT status, started_at FROM production_orders WHERE id=?').get(created.id)
    assert(running.status === 'running' && running.started_at, 'order should be running')
    const done = api.handle('orders.complete', { id: created.id, produced: 95, scrapped: 5 })
    assert(done.order.status === 'done', 'order should be done')
    const afterProduct = api.stockOf('product', product.id)
    assert(Math.abs(afterProduct - (before.product + 95 - 5)) < 0.001, `product stock ${afterProduct} expected ${before.product + 90}`)
    bom.forEach((b, i) => {
      const after = api.stockOf('material', b.material_id)
      assert(after < before.materials[i], 'material stock should drop')
    })
    const issue = db
      .prepare("SELECT COUNT(*) AS n FROM stock_moves WHERE ref_type='order' AND ref_id=? AND reason='issue'")
      .get(created.id).n
    assert(issue === bom.length, 'one issue move per material')
    return `${created.code}: +95 / -5 finished, ${issue} materials issued`
  })

  test('orders: shortage is refused with a readable message', () => {
    const product = db.prepare('SELECT id FROM products ORDER BY id LIMIT 1').get()
    const created = api.handle('orders.create', { productId: product.id, qtyPlanned: 500000 })
    let error = null
    try {
      api.handle('orders.complete', { id: created.id, produced: 500000 })
    } catch (err) {
      error = err
    }
    assert(error && error.code === 'SHORTAGE', 'expected a shortage error')
    assert(error.shortages.length > 0, 'expected shortage detail')
    const still = db.prepare('SELECT status, qty_produced FROM production_orders WHERE id=?').get(created.id)
    assert(still.status !== 'done' && still.qty_produced === 0, 'order must stay open after a refused completion')
    db.prepare('DELETE FROM production_orders WHERE id=?').run(created.id)
    return error.shortages[0]
  })

  test('materials: adjustment and receipt both land in stock', () => {
    const m = db.prepare('SELECT id, unit_cost FROM materials ORDER BY id LIMIT 1').get()
    const before = api.stockOf('material', m.id)
    api.handle('materials.adjust', { materialId: m.id, qty: -12, note: 'جرد' })
    assert(Math.abs(api.stockOf('material', m.id) - (before - 12)) < 0.001, 'adjustment should subtract')
    const receipt = api.handle('materials.receive', {
      supplierId: 1,
      receivedAt: '2026-12-01',
      items: [{ materialId: m.id, qty: 300, unitCost: 44 }],
    })
    assert(receipt.code.startsWith('RC-'), 'receipt code')
    assert(Math.abs(api.stockOf('material', m.id) - (before - 12 + 300)) < 0.001, 'receipt should add')
    const cost = db.prepare('SELECT unit_cost FROM materials WHERE id=?').get(m.id).unit_cost
    assert(Math.abs(cost - 44) < 0.01, 'last cost should update')
    return `${receipt.code}: +300 at 44`
  })

  test('attendance: mark all, then one worker changes', () => {
    const day = '2026-12-10'
    const marked = api.handle('attendance.markAll', { day, shiftId: 1, status: 'present', hours: 8 })
    assert(marked.totals.present === 14, `expected 14 present, got ${marked.totals.present}`)
    const worker = marked.rows[0]
    api.handle('attendance.save', { workerId: worker.worker_id, day, shiftId: 1, status: 'absent', hours: 0 })
    const after = api.handle('attendance.day', { day, shiftId: 1 })
    assert(after.totals.absent === 1, 'one absence recorded')
    assert(after.totals.present === 13, 'present count drops')
    return `${after.totals.present} present / ${after.totals.absent} absent`
  })

  test('maintenance: record shows up on the machine and in reports', () => {
    const machine = db.prepare('SELECT id FROM machines ORDER BY id LIMIT 1').get()
    api.handle('maintenance.save', {
      machineId: machine.id,
      kind: 'corrective',
      performedAt: '2026-12-11 10:00:00',
      technician: 'سيد إبراهيم',
      cost: 1500,
      downtimeMinutes: 90,
      nextDueAt: '2027-01-15',
      notes: 'تغيير بكرة',
    })
    const machines = api.handle('machines.list')
    const row = machines.find((m) => m.id === machine.id)
    assert(row.next_service, 'next service date should be set')
    const report = api.handle('reports.machines', { from: '2026-12-01', to: '2026-12-12' })
    assert(report.rows.length === 6, 'every machine appears in the report')
    assert(report.totalDowntimeHours > 0, 'downtime counted')
    return `downtime ${report.totalDowntimeHours}h, cost ${report.totalCost}`
  })

  test('reports: production, materials, attendance all return rows', () => {
    const p = api.handle('reports.production', {})
    assert(p.byProduct.length > 0 && p.byDay.length > 0, 'production report rows')
    const m = api.handle('reports.materials', {})
    assert(m.rows.length > 0, 'materials report rows')
    const a = api.handle('reports.attendance', {})
    assert(a.rows.length === 14, 'attendance report covers all workers')
    return `${p.totals.produced} produced, ${m.rows.length} materials consumed, ${a.totalHours}h worked`
  })

  test('backup: dump restores into a fresh file with identical counts', () => {
    const dump = api.handle('backup.dump')
    const tmp = path.join(os.tmpdir(), `sayr-restore-${Date.now()}.db`)
    const res = helpers.restoreInto(tmp, JSON.parse(JSON.stringify(dump)))
    const restored = openDatabase(tmp)
    for (const table of ['products', 'materials', 'production_orders', 'stock_moves', 'workers', 'attendance']) {
      const a = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
      const b = restored.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n
      assert(a === b, `${table}: ${a} vs ${b}`)
    }
    restored.close()
    fs.unlinkSync(tmp)
    return `${res.counts.production_orders} orders, ${res.counts.stock_moves} moves restored`
  })

  test('backup: a broken file is refused and the live database is untouched', () => {
    const before = count('SELECT COUNT(*) AS n FROM production_orders')
    const tmp = path.join(os.tmpdir(), `sayr-broken-${Date.now()}.db`)
    let error = null
    try {
      helpers.restoreInto(tmp, { app: 'sayr-factory', tables: { products: [] } })
    } catch (err) {
      error = err
    }
    assert(error, 'expected the restore to be refused')
    assert(!fs.existsSync(tmp), 'no half-written database left behind')
    assert(count('SELECT COUNT(*) AS n FROM production_orders') === before, 'live data unchanged')
    return error.message
  })

  test('queries: deep pagination and search stay consistent', () => {
    const all = api.handle('orders.list', { page: 1, perPage: 5 })
    const page2 = api.handle('orders.list', { page: 2, perPage: 5 })
    assert(all.rows[0].id !== page2.rows[0].id, 'pages differ')
    assert(all.total === page2.total, 'same total')
    const search = api.handle('orders.list', { q: 'PO-', page: 1, perPage: 5 })
    assert(search.total > 0, 'search finds orders')
    const moves = api.handle('moves.list', { itemType: 'material', page: 1, perPage: 10 })
    assert(moves.rows.length === 10 && moves.total > 10, 'moves pagination')
    return `${all.total} orders, ${moves.total} material moves`
  })

  test('settings: values persist', () => {
    api.handle('settings.save', { factory_name: 'مصنع تجريبي' })
    assert(api.getSettings().factory_name === 'مصنع تجريبي', 'setting saved')
    api.handle('settings.save', { factory_name: settings.factory_name })
    return 'factory name round-trip'
  })

  return results
}

module.exports = { runTests }
