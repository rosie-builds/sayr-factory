'use strict'
// Sayr Factory - domain API. Every renderer call lands here through one rpc() router.

const { ts, day } = require('./db')

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000
const num = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0)
const str = (s) => (s == null ? null : String(s).trim() || null)

const REASONS = {
  receipt: 'استلام مواد',
  issue: 'صرف للإنتاج',
  output: 'إنتاج تام',
  scrap: 'هالك',
  adjust: 'تسوية جرد',
  opening: 'رصيد افتتاحي',
  dispatch: 'صرف مبيعات',
}

function pct(a, b) {
  if (!b) return 0
  return r2((a / b) * 100)
}

function createApi(db) {
  const now = () => ts(new Date())

  // ---------------------------------------------------------------- settings
  function getSettings() {
    const rows = db.prepare('SELECT key, value FROM settings').all()
    const out = {}
    for (const r of rows) out[r.key] = r.value
    return out
  }

  function saveSettings(patch) {
    const up = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    const tx = db.transaction((obj) => {
      for (const [k, v] of Object.entries(obj || {})) up.run(String(k), String(v ?? ''))
    })
    tx(patch)
    return getSettings()
  }

  // ------------------------------------------------------------------ stock
  const stockOf = (type, id) => {
    const row = db
      .prepare('SELECT COALESCE(SUM(qty_change), 0) AS s FROM stock_moves WHERE item_type = ? AND item_id = ?')
      .get(type, id)
    return r3(row.s)
  }

  const MATERIAL_STOCK = `COALESCE((SELECT SUM(s.qty_change) FROM stock_moves s WHERE s.item_type = 'material' AND s.item_id = m.id), 0)`
  const PRODUCT_STOCK = `COALESCE((SELECT SUM(s.qty_change) FROM stock_moves s WHERE s.item_type = 'product' AND s.item_id = p.id), 0)`

  function addMove(row) {
    db.prepare(
      `INSERT INTO stock_moves (item_type, item_id, qty_change, unit_cost, reason, ref_type, ref_id, ref_code, note, at)
       VALUES (@item_type, @item_id, @qty_change, @unit_cost, @reason, @ref_type, @ref_id, @ref_code, @note, @at)`
    ).run({
      item_type: row.item_type,
      item_id: row.item_id,
      qty_change: r3(row.qty_change),
      unit_cost: r2(row.unit_cost || 0),
      reason: row.reason,
      ref_type: row.ref_type || null,
      ref_id: row.ref_id || null,
      ref_code: row.ref_code || null,
      note: row.note || null,
      at: row.at || now(),
    })
  }

  // --------------------------------------------------------------- suppliers
  function listSuppliers() {
    return db
      .prepare(
        `SELECT s.*, (SELECT COUNT(*) FROM receipts r WHERE r.supplier_id = s.id) AS receipts
         FROM suppliers s ORDER BY s.name COLLATE NOCASE`
      )
      .all()
  }

  function saveSupplier(payload) {
    const name = str(payload.name)
    if (!name) throw new Error('اسم المورد مطلوب')
    if (payload.id) {
      db.prepare('UPDATE suppliers SET name = ?, phone = ?, address = ?, notes = ? WHERE id = ?').run(
        name,
        str(payload.phone),
        str(payload.address),
        str(payload.notes),
        payload.id
      )
      return { id: payload.id }
    }
    const info = db
      .prepare('INSERT INTO suppliers (name, phone, address, notes, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(name, str(payload.phone), str(payload.address), str(payload.notes), now())
    return { id: info.lastInsertRowid }
  }

  function removeSupplier(id) {
    db.prepare('DELETE FROM suppliers WHERE id = ?').run(id)
    return { ok: true }
  }

  // ---------------------------------------------------------------- products
  function nextCode(prefix, table, column = 'code') {
    const year = new Date().getFullYear()
    const like = `${prefix}-${year}-%`
    const row = db.prepare(`SELECT ${column} AS c FROM ${table} WHERE ${column} LIKE ? ORDER BY ${column} DESC LIMIT 1`).get(like)
    let n = 1
    if (row && row.c) {
      const tail = String(row.c).split('-').pop()
      n = (parseInt(tail, 10) || 0) + 1
    }
    return `${prefix}-${year}-${String(n).padStart(4, '0')}`
  }

  function listProducts(payload = {}) {
    const { q: term, page = 1, perPage = 25, filter = 'all' } = payload
    const where = []
    const params = {}
    if (term) {
      where.push('(p.name_ar LIKE @t OR p.name_en LIKE @t OR p.code LIKE @t OR p.category LIKE @t)')
      params.t = `%${term}%`
    }
    if (filter === 'low') where.push(`(${PRODUCT_STOCK}) <= p.reorder_level`)
    if (filter === 'inactive') where.push('p.active = 0')
    if (filter === 'active') where.push('p.active = 1')
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = db.prepare(`SELECT COUNT(*) AS n FROM products p ${whereSql}`).get(params).n
    const rows = db
      .prepare(
        `SELECT p.*, ${PRODUCT_STOCK} AS stock,
                (SELECT COUNT(*) FROM bom b WHERE b.product_id = p.id) AS bom_rows,
                (SELECT COUNT(*) FROM production_orders o WHERE o.product_id = p.id AND o.status IN ('draft','running')) AS open_orders
         FROM products p ${whereSql}
         ORDER BY p.active DESC, p.name_ar COLLATE NOCASE
         LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit: perPage, offset: (page - 1) * perPage })
    return { rows, total, page, perPage }
  }

  function getProduct(id) {
    const product = db.prepare(`SELECT p.*, ${PRODUCT_STOCK} AS stock FROM products p WHERE p.id = ?`).get(id)
    if (!product) throw new Error('المنتج غير موجود')
    const bom = db
      .prepare(
        `SELECT b.*, m.name_ar AS material_name, m.unit, m.unit_cost,
                ${MATERIAL_STOCK} AS material_stock
         FROM bom b JOIN materials m ON m.id = b.material_id
         WHERE b.product_id = ? ORDER BY b.id`
      )
      .all(id)
    const moves = db
      .prepare('SELECT * FROM stock_moves WHERE item_type = ? AND item_id = ? ORDER BY at DESC, id DESC LIMIT 30')
      .all('product', id)
    const orders = db
      .prepare(
        `SELECT id, code, status, qty_planned, qty_produced, due_at, created_at
         FROM production_orders WHERE product_id = ? ORDER BY id DESC LIMIT 12`
      )
      .all(id)
    return { product, bom, moves, orders }
  }

  function saveProduct(payload) {
    const name = str(payload.name_ar)
    if (!name) throw new Error('اسم المنتج مطلوب')
    const fields = [
      str(payload.code) || `PRD-${String(Date.now()).slice(-6)}`,
      name,
      str(payload.name_en),
      str(payload.category),
      str(payload.unit) || 'قطعة',
      num(payload.sale_price),
      num(payload.std_cost),
      num(payload.reorder_level),
      payload.active === false ? 0 : 1,
      str(payload.notes),
    ]
    if (payload.id) {
      db.prepare(
        `UPDATE products SET code = ?, name_ar = ?, name_en = ?, category = ?, unit = ?, sale_price = ?,
         std_cost = ?, reorder_level = ?, active = ?, notes = ? WHERE id = ?`
      ).run(...fields, payload.id)
      return { id: payload.id }
    }
    const info = db
      .prepare(
        `INSERT INTO products (code, name_ar, name_en, category, unit, sale_price, std_cost, reorder_level, active, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(...fields, now())
    const id = info.lastInsertRowid
    const opening = num(payload.opening_stock)
    if (opening) addMove({ item_type: 'product', item_id: id, qty_change: opening, unit_cost: num(payload.std_cost), reason: 'opening', note: 'رصيد افتتاحي' })
    return { id }
  }

  function removeProduct(id) {
    const used = db.prepare('SELECT COUNT(*) AS n FROM production_orders WHERE product_id = ?').get(id).n
    if (used) throw new Error('المنتج مستخدم في أوامر إنتاج — أوقفه بدل حذفه')
    db.prepare('DELETE FROM products WHERE id = ?').run(id)
    db.prepare("DELETE FROM stock_moves WHERE item_type = 'product' AND item_id = ?").run(id)
    return { ok: true }
  }

  function saveBom(payload) {
    const productId = payload.productId
    const rows = (payload.rows || []).filter((r) => r.materialId && num(r.qtyPerUnit) > 0)
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM bom WHERE product_id = ?').run(productId)
      const ins = db.prepare('INSERT INTO bom (product_id, material_id, qty_per_unit, waste_pct) VALUES (?, ?, ?, ?)')
      for (const r of rows) ins.run(productId, r.materialId, r3(r.qtyPerUnit), num(r.wastePct))
      recalcStdCost(productId)
    })
    tx()
    return getProduct(productId)
  }

  function recalcAllCosts() {
    const ids = db.prepare('SELECT id FROM products').all()
    const tx = db.transaction(() => {
      for (const r of ids) recalcStdCost(r.id)
    })
    tx()
    return { products: ids.length }
  }

  function recalcStdCost(productId) {
    const rows = db
      .prepare(
        `SELECT b.qty_per_unit, b.waste_pct, m.unit_cost FROM bom b JOIN materials m ON m.id = b.material_id
         WHERE b.product_id = ?`
      )
      .all(productId)
    const cost = rows.reduce((s, r) => s + r.qty_per_unit * (1 + num(r.waste_pct) / 100) * num(r.unit_cost), 0)
    db.prepare('UPDATE products SET std_cost = ? WHERE id = ?').run(r2(cost), productId)
    return r2(cost)
  }

  // --------------------------------------------------------------- materials
  function listMaterials(payload = {}) {
    const { q: term, page = 1, perPage = 30, filter = 'all' } = payload
    const where = []
    const params = {}
    if (term) {
      where.push('(m.name_ar LIKE @t OR m.name_en LIKE @t OR m.code LIKE @t)')
      params.t = `%${term}%`
    }
    if (filter === 'low') where.push(`(${MATERIAL_STOCK}) <= m.reorder_level`)
    if (filter === 'out') where.push(`(${MATERIAL_STOCK}) <= 0`)
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = db.prepare(`SELECT COUNT(*) AS n FROM materials m ${whereSql}`).get(params).n
    const rows = db
      .prepare(
        `SELECT m.*, ${MATERIAL_STOCK} AS stock, s.name AS supplier_name,
                (SELECT MAX(at) FROM stock_moves sm WHERE sm.item_type = 'material' AND sm.item_id = m.id) AS last_move
         FROM materials m LEFT JOIN suppliers s ON s.id = m.supplier_id
         ${whereSql}
         ORDER BY m.active DESC, m.name_ar COLLATE NOCASE
         LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit: perPage, offset: (page - 1) * perPage })
    return { rows, total, page, perPage }
  }

  function getMaterial(id) {
    const material = db
      .prepare(`SELECT m.*, ${MATERIAL_STOCK} AS stock FROM materials m WHERE m.id = ?`)
      .get(id)
    if (!material) throw new Error('المادة غير موجودة')
    const moves = db
      .prepare(
        `SELECT sm.*, p.code AS order_code FROM stock_moves sm
         LEFT JOIN production_orders p ON sm.ref_type = 'order' AND p.id = sm.ref_id
         WHERE sm.item_type = 'material' AND sm.item_id = ? ORDER BY sm.at DESC, sm.id DESC LIMIT 40`
      )
      .all(id)
    const usedIn = db
      .prepare('SELECT p.id, p.name_ar, b.qty_per_unit FROM bom b JOIN products p ON p.id = b.product_id WHERE b.material_id = ? LIMIT 20')
      .all(id)
    return { material, moves, usedIn }
  }

  function saveMaterial(payload) {
    const name = str(payload.name_ar)
    if (!name) throw new Error('اسم المادة مطلوب')
    const fields = [
      str(payload.code) || `MAT-${String(Date.now()).slice(-6)}`,
      name,
      str(payload.name_en),
      str(payload.unit) || 'كجم',
      num(payload.unit_cost),
      num(payload.reorder_level),
      payload.supplier_id || null,
      payload.active === false ? 0 : 1,
      str(payload.notes),
    ]
    if (payload.id) {
      db.prepare(
        `UPDATE materials SET code = ?, name_ar = ?, name_en = ?, unit = ?, unit_cost = ?, reorder_level = ?,
         supplier_id = ?, active = ?, notes = ? WHERE id = ?`
      ).run(...fields, payload.id)
      return { id: payload.id }
    }
    const info = db
      .prepare(
        `INSERT INTO materials (code, name_ar, name_en, unit, unit_cost, reorder_level, supplier_id, active, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(...fields, now())
    const id = info.lastInsertRowid
    const opening = num(payload.opening_stock)
    if (opening) addMove({ item_type: 'material', item_id: id, qty_change: opening, unit_cost: num(payload.unit_cost), reason: 'opening', note: 'رصيد افتتاحي' })
    return { id }
  }

  function removeMaterial(id) {
    const used = db.prepare('SELECT COUNT(*) AS n FROM bom WHERE material_id = ?').get(id).n
    if (used) throw new Error('المادة داخلة في قوائم مكونات — شيلها من القوائم الأول')
    db.prepare('DELETE FROM materials WHERE id = ?').run(id)
    db.prepare("DELETE FROM stock_moves WHERE item_type = 'material' AND item_id = ?").run(id)
    return { ok: true }
  }

  function adjustMaterial(payload) {
    const qty = num(payload.qty)
    if (!qty) throw new Error('اكتب كمية التسوية')
    const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(payload.materialId)
    if (!m) throw new Error('المادة غير موجودة')
    addMove({
      item_type: 'material',
      item_id: m.id,
      qty_change: qty,
      unit_cost: num(payload.unit_cost) || m.unit_cost,
      reason: 'adjust',
      ref_type: 'adjust',
      note: str(payload.note) || 'تسوية جرد',
    })
    return { stock: stockOf('material', m.id) }
  }

  function receiveMaterials(payload) {
    const items = (payload.items || []).filter((i) => i.materialId && num(i.qty) > 0)
    if (!items.length) throw new Error('ضيف مادة واحدة على الأقل')
    const code = nextCode('RC', 'receipts')
    const tx = db.transaction(() => {
      const total = items.reduce((s, i) => s + num(i.qty) * num(i.unitCost), 0)
      const info = db
        .prepare('INSERT INTO receipts (code, supplier_id, received_at, total, notes) VALUES (?, ?, ?, ?, ?)')
        .run(code, payload.supplierId || null, payload.receivedAt ? `${payload.receivedAt} 00:00:00` : now(), r2(total), str(payload.notes))
      const receiptId = info.lastInsertRowid
      const insItem = db.prepare('INSERT INTO receipt_items (receipt_id, material_id, qty, unit_cost) VALUES (?, ?, ?, ?)')
      const receivedAt = payload.receivedAt ? `${payload.receivedAt} 00:00:00` : now()
      for (const i of items) {
        insItem.run(receiptId, i.materialId, r3(i.qty), r2(i.unitCost))
        addMove({
          item_type: 'material',
          item_id: i.materialId,
          qty_change: num(i.qty),
          unit_cost: num(i.unitCost),
          reason: 'receipt',
          ref_type: 'receipt',
          ref_id: receiptId,
          ref_code: code,
          note: str(payload.notes),
          at: receivedAt,
        })
        db.prepare('UPDATE materials SET unit_cost = ? WHERE id = ?').run(r2(i.unitCost), i.materialId)
      }
      return receiptId
    })
    const id = tx()
    return { id, code }
  }

  function listReceipts(payload = {}) {
    const { page = 1, perPage = 20 } = payload
    const total = db.prepare('SELECT COUNT(*) AS n FROM receipts').get().n
    const rows = db
      .prepare(
        `SELECT r.*, s.name AS supplier_name, (SELECT COUNT(*) FROM receipt_items i WHERE i.receipt_id = r.id) AS lines
         FROM receipts r LEFT JOIN suppliers s ON s.id = r.supplier_id
         ORDER BY r.received_at DESC, r.id DESC LIMIT ? OFFSET ?`
      )
      .all(perPage, (page - 1) * perPage)
    return { rows, total, page, perPage }
  }

  function getReceipt(id) {
    const receipt = db.prepare('SELECT r.*, s.name AS supplier_name FROM receipts r LEFT JOIN suppliers s ON s.id = r.supplier_id WHERE r.id = ?').get(id)
    const items = db
      .prepare('SELECT i.*, m.name_ar, m.code, m.unit FROM receipt_items i JOIN materials m ON m.id = i.material_id WHERE i.receipt_id = ?')
      .all(id)
    return { receipt, items }
  }

  // ----------------------------------------------------------------- orders
  const ORDER_SELECT = `
    SELECT o.*, p.name_ar AS product_name, p.code AS product_code, p.unit AS product_unit, p.std_cost AS product_std_cost,
           mc.name_ar AS machine_name, mc.code AS machine_code, w.name AS supervisor_name,
           (SELECT COUNT(*) FROM production_materials pm WHERE pm.order_id = o.id) AS material_lines
    FROM production_orders o
    JOIN products p ON p.id = o.product_id
    LEFT JOIN machines mc ON mc.id = o.machine_id
    LEFT JOIN workers w ON w.id = o.supervisor_id`

  function listOrders(payload = {}) {
    const { q: term, status = 'all', page = 1, perPage = 20 } = payload
    const where = []
    const params = {}
    if (term) {
      where.push('(o.code LIKE @t OR p.name_ar LIKE @t OR p.code LIKE @t)')
      params.t = `%${term}%`
    }
    if (status === 'open') where.push("o.status IN ('draft','running')")
    else if (status && status !== 'all') where.push('o.status = @status')
    if (status && status !== 'all' && status !== 'open') params.status = status
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const total = db
      .prepare(`SELECT COUNT(*) AS n FROM production_orders o JOIN products p ON p.id = o.product_id ${whereSql}`)
      .get(params).n
    const rows = db
      .prepare(`${ORDER_SELECT} ${whereSql} ORDER BY
        CASE o.status WHEN 'running' THEN 0 WHEN 'draft' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
        COALESCE(o.due_at, o.created_at) ASC, o.id DESC LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit: perPage, offset: (page - 1) * perPage })
    const counts = db.prepare('SELECT status, COUNT(*) AS n FROM production_orders GROUP BY status').all()
    return { rows, total, page, perPage, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) }
  }

  function orderRequirements(productId, qty) {
    return db
      .prepare(
        `SELECT b.material_id, m.name_ar, m.code, m.unit, m.unit_cost,
                b.qty_per_unit, b.waste_pct,
                ${MATERIAL_STOCK} AS stock
         FROM bom b JOIN materials m ON m.id = b.material_id
         WHERE b.product_id = ? ORDER BY m.name_ar`
      )
      .all(productId)
      .map((r) => {
        const required = r3(r.qty_per_unit * (1 + num(r.waste_pct) / 100) * num(qty))
        return {
          material_id: r.material_id,
          name_ar: r.name_ar,
          code: r.code,
          unit: r.unit,
          unit_cost: r.unit_cost,
          qty_per_unit: r.qty_per_unit,
          waste_pct: r.waste_pct,
          stock: r3(r.stock),
          required,
          short: r3(Math.max(0, required - num(r.stock))),
        }
      })
  }

  function getOrder(id) {
    const order = db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id)
    if (!order) throw new Error('أمر الإنتاج غير موجود')
    const materials = db
      .prepare(
        `SELECT pm.*, m.name_ar, m.code, m.unit, ${MATERIAL_STOCK.replace('m.id', 'pm.material_id')} AS stock
         FROM production_materials pm JOIN materials m ON m.id = pm.material_id
         WHERE pm.order_id = ? ORDER BY m.name_ar`
      )
      .all(id)
    const moves = db
      .prepare("SELECT * FROM stock_moves WHERE ref_type = 'order' AND ref_id = ? ORDER BY id")
      .all(id)
    const materialCost = materials.reduce((sum, m) => sum + num(m.qty_used) * num(m.unit_cost), 0)
    const plannedCost = materials.reduce((sum, m) => sum + num(m.qty_planned) * num(m.unit_cost), 0)
    const unitCost = order.qty_produced > 0 ? materialCost / order.qty_produced : 0
    return {
      order,
      materials,
      moves,
      cost: { materialCost: r2(materialCost), plannedCost: r2(plannedCost), unitCost: r2(unitCost) },
    }
  }

  function createOrder(payload) {
    const productId = payload.productId
    const qty = num(payload.qtyPlanned)
    if (!productId) throw new Error('اختر المنتج')
    if (qty <= 0) throw new Error('الكمية المخططة لازم تكون أكبر من صفر')
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId)
    if (!product) throw new Error('المنتج غير موجود')
    const code = payload.code && str(payload.code) ? str(payload.code) : nextCode('PO', 'production_orders')
    const due = payload.dueAt ? (String(payload.dueAt).length === 10 ? `${payload.dueAt} 17:00:00` : payload.dueAt) : null
    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO production_orders (code, product_id, qty_planned, status, machine_id, supervisor_id, priority, due_at, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(code, productId, r3(qty), payload.startNow ? 'running' : 'draft', payload.machineId || null,
          payload.supervisorId || null, payload.priority || 'normal', due, str(payload.notes), now())
      const id = info.lastInsertRowid
      const req = orderRequirements(productId, qty)
      const ins = db.prepare(
        'INSERT INTO production_materials (order_id, material_id, qty_planned, qty_used, unit_cost) VALUES (?, ?, ?, 0, ?)'
      )
      for (const r of req) ins.run(id, r.material_id, r.required, num(r.unit_cost))
      if (payload.startNow) {
        db.prepare('UPDATE production_orders SET started_at = ? WHERE id = ?').run(now(), id)
        if (payload.machineId) db.prepare("UPDATE machines SET status = 'running' WHERE id = ? AND status IN ('idle')").run(payload.machineId)
      }
      return id
    })
    const id = tx()
    return { id, code }
  }

  function updateOrder(payload) {
    const o = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(payload.id)
    if (!o) throw new Error('أمر الإنتاج غير موجود')
    if (o.status === 'done') throw new Error('أمر منتهي — مينفعش يتعدل')
    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE production_orders SET product_id = ?, qty_planned = ?, machine_id = ?, supervisor_id = ?,
         priority = ?, due_at = ?, notes = ? WHERE id = ?`
      ).run(payload.productId, r3(payload.qtyPlanned), payload.machineId || null, payload.supervisorId || null,
        payload.priority || 'normal', payload.dueAt || null, str(payload.notes), payload.id)
      // An order that is not finished has no consumed quantities yet, so the
      // requirement lines are simply rebuilt from the (possibly new) recipe.
      db.prepare('DELETE FROM production_materials WHERE order_id = ?').run(payload.id)
      const req = orderRequirements(payload.productId, payload.qtyPlanned)
      const ins = db.prepare(
        'INSERT INTO production_materials (order_id, material_id, qty_planned, qty_used, unit_cost) VALUES (?, ?, ?, 0, ?)'
      )
      for (const r of req) ins.run(payload.id, r.material_id, r.required, num(r.unit_cost))
    })
    tx()
    return getOrder(payload.id)
  }

  function startOrder(id) {
    const o = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id)
    if (!o) throw new Error('أمر الإنتاج غير موجود')
    if (o.status === 'done') throw new Error('الأمر منتهي بالفعل')
    db.prepare("UPDATE production_orders SET status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?").run(now(), id)
    if (o.machine_id) db.prepare("UPDATE machines SET status = 'running' WHERE id = ? AND status = 'idle'").run(o.machine_id)
    return getOrder(id)
  }

  function completeOrder(payload) {
    const id = payload.id
    const o = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id)
    if (!o) throw new Error('أمر الإنتاج غير موجود')
    if (o.status === 'done') throw new Error('الأمر مقفول بالفعل')
    if (o.status === 'cancelled') throw new Error('الأمر ملغي')
    const produced = num(payload.produced)
    const scrapped = num(payload.scrapped)
    if (produced <= 0 && scrapped <= 0) throw new Error('اكتب الكمية المنتجة')
    const rows = payload.materials && payload.materials.length ? payload.materials : null
    const materials = rows || db.prepare('SELECT * FROM production_materials WHERE order_id = ?').all(id)

    const shortages = []
    for (const m of materials) {
      const used = rows ? num(m.qtyUsed) : r3(num(m.qty_planned))
      if (!used) continue
      const stock = stockOf('material', m.material_id)
      if (used > stock + 1e-9) {
        const info = db.prepare('SELECT name_ar, unit FROM materials WHERE id = ?').get(m.material_id)
        shortages.push(`${info.name_ar}: متاح ${stock} ${info.unit}، مطلوب ${used}`)
      }
    }
    if (shortages.length && !payload.force) {
      const err = new Error(`مخزون المواد مش كافي:\n${shortages.join('\n')}`)
      err.code = 'SHORTAGE'
      err.shortages = shortages
      throw err
    }

    const finishedAt = payload.finishedAt ? String(payload.finishedAt).replace('T', ' ') : now()
    const tx = db.transaction(() => {
      let materialCost = 0
      const upUsed = db.prepare('UPDATE production_materials SET qty_used = ? WHERE order_id = ? AND material_id = ?')
      const ensureLine = db.prepare(
        'INSERT OR IGNORE INTO production_materials (order_id, material_id, qty_planned, qty_used, unit_cost) VALUES (?, ?, 0, 0, ?)'
      )
      for (const m of materials) {
        const used = rows ? num(m.qtyUsed) : r3(num(m.qty_planned))
        if (!used) continue
        const mat = db.prepare('SELECT unit_cost, name_ar FROM materials WHERE id = ?').get(m.material_id)
        ensureLine.run(id, m.material_id, num(mat.unit_cost))
        upUsed.run(r3(used), id, m.material_id)
        materialCost += used * num(mat.unit_cost)
        addMove({
          item_type: 'material',
          item_id: m.material_id,
          qty_change: -r3(used),
          unit_cost: num(mat.unit_cost),
          reason: 'issue',
          ref_type: 'order',
          ref_id: id,
          ref_code: o.code,
          at: finishedAt,
        })
      }
      const unitCost = produced > 0 ? materialCost / produced : 0
      if (produced > 0) {
        addMove({
          item_type: 'product',
          item_id: o.product_id,
          qty_change: produced,
          unit_cost: r2(unitCost),
          reason: 'output',
          ref_type: 'order',
          ref_id: id,
          ref_code: o.code,
          at: finishedAt,
        })
      }
      if (scrapped > 0) {
        addMove({
          item_type: 'product',
          item_id: o.product_id,
          qty_change: -scrapped,
          unit_cost: r2(unitCost),
          reason: 'scrap',
          ref_type: 'order',
          ref_id: id,
          ref_code: o.code,
          note: str(payload.scrapNote),
          at: finishedAt,
        })
      }
      db.prepare(
        `UPDATE production_orders SET status = 'done', qty_produced = ?, qty_scrapped = ?, finished_at = ?,
         started_at = COALESCE(started_at, ?) WHERE id = ?`
      ).run(r3(produced), r3(scrapped), finishedAt, o.started_at || finishedAt, id)
      if (o.machine_id) db.prepare("UPDATE machines SET status = 'idle' WHERE id = ? AND status = 'running'").run(o.machine_id)
    })
    tx()
    return getOrder(id)
  }

  function cancelOrder(id) {
    const o = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id)
    if (!o) throw new Error('أمر الإنتاج غير موجود')
    if (o.status === 'done') throw new Error('الأمر منتهي — مينفعش يلغي')
    db.prepare("UPDATE production_orders SET status = 'cancelled' WHERE id = ?").run(id)
    if (o.machine_id) db.prepare("UPDATE machines SET status = 'idle' WHERE id = ? AND status = 'running'").run(o.machine_id)
    return getOrder(id)
  }

  function removeOrder(id) {
    const o = db.prepare('SELECT * FROM production_orders WHERE id = ?').get(id)
    if (!o) throw new Error('أمر الإنتاج غير موجود')
    if (o.status === 'done') throw new Error('أمر منتهي — سيب تاريخه')
    db.prepare('DELETE FROM production_orders WHERE id = ?').run(id)
    return { ok: true }
  }

  // ---------------------------------------------------------------- machines
  function listMachines() {
    return db
      .prepare(
        `SELECT mc.*,
          (SELECT MAX(performed_at) FROM maintenance x WHERE x.machine_id = mc.id) AS last_service,
          (SELECT MIN(next_due_at) FROM maintenance x WHERE x.machine_id = mc.id AND x.next_due_at IS NOT NULL) AS next_service,
          (SELECT COALESCE(SUM(downtime_minutes),0) FROM maintenance x WHERE x.machine_id = mc.id AND x.performed_at >= date('now','-30 day')) AS downtime_30,
          (SELECT COUNT(*) FROM production_orders o WHERE o.machine_id = mc.id AND o.status = 'running') AS running_orders,
          (SELECT COALESCE(SUM(qty_change),0) FROM stock_moves s
             JOIN production_orders o2 ON s.ref_type = 'order' AND o2.id = s.ref_id
             WHERE s.reason = 'output' AND o2.machine_id = mc.id AND s.at >= date('now','-7 day')) AS output_7
         FROM machines mc ORDER BY mc.line_name, mc.code`
      )
      .all()
  }

  function saveMachine(payload) {
    const name = str(payload.name_ar)
    if (!name) throw new Error('اسم الماكينة مطلوب')
    const fields = [
      str(payload.code) || `MC-${String(Date.now()).slice(-4)}`,
      name,
      str(payload.name_en),
      str(payload.line_name),
      payload.status || 'idle',
      num(payload.capacity_per_hour),
      payload.purchased_at || null,
      str(payload.notes),
    ]
    if (payload.id) {
      db.prepare(
        'UPDATE machines SET code = ?, name_ar = ?, name_en = ?, line_name = ?, status = ?, capacity_per_hour = ?, purchased_at = ?, notes = ? WHERE id = ?'
      ).run(...fields, payload.id)
      return { id: payload.id }
    }
    const info = db
      .prepare('INSERT INTO machines (code, name_ar, name_en, line_name, status, capacity_per_hour, purchased_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(...fields)
    return { id: info.lastInsertRowid }
  }

  function removeMachine(id) {
    const used = db.prepare('SELECT COUNT(*) AS n FROM production_orders WHERE machine_id = ?').get(id).n
    if (used) throw new Error('الماكينة مربوطة بأوامر إنتاج — غيّر حالتها بدل حذفها')
    db.prepare('DELETE FROM machines WHERE id = ?').run(id)
    return { ok: true }
  }

  function listMaintenance(payload = {}) {
    const { machineId, page = 1, perPage = 25 } = payload
    const where = machineId ? 'WHERE x.machine_id = @machineId' : ''
    const params = { machineId, limit: perPage, offset: (page - 1) * perPage }
    const total = db.prepare(`SELECT COUNT(*) AS n FROM maintenance x ${where}`).get({ machineId }).n
    const rows = db
      .prepare(
        `SELECT x.*, mc.name_ar AS machine_name, mc.code AS machine_code
         FROM maintenance x JOIN machines mc ON mc.id = x.machine_id ${where}
         ORDER BY x.performed_at DESC, x.id DESC LIMIT @limit OFFSET @offset`
      )
      .all(params)
    return { rows, total, page, perPage }
  }

  function saveMaintenance(payload) {
    if (!payload.machineId) throw new Error('اختر الماكينة')
    const performed = payload.performedAt ? String(payload.performedAt).replace('T', ' ') : now()
    const info = db
      .prepare(
        `INSERT INTO maintenance (machine_id, kind, performed_at, technician, cost, downtime_minutes, next_due_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(payload.machineId, payload.kind || 'preventive', performed, str(payload.technician), num(payload.cost),
        Math.round(num(payload.downtimeMinutes)), payload.nextDueAt || null, str(payload.notes))
    if (payload.setStatus) db.prepare('UPDATE machines SET status = ? WHERE id = ?').run(payload.setStatus, payload.machineId)
    return { id: info.lastInsertRowid }
  }

  function removeMaintenance(id) {
    db.prepare('DELETE FROM maintenance WHERE id = ?').run(id)
    return { ok: true }
  }

  // ------------------------------------------------------------ people/shifts
  function listWorkers(payload = {}) {
    const { q: term, includeInactive = false } = payload
    const where = []
    const params = {}
    if (term) {
      where.push('(w.name LIKE @t OR w.code LIKE @t OR w.role LIKE @t OR w.department LIKE @t)')
      params.t = `%${term}%`
    }
    if (!includeInactive) where.push('w.active = 1')
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    return db
      .prepare(
        `SELECT w.*,
           (SELECT COUNT(*) FROM attendance a WHERE a.worker_id = w.id AND a.day = date('now','localtime') AND a.status = 'present') AS present_today,
           (SELECT COUNT(*) FROM production_orders o WHERE o.supervisor_id = w.id AND o.status = 'running') AS running_orders
         FROM workers w ${whereSql} ORDER BY w.active DESC, w.name COLLATE NOCASE`
      )
      .all(params)
  }

  function saveWorker(payload) {
    const name = str(payload.name)
    if (!name) throw new Error('اسم العامل مطلوب')
    const fields = [
      str(payload.code) || `EMP-${String(Date.now()).slice(-4)}`,
      name,
      str(payload.role),
      str(payload.department),
      str(payload.phone),
      num(payload.daily_wage),
      payload.hired_at || null,
      payload.active === false ? 0 : 1,
    ]
    if (payload.id) {
      db.prepare('UPDATE workers SET code = ?, name = ?, role = ?, department = ?, phone = ?, daily_wage = ?, hired_at = ?, active = ? WHERE id = ?').run(...fields, payload.id)
      return { id: payload.id }
    }
    const info = db
      .prepare('INSERT INTO workers (code, name, role, department, phone, daily_wage, hired_at, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(...fields)
    return { id: info.lastInsertRowid }
  }

  function removeWorker(id) {
    const used = db.prepare('SELECT COUNT(*) AS n FROM production_orders WHERE supervisor_id = ?').get(id).n
    if (used) throw new Error('العامل مسؤول عن أوامر إنتاج — أوقفه بدل حذفه')
    db.prepare('DELETE FROM workers WHERE id = ?').run(id)
    return { ok: true }
  }

  function listShifts() {
    return db.prepare('SELECT * FROM shifts ORDER BY start_time').all()
  }

  function saveShift(payload) {
    const name = str(payload.name_ar)
    if (!name) throw new Error('اسم الوردية مطلوب')
    if (payload.id) {
      db.prepare('UPDATE shifts SET name_ar = ?, name_en = ?, start_time = ?, end_time = ?, active = ? WHERE id = ?').run(
        name, str(payload.name_en), payload.start_time || '08:00', payload.end_time || '16:00', payload.active === false ? 0 : 1, payload.id
      )
      return { id: payload.id }
    }
    const info = db
      .prepare('INSERT INTO shifts (name_ar, name_en, start_time, end_time, active) VALUES (?, ?, ?, ?, ?)')
      .run(name, str(payload.name_en), payload.start_time || '08:00', payload.end_time || '16:00', payload.active === false ? 0 : 1)
    return { id: info.lastInsertRowid }
  }

  function removeShift(id) {
    db.prepare('DELETE FROM shifts WHERE id = ?').run(id)
    return { ok: true }
  }

  function attendanceDay(payload = {}) {
    const d = payload.day || day(new Date())
    const shiftId = payload.shiftId || null
    const rows = db
      .prepare(
        `SELECT w.id AS worker_id, w.code, w.name, w.role, w.department, w.daily_wage,
                a.id AS attendance_id, a.status, a.hours, a.note, a.shift_id, a.machine_id,
                mc.name_ar AS machine_name
         FROM workers w
         LEFT JOIN attendance a ON a.worker_id = w.id AND a.day = @d AND (@shiftId IS NULL OR a.shift_id = @shiftId)
         LEFT JOIN machines mc ON mc.id = a.machine_id
         WHERE w.active = 1
         ORDER BY w.department, w.name COLLATE NOCASE`
      )
      .all({ d, shiftId })
    const shifts = listShifts()
    const totals = { present: 0, late: 0, absent: 0, leave: 0, unmarked: 0, hours: 0 }
    for (const r of rows) {
      const st = r.status || 'unmarked'
      totals[st] = (totals[st] || 0) + 1
      if (r.status && r.status !== 'absent' && r.status !== 'leave') totals.hours += num(r.hours)
    }
    return { day: d, shiftId, rows, shifts, totals }
  }

  function saveAttendance(payload) {
    const { workerId, day: d, shiftId, machineId, status, hours, note } = payload
    if (!workerId || !d) throw new Error('بيانات الحضور ناقصة')
    const existing = db
      .prepare('SELECT id FROM attendance WHERE worker_id = ? AND day = ? AND (shift_id IS ? OR shift_id = ?)')
      .get(workerId, d, shiftId || null, shiftId || null)
    if (existing) {
      db.prepare('UPDATE attendance SET status = ?, hours = ?, note = ?, machine_id = ?, shift_id = ? WHERE id = ?').run(
        status || 'present', num(hours) || 8, str(note), machineId || null, shiftId || null, existing.id
      )
      return { id: existing.id }
    }
    const info = db
      .prepare('INSERT INTO attendance (worker_id, day, shift_id, machine_id, status, hours, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(workerId, d, shiftId || null, machineId || null, status || 'present', num(hours) || 8, str(note))
    return { id: info.lastInsertRowid }
  }

  function clearAttendance(payload) {
    if (payload.id) db.prepare('DELETE FROM attendance WHERE id = ?').run(payload.id)
    else if (payload.workerId && payload.day) db.prepare('DELETE FROM attendance WHERE worker_id = ? AND day = ?').run(payload.workerId, payload.day)
    return { ok: true }
  }

  function markAll(payload) {
    const { day: d, shiftId, status = 'present', hours = 8 } = payload
    const workers = db.prepare('SELECT id FROM workers WHERE active = 1').all()
    const tx = db.transaction(() => {
      for (const w of workers) {
        const existing = db
          .prepare('SELECT id FROM attendance WHERE worker_id = ? AND day = ? AND (shift_id IS ? OR shift_id = ?)')
          .get(w.id, d, shiftId || null, shiftId || null)
        if (existing) db.prepare('UPDATE attendance SET status = ?, hours = ? WHERE id = ?').run(status, num(hours), existing.id)
        else
          db.prepare('INSERT INTO attendance (worker_id, day, shift_id, status, hours) VALUES (?, ?, ?, ?, ?)').run(
            w.id, d, shiftId || null, status, num(hours)
          )
      }
    })
    tx()
    return attendanceDay({ day: d, shiftId })
  }

  // ---------------------------------------------------------------- dashboard
  function dashboard() {
    const today = day(new Date())
    const weekStart = day(new Date(Date.now() - 6 * 86400000))
    const monthStart = day(new Date(Date.now() - 29 * 86400000))
    const one = (sql, ...args) => db.prepare(sql).get(...args)

    const orders = one(`SELECT
        SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running,
        SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft,
        SUM(CASE WHEN status IN ('draft','running') AND due_at IS NOT NULL AND substr(due_at,1,10) < ? THEN 1 ELSE 0 END) AS overdue,
        SUM(CASE WHEN status IN ('draft','running') AND substr(due_at,1,10) = ? THEN 1 ELSE 0 END) AS due_today
      FROM production_orders`, today, today)

    const outputToday = one(
      `SELECT COALESCE(SUM(qty_change),0) AS q FROM stock_moves WHERE item_type = 'product' AND reason = 'output' AND substr(at,1,10) = ?`,
      today
    ).q
    const outputWeek = one(
      `SELECT COALESCE(SUM(qty_change),0) AS q FROM stock_moves WHERE item_type = 'product' AND reason = 'output' AND substr(at,1,10) >= ?`,
      weekStart
    ).q
    const scrapWeek = one(
      `SELECT COALESCE(SUM(-qty_change),0) AS q FROM stock_moves WHERE item_type = 'product' AND reason = 'scrap' AND substr(at,1,10) >= ?`,
      weekStart
    ).q

    const onTime = one(
      `SELECT
         SUM(CASE WHEN finished_at IS NOT NULL AND due_at IS NOT NULL AND finished_at <= due_at THEN 1 ELSE 0 END) AS ok,
         SUM(CASE WHEN finished_at IS NOT NULL AND due_at IS NOT NULL THEN 1 ELSE 0 END) AS total
       FROM production_orders WHERE status = 'done' AND substr(COALESCE(finished_at, created_at),1,10) >= ?`,
      monthStart
    )

    const machines = db.prepare('SELECT status, COUNT(*) AS n FROM machines GROUP BY status').all()
    const machineTotals = { running: 0, idle: 0, maintenance: 0, down: 0, total: 0 }
    for (const m of machines) {
      machineTotals[m.status] = (machineTotals[m.status] || 0) + m.n
      machineTotals.total += m.n
    }

    const machinesList = db
      .prepare(
        `SELECT mc.id, mc.code, mc.name_ar, mc.line_name, mc.status, mc.capacity_per_hour,
           (SELECT COALESCE(SUM(s.qty_change),0) FROM stock_moves s
              JOIN production_orders o ON s.ref_type = 'order' AND o.id = s.ref_id
              WHERE s.reason = 'output' AND o.machine_id = mc.id AND s.at >= ?) AS output_7,
           (SELECT COALESCE(SUM(x.downtime_minutes),0) FROM maintenance x
              WHERE x.machine_id = mc.id AND x.performed_at >= ?) AS downtime_30
         FROM machines mc ORDER BY mc.line_name, mc.code`
      )
      .all(weekStart, weekStart)

    const lowMaterials = db
      .prepare(
        `SELECT m.id, m.code, m.name_ar, m.unit, m.reorder_level, ${MATERIAL_STOCK} AS stock
         FROM materials m WHERE m.active = 1 AND (${MATERIAL_STOCK}) <= m.reorder_level
         ORDER BY (${MATERIAL_STOCK}) - m.reorder_level ASC LIMIT 6`
      )
      .all()
    const lowMaterialCount = db
      .prepare(`SELECT COUNT(*) AS n FROM materials m WHERE m.active = 1 AND (${MATERIAL_STOCK}) <= m.reorder_level`)
      .get().n

    const outputByDay = []
    const map = new Map(
      db
        .prepare(
          `SELECT substr(at,1,10) AS d, COALESCE(SUM(qty_change),0) AS q FROM stock_moves
           WHERE item_type = 'product' AND reason = 'output' AND substr(at,1,10) >= ? GROUP BY d`
        )
        .all(day(new Date(Date.now() - 13 * 86400000)))
        .map((r) => [r.d, r.q])
    )
    for (let i = 13; i >= 0; i -= 1) {
      const d = day(new Date(Date.now() - i * 86400000))
      outputByDay.push({ day: d, qty: r3(map.get(d) || 0) })
    }

    const runningOrders = db
      .prepare(`${ORDER_SELECT} WHERE o.status = 'running' ORDER BY COALESCE(o.due_at, o.created_at) ASC LIMIT 6`)
      .all()

    const upcomingMaintenance = db
      .prepare(
        `SELECT * FROM (
           SELECT mc.id, mc.code, mc.name_ar, mc.status,
                  (SELECT MIN(x.next_due_at) FROM maintenance x WHERE x.machine_id = mc.id AND x.next_due_at IS NOT NULL) AS next_due
           FROM machines mc
         ) WHERE next_due IS NOT NULL ORDER BY next_due ASC LIMIT 5`
      )
      .all()

    const attendance = attendanceDay({ day: today })

    return {
      today,
      kpis: {
        runningOrders: orders.running || 0,
        draftOrders: orders.draft || 0,
        overdueOrders: orders.overdue || 0,
        dueToday: orders.due_today || 0,
        outputToday: r3(outputToday),
        outputWeek: r3(outputWeek),
        scrapWeek: r3(scrapWeek),
        scrapPct: pct(scrapWeek, outputWeek + scrapWeek),
        onTimePct: onTime.total ? pct(onTime.ok, onTime.total) : null,
        machines: machineTotals,
        lowMaterialCount,
        attendance: attendance.totals,
      },
      outputByDay,
      machinesList,
      lowMaterials,
      runningOrders,
      upcomingMaintenance,
    }
  }

  // ----------------------------------------------------------------- reports
  function reportProduction(payload = {}) {
    const from = payload.from || day(new Date(Date.now() - 29 * 86400000))
    const to = payload.to || day(new Date())
    const byProduct = db
      .prepare(
        `SELECT p.id, p.code, p.name_ar, p.unit,
                COALESCE(SUM(o.qty_produced),0) AS produced,
                COALESCE(SUM(o.qty_scrapped),0) AS scrapped,
                COUNT(o.id) AS orders,
                COALESCE(AVG(CASE WHEN o.finished_at IS NOT NULL AND o.started_at IS NOT NULL
                  THEN (julianday(o.finished_at) - julianday(o.started_at)) * 24 END), 0) AS avg_hours
         FROM production_orders o JOIN products p ON p.id = o.product_id
         WHERE o.status = 'done' AND substr(o.finished_at,1,10) BETWEEN ? AND ?
         GROUP BY p.id ORDER BY produced DESC`
      )
      .all(from, to)
    const byDay = db
      .prepare(
        `SELECT substr(at,1,10) AS day,
                COALESCE(SUM(CASE WHEN reason = 'output' THEN qty_change ELSE 0 END),0) AS produced,
                COALESCE(SUM(CASE WHEN reason = 'scrap' THEN -qty_change ELSE 0 END),0) AS scrapped
         FROM stock_moves WHERE item_type = 'product' AND reason IN ('output','scrap') AND substr(at,1,10) BETWEEN ? AND ?
         GROUP BY day ORDER BY day`
      )
      .all(from, to)
    const totals = byProduct.reduce(
      (acc, r) => ({ produced: acc.produced + r.produced, scrapped: acc.scrapped + r.scrapped, orders: acc.orders + r.orders }),
      { produced: 0, scrapped: 0, orders: 0 }
    )
    return { from, to, byProduct, byDay, totals: { ...totals, scrapPct: pct(totals.scrapped, totals.produced + totals.scrapped) } }
  }

  function reportMaterials(payload = {}) {
    const from = payload.from || day(new Date(Date.now() - 29 * 86400000))
    const to = payload.to || day(new Date())
    const rows = db
      .prepare(
        `SELECT m.id, m.code, m.name_ar, m.unit, m.unit_cost,
                COALESCE(SUM(CASE WHEN sm.reason = 'issue' THEN -sm.qty_change ELSE 0 END),0) AS issued,
                COALESCE(SUM(CASE WHEN sm.reason = 'receipt' THEN sm.qty_change ELSE 0 END),0) AS received,
                COALESCE(SUM(CASE WHEN sm.reason = 'issue' THEN -sm.qty_change * sm.unit_cost ELSE 0 END),0) AS cost
         FROM materials m
         LEFT JOIN stock_moves sm ON sm.item_type = 'material' AND sm.item_id = m.id AND substr(sm.at,1,10) BETWEEN ? AND ?
         GROUP BY m.id HAVING issued > 0 OR received > 0
         ORDER BY cost DESC`
      )
      .all(from, to)
    const variance = db
      .prepare(
        `SELECT p.name_ar AS product, m.name_ar AS material, m.unit,
                COALESCE(SUM(pm.qty_planned),0) AS planned, COALESCE(SUM(pm.qty_used),0) AS used
         FROM production_materials pm
         JOIN production_orders o ON o.id = pm.order_id
         JOIN products p ON p.id = o.product_id
         JOIN materials m ON m.id = pm.material_id
         WHERE o.status = 'done' AND substr(o.finished_at,1,10) BETWEEN ? AND ?
         GROUP BY p.id, m.id HAVING planned > 0 AND used > 0
         ORDER BY (used - planned) DESC LIMIT 25`
      )
      .all(from, to)
      .map((r) => ({ ...r, variance: r3(r.used - r.planned), variancePct: pct(r.used - r.planned, r.planned) }))
    return { from, to, rows, variance, totalCost: r2(rows.reduce((s, r) => s + r.cost, 0)) }
  }

  function reportMachines(payload = {}) {
    const from = payload.from || day(new Date(Date.now() - 29 * 86400000))
    const to = payload.to || day(new Date())
    const rows = db
      .prepare(
        `SELECT mc.id, mc.code, mc.name_ar, mc.line_name, mc.status,
                COUNT(x.id) AS services,
                COALESCE(SUM(x.downtime_minutes),0) AS downtime,
                COALESCE(SUM(x.cost),0) AS cost,
                (SELECT COALESCE(SUM(s.qty_change),0) FROM stock_moves s JOIN production_orders o ON s.ref_type = 'order' AND o.id = s.ref_id
                  WHERE s.reason = 'output' AND o.machine_id = mc.id AND substr(s.at,1,10) BETWEEN @from AND @to) AS output
         FROM machines mc
         LEFT JOIN maintenance x ON x.machine_id = mc.id AND substr(x.performed_at,1,10) BETWEEN @from AND @to
         GROUP BY mc.id ORDER BY downtime DESC`
      )
      .all({ from, to })
    const detail = db
      .prepare(
        `SELECT x.*, mc.name_ar AS machine_name FROM maintenance x JOIN machines mc ON mc.id = x.machine_id
         WHERE substr(x.performed_at,1,10) BETWEEN ? AND ? ORDER BY x.performed_at DESC LIMIT 40`
      )
      .all(from, to)
    return {
      from,
      to,
      rows: rows.map((r) => ({ ...r, downtimeHours: r2(r.downtime / 60) })),
      detail,
      totalDowntimeHours: r2(rows.reduce((s, r) => s + r.downtime, 0) / 60),
      totalCost: r2(rows.reduce((s, r) => s + r.cost, 0)),
    }
  }

  function reportAttendance(payload = {}) {
    const from = payload.from || day(new Date(Date.now() - 13 * 86400000))
    const to = payload.to || day(new Date())
    const rows = db
      .prepare(
        `SELECT w.id, w.code, w.name, w.department, w.role, w.daily_wage,
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) AS late,
                SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) AS absent,
                SUM(CASE WHEN a.status = 'leave' THEN 1 ELSE 0 END) AS leave_days,
                COALESCE(SUM(a.hours),0) AS hours
         FROM workers w LEFT JOIN attendance a ON a.worker_id = w.id AND a.day BETWEEN ? AND ?
         WHERE w.active = 1
         GROUP BY w.id ORDER BY hours DESC`
      )
      .all(from, to)
    const byDay = db
      .prepare(
        `SELECT day,
                SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS present,
                SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) AS absent,
                COALESCE(SUM(hours),0) AS hours
         FROM attendance WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day`
      )
      .all(from, to)
    return { from, to, rows, byDay, totalHours: r2(rows.reduce((s, r) => s + r.hours, 0)) }
  }

  // --------------------------------------------------------------- movements
  function listMoves(payload = {}) {
    const { itemType = 'material', itemId, page = 1, perPage = 40, reason } = payload
    const where = ['sm.item_type = @itemType']
    if (itemId) where.push('sm.item_id = @itemId')
    if (reason) where.push('sm.reason = @reason')
    const params = { itemType, itemId: itemId || null, reason: reason || null, limit: perPage, offset: (page - 1) * perPage }
    const whereSql = `WHERE ${where.join(' AND ')}`
    const total = db.prepare(`SELECT COUNT(*) AS n FROM stock_moves sm ${whereSql}`).get(params).n
    const rows = db
      .prepare(
        `SELECT sm.*,
           CASE WHEN sm.item_type = 'material' THEN (SELECT name_ar FROM materials WHERE id = sm.item_id)
                ELSE (SELECT name_ar FROM products WHERE id = sm.item_id) END AS item_name,
           CASE WHEN sm.item_type = 'material' THEN (SELECT unit FROM materials WHERE id = sm.item_id)
                ELSE (SELECT unit FROM products WHERE id = sm.item_id) END AS unit
         FROM stock_moves sm ${whereSql} ORDER BY sm.at DESC, sm.id DESC LIMIT @limit OFFSET @offset`
      )
      .all(params)
    return { rows, total, page, perPage }
  }

  // ------------------------------------------------------------------- dump
  const DUMP_TABLES = [
    'settings', 'suppliers', 'products', 'materials', 'bom', 'machines', 'maintenance', 'workers',
    'shifts', 'attendance', 'production_orders', 'production_materials', 'stock_moves', 'receipts', 'receipt_items',
  ]

  function dump() {
    const tables = {}
    for (const t of DUMP_TABLES) tables[t] = db.prepare(`SELECT * FROM ${t}`).all()
    return {
      app: 'sayr-factory',
      schema: db.pragma('user_version', { simple: true }),
      exported_at: now(),
      tables,
    }
  }

  function handle(method, payload) {
    const byId = (fn) => (p) => fn(p && typeof p === 'object' && 'id' in p ? p.id : p)
    const map = {
      'settings.get': getSettings,
      'settings.save': saveSettings,
      'suppliers.list': listSuppliers,
      'suppliers.save': saveSupplier,
      'suppliers.remove': byId(removeSupplier),
      'products.list': listProducts,
      'products.get': byId(getProduct),
      'products.save': saveProduct,
      'products.remove': byId(removeProduct),
      'products.bom': saveBom,
      'products.recalcCosts': recalcAllCosts,
      'materials.list': listMaterials,
      'materials.get': byId(getMaterial),
      'materials.save': saveMaterial,
      'materials.remove': byId(removeMaterial),
      'materials.adjust': adjustMaterial,
      'materials.receive': receiveMaterials,
      'receipts.list': listReceipts,
      'receipts.get': byId(getReceipt),
      'orders.list': listOrders,
      'orders.get': byId(getOrder),
      'orders.create': createOrder,
      'orders.update': updateOrder,
      'orders.start': byId(startOrder),
      'orders.complete': completeOrder,
      'orders.cancel': byId(cancelOrder),
      'orders.remove': byId(removeOrder),
      'orders.requirements': (p) => orderRequirements(p.productId, p.qty),
      'machines.list': listMachines,
      'machines.save': saveMachine,
      'machines.remove': byId(removeMachine),
      'maintenance.list': listMaintenance,
      'maintenance.save': saveMaintenance,
      'maintenance.remove': byId(removeMaintenance),
      'workers.list': listWorkers,
      'workers.save': saveWorker,
      'workers.remove': byId(removeWorker),
      'shifts.list': listShifts,
      'shifts.save': saveShift,
      'shifts.remove': byId(removeShift),
      'attendance.day': attendanceDay,
      'attendance.save': saveAttendance,
      'attendance.clear': clearAttendance,
      'attendance.markAll': markAll,
      'dashboard.summary': dashboard,
      'reports.production': reportProduction,
      'reports.materials': reportMaterials,
      'reports.machines': reportMachines,
      'reports.attendance': reportAttendance,
      'moves.list': listMoves,
      'backup.dump': dump,
    }
    const fn = map[method]
    if (!fn) throw new Error(`طريقة غير معروفة: ${method}`)
    return fn(payload || {})
  }

  return { handle, dump, stockOf, getSettings, REASONS }
}

module.exports = { createApi, REASONS }
